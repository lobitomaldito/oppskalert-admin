// T5 i ekte nettleser (oppdrag 07): to faner aapner samme grunnlag, A
// publiserer foerst, B etterpaa. B faar konfliktdialogen, ingenting fra B er
// skrevet foer B har valgt, og valget publiseres. Gjelder alle tre flatene.
// Skjermbildene herfra er demoen for milepael B.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startProsjekt, aapne, lukkAlle, loggInn, bilde } from './_felles.mjs';

const prosjekter = [];
after(async () => { await lukkAlle(); prosjekter.forEach((p) => p.stopp()); });
async function prosjekt(navn) { const p = await startProsjekt(navn); prosjekter.push(p); return p; }
const json = (p, sti) => JSON.parse(readFileSync(join(p.kopi, sti), 'utf8'));

async function direkte(p) {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.click('[data-act="toggle"]');
  return n;
}
async function skrivTittel(side, tekst) {
  await side.click('h1[data-edit="tittel"]');
  await side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await side.keyboard.type(tekst);
}

test('direkteredigering: B får velge, «Min versjon» publiseres over A', async () => {
  const p = await prosjekt('a-enkel');
  const a = await direkte(p);
  const b = await direkte(p);
  await skrivTittel(a.side, 'Tittel fra fane A');
  await skrivTittel(b.side, 'Tittel fra fane B');
  await a.side.click('[data-act="publish"]');
  await a.side.getByText('Publisert', { exact: true }).waitFor();
  assert.equal(json(p, 'content/index.json').tittel, 'Tittel fra fane A');

  await b.side.click('[data-act="publish"]');
  await b.side.locator('.okf').waitFor();
  assert.equal(json(p, 'content/index.json').tittel, 'Tittel fra fane A', 'ingenting fra B før valget');
  await bilde(b.side, '07-direkte-konflikt-1440');
  const dialog = await b.side.locator('.okf').textContent();
  assert.match(dialog, /Tittel fra fane A/);
  assert.match(dialog, /Tittel fra fane B/);
  await b.side.getByRole('button', { name: 'Publiser valget' }).click();
  await b.side.getByText('Publisert', { exact: true }).waitFor();
  assert.equal(json(p, 'content/index.json').tittel, 'Tittel fra fane B');
});

test('direkteredigering: «Publisert nå» beholder A, og siden viser den', async () => {
  const p = await prosjekt('a-enkel');
  const a = await direkte(p);
  const b = await direkte(p);
  await skrivTittel(a.side, 'Bare A skal stå');
  await skrivTittel(b.side, 'B gir seg');
  await a.side.click('[data-act="publish"]');
  await a.side.getByText('Publisert', { exact: true }).waitFor();
  await b.side.click('[data-act="publish"]');
  await b.side.locator('.okf').waitFor();
  await b.side.getByLabel(/Publisert nå/).check();
  await Promise.all([b.side.waitForEvent('load'), b.side.getByRole('button', { name: 'Publiser valget' }).click()]);
  await b.side.waitForSelector('h1[data-edit="tittel"]');
  assert.equal((await b.side.textContent('h1[data-edit="tittel"]')).trim(), 'Bare A skal stå');
  assert.equal(json(p, 'content/index.json').tittel, 'Bare A skal stå');
});

test('kontrollpanelet: samme show endret i to faner, B beholder den publiserte', async () => {
  const p = await prosjekt('b-modulrik');
  const apne = async () => {
    const n = await aapne();
    await loggInn(n.side, p.url + '/admin/panel#Show');
    await n.side.waitForSelector('section.del');
    return n;
  };
  const endre = async (side, navn) => {
    const s = side.locator('section.del', { has: side.locator('h2', { hasText: 'Show i Norge' }) });
    await s.locator('li.rad').first().getByRole('button', { name: /Endre/ }).click();
    await s.locator('li.skjema label.felt', { hasText: /Navn/ }).locator('input').fill(navn);
    await s.getByRole('button', { name: 'Ferdig' }).click();
    await s.getByRole('button', { name: 'Publiser endringer' }).click();
    return s;
  };
  const a = await apne();
  const b = await apne();
  const sa = await endre(a.side, 'Show fra A');
  await sa.getByText(/Sendt til publisering|Publisert/).first().waitFor();
  assert.equal(json(p, 'content/index.json').show[0].navn, 'Show fra A');
  await endre(b.side, 'Show fra B');
  await b.side.locator('.okf').waitFor();
  await bilde(b.side, '07-panel-konflikt-1440');
  await b.side.getByLabel(/Publisert nå/).check();
  await b.side.getByRole('button', { name: 'Publiser valget' }).click();
  await b.side.getByText(/Ingenting nytt å publisere/).waitFor();
  assert.equal(json(p, 'content/index.json').show[0].navn, 'Show fra A');
  assert.match(await b.side.locator('section.del', { has: b.side.locator('h2', { hasText: 'Show i Norge' }) }).textContent(), /Show fra A/);
});

