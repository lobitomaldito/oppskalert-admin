// Oppdrag 10: historikk og gjenoppretting. API-et mot simulert Git, fjerning
// av felt til tross for flettingen i api/save.js, sammenligningen i
// editor/historikk.js og feltlista bygget skriver.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import historikk, { siderFraMelding } from '../api/historikk.js';
import save from '../api/save.js';
import { nullstill } from '../api/_rateLimit.mjs';
import { flett, gyldigFjern, konfliktSide, medFjern } from '../api/_revisjon.mjs';
import { build } from '../build/index.mjs';
import { devHistorikk, OPPSTART } from '../bin/_historikk.mjs';
import { falskGit } from './_falsk-git.mjs';

const IDX = 'content/index.json';
const OM = 'content/om.json';
const SAM = 'content/samlinger/aktuelt.json';

let ekte;
beforeEach(() => {
  nullstill();
  ekte = globalThis.fetch;
  Object.assign(process.env, { ADMIN_PIN: 'hemmelig', GITHUB_REPO: 'meg/side', GITHUB_TOKEN: 'token', GITHUB_BRANCH: 'main' });
});
afterEach(() => { globalThis.fetch = ekte; });

function git(start) {
  const g = falskGit(start);
  globalThis.fetch = (u, i) => g.hent(u, i);
  return g;
}
async function kall(handler, body) {
  const r = { kode: 0, kropp: null };
  r.status = (k) => { r.kode = k; return r; };
  r.json = (b) => { r.kropp = b; return r; };
  await handler({ method: 'POST', body: { pin: 'hemmelig', ...body }, headers: { 'x-forwarded-for': '9.9.9.8' }, socket: {} }, r);
  return r;
}

test('historikk: siste endringer av sidens fil, nyeste først, med dato', async () => {
  const g = git({ [IDX]: { tittel: 'Første' }, [OM]: { tittel: 'Om' } });
  g.skriv({ [IDX]: { tittel: 'Andre' } }, 'Innhold: index (admin)');
  g.skriv({ [OM]: { tittel: 'Om oss' } }, 'Innhold: om (admin)');
  g.skriv({ [IDX]: { tittel: 'Tredje' } }, 'Innhold: index (admin)');
  const r = await kall(historikk, { side: 'index' });
  assert.equal(r.kode, 200);
  assert.equal(r.kropp.versjoner.length, 3, 'bare commitene som endret content/index.json');
  assert.ok(r.kropp.versjoner.every((v) => /^[0-9a-f]{40}$/.test(v.versjon) && !Number.isNaN(Date.parse(v.dato))));
  assert.ok(Date.parse(r.kropp.versjoner[0].dato) > Date.parse(r.kropp.versjoner[2].dato), 'nyeste først');
  const gammel = await kall(historikk, { side: 'index', versjon: r.kropp.versjoner[2].versjon });
  assert.deepEqual(gammel.kropp.innhold, { tittel: 'Første' });
  assert.equal(gammel.kropp.revisjon.length, 40);
});

test('historikk: bare godkjente innholdsfiler og grenens egne versjoner', async () => {
  const g = git({ [IDX]: { tittel: 'A' }, [SAM]: [{ slug: 'hemmelig-kladd', skjult: true }] });
  for (const side of ['samlinger/aktuelt', '../package', 'index.json', '', 5]) {
    assert.equal((await kall(historikk, { side })).kode, 400, `avviser ${side}`);
  }
  assert.equal((await kall(historikk, { side: 'index', versjon: 'HEAD~1' })).kode, 400);
  const annen = g.hode;
  g.skriv({ [OM]: { x: 1 } });
  // En commit som ikke endret index.json, kan ikke leses som en versjon av den.
  assert.equal((await kall(historikk, { side: 'index', versjon: g.hode })).kode, 404);
  assert.equal((await kall(historikk, { side: 'index', versjon: annen })).kode, 200);
});

test('historikk: feil PIN gir 401 og ingen kall til GitHub', async () => {
  const g = git({ [IDX]: {} });
  const r = await kall(historikk, { side: 'index', pin: 'feil' });
  assert.equal(r.kode, 401);
  assert.equal(g.kall.length, 0);
});

test('historikk er bare lesing: ingen commit, grenen står', async () => {
  const g = git({ [IDX]: { tittel: 'A' } });
  g.skriv({ [IDX]: { tittel: 'B' } });
  const hode = g.hode, foer = g.antallCommits();
  const liste = await kall(historikk, { side: 'index' });
  await kall(historikk, { side: 'index', versjon: liste.kropp.versjoner[1].versjon });
  assert.equal(g.hode, hode);
  assert.equal(g.antallCommits(), foer);
  assert.ok(g.kall.every((k) => k.metode === 'GET'));
});

