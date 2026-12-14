// verktoy/driftsoversikt.mjs mot syntetiske prosjektmapper: versjonsstatus,
// tilpasninger, dubletter, skjulte mapper, lekkasje og like kjøringer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { driftsoversikt, skrivRapport, csv, versjonsstatus, vask } from '../verktoy/driftsoversikt.mjs';

const GH = 'github:lobitomaldito/oppskalert-admin';
const LOST = 'git+ssh://git@github.com/lobitomaldito/oppskalert-admin.git#0123456789abcdef0123456789abcdef01234567';
// Satt sammen her så regelvakten ikke tar testdataen for en ekte fontlenke.
const TREDJEPARTSFONT = 'https://fonts.' + 'googleapis' + '.com/css2?family=X';

function prosjekt(rot, navn, { spes = GH + '#v1.4.0', lock = '1.4.0', resolved = LOST, installert = '1.4.0', mal, filer = {} } = {}) {
  const m = join(rot, navn);
  mkdirSync(join(m, 'templates'), { recursive: true });
  writeFileSync(join(m, 'package.json'), JSON.stringify({ name: navn.split('/').pop().toLowerCase().replace(/\W+/g, '-'), dependencies: { 'oppskalert-admin': spes } }));
  if (lock) writeFileSync(join(m, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/oppskalert-admin': { version: lock, resolved } } }));
  if (installert) {
    mkdirSync(join(m, 'node_modules/oppskalert-admin'), { recursive: true });
    writeFileSync(join(m, 'node_modules/oppskalert-admin/package.json'), JSON.stringify({ version: installert }));
  }
  mkdirSync(join(m, 'api'), { recursive: true });
  writeFileSync(join(m, 'api/save.js'), "export { default } from 'oppskalert-admin/api/save.js';\n");
  writeFileSync(join(m, 'templates/index.html'), mal || `<html><body data-page-key="index"><h1 data-edit="tittel">${navn}</h1><script src="/admin/edit.js" defer></script></body></html>`);
  for (const [f, t] of Object.entries(filer)) { mkdirSync(join(m, f, '..'), { recursive: true }); writeFileSync(join(m, f), t); }
  return m;
}

function oyeblikk(rot) {
  const ut = {};
  (function gaa(d) { for (const f of readdirSync(d)) { const s = join(d, f); const st = statSync(s); if (st.isDirectory()) gaa(s); else ut[s] = st.mtimeMs + ':' + st.size; } })(rot);
  return ut;
}

const rad = (o, navn) => o.rader.find((r) => r.prosjekt === navn);

test('versjonsstatus skiller ukjent, lokal og bekreftet aktiv', () => {
  const r = (a) => versjonsstatus({ deklarert: null, kilde: 'uten tagg', laast: null, installert: null, ...a });
  assert.deepEqual(r({ deklarert: '1.4.0', laast: { versjon: '1.4.0', resolved: LOST } }), { versjon: '1.4.0', status: 'bekreftet aktiv', grunn: '' });
  assert.equal(r({ deklarert: '1.3.0', laast: { versjon: '0.1.0', resolved: LOST } }).status, 'bekreftet aktiv', 'v1.3.0 har versjonsfeltet 0.1.0');
  assert.equal(r({ deklarert: '1.9.3', laast: { versjon: '1.4.0', resolved: LOST } }).status, 'lokal');
  assert.equal(r({ deklarert: '1.9.3' }).status, 'lokal');
  assert.equal(r({ kilde: 'lokal sti', laast: { versjon: '1.14.0', resolved: '../oppskalert-admin' } }).status, 'lokal');
  assert.equal(r({ installert: { versjon: '1.14.0', symlenke: true } }).status, 'lokal');
  assert.deepEqual(r({}), { versjon: null, status: 'ukjent', grunn: 'ingen tagg, låsefil eller installert pakke' });
});

test('tilpasninger, dubletter og skjulte mapper', () => {
  const rot = mkdtempSync(join(tmpdir(), 'drift-'));
  prosjekt(rot, 'Tilpasset', { filer: {
    'templates/admin.html': '<h1>egen</h1>',
    'static/admin/egen-edit.js': '// egen',
    'vercel.json': JSON.stringify({ rewrites: [{ source: '/admin/(.*)', destination: '/x' }], headers: [{ source: '/(.*)', headers: [] }] }),
    'api/kontakt.js': 'export default function h() {}\n'
  } });
  const kunde = prosjekt(rot, 'Kunde');
  mkdirSync(join(rot, 'Arkiv'));
  cpSync(kunde, join(rot, 'Arkiv/Kunde'), { recursive: true });
  cpSync(kunde, join(rot, '.skjult kopi'), { recursive: true });
  mkdirSync(join(rot, '.cache'));
  cpSync(kunde, join(rot, '.cache/Kunde'), { recursive: true });
  prosjekt(rot, 'Ukjent', { spes: GH, lock: null, installert: null, mal: '<body></body>' });

  const o = driftsoversikt(rot, { doctor: false });
  assert.deepEqual(o.rader.map((r) => r.prosjekt), ['Arkiv/Kunde', 'Kunde', 'Tilpasset', 'Ukjent'], 'skjulte mapper hoppes over');
  assert.deepEqual(rad(o, 'Tilpasset').tilpasninger, [
    'egen adminrute (templates/admin.html)', 'egne editorfiler (static/admin/egen-edit.js)',
    'vercel.json berører /admin (rewrites)', 'egne API-filer (kontakt.js)'
  ]);
  assert.equal(rad(o, 'Tilpasset').nesteHandling, 'Egen gjennomgang før oppgradering');
  assert.deepEqual(rad(o, 'Kunde').duplikat, ['Arkiv/Kunde']);
  assert.deepEqual(rad(o, 'Arkiv/Kunde').duplikat, ['Kunde']);
  assert.equal(rad(o, 'Kunde').nesteHandling, 'Avklar hvilken kopi som er i bruk');
  assert.equal(rad(o, 'Ukjent').versjonsstatus, 'ukjent');
  assert.equal(rad(o, 'Ukjent').nesteHandling, 'Finn versjonen for hånd');
  assert.equal(rad(o, 'Kunde').sisteKontroll, '');
  assert.equal(rad(o, 'Kunde').doctor, null);
});

test('rapporten lekker ikke nøkler, skjemadata eller kundeinnhold', () => {
  const rot = mkdtempSync(join(tmpdir(), 'drift-'));
  const HEMMELIG = ['hemmelig-servicenokkel-123', 'ghp_hemmeligtoken456', 'ola.nordmann@eksempel.no', '+47 912 34 567', 'Kari Pasient', 'Privat behandlingsnotat', 'tokenilaas789'];
  prosjekt(rot, 'Lekk', {
    spes: 'git+https://ghp_hemmeligtoken456@github.com/lobitomaldito/oppskalert-admin.git',
    resolved: 'git+https://x:tokenilaas789@github.com/lobitomaldito/oppskalert-admin.git#abc',
    mal: `<html><head><link href="${TREDJEPARTSFONT}" rel="stylesheet"></head><body data-page-key="index"><p>Privat behandlingsnotat for Kari Pasient</p><script src="/admin/edit.js"></script></body></html>`,
    filer: {
      '.env': 'SUPABASE_SERVICE_ROLE_KEY=hemmelig-servicenokkel-123\nGITHUB_TOKEN=ghp_hemmeligtoken456\n',
      '.env.local': 'ADMIN_PIN=hemmelig-servicenokkel-123\n',
      'content/index.json': JSON.stringify({ tittel: 'Privat behandlingsnotat', epost: 'ola.nordmann@eksempel.no' }),
      'content/skjema-svar.json': JSON.stringify([{ navn: 'Kari Pasient', telefon: '+47 912 34 567', melding: 'Privat behandlingsnotat' }]),
      'data/henvendelser.csv': 'navn,epost\nKari Pasient,ola.nordmann@eksempel.no\n',
      '.vercel/project.json': JSON.stringify({ projectId: 'prj_hemmelig-servicenokkel-123', orgId: 'team_x', projectName: 'lekk' })
    }
  });
  const o = driftsoversikt(rot);
  const r = rad(o, 'Lekk');
  assert.ok(r.doctor.feil > 0, 'doctor skal ha kjørt og funnet tredjepartsfonten');
  assert.ok(r.doctor.regler.includes('ingen-google-fonts'));
  assert.equal(r.nesteHandling, 'Rett doctor-feil først');
  assert.equal(r.deklarert, 'git+https://github.com/lobitomaldito/oppskalert-admin.git', 'spesifikasjonen vises uten token');
  const ut = skrivRapport(o, mkdtempSync(join(tmpdir(), 'drift-ut-')));
  for (const f of ['driftsoversikt.csv', 'driftsoversikt.html', 'driftsoversikt.json']) {
    const tekst = readFileSync(join(ut, f), 'utf8');
    for (const h of HEMMELIG) assert.ok(!tekst.includes(h), `${f} inneholder «${h}»`);
  }
  assert.equal(vask('https://bruker:pw@host/x'), 'https://host/x');
});

test('to kjøringer med like data gir likt resultat bortsett fra tidspunkt, og prosjektene røres ikke', () => {
  const rot = mkdtempSync(join(tmpdir(), 'drift-'));
  prosjekt(rot, 'A');
  prosjekt(rot, 'B ny', { spes: GH + '#v1.9.3', lock: null, filer: { 'content/samlinger/blogg.json': '[]' } });
  prosjekt(rot, 'B', { spes: GH + '#v1.9.3', lock: '1.9.3', installert: '1.9.3' });
  prosjekt(rot, 'C', { spes: 'file:../oppskalert-admin', lock: null });
  const foer = oyeblikk(rot);
  const kjor = (iso) => {
    const ut = skrivRapport(driftsoversikt(rot, { naa: new Date(iso) }), mkdtempSync(join(tmpdir(), 'drift-ut-')));
    return Object.fromEntries(['csv', 'html', 'json'].map((e) => [e, readFileSync(join(ut, 'driftsoversikt.' + e), 'utf8').replaceAll(iso, 'TID')]));
  };
  const en = kjor('2026-12-14T08:00:00.000Z');
  const to = kjor('2026-12-15T09:30:00.000Z');
  assert.deepEqual(en, to);
  assert.deepEqual(oyeblikk(rot), foer, 'driftsoversikten skal ikke skrive i prosjektmappene');
  assert.match(en.csv, /^prosjekt,versjon,versjonsstatus,/);
  assert.match(en.html, /<input id="sok"/);
  assert.doesNotMatch(en.html, /<script src=|<link [^>]*href="http|@import|fetch\(/, 'ingen eksterne skript, fonter eller kall');
});

test('doctor kan hoppes over, begrenses og hentes fra forrige kjøring; --ut kan ikke ligge i rot', () => {
  const rot = mkdtempSync(join(tmpdir(), 'drift-'));
  prosjekt(rot, 'Alfa');
  prosjekt(rot, 'Beta');
  const forste = driftsoversikt(rot, { doctorFor: ['alf'], naa: new Date('2026-12-01T00:00:00.000Z') });
  assert.equal(rad(forste, 'Alfa').sisteKontroll, '2026-12-01T00:00:00.000Z');
  assert.equal(typeof rad(forste, 'Alfa').doctor.feil, 'number');
  assert.equal(rad(forste, 'Beta').doctor, null);
  const andre = driftsoversikt(rot, { doctor: false, forrige: JSON.parse(JSON.stringify(forste)) });
  assert.deepEqual(rad(andre, 'Alfa').doctor, rad(forste, 'Alfa').doctor);
  assert.equal(rad(andre, 'Alfa').sisteKontroll, '2026-12-01T00:00:00.000Z');
  assert.throws(() => skrivRapport(andre, join(rot, 'rapport')), /utenfor prosjektmappene/);
  assert.throws(() => skrivRapport(andre, rot), /utenfor prosjektmappene/);
});

test('CSV setter anførselstegn rundt komma og nøytraliserer formler', () => {
  const x = { prosjekt: '=Hei, "du"', versjon: '1.4.0', versjonsstatus: 'lokal', versjonsgrunn: '', deklarert: '', laast: '', installert: '', moduler: [], samlinger: [], tilpasninger: [], vercel: 'nei', duplikat: [], avvik: [], sisteKontroll: '', doctor: null, nesteHandling: 'Ingen' };
  assert.match(csv({ rader: [x] }).split('\n')[1], /^"'=Hei, ""du""",1\.4\.0,lokal/);
});
