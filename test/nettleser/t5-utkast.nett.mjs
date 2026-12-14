// Oppdrag 03: felles utkastmodul (editor/utkast.js) i ekte nettleser.
// Modulen er ennaa ikke koblet til edit.js, panel.js eller samling.js (04 til
// 06). Testene laster den derfor selv paa testprosjekt A og viser det kortet
// lover: utkast overlever omlasting, fanene holdes adskilt, utlogging spoer og
// sletter, og en besoekende faar verken skriptet eller noe i lagringen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startProsjekt, aapne, lukkAlle, loggInn } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('a-enkel'); });
after(async () => { await lukkAlle(); p.stopp(); });

const lastModul = (side) => side.addScriptTag({ url: '/admin/utkast.js' });
const utkastNokler = (side) => side.evaluate(() =>
  Object.keys(sessionStorage).filter((k) => k.indexOf('oppskalert-utkast:') === 0));
const lag = (side) => side.evaluate(() => {
  window.u = window.oppskalertUtkast.lag({ side: 'index', modul: 'direkte', felt: ['tittel', 'tjenester'] });
});

test('besøkende: ingen utkastkode i bygget HTML, ingen forespørsel, ingenting lagret', async () => {
  const html = [];
  (function finn(mappe) {
    for (const f of readdirSync(mappe, { withFileTypes: true })) {
      if (f.isDirectory() && f.name !== 'admin') finn(join(mappe, f.name));
      else if (f.name.endsWith('.html')) html.push(join(mappe, f.name));
    }
  })(join(p.kopi, 'dist'));
  assert.ok(html.length > 0);
  for (const f of html) assert.ok(!readFileSync(f, 'utf8').includes('utkast'), f);

  const n = await aapne();
  const hentet = [];
  n.side.on('request', (r) => hentet.push(new URL(r.url()).pathname));
  await n.side.goto(p.url + '/');
  await n.side.waitForLoadState('networkidle');
  assert.ok(!hentet.some((s) => s.includes('utkast')), hentet.join(', '));
  assert.deepEqual(await utkastNokler(n.side), []);
  assert.equal(await n.side.evaluate(() => typeof window.oppskalertUtkast), 'undefined');
  await n.lukk();
});

test('utkast overlever omlasting og kan tas inn igjen', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await lastModul(n.side);
  await lag(n.side);
  await n.side.evaluate(() => u.endreMange({ tittel: 'Tekst fra NARD-testen', tjenester: [{ navn: 'Surdeig' }, { navn: 'Grovbrød' }] }));
  await n.side.waitForTimeout(700);
  await n.side.reload();
  await lastModul(n.side);
  await lag(n.side);
  const lest = await n.side.evaluate(() => { const l = u.les(); u.gjenoppta(l); return { felt: u.felt(), side: l.side }; });
  assert.deepEqual(lest.felt, { tittel: 'Tekst fra NARD-testen', tjenester: [{ navn: 'Surdeig' }, { navn: 'Grovbrød' }] });
  assert.equal(lest.side, 'index');
  await n.lukk();
});

test('omlasting før 500 ms er gått: pagehide skriver utkastet', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await lastModul(n.side);
  await lag(n.side);
  await n.side.evaluate(() => u.endre('tittel', 'Skrevet rett før omlasting'));
  await n.side.reload();
  await lastModul(n.side);
  await lag(n.side);
  assert.equal(await n.side.evaluate(() => u.les().felt.tittel), 'Skrevet rett før omlasting');
  await n.lukk();
});

test('to faner: hver fane har sitt eget utkast', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await lastModul(n.side);
  await lag(n.side);
  await n.side.evaluate(() => { u.endre('tittel', 'Fane 1'); u.lagreNaa(); });
  const fane2 = await n.kontekst.newPage();
  await fane2.goto(p.url + '/');
  await lastModul(fane2);
  await lag(fane2);
  assert.equal(await fane2.evaluate(() => u.les()), null);
  await n.lukk();
});

test('utlogging spør og sletter utkastet når svaret er ja', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await lastModul(n.side);
  await lag(n.side);
  await n.side.evaluate(() => { u.endre('tittel', 'Ikke publisert'); u.lagreNaa(); });
  assert.equal((await utkastNokler(n.side)).length, 1);
  const ut = await n.side.evaluate(() => window.oppskalertUtkast.loggUt());
  assert.equal(ut, true);
  assert.equal(n.dialoger.length, 1);
  assert.match(n.dialoger[0].tekst, /ikke er publisert/);
  assert.deepEqual(await utkastNokler(n.side), []);
  await n.lukk();
});