test('samling: samme innlegg redigert i to faner, B velger sin versjon', async () => {
  const p = await prosjekt('c-samling');
  const apne = async () => {
    const n = await aapne();
    await loggInn(n.side, p.url + '/admin/samling?navn=aktuelt');
    await n.side.getByRole('button', { name: /Skriv nytt innlegg/ }).waitFor();
    return n;
  };
  const rediger = async (side, tittel) => {
    await side.locator('li, article, div', { hasText: 'Testdugnad i mars' }).last().getByRole('button', { name: 'Rediger' }).click();
    await side.getByLabel('Tittel').fill(tittel);
    await side.getByRole('button', { name: 'Publiser' }).click();
  };
  const a = await apne();
  const b = await apne();
  await rediger(a.side, 'Dugnad endret av A');
  await a.side.getByRole('heading', { name: /Sendt til publisering|Publisert/ }).waitFor();
  await rediger(b.side, 'Dugnad endret av B');
  await b.side.locator('.okf').waitFor();
  const finn = () => json(p, 'content/samlinger/aktuelt.json').find((x) => x.slug === 'testdugnad-i-mars');
  assert.equal(finn().tittel, 'Dugnad endret av A');
  await bilde(b.side, '07-samling-konflikt-1440');
  await b.side.getByRole('button', { name: 'Publiser valget' }).click();
  await b.side.getByRole('heading', { name: /Publisert/ }).waitFor();
  assert.equal(finn().tittel, 'Dugnad endret av B');
  assert.equal(json(p, 'content/samlinger/aktuelt.json').length, 3, 'ingen duplikat');
});

test('ny redigering mens første publisering går: den står som utkast, og neste publisering gir ingen falsk konflikt', async () => {
  const p = await prosjekt('b-modulrik');
  const n = await aapne();
  await loggInn(n.side, p.url + '/admin/panel#Show');
  await n.side.waitForSelector('section.del');
  let slipp;
  const holdt = new Promise((ok) => { slipp = ok; });
  let forste = true;
  await n.side.route('**/api/save', async (r) => {
    const kropp = JSON.parse(r.request().postData() || '{}');
    if (forste && kropp.page) { forste = false; await holdt; }
    return r.continue();
  });
  const seksjon = (t) => n.side.locator('section.del', { has: n.side.locator('h2', { hasText: t }) });
  const norge = seksjon('Show i Norge');
  await norge.locator('li.rad').first().getByRole('button', { name: /Endre/ }).click();
  await norge.locator('li.skjema label.felt', { hasText: /Navn/ }).locator('input').fill('Først sendt');
  await norge.getByRole('button', { name: 'Ferdig' }).click();
  await norge.getByRole('button', { name: 'Publiser endringer' }).click();
  // Publiseringen henger. Kunden endrer Turné imens.
  const turne = seksjon('Turné');
  await turne.locator('li.rad').first().getByRole('button', { name: /Endre/ }).click();
  await turne.locator('li.skjema label.felt').first().locator('input').fill('Endret mens det ble sendt');
  await turne.getByRole('button', { name: 'Ferdig' }).click();
  slipp();
  await norge.getByText(/Sendt til publisering|Publisert/).first().waitFor();
  assert.match(await turne.textContent(), /Endret mens det ble sendt/, 'Turné-endringen står');
  await turne.getByRole('button', { name: 'Publiser endringer' }).click();
  await turne.getByText(/Sendt til publisering|Publisert/).first().waitFor();
  assert.equal(await n.side.locator('.okf').count(), 0, 'ingen konfliktdialog mot egen publisering');
  const lagret = json(p, 'content/index.json');
  assert.equal(lagret.show[0].navn, 'Først sendt');
  assert.match(JSON.stringify(lagret.turne), /Endret mens det ble sendt/);
});
