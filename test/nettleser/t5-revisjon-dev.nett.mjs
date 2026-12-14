// T5 mot den lokale dev-serveren (oppdrag 07): samme revisjonsregler som
// api/save.js, saa det kunden proever lokalt oppfoerer seg som i produksjon.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startProsjekt, PIN } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('a-enkel'); });
after(() => p.stopp());

const post = async (kropp) => {
  const r = await fetch(p.url + '/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN, ...kropp }) });
  return { kode: r.status, kropp: await r.json() };
};
const IDX = 'content/index.json';

test('dev: revisjonen fra bygget stemmer med lesingen', async () => {
  const bygget = await (await fetch(p.url + '/admin/revisjoner.json')).json();
  const lest = await post({ les: 'index' });
  assert.equal(bygget[IDX], lest.kropp.revisjon);
});

test('dev: A først, B etterpå på samme felt gir 409 og ingen skriving', async () => {
  const grunn = (await post({ les: 'index' })).kropp.revisjon;
  const a = await post({ page: 'index', edits: { tittel: 'Fra A' }, revisjoner: { [IDX]: grunn } });
  assert.equal(a.kode, 200);
  const b = await post({ page: 'index', edits: { tittel: 'Fra B', ingress: 'B' }, revisjoner: { [IDX]: grunn } });
  assert.equal(b.kode, 409);
  assert.deepEqual(b.kropp.konflikter, [{ fil: IDX, nokler: ['tittel'], naa: { tittel: 'Fra A' } }]);
  const etter = (await post({ les: 'index' })).kropp;
  assert.equal(etter.innhold.tittel, 'Fra A');
  assert.equal(etter.innhold.ingress, undefined, 'ingenting fra B ble skrevet');
  const igjen = await post({ page: 'index', edits: { ingress: 'B' }, revisjoner: b.kropp.revisjoner });
  assert.equal(igjen.kode, 200);
  assert.equal(igjen.kropp.revisjoner[IDX], (await post({ les: 'index' })).kropp.revisjon);
});
