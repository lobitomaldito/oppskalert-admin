// T3 for samlingsredigering (samling.js) paa testprosjekt C: nye innlegg,
// eksisterende kladd og utloept innlogging.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startProsjekt, aapne, lukkAlle, loggInn, lagringer, bilde } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('c-samling'); });
after(async () => { await lukkAlle(); p.stopp(); });

async function aapneSamling(bredde = 1440) {
  const n = await aapne({ bredde, hoyde: bredde === 390 ? 844 : 900 });
  await loggInn(n.side, p.url + '/admin/samling?navn=aktuelt');
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  return n;
}
const tittelFelt = (side) => side.getByLabel('Tittel');
const lagret = () => JSON.parse(readFileSync(join(p.kopi, 'content/samlinger/aktuelt.json'), 'utf8'));
const utkastNokler = (side) => side.evaluate(() => Object.keys(sessionStorage).filter((k) => k.indexOf('oppskalert-utkast:') === 0));
const utkastBoks = (side) => side.locator('.utkast-boks');
const utkastRad = (side, tittel) => side.locator('.utkast-rad', { hasText: tittel });

test('T3 førbilder: lista og et nytt innlegg, 1440 og 390 px', async () => {
  for (const bredde of [1440, 390]) {
    const n = await aapneSamling(bredde);
    await bilde(n.side, `t3-c-liste-${bredde}`);
    await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
    await tittelFelt(n.side).fill('Nytt testinnlegg');
    await bilde(n.side, `t3-c-nytt-${bredde}`);
    await n.lukk();
  }
});

test('T3: skjult kladd vises i lista, og ingenting lagres før Publiser', async () => {
  const n = await aapneSamling();
  assert.match(await n.side.textContent('body'), /Kladd om sommerfest/);
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await tittelFelt(n.side).fill('Nytt testinnlegg');
  await n.side.reload();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.deepEqual(lagringer(n.nett), []);
  await n.lukk();
});

test('T3: nytt innlegg overlever omlasting', async () => {
  const n = await aapneSamling();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await tittelFelt(n.side).fill('Nytt testinnlegg');
  await n.side.reload();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.match(await n.side.textContent('body'), /Nytt testinnlegg/, 'det nye innlegget er borte etter omlasting, uten spor');
  await n.lukk();
});

test('T3: endring i eksisterende kladd overlever omlasting', async () => {
  const n = await aapneSamling();
  await n.side.locator('li, article, div', { hasText: 'Kladd om sommerfest' }).last().getByRole('button', { name: 'Rediger' }).click();
  await tittelFelt(n.side).fill('Kladd om sommerfest, endret');
  await n.side.reload();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.match(await n.side.textContent('body'), /Kladd om sommerfest, endret/);
  await n.lukk();
});

