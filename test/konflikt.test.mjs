// editor/konflikt.js (oppdrag 07): ES5-krav og anvend() uten nettleser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const JS = readFileSync(new URL('../editor/konflikt.js', import.meta.url), 'utf8');

test('ES5 og ingen tankestrek', () => {
  const kode = JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/=>/.test(kode), false);
  assert.equal(/\b(let|const)\s/.test(kode), false);
  assert.equal(/`/.test(kode), false);
  assert.equal(JS.includes(String.fromCharCode(0x2014)), false);
});

test('anvend dropper felt der kunden valgte den publiserte versjonen', () => {
  const rot = { document: {} };
  vm.runInNewContext(JS, { window: rot });
  const ut = rot.oppskalertKonflikt.anvend({ tittel: 'Min', ingress: 'Min', tekst: 'Min' }, 'content/index.json',
    { 'content/index.json': { tittel: 'deres', ingress: 'mine' } });
  assert.deepEqual(JSON.parse(JSON.stringify(ut)), { ingress: 'Min', tekst: 'Min' });
  assert.deepEqual(JSON.parse(JSON.stringify(rot.oppskalertKonflikt.anvend({ a: 1 }, 'x', null))), { a: 1 });
});
