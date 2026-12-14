// Oppdrag 09 og T7: forhaandsvisning og foerstegangsveiledning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startProsjekt, aapne, lukkAlle, loggInn, trykk, bilde, PIN } from './_felles.mjs';

let a;
before(async () => { a = await startProsjekt('a-enkel'); });
after(async () => { await lukkAlle(); a.stopp(); });

const ORIGINAL = 'Ferskt brød hver morgen';
const tittel = (side) => side.textContent('h1[data-edit="tittel"]');
const ramme = (side) => side.frames().find((f) => f.url() === 'about:srcdoc');

async function redigerTittel(side, tekst) {
  await trykk(side, 'toggle');
  await side.click('h1[data-edit="tittel"]');
  await side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await side.keyboard.type(tekst);
}

test('T7: forhåndsvisning viser endret tekst og liste uten adminmarkeringer, på mobil og PC', async () => {
  const n = await aapne();
  await loggInn(n.side, a.url + '/');
  await n.side.waitForSelector('.adm');
  await redigerTittel(n.side, 'Nytt brød i forhåndsvisning');
  await n.side.click('[data-editable-list="tjenester"] [data-list-field="navn"]');
  await n.side.keyboard.press('End');
  await n.side.keyboard.type(' endret');
  const lagringerFoer = n.nett.filter((x) => x.metode === 'POST' && x.sti === '/api/save').length;

  await n.side.click('[data-act="forhandsvis"]');
  await n.side.waitForSelector('.adm-forh iframe');
  await n.side.waitForFunction(() => document.querySelector('.adm-forh iframe').srcdoc.length > 0);
  const f = ramme(n.side);
  await f.waitForSelector('h1');
  assert.equal(await f.textContent('h1'), 'Nytt brød i forhåndsvisning');
  assert.match(await f.textContent('[data-editable-list="tjenester"]'), /endret/);
  assert.equal(await f.$$eval('[contenteditable], .adm, .adm-list__ctrl, [class*="adm-"]', (x) => x.length), 0);
  assert.equal(await f.$$eval('script[src*="/admin/"]', (x) => x.length), 0);
  await bilde(n.side, '09-forhandsvis-pc-1440');

  await n.side.click('[data-forh="mobil"]');
  const bredde = await n.side.$eval('.adm-forh iframe', (x) => x.getBoundingClientRect().width);
  assert.equal(Math.round(bredde), 390);
  await bilde(n.side, '09-forhandsvis-mobil-1440');

  // Ingenting kan sendes fra kopien: POST avvises og naar aldri serveren.
  const svar = await f.evaluate(() => fetch('/api/save', { method: 'POST', body: '{}' }).then(() => 'sendt', () => 'stoppet'));
  assert.equal(svar, 'stoppet');
  assert.equal(n.nett.filter((x) => x.metode === 'POST' && x.sti === '/api/save').length, lagringerFoer);

  // Tilbake: siden er urørt, redigering paa og Angre virker.
  await n.side.click('[data-forh="lukk"]');
  assert.equal(await n.side.isHidden('.adm-forh'), true);
  assert.equal(await tittel(n.side), 'Nytt brød i forhåndsvisning');
  assert.equal(await n.side.getAttribute('h1[data-edit="tittel"]', 'contenteditable'), 'true');
  assert.equal(await n.side.evaluate(() => document.activeElement.getAttribute('data-act')), 'forhandsvis');
  await n.side.click('[data-act="undo"]');
  await n.side.click('[data-act="undo"]');
  assert.equal(await tittel(n.side), ORIGINAL);
  await n.lukk();
});

test('T7: Escape lukker forhåndsvisningen, og på mobil vises den i full bredde uten PC-valg', async () => {
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await loggInn(n.side, a.url + '/');
  await n.side.waitForSelector('.adm');
  await redigerTittel(n.side, 'Mobiltittel');
  await n.side.click('[data-act="forhandsvis"]');
  await n.side.waitForSelector('.adm-forh iframe');
  assert.equal(await n.side.$('[data-forh="pc"]'), null);
  const f = ramme(n.side);
  await f.waitForSelector('h1');
  assert.equal(await f.textContent('h1'), 'Mobiltittel');
  await bilde(n.side, '09-forhandsvis-390');
  await n.side.keyboard.press('Escape');
  assert.equal(await n.side.isHidden('.adm-forh'), true);
  await n.lukk();
});

test('T7: veiledningen vises første gang, kan hoppes over og åpnes igjen fra Mer', async () => {
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await n.side.goto(a.url + '/');
  await n.side.evaluate((pin) => { sessionStorage.setItem('admin_pin', pin); localStorage.removeItem('oppskalert-veiledning-sett'); }, PIN);
  await n.side.reload();
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  await n.side.waitForSelector('.adm-veil');
  assert.equal(await n.side.textContent('.adm-veil__steg'), 'Steg 1 av 4');
  await bilde(n.side, '09-veiledning-390');
  await n.side.click('[data-veil="hopp"]');
  assert.equal(await n.side.$('.adm-veil'), null);

  // Ikke igjen av seg selv.
  await trykk(n.side, 'toggle');
  await trykk(n.side, 'toggle');
  assert.equal(await n.side.$('.adm-veil'), null);

  await trykk(n.side, 'veiledning');
  await n.side.waitForSelector('.adm-veil');
  for (let i = 0; i < 3; i++) await n.side.click('[data-veil="neste"]');
  assert.equal(await n.side.textContent('[data-veil="neste"]'), 'Ferdig');
  await n.side.click('[data-veil="neste"]');
  assert.equal(await n.side.$('.adm-veil'), null);
  await n.lukk();
});
