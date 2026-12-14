// Felles oppsett for nettlesertestene: en fersk kopi av et testprosjekt,
// en dev-server paa en ledig port, og en innlogget side i Chromium eller WebKit.
// Kjoeres med `npm run test:nettleser`. Velg nettleser med NETTLESER=webkit.
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { klargjor } from '../prosjekter/klargjor.mjs';

const PAKKE = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const PIN = '1234';
export const NETTLESER = process.env.NETTLESER === 'webkit' ? webkit : chromium;
// Skjermbildene legges her. Sett BILDER for aa samle dem et fast sted.
export const BILDER = process.env.BILDER || join(PAKKE, 'test/nettleser/bilder');

function ledigPort() {
  return new Promise((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); });
  });
}

// Starter dev-serveren paa en fersk kopi. Returnerer url og stopp().
// foer(kopi) kan endre kopien (maler, bilder) foer dev-serveren bygger den.
export async function startProsjekt(navn, { foer } = {}) {
  const kopi = klargjor(navn, mkdtempSync(join(tmpdir(), 'adm2-')));
  if (foer) foer(kopi);
  const port = await ledigPort();
  const srv = spawn(process.execPath, [join(PAKKE, 'bin/oppskalert-admin.mjs'), 'dev', kopi],
    { env: { ...process.env, PORT: String(port), ADMIN_PIN: PIN }, stdio: 'pipe' });
  await new Promise((ok, feil) => {
    srv.stdout.on('data', (d) => String(d).includes('Kjoerer') && ok());
    srv.on('exit', (k) => feil(new Error(`dev-serveren stoppet (${k})`)));
  });
  return { url: `http://127.0.0.1:${port}`, kopi, stopp: () => srv.kill() };
}

// Ny nettleser og side. Alle /api/-kall logges i `nett`, saa en test kan
// vise hva Ferdig, Lagre og Publiser faktisk sender.
// Nettlesere som en feilende test ikke rakk aa lukke. Lukkes i lukkAlle(),
// ellers holder de prosessen i live etter siste test.
const aapneNettlesere = new Set();
export async function lukkAlle() { await Promise.all([...aapneNettlesere].map((n) => n.close().catch(() => {}))); }

export async function aapne({ bredde = 1440, hoyde = 900 } = {}) {
  const nettleser = await NETTLESER.launch();
  aapneNettlesere.add(nettleser);
  const kontekst = await nettleser.newContext({ viewport: { width: bredde, height: hoyde }, deviceScaleFactor: 1 });
  const side = await kontekst.newPage();
  side.setDefaultTimeout(8000);
  const nett = [];
  side.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) {
      let kropp = null;
      try { kropp = JSON.parse(r.postData() || 'null'); } catch (e) {}
      if (kropp && kropp.pin) kropp.pin = '***';
      nett.push({ metode: r.method(), sti: u.pathname, kropp });
    }
  });
  const dialoger = [];
  side.on('dialog', (d) => { dialoger.push({ type: d.type(), tekst: d.message() }); d.accept().catch(() => {}); });
  return { nettleser, kontekst, side, nett, dialoger, lukk: () => { aapneNettlesere.delete(nettleser); return nettleser.close(); } };
}

// Logger inn som admin: PIN i sessionStorage, saa samme verifisering som en
// ekte innlogging (edit.js sjekker den mot /api/verify-pin ved lasting).
export async function loggInn(side, url) {
  await side.goto(url);
  // Veiledningen (oppdrag 09) vises bare foerste gang. Testene som ikke
  // gjelder den, starter som en som har sett den.
  await side.evaluate((pin) => { sessionStorage.setItem('admin_pin', pin); localStorage.setItem('oppskalert-veiledning-sett', '1'); }, PIN);
  await side.reload();
}

// Bare lagringskall teller som publisering. verify-pin og les er lesing.
export function lagringer(nett) {
  return nett.filter((n) => n.sti === '/api/save' && n.kropp && n.kropp.les === undefined
    && !(n.kropp.samling && n.kropp.samling.handling === 'les'));
}

export async function bilde(side, navn) {
  mkdirSync(BILDER, { recursive: true });
  const fil = join(BILDER, `${navn}-${NETTLESER.name()}.png`);
  await side.screenshot({ path: fil, fullPage: false });
  return fil;
}

// Hoeyden paa synlige knapper under `rot`, til T6-maalingen (minst 44 px).
// Gir ogsaa scrollWidth mot innerWidth, saa horisontal rulling synes.
export async function malKnapper(side, rot = 'body') {
  return side.evaluate((rot) => {
    const k = [...document.querySelectorAll(rot + ' button, ' + rot + ' a.adm__btn')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => ({ tekst: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 24), h: Math.round(b.getBoundingClientRect().height), b: Math.round(b.getBoundingClientRect().width) }));
    return { knapper: k, minsteHoyde: Math.min(...k.map((x) => x.h)), scrollWidth: document.documentElement.scrollWidth, innerWidth: innerWidth };
  }, rot);
}

// Trykker en knapp i admin-baren. Ligger den i Mer (oppdrag 08), aapnes Mer
// foerst, slik en bruker gjoer.
export async function trykk(side, act) {
  const synlig = side.locator(`.adm [data-act="${act}"]:visible`);
  if (await synlig.count()) return synlig.first().click();
  await side.click('.adm [data-act="mer"]');
  await side.locator(`.adm__meny [data-act="${act}"]:visible`).first().click();
}
