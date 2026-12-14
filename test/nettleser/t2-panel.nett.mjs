// T2 for kontrollpanelet (panel.js) paa testprosjekt B: Show, Logoer, to
// lister i samme fane og en engelsk liste. Gjenskaper tapet hos Cécile:
// endring etter Ferdig forsvinner ved fanebytte.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { malKnapper, startProsjekt, aapne, lukkAlle, loggInn, lagringer, bilde } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('b-modulrik'); });
after(async () => { await lukkAlle(); p.stopp(); });

const fane = (side, navn) => side.locator('#faner button', { hasText: navn }).click();
const seksjon = (side, tittel) => side.locator('section.del', { has: side.locator('h2', { hasText: tittel }) });

async function aapnePanel(bredde = 1440) {
  const n = await aapne({ bredde, hoyde: bredde === 390 ? 844 : 900 });
  await loggInn(n.side, p.url + '/admin/panel#Show');
  await n.side.waitForSelector('section.del');
  return n;
}

// Endre-knappen paa foerste rad i en liste, og navnefeltet i skjemaet.
async function endreForste(side, liste, nyttNavn, ferdig = true) {
  const s = seksjon(side, liste);
  await s.locator('li.rad').first().getByRole('button', { name: /Endre/ }).click();
  const felt = s.locator('li.skjema label.felt', { hasText: /Navn/ }).locator('input');
  await felt.fill(nyttNavn);
  if (ferdig) await s.getByRole('button', { name: 'Ferdig' }).click();
}

test('T2 førbilder: panelet i fanen Show, 1440 og 390 px', async (t) => {
  for (const bredde of [1440, 390]) {
    const n = await aapnePanel(bredde);
    await bilde(n.side, `t2-b-panel-show-${bredde}`);
    t.diagnostic(`${bredde} px: ${JSON.stringify(await malKnapper(n.side, 'body'))}`);
    await endreForste(n.side, 'Show i Norge', 'Endret show fra testen', false);
    await bilde(n.side, `t2-b-panel-skjema-${bredde}`);
    await n.lukk();
  }
});

test('T2: Ferdig sender ingenting, og endringen står i lista', async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Endret show fra testen');
  const s = seksjon(n.side, 'Show i Norge');
  assert.match(await s.textContent(), /Endret show fra testen/);
  assert.ok(await s.getByRole('button', { name: 'Lagre endringene' }).isVisible());
  assert.deepEqual(lagringer(n.nett), [], 'Ferdig skal ikke publisere');
  await bilde(n.side, 't2-b-etter-ferdig-1440');
  await n.lukk();
});

test('T2: endring etter Ferdig overlever bytte til Logoer og tilbake', { todo: 'kjent feil i v1.13.0 (Cécile), rettes i 03 og 05' }, async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Endret show fra testen');
  await fane(n.side, 'Logoer');
  await n.side.waitForSelector('h1:has-text("Logoer")');
  await fane(n.side, 'Show');
  await n.side.waitForSelector('h1:has-text("Show")');
  await bilde(n.side, 't2-b-etter-fanebytte-1440');
  const tekst = await seksjon(n.side, 'Show i Norge').textContent();
  assert.match(tekst, /Endret show fra testen/, 'endringen er borte etter fanebytte, uten varsel');
  await n.lukk();
});

test('T2: åpent skjema før Ferdig overlever fanebytte', { todo: 'kjent feil i v1.13.0, rettes i 03 og 05' }, async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Halvferdig endring', false);
  await fane(n.side, 'Logoer');
  await fane(n.side, 'Show');
  await n.side.waitForSelector('h1:has-text("Show")');
  const felt = seksjon(n.side, 'Show i Norge').locator('li.skjema input[type="text"]').first();
  assert.ok(await felt.count(), 'skjemaet er lukket og teksten borte');
  assert.equal(await felt.inputValue(), 'Halvferdig endring');
  await n.lukk();
});

test('T2: endring etter Ferdig overlever omlasting', { todo: 'kjent feil i v1.13.0, rettes i 03 og 05' }, async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Endret show fra testen');
  await n.side.reload();
  await n.side.waitForSelector('section.del');
  assert.match(await seksjon(n.side, 'Show i Norge').textContent(), /Endret show fra testen/);
  await n.lukk();
});

test('T2: to lister og to språk i samme fane, lagring av én bevarer resten', { todo: 'kjent feil i v1.13.0, rettes i 05' }, async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Norsk endring');
  await endreForste(n.side, 'Turné', 'Turné-endring');
  await endreForste(n.side, 'Shows in English', 'English change');
  const norge = seksjon(n.side, 'Show i Norge');
  await norge.getByRole('button', { name: 'Lagre endringene' }).click();
  await norge.locator('.melding--ok').waitFor();
  const lagret = lagringer(n.nett);
  assert.equal(lagret.length, 1);
  assert.equal(lagret[0].kropp.page, 'index');
  assert.deepEqual(Object.keys(lagret[0].kropp.edits), ['show'], 'bare lista som ble lagret, sendes');
  // Uten fanebytte staar de to andre endringene fortsatt. Ved fanebytte
  // forsvinner de, og det er det todo-merket gjelder.
  assert.match(await seksjon(n.side, 'Turné').textContent(), /Turné-endring/);
  await fane(n.side, 'Logoer');
  await fane(n.side, 'Show');
  await n.side.waitForSelector('h1:has-text("Show")');
  assert.match(await seksjon(n.side, 'Turné').textContent(), /Turné-endring/, 'Turné-endringen er borte etter fanebytte');
  assert.match(await seksjon(n.side, 'Shows in English').textContent(), /English change/, 'den engelske endringen er borte etter fanebytte');
  await n.lukk();
});

test('T4: Logg ut i panelet med ulagret liste varsler først', { todo: 'kjent feil i v1.13.0, rettes i 03 og 05' }, async () => {
  const n = await aapnePanel();
  await endreForste(n.side, 'Show i Norge', 'Endret show fra testen');
  await n.side.click('#loggut');
  assert.ok(n.dialoger.length > 0, 'Logg ut kastet den ulagrede lista uten å spørre');
  await n.lukk();
});

test('T4: lagring som feiler med 500 beholder lista og gir norsk beskjed', async () => {
  const n = await aapnePanel();
  await n.side.route('**/api/save', (r) => (r.request().postDataJSON() || {}).les !== undefined ? r.continue()
    : r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Intern feil i testen.' }) }));
  await endreForste(n.side, 'Show i Norge', 'Endret show fra testen');
  const s = seksjon(n.side, 'Show i Norge');
  await s.getByRole('button', { name: 'Lagre endringene' }).click();
  await s.locator('.melding--feil').waitFor();
  assert.match(await s.textContent(), /Intern feil i testen/);
  assert.match(await s.textContent(), /Endret show fra testen/);
  await n.lukk();
});
