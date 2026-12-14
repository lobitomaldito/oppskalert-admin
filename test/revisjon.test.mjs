// T5 (oppdrag 07): to klienter paa samme grunnlag, mot simulert Git.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import save from '../api/save.js';
import { nullstill } from '../api/_rateLimit.mjs';
import { konfliktSide, konfliktSamling, gyldigeRevisjoner } from '../api/_revisjon.mjs';
import { falskGit } from './_falsk-git.mjs';

const IDX = 'content/index.json';
const EN = 'content/en.json';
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
async function send(body) {
  const r = { kode: 0, kropp: null };
  r.status = (k) => { r.kode = k; return r; };
  r.json = (b) => { r.kropp = b; return r; };
  await save({ method: 'POST', body: { pin: 'hemmelig', ...body }, headers: { 'x-forwarded-for': '9.9.9.9' }, socket: {} }, r);
  return r;
}

test('lesing gir revisjon, og en ukjent fil gir «mangler»', async () => {
  const g = git({ [IDX]: { tittel: 'Start' } });
  const r = await send({ les: 'index' });
  assert.equal(r.kropp.revisjon, g.revisjon(IDX));
  assert.equal((await send({ les: 'om' })).kropp.revisjon, 'mangler');
});

test('A sender først, B etterpå på samme felt: B får 409, A står, ingenting delvis skrevet', async () => {
  const g = git({ [IDX]: { tittel: 'Start', ingress: 'Gammel' } });
  const grunn = g.revisjon(IDX);
  const a = await send({ page: 'index', edits: { tittel: 'Fra A' }, revisjoner: { [IDX]: grunn } });
  assert.equal(a.kode, 200);
  assert.equal(a.kropp.revisjoner[IDX], g.revisjon(IDX), 'svaret gir revisjonen som ble skrevet');
  const foer = g.antallCommits();
  const b = await send({ page: 'index', edits: { tittel: 'Fra B', ingress: 'Ny fra B' }, revisjoner: { [IDX]: grunn } });
  assert.equal(b.kode, 409);
  assert.equal(b.kropp.konflikt, true);
  assert.deepEqual(b.kropp.konflikter, [{ fil: IDX, nokler: ['tittel'], naa: { tittel: 'Fra A' } }]);
  assert.equal(b.kropp.revisjoner[IDX], g.revisjon(IDX));
  assert.equal(g.antallCommits(), foer, 'B skrev ingenting');
  assert.deepEqual(g.fil(IDX), { tittel: 'Fra A', ingress: 'Gammel' });
});

test('B løser konflikten med ny revisjon og får publisere sitt valg', async () => {
  const g = git({ [IDX]: { tittel: 'Start' } });
  const grunn = g.revisjon(IDX);
  await send({ page: 'index', edits: { tittel: 'Fra A' }, revisjoner: { [IDX]: grunn } });
  const b = await send({ page: 'index', edits: { tittel: 'Fra B' }, revisjoner: { [IDX]: grunn } });
  const igjen = await send({ page: 'index', edits: { tittel: 'Fra B' }, revisjoner: b.kropp.revisjoner });
  assert.equal(igjen.kode, 200);
  assert.equal(g.fil(IDX).tittel, 'Fra B');
});

test('ulike felt på samme grunnlag flettes uten konflikt', async () => {
  const g = git({ [IDX]: { tittel: 'Start', ingress: 'Gammel' } });
  const grunn = g.revisjon(IDX);
  await send({ page: 'index', edits: { tittel: 'Fra A' }, revisjoner: { [IDX]: grunn } });
  const b = await send({ page: 'index', edits: { ingress: 'Fra B' }, revisjoner: { [IDX]: grunn } });
  assert.equal(b.kode, 200);
  assert.deepEqual(g.fil(IDX), { tittel: 'Fra A', ingress: 'Fra B' });
});

test('endring under Git-kallet på samme felt: ny runde oppdager konflikten, grenen flyttes ikke av B', async () => {
  const g = git({ [IDX]: { tittel: 'Start' } });
  const grunn = g.revisjon(IDX);
  g.foerPatch = (gg) => gg.skriv({ [IDX]: { tittel: 'Fra A underveis' } });
  const b = await send({ page: 'index', edits: { tittel: 'Fra B' }, revisjoner: { [IDX]: grunn } });
  assert.equal(b.kode, 409);
  assert.deepEqual(b.kropp.konflikter[0].nokler, ['tittel']);
  assert.equal(g.fil(IDX).tittel, 'Fra A underveis');
});

