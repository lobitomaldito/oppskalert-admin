// T8 (oppdrag 10): vis en tidligere versjon, velg gjenoppretting, avbryt,
// gjenta og bekreft mot dev-serveren. Ingenting endres før bekreftelsen, og
// ingenting publiseres før Publiser endringer. Manglende bilde, felt fra en
// eldre mal og utgåtte felt prøves. Andre sider og felt utenfor er urørt.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startProsjekt, aapne, lukkAlle, loggInn, bilde, trykk, lagringer, malKnapper, PIN } from './_felles.mjs';

const prosjekter = [];
after(async () => { await lukkAlle(); prosjekter.forEach((p) => p.stopp()); });
async function prosjekt(navn) { const p = await startProsjekt(navn); prosjekter.push(p); return p; }
const json = (p, sti) => JSON.parse(readFileSync(join(p.kopi, sti), 'utf8'));
const tekst = (p, sti) => readFileSync(join(p.kopi, sti), 'utf8');
async function post(p, sti, kropp) {
  const r = await fetch(p.url + sti, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN, ...kropp }) });
  return { kode: r.status, kropp: await r.json() };
}
const utkast = (side) => side.evaluate(() => Object.keys(sessionStorage).filter((k) => k.indexOf('oppskalert-utkast:') === 0).map((k) => JSON.parse(sessionStorage.getItem(k)).felt));
async function typer(side) {
  return side.$$eval('.ohk__rad', (r) => Object.fromEntries(r.map((x) => [x.querySelector('h3').textContent, x.getAttribute('data-type')])));
}

// A: tre versjoner. Den midterste har et bilde som er borte og et felt fra en
// eldre mal. Dagens har et felt ingen mal bruker og et nytt telefonnummer.
async function forbered() {
  const p = await prosjekt('a-enkel');
  assert.equal((await post(p, '/api/save', { page: 'index', edits: {
    tittel: 'Gammel tittel', hero_bilde: '/assets/uploads/borte.jpg', gammelt_felt: 'Fra gammel mal'
  } })).kode, 200);
  assert.equal((await post(p, '/api/save', { page: 'index', edits: {
    tittel: 'Dagens tittel', hero_bilde: '/assets/bilde-2.svg', gammelt_felt: 'Endret senere', utgaatt_felt: 'Skal bort', telefon: '111 11 111'
  } })).kode, 200);
  return p;
}
async function aapneVersjon(side, nr) {
  await trykk(side, 'historikk');
  await side.locator('.ohk__versjon').nth(nr).click();
  await side.locator('.ohk__rad').first().waitFor();
}

test('T8 A: vis, gjenopprett, avbryt, gjenta, bekreft, publiser', async () => {
  const p = await forbered();
  const foer = tekst(p, 'content/index.json');
  const versjonerFoer = (await post(p, '/api/historikk', { side: 'index' })).kropp.versjoner;
  assert.equal(versjonerFoer.length, 3);

  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'historikk');
  await n.side.locator('.ohk__versjon').nth(2).waitFor();
  assert.equal(await n.side.locator('.ohk__versjon').count(), 3);
  assert.match(await n.side.locator('.ohk__versjon').first().textContent(), /Ute nå/);
  await bilde(n.side, '10-historikk-liste-1440');

  await n.side.locator('.ohk__versjon').nth(1).click();
  await n.side.locator('.ohk__rad').first().waitFor();
  assert.deepEqual(await typer(n.side), {
    'Felt: tittel': 'endret',
    'Bilde: hero_bilde': 'bilde-mangler',
    'Felt: gammelt_felt': 'ikke-i-mal',
    'Felt: utgaatt_felt': 'fjernes',
    'Felt: telefon': 'endret'
  });
  const boks = await n.side.locator('.ohk').textContent();
  assert.match(boks, /Bildet fra den gang finnes ikke lenger/);
  assert.match(boks, /Finnes ikke i dagens mal/);
  await bilde(n.side, '10-sammenligning-1440');

  // Velg, avbryt: ingenting endret på siden, i fanen eller i Git.
  await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).click();
  await n.side.getByRole('button', { name: 'Hent inn som utkast' }).waitFor();
  await bilde(n.side, '10-bekreft-1440');
  await n.side.getByRole('button', { name: 'Avbryt' }).click();
  await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).waitFor();
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), 'Dagens tittel');
  assert.deepEqual(await utkast(n.side), []);

  // Gjenta og bekreft: utkast i fanen, fortsatt ingen publisering.
  await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).click();
  await n.side.getByRole('button', { name: 'Hent inn som utkast' }).click();
  await n.side.locator('.ohk').waitFor({ state: 'detached' });
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), 'Gammel tittel');
  assert.match(await n.side.getAttribute('img[data-edit-image="hero_bilde"]', 'src'), /bilde-2\.svg$/, 'dagens bilde står');
  // Telefon fantes ikke i fila den gang: siden viste malens nummer, og det hentes tilbake.
  assert.equal(await n.side.textContent('[data-edit="telefon"]'), '000 00 000', 'malens tekst fra den gang');
  await n.side.waitForFunction(() => document.querySelector('.adm__utkast').textContent === 'Utkast lagret i denne fanen');
  const [lagret] = await utkast(n.side);
  assert.equal(lagret.tittel, 'Gammel tittel');
  assert.deepEqual(lagret['@fjern'], ['utgaatt_felt']);
  assert.equal(lagringer(n.nett).length, 0, 'ingen publisering før Publiser');
  assert.equal(tekst(p, 'content/index.json'), foer, 'ingen endring i fila');
  await bilde(n.side, '10-utkast-1440');

  // Utkastet overlever omlasting som andre utkast.
  await n.side.reload();
  await n.side.getByRole('button', { name: 'Fortsett' }).click();
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), 'Gammel tittel');

  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  const sendt = lagringer(n.nett);
  assert.equal(sendt.length, 1);
  assert.deepEqual(sendt[0].kropp.edits, { tittel: 'Gammel tittel', telefon: '000 00 000' });
  assert.deepEqual(sendt[0].kropp.fjern, ['utgaatt_felt']);
  assert.ok(sendt[0].kropp.revisjoner['content/index.json'], 'revisjonskontroll som ellers');
  assert.deepEqual(json(p, 'content/index.json'), {
    tittel: 'Gammel tittel', hero_bilde: '/assets/bilde-2.svg', gammelt_felt: 'Endret senere', telefon: '000 00 000'
  });

  // Ny versjon på toppen, de gamle står som før.
  const versjonerEtter = (await post(p, '/api/historikk', { side: 'index' })).kropp.versjoner;
  assert.equal(versjonerEtter.length, 4);
  assert.deepEqual(versjonerEtter.slice(1), versjonerFoer);
  assert.deepEqual((await post(p, '/api/historikk', { side: 'index', versjon: versjonerFoer[0].versjon })).kropp.innhold.utgaatt_felt, 'Skal bort');
});

