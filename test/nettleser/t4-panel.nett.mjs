// Kort 05: kontrollpanelet (panel.js) paa testprosjekt B med utkast i fanen.
// T4: feilsvar gir konkret norsk beskjed, ingen falsk bekreftelse, og utkastet
// staar urort. Bare den bekreftet lagrede lista ryddes. Henting varsler ved
// lokale endringer. Omtaler, paameldte og bilder lagres aldri i utkast.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import { startProsjekt, aapne, lukkAlle, loggInn, lagringer, bilde } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('b-modulrik'); });
after(async () => { await lukkAlle(); p.stopp(); });

const fane = (side, navn) => side.locator('#faner button', { hasText: navn }).click();
const seksjon = (side, tittel) => side.locator('section.del', { has: side.locator('h2', { hasText: tittel }) });
// Alle utkast i fanen: noekkel -> lagret objekt.
const utkast = (side) => side.evaluate(() => {
  const ut = {};
  for (const k of Object.keys(sessionStorage)) if (k.indexOf('oppskalert-utkast:') === 0) ut[decodeURIComponent(k)] = JSON.parse(sessionStorage.getItem(k));
  return ut;
});
const utkastFor = (alle, liste) => Object.entries(alle).find(([k]) => k.endsWith('|' + liste + '|'))?.[1];
// En roed 8x8-png, laget her saa testen ikke trenger en bildefil.
function png(s = 8) {
  const del = (type, data) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
    return Buffer.concat([l, td, c]);
  };
  const hode = Buffer.alloc(13); hode.writeUInt32BE(s, 0); hode.writeUInt32BE(s, 4); hode[8] = 8; hode[9] = 2;
  const rader = Buffer.concat(Array.from({ length: s }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(s * 3, Buffer.from([200, 30, 30]))])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), del('IHDR', hode), del('IDAT', deflateSync(rader)), del('IEND', Buffer.alloc(0))]);
}
const ROED = png();

async function aapnePanel(forHenting) {
  const n = await aapne();
  if (forHenting) await forHenting(n.side);
  await loggInn(n.side, p.url + '/admin/panel#Show');
  await n.side.waitForSelector('section.del');
  return n;
}

async function endreForste(side, liste, nyttNavn) {
  const s = seksjon(side, liste);
  await s.locator('li.rad').first().getByRole('button', { name: /^Endre/ }).click();
  await s.locator('li.skjema label.felt', { hasText: /Navn/ }).locator('input').fill(nyttNavn);
  await s.getByRole('button', { name: 'Ferdig' }).click();
}

// Lagring svarer med feilen; lesing av innhold gaar som vanlig.
const SVAR = [
  ['frakobling', (r) => r.abort('internetdisconnected'), /Fikk ikke kontakt med serveren/],
  ['400', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Mangler page eller edits' }) }), /Mangler page eller edits/],
  ['401', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Feil PIN. 4 forsøk igjen.' }) }), /Innloggingen gjelder ikke lenger/],
  ['413', (r) => r.fulfill({ status: 413, contentType: 'text/plain', body: 'Request Entity Too Large' }), /for stor til å sendes/],
  ['429', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'For mange forsøk. Prøv igjen om 15 min.' }) }), /For mange forsøk/],
  ['500', (r) => r.fulfill({ status: 500, contentType: 'text/html', body: '<h1>500</h1>' }), /Serveren fikk det ikke til/],
  ['tidsavbrudd', async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }).catch(() => {}); }, /Fikk ikke svar fra serveren i tide/]
];