test('fjern: utgåtte felt forsvinner selv om publiseringen fletter', async () => {
  const g = git({ [IDX]: { tittel: 'Ny', utgaatt: 'gammel tekst', beholdes: 'x' } });
  const grunn = g.revisjon(IDX);
  const r = await kall(save, { page: 'index', edits: { tittel: 'Gammel' }, fjern: ['utgaatt'], revisjoner: { [IDX]: grunn } });
  assert.equal(r.kode, 200);
  assert.deepEqual(g.fil(IDX), { tittel: 'Gammel', beholdes: 'x' });
  assert.equal(r.kropp.revisjoner[IDX], g.revisjon(IDX));
});

test('fjern: gjenopprettingen er en ny commit, tidligere versjoner står', async () => {
  const g = git({ [IDX]: { tittel: 'Første' } });
  g.skriv({ [IDX]: { tittel: 'Andre', utgaatt: 'y' } });
  const foer = (await kall(historikk, { side: 'index' })).kropp.versjoner;
  await kall(save, { page: 'index', edits: { tittel: 'Første' }, fjern: ['utgaatt'], revisjoner: { [IDX]: g.revisjon(IDX) } });
  const etter = (await kall(historikk, { side: 'index' })).kropp.versjoner;
  assert.equal(etter.length, foer.length + 1);
  assert.deepEqual(etter.slice(1), foer, 'historikken er uendret under den nye versjonen');
  assert.deepEqual(g.fil(IDX), { tittel: 'Første' });
});

test('fjern: andre har endret feltet siden grunnlaget gir 409 og ingen skriving', async () => {
  const g = git({ [IDX]: { tittel: 'A', utgaatt: '1' } });
  const grunn = g.revisjon(IDX);
  g.skriv({ [IDX]: { tittel: 'A', utgaatt: '2' } });
  const foer = g.antallCommits();
  const r = await kall(save, { page: 'index', edits: {}, fjern: ['utgaatt'], revisjoner: { [IDX]: grunn } });
  assert.equal(r.kode, 409);
  assert.deepEqual(r.kropp.konflikter, [{ fil: IDX, nokler: ['utgaatt'], naa: { utgaatt: '2' } }]);
  assert.equal(g.antallCommits(), foer);
});

test('fjern: ugyldig form og fjern uten side avvises før noe leses', async () => {
  const g = git({ [IDX]: {} });
  for (const fjern of ['tittel', [1], [''], ['x'.repeat(101)]]) {
    assert.equal((await kall(save, { page: 'index', edits: {}, fjern })).kode, 400);
  }
  assert.equal((await kall(save, { sider: { index: {} }, fjern: ['a'] })).kode, 400);
  assert.equal(g.kall.length, 0);
});

test('flett og medFjern: et felt som både endres og fjernes, beholder endringen', () => {
  assert.deepEqual(flett({ a: 1, b: 2 }, { b: 3 }, ['a', 'b']), { b: 3 });
  assert.deepEqual(flett(null, { a: 1 }), { a: 1 });
  assert.deepEqual(gyldigFjern(undefined), []);
  assert.equal(gyldigFjern('a'), null);
  assert.deepEqual(konfliktSide({ a: 1 }, {}, medFjern({}, ['a'])), [], 'allerede borte er ingen konflikt');
});

// ---------------------------------------------------------------------------
// editor/historikk.js: sammenligningen, uten nettleser.
const JS = readFileSync(new URL('../editor/historikk.js', import.meta.url), 'utf8');
function modul() {
  const vindu = { document: {} };
  vindu.window = vindu;
  vm.runInNewContext(JS, vindu);
  return vindu.oppskalertHistorikk;
}
const json = (v) => JSON.parse(JSON.stringify(v));
const SIDE = {
  redigerbar: (k) => ['tittel', 'ingress', 'hero', 'hero@pos', 'kort'].includes(k),
  kjent: (k) => ['tittel', 'ingress', 'hero', 'hero@pos', 'kort', 'show'].includes(k),
  bildefelt: (k) => k === 'hero',
  listebilder: (k) => (k === 'kort' ? ['bilde'] : [])
};