test('T8 A: Angre etter innhenting tar bort utkastet, også det som skulle fjernes', async () => {
  const p = await forbered();
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await aapneVersjon(n.side, 1);
  await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).click();
  await n.side.getByRole('button', { name: 'Hent inn som utkast' }).click();
  await n.side.waitForFunction(() => document.querySelector('.adm__utkast').textContent === 'Utkast lagret i denne fanen');
  await trykk(n.side, 'undo');
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), 'Dagens tittel');
  await n.side.waitForFunction(() => !Object.keys(sessionStorage).some((k) => k.indexOf('oppskalert-utkast:') === 0));
  assert.equal(await n.side.locator('[data-act="publish"]').isVisible(), true, 'fortsatt i redigering');
  assert.equal(lagringer(n.nett).length, 0);
});

test('T8 A: ulagrede endringer stopper gjenoppretting, og Escape lukker', async () => {
  const p = await forbered();
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  await n.side.click('[data-edit="ingress"]');
  await n.side.keyboard.type(' Ulagret.');
  await aapneVersjon(n.side, 1);
  assert.equal(await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).isDisabled(), true);
  assert.match(await n.side.locator('.ohk').textContent(), /Publiser eller forkast dem/);
  await n.side.keyboard.press('Escape');
  await n.side.locator('.ohk').waitFor({ state: 'detached' });
  assert.match(await n.side.textContent('[data-edit="ingress"]'), /Ulagret\.$/);
  assert.equal(await n.side.evaluate(() => document.activeElement.getAttribute('data-act')), 'mer', 'fokus tilbake til Mer');
});

test('T8 A: 390 px, 44 px knapper og ingen sidelengs rulling', async () => {
  const p = await forbered();
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'historikk');
  await n.side.locator('.ohk__versjon').first().waitFor();
  let m = await malKnapper(n.side, '.ohk');
  assert.ok(m.minsteHoyde >= 44, `liste: ${m.minsteHoyde}`);
  assert.equal(m.scrollWidth, 390);
  await n.side.locator('.ohk__versjon').nth(1).click();
  await n.side.locator('.ohk__rad').first().waitFor();
  m = await malKnapper(n.side, '.ohk');
  assert.ok(m.minsteHoyde >= 44, `sammenligning: ${m.minsteHoyde}`);
  assert.equal(m.scrollWidth, 390);
  await bilde(n.side, '10-sammenligning-390');
});

test('T8 B: panel-lister og andre sider røres ikke', async () => {
  const p = await prosjekt('b-modulrik');
  const show = (navn) => [{ navn, dato: '2026-03-01', sted: 'Testby' }];
  await post(p, '/api/save', { page: 'index', edits: { tittel: 'Gammel B-tittel', show: show('Gammelt show') } });
  await post(p, '/api/save', { page: 'en', edits: { tittel: 'English old' } });
  await post(p, '/api/save', { page: 'index', edits: { tittel: 'Ny B-tittel', show: show('Nytt show') } });
  await post(p, '/api/save', { page: 'en', edits: { tittel: 'English new' } });
  const en = tekst(p, 'content/en.json');

  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await aapneVersjon(n.side, 1);
  assert.deepEqual(await typer(n.side), { 'Felt: tittel': 'endret', 'Liste: show': 'utenfor' });
  await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).click();
  await n.side.getByRole('button', { name: 'Hent inn som utkast' }).click();
  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  const idx = json(p, 'content/index.json');
  assert.equal(idx.tittel, 'Gammel B-tittel');
  assert.equal(idx.show[0].navn, 'Nytt show', 'panelets liste står');
  assert.equal(tekst(p, 'content/en.json'), en, 'den engelske siden er urørt');
  assert.deepEqual(lagringer(n.nett)[0].kropp.edits, { tittel: 'Gammel B-tittel' });
});
