// editor/utkast.js: utkast i fanen (sessionStorage). Kjoeres i en vm-kontekst
// med falsk lagring, kontrollert klokke og manuelle timere, saa hvert
// tidspunkt er bestemt av testen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const JS = readFileSync(new URL('../editor/utkast.js', import.meta.url), 'utf8');
const TANKESTREK = String.fromCharCode(0x2014);
// Objekter fra vm-konteksten har sine egne prototyper. Sammenlign paa innhold.
const likt = (a, b, ...m) => assert.deepEqual(a === undefined ? a : JSON.parse(JSON.stringify(a)), b === undefined ? b : JSON.parse(JSON.stringify(b)), ...m);

function lagring({ full = false } = {}) {
  const m = new Map();
  return {
    m,
    full,
    get length() { return m.size; },
    key(i) { return [...m.keys()][i] ?? null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (this.full) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); },
    removeItem(k) { m.delete(k); }
  };
}

// Et vindu med lyttere vi kan utloese selv, og en klokke og timere vi styrer.
function miljo(ls = lagring()) {
  const lyttere = {};
  const vindu = {
    sessionStorage: ls,
    location: { host: 'test.example' },
    document: { documentElement: { lang: 'nb' }, visibilityState: 'visible', addEventListener: (t, f) => { (lyttere['dok:' + t] ||= []).push(f); } },
    addEventListener: (t, f) => { (lyttere[t] ||= []).push(f); },
    confirm: () => true
  };
  vindu.window = vindu;
  vm.runInNewContext(JS, vindu);
  let tid = Date.UTC(2026, 11, 14, 12, 0, 0);
  const koe = [];
  const klokke = {
    naa: () => tid,
    flytt: (ms) => { tid += ms; for (const t of koe.splice(0)) if (!t.av) { if (t.naar <= tid) t.f(); else koe.push(t); } },
    timer: { sett: (f, ms) => { const t = { f, naar: tid + ms }; koe.push(t); return t; }, fjern: (t) => { if (t) t.av = true; } }
  };
  const utloes = (t, e = {}) => (lyttere[t] || []).forEach((f) => f(e));
  return { vindu, ls, klokke, utloes, U: vindu.oppskalertUtkast };
}

const lagA = (m, ekstra = {}) => m.U.lag({ side: 'index', modul: 'side', skjema: 1, felt: ['tittel', 'ingress', 'tjenester', 'bilde'], naa: m.klokke.naa, timer: m.klokke.timer, ...ekstra });

