// T4 for samlingsredigering (oppdrag 06) paa testprosjekt C: feil ved
// Publiser gir konkret norsk beskjed, ingen falsk bekreftelse, utkastet staar
// urørt, og et nytt forsoek etter et usikkert svar lager ingen duplikater.
// 401 (utloept innlogging) og bekreftet utlogging ligger i t3-samling.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startProsjekt, aapne, lukkAlle, loggInn, lagringer } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('c-samling'); });
after(async () => { await lukkAlle(); p.stopp(); });

const lagret = () => JSON.parse(readFileSync(join(p.kopi, 'content/samlinger/aktuelt.json'), 'utf8'));
const erLes = (r) => (r.request().postDataJSON() || {}).samling?.handling === 'les';
const utkastNokler = (side) => side.evaluate(() => Object.keys(sessionStorage).filter((k) => k.indexOf('oppskalert-utkast:') === 0));

async function nyttInnlegg(tittel) {
  const n = await aapne();
  await loggInn(n.side, p.url + '/admin/samling?navn=aktuelt');
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await n.side.getByLabel('Tittel').fill(tittel);
  return n;
}
const feilmelding = async (side) => {
  await side.locator('.melding--feil').waitFor();
  return side.textContent('.melding--feil');
};

const tilfeller = [
  ['400', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Ugyldig slug på innlegget.' }) }), /Ugyldig slug på innlegget\. Ingenting er publisert\./],
  ['413', (r) => r.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Publiseringen er for stor (testsvar).' }) }), /for stor.*færre eller mindre bilder/],
  ['429', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Too Many Requests' }) }), /For mange forsøk på kort tid/],
  ['500', (r) => r.fulfill({ status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' }), /Serveren fikk ikke publisert \(feil 500\)/],
  ['frakoblet', null, /Du er ikke koblet til nettet/],
  ['tidsavbrudd', () => {}, /Serveren svarte ikke i tide/]
];

for (const [navn, svar, forventet] of tilfeller) {
  test(`T4 samling: ${navn} ved Publiser gir norsk beskjed, ingen bekreftelse, og utkastet står`, async () => {
    const tittel = `Innlegg ved ${navn}`;
    const n = await nyttInnlegg(tittel);
    if (svar) await n.side.route('**/api/save', (r) => erLes(r) ? r.continue() : svar(r));
    else await n.kontekst.setOffline(true);
    if (navn === 'tidsavbrudd') await n.side.evaluate(() => { window.oppskalertSamling.ventetid = 300; });
    await n.side.getByRole('button', { name: 'Publiser' }).click();
    const tekst = await feilmelding(n.side);
    assert.match(tekst, forventet);
    assert.match(tekst, /tatt vare på/);
    assert.doesNotMatch(tekst, /TypeError|Failed to fetch|Load failed|NetworkError|AbortError/);
    assert.doesNotMatch(await n.side.textContent('main'), /✓|Publisert/, 'falsk bekreftelse');
    assert.equal(await n.side.getByLabel('Tittel').inputValue(), tittel);
    assert.equal(await n.side.getByRole('button', { name: 'Publiser' }).isEnabled(), true);
    assert.equal((await utkastNokler(n.side)).length, 1, 'utkastet er borte');
    assert.ok(!lagret().some((i) => i.tittel === tittel), 'innlegget ble lagret likevel');
    await n.lukk();
  });
}

// Serveren lagrer, men svaret kommer aldri fram. Neste Publiser skal finne
// innlegget og oppdatere det, ikke lage «-2».
for (const [navn, svar, omlast] of [
  ['tidsavbrudd etter lagring', (r) => r.abort('timedout'), false],
  ['500 etter lagring', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"error":"Testfeil etter lagring."}' }), false],
  ['tidsavbrudd, så omlasting og Fortsett', (r) => r.abort('timedout'), true]
]) {
  test(`T4 samling: nytt forsøk etter ${navn} lager ingen duplikater`, async () => {
    const tittel = `Ett innlegg (${navn})`;
    const n = await nyttInnlegg(tittel);
    await n.side.getByLabel('Kort beskrivelse').fill('Første versjon');
    await n.side.route('**/api/save', async (r) => {
      if (erLes(r)) return r.continue();
      await r.fetch();
      return svar(r);
    });
    await n.side.getByRole('button', { name: 'Publiser' }).click();
    await feilmelding(n.side);
    assert.equal(lagret().filter((i) => i.tittel === tittel).length, 1, 'serveren lagret ikke foerste forsoek');
    await n.side.unroute('**/api/save');
    if (omlast) {
      await n.side.reload();
      await n.side.locator('.utkast-rad', { hasText: tittel }).getByRole('button', { name: /^Fortsett/ }).click();
    }
    await n.side.getByLabel('Kort beskrivelse').fill('Andre versjon');
    await n.side.getByRole('button', { name: 'Publiser' }).click();
    await n.side.getByRole('heading', { name: /Publisert/ }).waitFor();
    const like = lagret().filter((i) => i.tittel === tittel);
    assert.equal(like.length, 1, 'nytt forsøk lagde et duplikat: ' + like.map((i) => i.slug).join(', '));
    assert.equal(like[0].ingress, 'Andre versjon');
    const sendt = lagringer(n.nett).map((x) => x.kropp.samling.handling);
    assert.deepEqual(sendt, ['ny', 'oppdater']);
    assert.deepEqual(await utkastNokler(n.side), [], 'godkjent lagring ryddet ikke utkastet');
    await n.lukk();
  });
}