test('endring under Git-kallet i et annet felt: ny runde fletter, begge står', async () => {
  const g = git({ [IDX]: { tittel: 'Start', ingress: 'Gammel' } });
  const grunn = g.revisjon(IDX);
  g.foerPatch = (gg) => gg.skriv({ [IDX]: { tittel: 'Fra A underveis', ingress: 'Gammel' } });
  const b = await send({ page: 'index', edits: { ingress: 'Fra B' }, revisjoner: { [IDX]: grunn } });
  assert.equal(b.kode, 200);
  assert.deepEqual(g.fil(IDX), { tittel: 'Fra A underveis', ingress: 'Fra B' });
});

test('eldre klient uten revisjon: endring under Git-kallet blir ikke stille overskrevet', async () => {
  const g = git({ [IDX]: { tittel: 'Start', ingress: 'Gammel' } });
  g.foerPatch = (gg) => gg.skriv({ [IDX]: { tittel: 'Fra A underveis', ingress: 'Gammel' } });
  const b = await send({ page: 'index', edits: { ingress: 'Fra B' } });
  assert.equal(b.kode, 200);
  assert.deepEqual(g.fil(IDX), { tittel: 'Fra A underveis', ingress: 'Fra B' }, 'A sin tittel er beholdt');
});

test('eldre klient uten revisjon på samme felt: siste skriving vinner, som i dag (dokumentert)', async () => {
  const g = git({ [IDX]: { tittel: 'Start' } });
  await send({ page: 'index', edits: { tittel: 'Fra A' } });
  const b = await send({ page: 'index', edits: { tittel: 'Fra B' } });
  assert.equal(b.kode, 200);
  assert.equal(g.fil(IDX).tittel, 'Fra B');
});

test('flere sider: konflikt på én side avviser hele publiseringen', async () => {
  const g = git({ [IDX]: { show: ['a'] }, [EN]: { show_en: ['x'] } });
  const grunn = { [IDX]: g.revisjon(IDX), [EN]: g.revisjon(EN) };
  g.skriv({ [IDX]: { show: ['a'] }, [EN]: { show_en: ['fra A'] } });
  const foer = g.antallCommits();
  const b = await send({ sider: { index: { show: ['b'] }, en: { show_en: ['fra B'] } }, revisjoner: grunn });
  assert.equal(b.kode, 409);
  assert.deepEqual(b.kropp.konflikter.map((k) => k.fil), [EN]);
  assert.equal(g.antallCommits(), foer);
  assert.deepEqual(g.fil(IDX), { show: ['a'] }, 'index er ikke skrevet halvveis');
});

test('utdatert bygd HTML: revisjonen fra bygget er eldre enn Git, og overlappende felt gir konflikt', async () => {
  const g = git({ [IDX]: { tittel: 'Bygget' } });
  const bygget = g.revisjon(IDX);
  g.skriv({ [IDX]: { tittel: 'Publisert etter bygget' } });
  const b = await send({ page: 'index', edits: { tittel: 'Endret på gammel side' }, revisjoner: { [IDX]: bygget } });
  assert.equal(b.kode, 409);
  assert.equal(b.kropp.konflikter[0].naa.tittel, 'Publisert etter bygget');
});

test('nytt forsøk etter tapt svar lager ingen konflikt og ingen duplikat (side)', async () => {
  const g = git({ [IDX]: { tittel: 'Start' } });
  const grunn = g.revisjon(IDX);
  await send({ page: 'index', edits: { tittel: 'Ny' }, revisjoner: { [IDX]: grunn } });
  const igjen = await send({ page: 'index', edits: { tittel: 'Ny' }, revisjoner: { [IDX]: grunn } });
  assert.equal(igjen.kode, 200);
  assert.equal(g.fil(IDX).tittel, 'Ny');
});

test('nytt forsøk på nytt innlegg etter tapt svar lager ikke et -2-innlegg', async () => {
  const g = git({ [SAM]: [{ slug: 'gammel', tittel: 'Gammel' }] });
  const grunn = g.revisjon(SAM);
  const innlegg = { slug: 'sommerfest', tittel: 'Sommerfest', tekst: 'Hei' };
  const a = await send({ samling: { navn: 'aktuelt', handling: 'ny', innlegg }, revisjoner: { [SAM]: grunn } });
  assert.equal(a.kode, 200);
  const foer = g.antallCommits();
  const igjen = await send({ samling: { navn: 'aktuelt', handling: 'ny', innlegg }, revisjoner: { [SAM]: grunn } });
  assert.equal(igjen.kode, 200);
  assert.equal(igjen.kropp.slug, 'sommerfest');
  assert.equal(igjen.kropp.allerede, true);
  assert.equal(g.antallCommits(), foer);
  assert.equal(g.fil(SAM).length, 2);
});