test('T3: utløpt innlogging ved Publiser beholder det som er skrevet', async () => {
  const n = await aapneSamling();
  await n.side.route('**/api/save', (r) => (r.request().postDataJSON() || {}).samling?.handling === 'les' ? r.continue()
    : r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Feil PIN (testsvar).' }) }));
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await tittelFelt(n.side).fill('Innlegg før utløpt innlogging');
  await n.side.getByRole('button', { name: 'Publiser' }).click();
  await n.side.getByLabel('PIN-kode').waitFor();
  await bilde(n.side, 't3-c-etter-401-1440');
  await n.side.unroute('**/api/save');
  await n.side.getByLabel('PIN-kode').fill('1234');
  await n.side.getByRole('button', { name: 'Logg inn' }).click();
  // Arbeidet aapnes igjen der det slapp, med teksten i skjemaet. Ingenting publisert.
  await tittelFelt(n.side).waitFor();
  assert.equal(await tittelFelt(n.side).inputValue(), 'Innlegg før utløpt innlogging', 'teksten er borte etter ny innlogging');
  assert.match(await n.side.textContent('.melding'), /logget inn igjen/);
  assert.ok(!lagret().some((i) => i.tittel === 'Innlegg før utløpt innlogging'));
  await n.lukk();
});

test('T3: Logg ut med åpent skjema varsler først', async () => {
  const n = await aapneSamling();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await tittelFelt(n.side).fill('Nytt testinnlegg');
  await n.side.click('#loggut');
  assert.ok(n.dialoger.length > 0, 'Logg ut kastet skjemaet uten å spørre');
  // Testoppsettet svarer ja: bekreftet utlogging fjerner de lokale utkastene.
  await n.side.getByLabel('PIN-kode').waitFor();
  assert.deepEqual(await utkastNokler(n.side), []);
  await n.lukk();
});

test('T3: to nye innlegg holdes fra hverandre, og Fortsett viser tidspunkt og riktig innlegg', async () => {
  const n = await aapneSamling();
  for (const t of ['Første nye innlegg', 'Andre nye innlegg']) {
    await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
    await tittelFelt(n.side).fill(t);
    await n.side.getByLabel('Kort beskrivelse').fill('Ingress til ' + t);
    await n.side.getByRole('button', { name: 'Tilbake til listen' }).click();
  }
  await n.side.reload();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.equal((await utkastNokler(n.side)).length, 2, 'to nye innlegg deler utkast');
  assert.equal(await utkastBoks(n.side).locator('.utkast-rad').count(), 2);
  assert.match(await utkastRad(n.side, 'Første nye innlegg').textContent(), /Nytt innlegg, sist endret kl\. \d\d:\d\d/);
  await bilde(n.side, 't3-c-to-utkast-1440');
  await utkastRad(n.side, 'Andre nye innlegg').getByRole('button', { name: 'Fortsett' }).click();
  assert.equal(await tittelFelt(n.side).inputValue(), 'Andre nye innlegg');
  assert.equal(await n.side.getByLabel('Kort beskrivelse').inputValue(), 'Ingress til Andre nye innlegg');
  // Publiser det ene: bare det forsvinner fra fanen, det andre staar urørt.
  await n.side.getByRole('button', { name: 'Publiser' }).click();
  await n.side.getByRole('heading', { name: /Publisert/ }).waitFor();
  const lagra = lagret().filter((i) => /nye innlegg/.test(i.tittel));
  assert.deepEqual(lagra.map((i) => [i.slug, i.ingress]), [['andre-nye-innlegg', 'Ingress til Andre nye innlegg']]);
  await n.side.getByRole('button', { name: 'Tilbake til listen' }).click();
  assert.equal(await utkastBoks(n.side).locator('.utkast-rad').count(), 1);
  assert.match(await utkastBoks(n.side).textContent(), /Første nye innlegg/);
  // Forkast fjerner det andre (testoppsettet svarer ja paa spoersmaalet).
  await utkastRad(n.side, 'Første nye innlegg').getByRole('button', { name: 'Forkast' }).click();
  assert.deepEqual(await utkastNokler(n.side), []);
  assert.equal(await utkastBoks(n.side).count(), 0);
  await n.lukk();
});

test('T3: gjenoppretting gjør aldri et skjult innlegg offentlig', async () => {
  const n = await aapneSamling();
  const rad = () => n.side.locator('li.rad', { hasText: 'Kladd om sommerfest' });
  await rad().getByRole('button', { name: 'Rediger' }).click();
  const skjul = n.side.getByLabel('Skjul fra nettsiden foreløpig');
  assert.equal(await skjul.isChecked(), true);
  await tittelFelt(n.side).fill('Sommerfest, fortsatt kladd');
  await skjul.uncheck();
  await n.side.reload();
  await utkastRad(n.side, 'Sommerfest, fortsatt kladd').waitFor();
  assert.match(await utkastRad(n.side, 'Sommerfest, fortsatt kladd').textContent(), /skjult innlegg/);
  await utkastRad(n.side, 'Sommerfest, fortsatt kladd').getByRole('button', { name: 'Fortsett' }).click();
  assert.equal(await tittelFelt(n.side).inputValue(), 'Sommerfest, fortsatt kladd');
  assert.equal(await skjul.isChecked(), true, 'utkastet gjorde den skjulte kladden offentlig');
  assert.match(await n.side.textContent('.melding'), /fortsatt skjult/);
  await n.side.getByRole('button', { name: 'Publiser' }).click();
  await n.side.getByRole('heading', { name: /skjult fra nettsiden/ }).waitFor();
  const kladd = lagret().find((i) => i.slug === 'kladd-om-sommerfest');
  assert.equal(kladd.tittel, 'Sommerfest, fortsatt kladd');
  assert.equal(kladd._kladd, true);
  assert.deepEqual(await utkastNokler(n.side), [], 'godkjent lagring ryddet ikke utkastet');
  await n.lukk();
});

test('T3: rik tekst renses når et utkast tas opp igjen', async () => {
  const n = await aapneSamling();
  const nokkel = await n.side.evaluate(() => {
    const u = window.oppskalertUtkast.lag({ side: 'samling', modul: 'samling', liste: 'aktuelt', element: 'ny:testrens', skjema: 1 });
    u.endreMange({ tittel: 'Utkast med <b>farlig</b> tekst', brodtekst: '<p onclick="alert(1)">Hei<script>alert(2)</script><img src=x onerror=alert(3)></p>' });
    u.lagreNaa();
    return u.nokkel;
  });
  assert.ok(nokkel);
  await n.side.reload();
  await utkastRad(n.side, 'farlig').getByRole('button', { name: 'Fortsett' }).click();
  const html = await n.side.innerHTML('.rik__flate');
  assert.equal(html, '<p>Hei</p>');
  assert.equal(await tittelFelt(n.side).inputValue(), 'Utkast med farlig tekst');
  assert.equal(await n.side.locator('main img[src="x"]').count(), 0);
  await n.lukk();
});
