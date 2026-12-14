// verktoy/kartlegg.mjs mot syntetiske prosjektmapper: manglende laasefil,
// ulik installert versjon, egen API-kode, samling og et mulig duplikat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { kartlegg, analyser, deklarert, rapport } from '../verktoy/kartlegg.mjs';

function prosjekt(rot, navn, { spes = 'github:lobitomaldito/oppskalert-admin#v1.4.0', lock = '1.4.0', installert = '1.4.0', api = {}, maler = {}, samlinger = [] } = {}) {
  const m = join(rot, navn);
  mkdirSync(join(m, 'templates'), { recursive: true });
  writeFileSync(join(m, 'package.json'), JSON.stringify({ name: navn, dependencies: { 'oppskalert-admin': spes } }));
  if (lock) writeFileSync(join(m, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/oppskalert-admin': { version: lock } } }));
  if (installert) {
    mkdirSync(join(m, 'node_modules/oppskalert-admin'), { recursive: true });
    writeFileSync(join(m, 'node_modules/oppskalert-admin/package.json'), JSON.stringify({ name: 'oppskalert-admin', version: installert }));
  }
  mkdirSync(join(m, 'api'), { recursive: true });
  writeFileSync(join(m, 'api/save.js'), "export { default } from 'oppskalert-admin/api/save.js';\n");
  for (const [f, t] of Object.entries(api)) writeFileSync(join(m, 'api', f), t);
  writeFileSync(join(m, 'templates/index.html'), maler.index || '<body data-page-key="index"><script src="/admin/edit.js" defer></script></body>');
  for (const s of samlinger) { mkdirSync(join(m, 'content/samlinger'), { recursive: true }); writeFileSync(join(m, 'content/samlinger', s + '.json'), '[]'); }
  return m;
}

function oyeblikk(rot) {
  const ut = {};
  (function gaa(d) { for (const f of readdirSync(d)) { const s = join(d, f); const st = statSync(s); if (st.isDirectory()) gaa(s); else ut[s] = st.mtimeMs + ':' + st.size; } })(rot);
  return ut;
}

test('deklarert versjon leses fra taggen, ellers merkes kilden', () => {
  assert.deepEqual(deklarert('github:lobitomaldito/oppskalert-admin#v1.9.3'), { versjon: '1.9.3', kilde: 'tagg' });
  assert.deepEqual(deklarert('github:lobitomaldito/oppskalert-admin'), { versjon: null, kilde: 'uten tagg' });
  assert.deepEqual(deklarert('file:../oppskalert-admin'), { versjon: null, kilde: 'lokal sti' });
});

test('manglende låsefil, ulik installert versjon og egen API-kode blir avvik og funn', () => {
  const rot = mkdtempSync(join(tmpdir(), 'kart-'));
  prosjekt(rot, 'Uten laas', { lock: null });
  prosjekt(rot, 'Ulik', { spes: 'github:lobitomaldito/oppskalert-admin#v1.9.3', lock: '1.9.3', installert: '1.4.0' });
  prosjekt(rot, 'Egen api', { api: { 'kontakt.js': 'export default function h(req, res) { res.end("ok"); }\n', 'instagram.js': "export { default } from 'oppskalert-admin/api/instagram.js';\n" } });
  prosjekt(rot, 'Samling', { samlinger: ['aktuelt'], maler: { index: '<ul data-editable-list="show" data-panel="Show"></ul><form data-panel-nyhetsbrev></form><script src="/admin/edit.js"></script>' } });
  prosjekt(rot, 'Samling Ny');
  mkdirSync(join(rot, 'Uten pakke'));
  writeFileSync(join(rot, 'Uten pakke/package.json'), '{"name":"x"}');

  const foer = oyeblikk(rot);
  const k = kartlegg(rot);
  assert.deepEqual(oyeblikk(rot), foer, 'kartleggingen skal ikke skrive noe');

  const finn = (n) => k.rader.find((r) => r.navn === n);
  assert.equal(k.rader.length, 5);
  assert.deepEqual(finn('Uten laas').avvik, ['mangler låsefil']);
  assert.deepEqual(finn('Ulik').avvik, ['installert 1.4.0, deklarert 1.9.3']);
  assert.deepEqual(finn('Egen api').egneApi, ['kontakt.js']);
  assert.deepEqual(finn('Egen api').pakkeApi.sort(), ['instagram.js', 'save.js']);
  assert.ok(finn('Egen api').moduler.includes('instagram'));
  assert.deepEqual(finn('Samling').samlinger, ['aktuelt']);
  assert.deepEqual(finn('Samling').moduler, ['panel', 'nyhetsbrev']);
  assert.deepEqual(k.duplikater, [{ grunn: 'likt navn', navn: ['Samling', 'Samling Ny'] }]);
  assert.match(rapport(k), /\| 1\.4\.0 \| 4 \|/);
});

test('en mal uten edit.js og et prosjekt uten node_modules blir avvik', () => {
  const rot = mkdtempSync(join(tmpdir(), 'kart-'));
  const m = prosjekt(rot, 'Halv', { installert: null, maler: { index: '<body></body>' } });
  assert.deepEqual(analyser(m).avvik, ['ikke installert', 'malene laster ikke edit.js']);
});

test('status fra ringeappen kobles paa mappenavn, ellers ukjent', () => {
  const rot = mkdtempSync(join(tmpdir(), 'kart-'));
  prosjekt(rot, 'Solgt kunde');
  prosjekt(rot, 'Demo uten kobling');
  const k = kartlegg(rot, { sold: ['solgt kunde '] });
  assert.deepEqual(k.rader.map((r) => [r.navn, r.status]), [['Demo uten kobling', 'ukjent'], ['Solgt kunde', 'sold']]);
  assert.match(rapport(k), /\| sold \| 1 \| 1\.4\.0 \(1\) \|/);
});