test('sammenlign: endret, nytt, utenfor, ikke i mal og fjernes', () => {
  const H = modul();
  const gammel = { tittel: 'Gammel', ingress: 'Lik', show: [1], gammelt_felt: 'borte fra malen' };
  const naa = { tittel: 'Ny', ingress: 'Lik', show: [1, 2], hero: '/assets/a.jpg', utgaatt: 'z', gammelt_felt: 'annet' };
  const s = json(H.sammenlign(gammel, naa, SIDE));
  const type = Object.fromEntries(s.rader.map((r) => [r.nokkel, r.type]));
  assert.deepEqual(type, { tittel: 'endret', show: 'utenfor', gammelt_felt: 'ikke-i-mal', hero: 'nytt', utgaatt: 'fjernes' });
  assert.deepEqual(s.felt, { tittel: 'Gammel' }, 'bare redigerbare felt hentes inn');
  assert.deepEqual(s.fjern, ['utgaatt'], 'bare felt ingen mal bruker, og som ikke fantes da');
  assert.equal(s.like, 1);
});

test('sammenlign: uten feltlista fjernes ingenting', () => {
  const s = json(modul().sammenlign({}, { utgaatt: 'z' }, { ...SIDE, kjent: null }));
  assert.deepEqual(s.fjern, []);
  assert.equal(s.rader[0].type, 'utenfor');
});

test('sammenlign: manglende bilde forklares og hentes ikke inn, heller ikke utsnittet', () => {
  const H = modul();
  const gammel = { hero: '/assets/uploads/borte.jpg', 'hero@pos': '10% 10%', kort: [{ navn: 'A', bilde: '/assets/uploads/borte.jpg' }, { navn: 'B', bilde: '/assets/ok.jpg' }] };
  const naa = { hero: '/assets/ny.jpg', kort: [{ navn: 'X' }] };
  assert.deepEqual(json(H.bildeAdresser(gammel, SIDE)).sort(), ['/assets/ok.jpg', '/assets/uploads/borte.jpg']);
  const s = json(H.sammenlign(gammel, naa, { ...SIDE, mangler: { '/assets/uploads/borte.jpg': true } }));
  const rad = Object.fromEntries(s.rader.map((r) => [r.nokkel, r]));
  assert.equal(rad.hero.type, 'bilde-mangler');
  assert.equal(rad['hero@pos'].type, 'bilde-mangler');
  assert.equal(rad.kort.borteBilder, 1);
  assert.deepEqual(s.felt, { kort: [{ navn: 'A' }, { navn: 'B', bilde: '/assets/ok.jpg' }] });
});

test('sammenlign: bilder på andre adresser sjekkes ikke (ingen tredjepartskall)', () => {
  assert.deepEqual(json(modul().bildeAdresser({ hero: 'https://cdn.example/a.jpg' }, SIDE)), []);
  assert.deepEqual(json(modul().bildeAdresser({ hero: '//cdn.example/a.jpg' }, SIDE)), []);
});

// ---------------------------------------------------------------------------
test('bygget skriver /admin/felt.json med felt fra alle maler, også speil', () => {
  const rot = mkdtempSync(join(tmpdir(), 'adm10-'));
  mkdirSync(join(rot, 'templates'));
  writeFileSync(join(rot, 'templates', 'index.html'), '<html><body data-page-key="index"><h1 data-edit="tittel">T</h1><img data-edit-image="hero" src="/a.jpg"><ul data-editable-list="show" data-panel="Show"><li data-list-item><b data-list-field="navn">x</b></li></ul></body></html>');
  writeFileSync(join(rot, 'templates', 'om.html'), '<html><body data-page-key="om"><p data-edit="tekst">x</p><footer data-content-src="index"><p data-edit="kontakt">k</p></footer></body></html>');
  build({ rot });
  const felt = JSON.parse(readFileSync(join(rot, 'dist', 'admin', 'felt.json'), 'utf8'));
  assert.deepEqual(felt, {
    'content/index.json': ['hero', 'hero@alt', 'hero@pos', 'kontakt', 'show', 'tittel'],
    'content/om.json': ['tekst']
  });
});

test('dev-serverens historikk: samme svarform og samme kontroller', () => {
  const h = devHistorikk();
  h.noter(IDX, '{}', 'start');
  h.noter(IDX, '{}', 'lik tekst gir ingen ny versjon');
  h.noter(IDX, '{"tittel":"B"}', 'Innhold: index (admin)');
  const liste = h.svar('index');
  assert.equal(liste.kropp.versjoner.length, 2);
  assert.equal(liste.kropp.versjoner[0].melding, 'Innhold: index (admin)');
  assert.deepEqual(h.svar('index', liste.kropp.versjoner[1].versjon).kropp.innhold, {});
  assert.equal(h.svar('samlinger/aktuelt').status, 400);
  assert.equal(h.svar('index', 'f'.repeat(40)).status, 404);
});

