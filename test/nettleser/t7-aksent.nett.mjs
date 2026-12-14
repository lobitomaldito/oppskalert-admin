// Teksten paa Publiser-knappen velges etter kontrast mot --adm-aksent.
// Foer var den alltid --adm-flate, og 34 kundesider med moerk aksent hadde
// en nesten usynlig knapp (Vertical Decisions 2026-12-14).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startProsjekt, aapne, lukkAlle, loggInn } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('a-enkel'); });
after(async () => { await lukkAlle(); p.stopp(); });

async function knapp(farger) {
  const { side, lukk } = await aapne();
  await side.addInitScript((css) => {
    document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    });
  }, `html:root{${farger}}`);
  await loggInn(side, p.url + '/');
  await side.waitForSelector('.adm');
  await side.waitForFunction(() => document.documentElement.hasAttribute('data-adm-paa-aksent'));
  const r = await side.$eval('[data-act="publish"]', (el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, tekst: c.color }; });
  await lukk();
  return r;
}

test('moerk aksent paa moerk flate gir lys tekst paa Publiser', async () => {
  const r = await knapp('--adm-aksent:#17284a;--adm-flate:#17284a;--adm-tekst:#f1f3f7');
  assert.equal(r.bg, 'rgb(23, 40, 74)');
  assert.equal(r.tekst, 'rgb(241, 243, 247)');
});

test('lys aksent gir moerk tekst paa Publiser', async () => {
  const r = await knapp('--adm-aksent:#E2B54A;--adm-flate:#17284a;--adm-tekst:#f1f3f7');
  assert.equal(r.tekst, 'rgb(23, 40, 74)');
});

test('en side som setter --adm-paa-aksent selv, beholder sin', async () => {
  const r = await knapp('--adm-aksent:#E2B54A;--adm-flate:#17284a;--adm-tekst:#f1f3f7;--adm-paa-aksent:#ff0000');
  assert.equal(r.tekst, 'rgb(255, 0, 0)');
});