test('ES5 og ingen tankestrek: samme krav som de andre filene i editor/', () => {
  const kode = JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/=>/.test(kode), false);
  assert.equal(/\b(let|const)\s/.test(kode), false);
  assert.equal(/`/.test(kode), false);
  assert.equal(JS.includes(TANKESTREK), false);
});

test('første endring er i minnet straks og i fanen etter 500 ms, ikke før', () => {
  const m = miljo();
  const statuser = [];
  const u = lagA(m, { onStatus: (s) => statuser.push(s) });
  u.endre('tittel', 'Ny tittel');
  likt(u.felt(), { tittel: 'Ny tittel' });
  assert.equal(m.ls.length, 0);
  m.klokke.flytt(499);
  assert.equal(m.ls.length, 0);
  m.klokke.flytt(1);
  assert.equal(m.ls.length, 1);
  likt(statuser, ['ulagret', 'lokal']);
  const lagret = JSON.parse([...m.ls.m.values()][0]);
  assert.equal(lagret.skjema, 1);
  assert.equal(lagret.tid, m.klokke.naa());
  assert.equal(lagret.endring, 1);
  likt(lagret.felt, { tittel: 'Ny tittel' });
});

test('nøkkelen har nettsted, språk, side, modul, liste og element', () => {
  const m = miljo();
  const u = m.U.lag({ side: 'en', modul: 'panel', liste: 'show_en', element: 'rad 2' });
  assert.equal(u.nokkel, 'oppskalert-utkast:v1:test.example|nb|en|panel|show_en|rad%202');
});

test('omlasting: en ny instans leser utkastet, og Fortsett tar det inn', () => {
  const ls = lagring();
  const a = miljo(ls);
  lagA(a).endreMange({ tittel: 'Ny tittel', tjenester: [{ navn: 'Surdeig' }, { navn: 'Grovbrød' }] });
  a.klokke.flytt(500);
  const b = miljo(ls);
  b.klokke.flytt(60_000);
  const u = lagA(b);
  const lest = u.les();
  likt(lest.felt, { tittel: 'Ny tittel', tjenester: [{ navn: 'Surdeig' }, { navn: 'Grovbrød' }] });
  assert.equal(lest.side, 'index');
  assert.ok(u.gjenoppta(lest));
  likt(u.felt(), lest.felt);
  u.forkast();
  assert.equal(ls.length, 0);
});

test('Forkast fjerner utkastet, også det som venter på skriving', () => {
  const m = miljo();
  const u = lagA(m);
  u.endre('tittel', 'X');
  u.forkast();
  m.klokke.flytt(1000);
  assert.equal(m.ls.length, 0);
  assert.equal(u.les(), null);
});

test('utløp: et utkast eldre enn åtte timer forkastes og fjernes', () => {
  const ls = lagring();
  const a = miljo(ls);
  lagA(a).endre('tittel', 'Gammel');
  a.klokke.flytt(500);
  const b = miljo(ls);
  b.klokke.flytt(8 * 3600_000 + 1000);
  likt(lagA(b).les(), { forkastet: 'utloept' });
  assert.equal(ls.length, 0);
});

test('maksAlder kan settes kortere, for beslutningen i milepæl A', () => {
  const ls = lagring();
  const a = miljo(ls);
  lagA(a, { maksAlder: 60_000 }).endre('tittel', 'X');
  a.klokke.flytt(500);
  const b = miljo(ls);
  b.klokke.flytt(61_000);
  likt(lagA(b, { maksAlder: 60_000 }).les(), { forkastet: 'utloept' });
});

test('skjemabytte: et utkast fra en annen skjemaversjon forkastes', () => {
  const ls = lagring();
  const a = miljo(ls);
  lagA(a).endre('tittel', 'X');
  a.klokke.flytt(500);
  likt(lagA(miljo(ls), { skjema: 2 }).les(), { forkastet: 'skjema' });
  assert.equal(ls.length, 0);
});

test('ødelagt innhold forkastes uten å kaste', () => {
  const m = miljo();
  const u = lagA(m);
  for (const raa of ['{ikke json', 'null', '{"v":1}', '{"v":1,"tid":"i går","felt":{}}', '{"v":99,"tid":1,"felt":{}}']) {
    m.ls.setItem(u.nokkel, raa);
    likt(u.les(), { forkastet: 'oedelagt' }, raa);
    assert.equal(m.ls.length, 0);
  }
});

test('ukjente felt, PIN og ugyldige verdier lagres aldri, heller ikke fra en forfalsket post', () => {
  const m = miljo();
  const u = lagA(m);
  assert.equal(u.endre('pin', '1234'), false);
  assert.equal(u.endre('hemmelig_felt', 'x'), false);
  assert.equal(u.endre('tittel', { toString: null, __proto__: Array.prototype }), false);
  assert.equal(u.endre('tjenester', [{ navn: 'A', pin: '1234' }]), false);
  u.endre('ingress', 'ok');
  m.klokke.flytt(500);
  assert.doesNotMatch([...m.ls.m.values()][0], /1234|hemmelig/);
  // En post lagt inn utenfra med felt som ikke er tillatt, slipper ikke gjennom les().
  m.ls.setItem(u.nokkel, JSON.stringify({ v: 1, skjema: 1, tid: m.klokke.naa(), endring: 9, felt: { tittel: 'ok', pin: '1', annet: 'x' } }));
  likt(u.les().felt, { tittel: 'ok' });
});

test('bildedata blir i minnet, og utkastet sier fra om det', () => {
  const m = miljo();
  const info = [];
  const u = lagA(m, { onStatus: (s, i) => info.push([s, i.bilderIkkeLagret]) });
  u.endre('bilde', 'data:image/jpeg;base64,AAAA');
  u.endre('tittel', 'Med bilde');
  m.klokke.flytt(500);
  likt(JSON.parse([...m.ls.m.values()][0]).felt, { tittel: 'Med bilde' });
  likt(info.at(-1), ['lokal', 1]);
  assert.equal(u.harBilderIMinnet(), true);
  assert.equal(u.utrygt(), true);
});

test('full lagringsplass: status feil, arbeidet blir i minnet, og neste forsøk kan lykkes', () => {
  const m = miljo(lagring({ full: true }));
  const statuser = [];
  const u = lagA(m, { onStatus: (s, i) => statuser.push(s + (i.grunn ? ':' + i.grunn : '')) });
  u.endre('tittel', 'Viktig tekst');
  m.klokke.flytt(500);
  likt(statuser, ['ulagret', 'feil:full']);
  likt(u.felt(), { tittel: 'Viktig tekst' });
  assert.equal(u.utrygt(), true);
  m.ls.full = false;
  u.endre('ingress', 'Mer');
  m.klokke.flytt(500);
  assert.equal(statuser.at(-1), 'lokal');
  likt(JSON.parse([...m.ls.m.values()][0]).felt, { tittel: 'Viktig tekst', ingress: 'Mer' });
});

test('uten sessionStorage (blokkert): status feil, ingen unntak', () => {
  const m = miljo();
  const u = lagA(m, { lager: null });
  u.endre('tittel', 'X');
  m.klokke.flytt(500);
  assert.equal(u.status(), 'feil');
  assert.equal(u.les(), null);
});

test('ny endring under lagring: bekreft rydder bare det som ble sendt', () => {
  const m = miljo();
  const u = lagA(m);
  u.endreMange({ tittel: 'Sendt tittel', ingress: 'Sendt ingress' });
  m.klokke.flytt(500);
  const sendt = u.innsendt();
  // Kunden skriver videre mens /api/save jobber.
  u.endre('ingress', 'Nyere ingress');
  u.endre('tjenester', [{ navn: 'Ny' }]);
  u.bekreft(sendt);
  likt(u.felt(), { ingress: 'Nyere ingress', tjenester: [{ navn: 'Ny' }] });
  likt(JSON.parse([...m.ls.m.values()][0]).felt, { ingress: 'Nyere ingress', tjenester: [{ navn: 'Ny' }] });
  u.bekreft(u.innsendt());
  assert.equal(m.ls.length, 0);
  assert.equal(u.harUlagret(), false);
});

test('avvist lagring (ingen bekreft): utkastet står urørt', () => {
  const m = miljo();
  const u = lagA(m);
  u.endre('tittel', 'X');
  m.klokke.flytt(500);
  u.innsendt();
  likt(u.felt(), { tittel: 'X' });
  assert.equal(m.ls.length, 1);
});

test('to skrivere med samme nøkkel overskriver ikke hverandres felt', () => {
  const ls = lagring();
  const a = miljo(ls);
  const b = miljo(ls);
  const ua = lagA(a);
  const ub = lagA(b);
  ua.endre('tittel', 'Fra A');
  a.klokke.flytt(500);
  ub.endre('ingress', 'Fra B');
  b.klokke.flytt(500);
  ua.endre('tittel', 'Fra A igjen');
  a.klokke.flytt(500);
  const lagret = JSON.parse(ls.getItem(ua.nokkel));
  likt(lagret.felt, { tittel: 'Fra A igjen', ingress: 'Fra B' });
  assert.equal(lagret.endring, 3);
});

test('to faner har hver sin sessionStorage og ser ikke hverandre', () => {
  const a = miljo(lagring());
  const b = miljo(lagring());
  lagA(a).endre('tittel', 'Fane A');
  a.klokke.flytt(500);
  assert.equal(lagA(b).les(), null);
});

test('pagehide og skjult fane skriver ventende endringer med en gang', () => {
  const m = miljo();
  const u = lagA(m);
  u.endre('tittel', 'Rett før navigering');
  m.utloes('pagehide');
  assert.equal(m.ls.length, 1);
  u.endre('ingress', 'Skjult fane');
  m.vindu.document.visibilityState = 'hidden';
  m.utloes('dok:visibilitychange');
  likt(JSON.parse(m.ls.getItem(u.nokkel)).felt, { tittel: 'Rett før navigering', ingress: 'Skjult fane' });
});

test('beforeunload spør bare når arbeid går tapt ved omlasting', () => {
  const m = miljo(lagring({ full: true }));
  const u = lagA(m);
  u.endre('tittel', 'X');
  const trygg = { preventDefault() { this.stoppet = true; } };
  m.ls.full = false;
  m.utloes('beforeunload', trygg);
  assert.equal(trygg.stoppet, undefined, 'utkastet ble lagret i fanen, ingen grunn til å spørre');
  m.ls.full = true;
  u.endre('tittel', 'Y');
  const utrygg = { preventDefault() { this.stoppet = true; } };
  m.utloes('beforeunload', utrygg);
  assert.equal(utrygg.stoppet, true);
});

test('loggUt spør ved ulagret arbeid, avbryt beholder alt, ja rydder alle utkast i fanen', () => {
  const m = miljo();
  const u = lagA(m);
  const panel = m.U.lag({ side: 'index', modul: 'panel', liste: 'show', naa: m.klokke.naa, timer: m.klokke.timer });
  u.endre('tittel', 'X');
  panel.endre('show', [{ navn: 'Show' }]);
  m.klokke.flytt(500);
  m.ls.setItem('annen-nokkel', 'beholdes');
  const sporsmal = [];
  assert.equal(m.U.loggUt({ spor: (t) => { sporsmal.push(t); return false; } }), false);
  assert.equal(m.ls.length, 3);
  assert.match(sporsmal[0], /ikke er publisert/);
  assert.equal(m.U.loggUt({ spor: () => true }), true);
  likt([...m.ls.m.keys()], ['annen-nokkel']);
  assert.equal(u.harUlagret(), false);
});

test('loggUt uten utkast spør ikke', () => {
  const m = miljo();
  let spurt = false;
  assert.equal(m.U.loggUt({ spor: () => { spurt = true; return false; } }), true);
  assert.equal(spurt, false);
});

test('rydd fjerner utløpte og ødelagte utkast, ikke andre nøkler', () => {
  const m = miljo();
  const u = lagA(m);
  u.endre('tittel', 'X');
  m.klokke.flytt(500);
  m.ls.setItem(m.U.PREFIKS + 'oedelagt', '{');
  m.ls.setItem('admin_pin', '1234');
  m.U.rydd({ naa: m.klokke.naa });
  likt([...m.ls.m.keys()].sort(), ['admin_pin', u.nokkel].sort());
  m.U.rydd({ naa: () => m.klokke.naa() + 9 * 3600_000 });
  likt([...m.ls.m.keys()], ['admin_pin']);
});

test('tekst med «data:» som ikke er en data-adresse lagres som vanlig tekst', () => {
  const m = miljo();
  const u = lagA(m);
  u.endre('tittel', 'Nøkkeldata: 12 kunder');
  m.klokke.flytt(500);
  assert.equal(u.les().felt.tittel, 'Nøkkeldata: 12 kunder');
  assert.equal(u.harBilderIMinnet(), false);
});