test('T4: feilsvar gir norsk beskjed, ingen bekreftelse, utkastet står urørt, nytt forsøk dobler ikke', async () => {
  const n = await aapnePanel((side) => side.addInitScript(() => { window.oaPanelTidsavbrudd = 1200; }));
  await endreForste(n.side, 'Show i Norge', 'Endret show fra T4');
  const s = seksjon(n.side, 'Show i Norge');
  await n.side.waitForTimeout(700);
  const foer = utkastFor(await utkast(n.side), 'show');
  assert.ok(foer && foer.felt.poster, 'utkastet ligger i fanen');
  for (const [navn, svar, forventet] of SVAR) {
    await n.side.route('**/api/save', (r) => (r.request().postDataJSON() || {}).les !== undefined ? r.continue() : svar(r));
    await s.getByRole('button', { name: 'Publiser endringer' }).click();
    const feil = s.locator('.melding--feil');
    await feil.waitFor();
    const tekst = await feil.textContent();
    assert.match(tekst, forventet, navn);
    assert.match(tekst, /Endringene ligger fortsatt som utkast i denne fanen/, navn);
    assert.equal(await s.locator('.melding--ok').count(), 0, navn + ': falsk bekreftelse');
    assert.match(await s.textContent(), /Endret show fra T4/, navn);
    assert.ok(await s.getByRole('button', { name: 'Publiser endringer' }).isEnabled(), navn);
    assert.deepEqual(utkastFor(await utkast(n.side), 'show').felt.poster, foer.felt.poster, navn + ': utkastet er endret');
    if (navn === 'tidsavbrudd') {
      await n.side.waitForTimeout(1800); // det sene svaret skal ikke gi bekreftelse
      assert.equal(await s.locator('.melding--ok').count(), 0, 'sent svar etter tidsavbrudd ga bekreftelse');
    }
    await n.side.unrouteAll({ behavior: 'ignoreErrors' });
    await feil.evaluate((e) => { e.textContent = ''; e.className = 'melding'; });
  }
  await s.getByRole('button', { name: 'Publiser endringer' }).click();
  await s.locator('.melding--ok').waitFor();
  const siste = lagringer(n.nett).at(-1).kropp;
  assert.equal(siste.edits.show.length, 2, 'nytt forsøk sender lista slik den er, uten duplikater');
  assert.equal(siste.edits.show[0].navn, 'Endret show fra T4');
  assert.equal(utkastFor(await utkast(n.side), 'show'), undefined, 'utkastet er ryddet etter godkjent lagring');
  await n.lukk();
});

test('Show og Logoer: fanebytte bevarer begge, og bare lista som ble lagret, ryddes', async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Show-endring');
  await fane(n.side, 'Logoer');
  await n.side.waitForSelector('h1:has-text("Logoer")');
  await endreForste(n.side, 'Logoer', 'Logo-endring');
  await fane(n.side, 'Show');
  await n.side.waitForSelector('h1:has-text("Show")');
  assert.match(await seksjon(n.side, 'Show i Norge').textContent(), /Show-endring/);
  // Prikken i menyen viser hvor det ligger ulagrede endringer.
  assert.equal(await n.side.locator('#faner button', { hasText: 'Logoer' }).locator('.fane-utkast').count(), 1);
  await seksjon(n.side, 'Show i Norge').getByRole('button', { name: 'Publiser endringer' }).click();
  await seksjon(n.side, 'Show i Norge').locator('.melding--ok').waitFor();
  await n.side.waitForTimeout(700);
  const alle = await utkast(n.side);
  assert.equal(utkastFor(alle, 'show'), undefined, 'Show er lagret og ryddet');
  assert.equal(utkastFor(alle, 'logoer').felt.poster[0].tittel, 'Logo-endring', 'Logoer står urørt');
  await fane(n.side, 'Logoer');
  assert.match(await seksjon(n.side, 'Logoer').textContent(), /Logo-endring/);

  await n.side.reload();
  await n.side.getByRole('button', { name: 'Fortsett' }).waitFor();
  const valg = await n.side.locator('.utkastvalg').textContent();
  assert.match(valg, /Logoer \(Forsiden\)/);
  assert.doesNotMatch(valg, /Show i Norge/, 'den lagrede lista tilbys ikke igjen');
  await n.side.getByRole('button', { name: 'Fortsett' }).click();
  await n.side.waitForSelector('h1:has-text("Logoer")');
  assert.match(await seksjon(n.side, 'Logoer').textContent(), /Logo-endring/);
  await fane(n.side, 'Show');
  assert.match(await seksjon(n.side, 'Show i Norge').textContent(), /Show-endring/, 'den publiserte endringen leses fra serveren');
  await n.lukk();
});

test('Forkast sletter utkastene og viser innholdet fra serveren', async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Turné', 'Forkastes');
  await n.side.waitForTimeout(700);
  await n.side.reload();
  await n.side.getByRole('button', { name: 'Forkast' }).click();
  await n.side.waitForSelector('section.del');
  assert.doesNotMatch(await seksjon(n.side, 'Turné').textContent(), /Forkastes/);
  assert.equal(utkastFor(await utkast(n.side), 'turne'), undefined);
  await n.lukk();
});