test('samling: to klienter redigerer samme innlegg, B får 409 med innlegget slik det er nå', async () => {
  const g = git({ [SAM]: [{ slug: 'a', tittel: 'A' }, { slug: 'b', tittel: 'B' }] });
  const grunn = g.revisjon(SAM);
  await send({ samling: { navn: 'aktuelt', handling: 'oppdater', innlegg: { slug: 'a', tittel: 'A fra en' } }, revisjoner: { [SAM]: grunn } });
  const annet = await send({ samling: { navn: 'aktuelt', handling: 'oppdater', innlegg: { slug: 'b', tittel: 'B fra to' } }, revisjoner: { [SAM]: grunn } });
  assert.equal(annet.kode, 200, 'et annet innlegg i samme fil er ingen konflikt');
  const b = await send({ samling: { navn: 'aktuelt', handling: 'oppdater', innlegg: { slug: 'a', tittel: 'A fra to' } }, revisjoner: { [SAM]: grunn } });
  assert.equal(b.kode, 409);
  assert.deepEqual(b.kropp.konflikter[0], { fil: SAM, nokler: ['a'], naa: { a: { slug: 'a', tittel: 'A fra en' } } });
  assert.deepEqual(g.fil(SAM).map((p) => p.tittel), ['A fra en', 'B fra to']);
});

test('ugyldige revisjoner avvises med 400 før noe leses', async () => {
  const g = git({});
  for (const r of [[], 'x', { 'content/index.json': 'ikke-en-sha' }, { '../hemmelig.json': 'mangler' }]) {
    assert.equal((await send({ page: 'index', edits: { a: 1 }, revisjoner: r })).kode, 400);
  }
  assert.equal(g.kall.length, 0);
  assert.deepEqual(gyldigeRevisjoner(undefined), {});
});

test('konfliktSide og konfliktSamling: rene regler', () => {
  assert.deepEqual(konfliktSide({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 3, b: 4 }), ['a']);
  assert.deepEqual(konfliktSide({ a: 1 }, { a: 2 }, { a: 2 }), [], 'samme verdi er ingen konflikt');
  assert.deepEqual(konfliktSide(null, { a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } }), [], 'nokkelrekkefoelge teller ikke');
  assert.deepEqual(konfliktSamling([{ slug: 'a' }], [], { handling: 'slett', slug: 'a' }), { nokler: [], allerede: 'a' });
  assert.deepEqual(konfliktSamling([{ slug: 'a', t: 1 }], [], { handling: 'oppdater', innlegg: { slug: 'a', t: 2 } }), { nokler: ['a'], allerede: null }, 'slettet av andre er konflikt');
});

test('bygget skriver revisjonene i dist/admin/revisjoner.json, lik Git sin blob-sha', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const { build } = await import('../build/index.mjs');
  const rot = mkdtempSync(join(tmpdir(), 'rev-'));
  mkdirSync(join(rot, 'templates')); mkdirSync(join(rot, 'content'));
  writeFileSync(join(rot, 'templates/index.html'), '<!doctype html><html lang="nb"><body><h1 data-edit="tittel">Hei</h1></body></html>');
  writeFileSync(join(rot, 'templates/om.html'), '<!doctype html><html lang="nb"><body><p data-edit="tekst">Om</p></body></html>');
  writeFileSync(join(rot, 'content/index.json'), JSON.stringify({ tittel: 'Blåbær – æøå' }, null, 2));
  build({ rot });
  const r = JSON.parse(readFileSync(join(rot, 'dist/admin/revisjoner.json'), 'utf8'));
  assert.equal(r['content/index.json'], execFileSync('git', ['hash-object', join(rot, 'content/index.json')]).toString().trim());
  assert.equal(r['content/om.json'], 'mangler');
  assert.ok(!readFileSync(join(rot, 'dist/index.html'), 'utf8').includes(r['content/index.json']), 'revisjonen er ikke i offentlig HTML');
});
