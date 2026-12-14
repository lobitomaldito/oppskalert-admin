// T3 for samlingsredigering (samling.js) paa testprosjekt C: nye innlegg,
// eksisterende kladd og utloept innlogging.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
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

test('T3: nytt innlegg overlever omlasting', { todo: 'kjent feil i v1.13.0, rettes i 03 og 06' }, async () => {
  const n = await aapneSamling();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await tittelFelt(n.side).fill('Nytt testinnlegg');
  await n.side.reload();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.match(await n.side.textContent('body'), /Nytt testinnlegg/, 'det nye innlegget er borte etter omlasting, uten spor');
  await n.lukk();
});

test('T3: endring i eksisterende kladd overlever omlasting', { todo: 'kjent feil i v1.13.0, rettes i 03 og 06' }, async () => {
  const n = await aapneSamling();
  await n.side.locator('li, article, div', { hasText: 'Kladd om sommerfest' }).last().getByRole('button', { name: 'Rediger' }).click();
  await tittelFelt(n.side).fill('Kladd om sommerfest, endret');
  await n.side.reload();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.match(await n.side.textContent('body'), /Kladd om sommerfest, endret/);
  await n.lukk();
});

test('T3: utløpt innlogging ved Publiser beholder det som er skrevet', { todo: 'kjent feil i v1.13.0: «Det du skrev, er ikke lagret». Rettes i 03 og 06' }, async () => {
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
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
  assert.match(await n.side.textContent('body'), /Innlegg før utløpt innlogging/, 'teksten er borte etter ny innlogging');
  await n.lukk();
});

test('T3: Logg ut med åpent skjema varsler først', { todo: 'kjent feil i v1.13.0, rettes i 03 og 06' }, async () => {
  const n = await aapneSamling();
  await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).click();
  await tittelFelt(n.side).fill('Nytt testinnlegg');
  await n.side.click('#loggut');
  assert.ok(n.dialoger.length > 0, 'Logg ut kastet skjemaet uten å spørre');
  await n.lukk();
});