test('Henting varsler før lokale endringer erstattes, ellers ikke', async () => {
  const n = await aapnePanel(async (side) => {
    await side.route('**/admin/panel.json', async (r) => {
      const svar = await r.fetch();
      const j = await svar.json();
      const turne = j.faner[0].lister.find((l) => l.liste === 'turne');
      turne.synk = '/api/test-hent'; turne.synkTekst = 'Hent';
      await r.fulfill({ response: svar, json: j });
    });
    await side.route('**/api/test-hent', (r) => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, poster: [{ navn: 'Hentet', sted: 'Fra testen' }], melding: 'Hentet 1.' }) }));
  });
  const s = seksjon(n.side, 'Turné');
  await s.getByRole('button', { name: 'Hent' }).click();
  await s.locator('.melding--ok').waitFor();
  assert.equal(n.dialoger.length, 0, 'uten lokale endringer spør den ikke');
  await endreForste(n.side, 'Turné', 'Lokal endring');
  await s.getByRole('button', { name: 'Hent' }).click();
  await s.locator('.melding--ok').waitFor();
  assert.equal(n.dialoger.length, 1);
  assert.match(n.dialoger[0].tekst, /ikke er publisert.*erstattet/);
  assert.match(await s.textContent(), /Hentet/);
  await n.side.waitForTimeout(700);
  assert.equal(utkastFor(await utkast(n.side), 'turne'), undefined, 'utkastet er erstattet av det hentede');
  await n.lukk();
});

test('Omtaler og påmeldte lagres aldri i utkast', async () => {
  const n = await aapnePanel(async (side) => {
    await side.route('**/api/tilbakemelding', (r) => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, omtaler: [{ id: 'o1', navn: 'Omtale Testesen', firma: 'Hemmelig AS', tekst: 'HEMMELIG-OMTALE', status: 'ny', opprettet: '2026-12-01T10:00:00Z' }] }) }));
    await side.route('**/api/nyhetsbrev', (r) => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, pameldte: [{ id: 'p1', epost: 'hemmelig@eksempel.no', sprak: 'no', opprettet: '2026-12-01T10:00:00Z' }] }) }));
  });
  await fane(n.side, 'Omtaler');
  await n.side.getByText('HEMMELIG-OMTALE').waitFor();
  await n.side.getByRole('button', { name: 'Publiser' }).click();
  await fane(n.side, 'Nyhetsbrev');
  await n.side.getByText(/hemmelig@eksempel.no/).waitFor();
  await fane(n.side, 'Show');
  await endreForste(n.side, 'Show i Norge', 'Endring ved siden av');
  await n.side.waitForTimeout(700);
  const lagret = await n.side.evaluate(() => Object.keys(sessionStorage).map((k) => k + sessionStorage.getItem(k)).join('\n'));
  assert.match(lagret, /Endring ved siden av/);
  assert.doesNotMatch(lagret, /HEMMELIG|hemmelig@/i);
  await n.lukk();
});

test('Nytt bilde fra før omlasting kan ikke publiseres som brutt referanse', async () => {
  const n = await aapnePanel();
  await fane(n.side, 'Logoer');
  const s = seksjon(n.side, 'Logoer');
  await s.locator('li.rad').first().getByRole('button', { name: /^Endre/ }).click();
  await s.locator('li.skjema input[type="file"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: ROED });
  await s.getByText(/Bildet må velges på nytt hvis du laster siden på nytt/).waitFor();
  await s.getByRole('button', { name: 'Ferdig' }).click();
  assert.match(await s.locator('.utkaststatus').textContent(), /Bildet må velges på nytt/);
  await bilde(n.side, 't4-b-logo-i-minnet-1440');
  await n.side.waitForTimeout(700);
  const lagret = await n.side.evaluate(() => Object.values(sessionStorage).join('\n'));
  assert.doesNotMatch(lagret, /data:image/, 'bildedata skal aldri i fanen');
  n.side.removeAllListeners('dialog');
  n.side.on('dialog', (d) => d.accept().catch(() => {})); // beforeunload spør: bildet finnes bare i minnet
  await n.side.reload();
  await n.side.getByRole('button', { name: 'Fortsett' }).click();
  await n.side.waitForSelector('h1:has-text("Logoer")');
  const antall = lagringer(n.nett).length;
  await s.getByRole('button', { name: 'Publiser endringer' }).click();
  assert.match(await s.locator('.melding--feil').textContent(), /må velges på nytt før du publiserer/);
  assert.equal(lagringer(n.nett).length, antall, 'ingenting ble sendt');
  await n.lukk();
});

test('Rekkefølgen etter Flytt ned bevares gjennom omlasting', async () => {
  const n = await aapnePanel();
  await fane(n.side, 'Logoer');
  const s = seksjon(n.side, 'Logoer');
  const titler = () => s.locator('li.rad img + .rad__tekst p, li.rad .tom + .rad__tekst p').allTextContents();
  const foer = await titler();
  await s.locator('li.rad').first().getByRole('button', { name: 'Flytt ned' }).click();
  await n.side.waitForTimeout(700);
  await n.side.reload();
  await n.side.getByRole('button', { name: 'Fortsett' }).click();
  await n.side.waitForSelector('h1:has-text("Logoer")');
  assert.deepEqual(await titler(), [foer[1], foer[0], ...foer.slice(2)]);
  await n.lukk();
});