test('bygget skriver /admin/standard.json med malens tekst og bildesti, før innholdet bakes inn', () => {
  const rot = mkdtempSync(join(tmpdir(), 'adm12-'));
  mkdirSync(join(rot, 'templates')); mkdirSync(join(rot, 'content'));
  writeFileSync(join(rot, 'templates', 'index.html'), '<html><body data-page-key="index"><h1 data-edit="tittel">Malens <em>tittel</em></h1><img data-edit-image="hero" src="/a.jpg"><ul data-editable-list="show"><li data-list-item>x</li></ul></body></html>');
  writeFileSync(join(rot, 'content', 'index.json'), JSON.stringify({ tittel: 'Kundens tittel', hero: '/b.jpg' }));
  build({ rot });
  assert.deepEqual(JSON.parse(readFileSync(join(rot, 'dist', 'admin', 'standard.json'), 'utf8')), {
    'content/index.json': { tittel: 'Malens <em>tittel</em>', hero: '/a.jpg' }
  });
});

test('historikk alle: siste endringer for hele nettstedet i ett kall, med sidene fra admin-meldingen', async () => {
  const g = git({ [IDX]: { tittel: 'A' }, [OM]: { tittel: 'Om' }, 'templates/index.html': '<h1>x</h1>' });
  g.skriv({ [IDX]: { tittel: 'B' }, [OM]: { tittel: 'Om 2' } }, 'Innhold: index, om og 1 bilde(r) (admin)');
  g.skriv({ 'templates/index.html': '<h1>y</h1>' }, 'Mal: ny overskrift');
  g.skriv({ [SAM]: [] }, 'aktuelt: ny post-1 (admin)');
  const foer = g.kall.length;
  const r = await kall(historikk, { alle: true });
  assert.equal(r.kode, 200);
  assert.equal(g.kall.length - foer, 1, 'ett kall mot GitHub');
  assert.deepEqual(r.kropp.endringer.map((e) => [e.sider, e.melding]), [
    [null, 'aktuelt: ny post-1 (admin)'],
    [['index', 'om'], 'Innhold: index, om og 1 bilde(r) (admin)'],
    [null, 'Foerste versjon']
  ], 'malendringen er ingen innholdsendring, den første commiten la til innholdet');
  // alle sammen med side eller versjon er ugyldig, som et vanlig sidenavn ville vært.
  assert.equal((await kall(historikk, { alle: true, side: '../x' })).kode, 400);
  assert.equal((await kall(historikk, { pin: 'feil', alle: true })).kode, 401);
});

test('siderFraMelding: bare trygge sidenavn fra admin-meldingen', () => {
  assert.deepEqual(siderFraMelding('Innhold: index (admin)'), ['index']);
  assert.deepEqual(siderFraMelding('Innhold: en-about-us, kontakt og 2 bilde(r) (admin)'), ['en-about-us', 'kontakt']);
  assert.deepEqual(siderFraMelding('Innhold: ../hemmelig, om (admin)'), ['om']);
  assert.equal(siderFraMelding('Byline: ny bredde'), null);
});

test('dev-serverens historikk alle: oppstarten teller ikke, lagringer gjør', () => {
  const h = devHistorikk();
  h.noter(IDX, '{}', OPPSTART);
  h.noter(OM, '{}', OPPSTART);
  assert.deepEqual(h.alle().kropp.endringer, []);
  h.noter(OM, '{"a":1}', 'Innhold: om (admin)');
  assert.deepEqual(h.alle().kropp.endringer.map((e) => e.sider), [['om']]);
});

test('bygget skriver /admin/sider.json med lesbare sidetitler', () => {
  const rot = mkdtempSync(join(tmpdir(), 'adm12-'));
  mkdirSync(join(rot, 'templates')); mkdirSync(join(rot, 'content'));
  writeFileSync(join(rot, 'templates', 'index.html'), '<html><head><title>Firma | Forsiden</title></head><body></body></html>');
  writeFileSync(join(rot, 'templates', 'om-oss.html'), '<html><head><title>Om oss: Navn | Firma</title></head><body></body></html>');
  writeFileSync(join(rot, 'templates', 'uten.html'), '<html><body></body></html>');
  build({ rot });
  assert.deepEqual(JSON.parse(readFileSync(join(rot, 'dist', 'admin', 'sider.json'), 'utf8')), { index: 'Firma', 'om-oss': 'Om oss: Navn', uten: 'uten' });
});
