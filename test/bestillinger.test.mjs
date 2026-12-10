// test/bestillinger.test.mjs
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import bestillinger from '../api/bestillinger.js';
import { nullstill as nullstillPin } from '../api/_rateLimit.mjs';
import { parse } from 'node-html-parser';
import { lesPanel, lagPanel } from '../build/panel.mjs';

let kall;
const ekteFetch = globalThis.fetch;
beforeEach(() => {
  nullstillPin();
  kall = [];
  Object.assign(process.env, { GITHUB_REPO: 'meg/side', ADMIN_PIN: '123456', SUPABASE_URL: 'https://sb', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' });
  globalThis.fetch = async (url, init = {}) => {
    kall.push({ url: String(url), metode: init.method || 'GET', kropp: init.body && JSON.parse(init.body) });
    return new Response((init.method || 'GET') === 'GET' ? '[]' : '', { status: 200 });
  };
});
afterEach(() => { globalThis.fetch = ekteFetch; });

const post = async (body) => {
  const r = { kode: 0, kropp: null };
  r.status = (k) => { r.kode = k; return r; };
  r.json = (b) => { r.kropp = b; return r; };
  await bestillinger({ method: 'POST', body, headers: { 'x-vercel-forwarded-for': '9.9.9.9' }, socket: {} }, r);
  return r;
};

test('uten riktig PIN slipper ingen inn', async () => {
  assert.equal((await post({ pin: 'feil', handling: 'liste' })).kode, 401);
  assert.equal(kall.length, 0);
});

test('lista viser bare betalte og sendte for denne siden', async () => {
  const res = await post({ pin: '123456', handling: 'liste' });
  assert.equal(res.kode, 200);
  assert.match(kall[0].url, /side=eq\.meg%2Fside&status=in\.\(betalt,sendt\)/);
});

test('sendt merker bare en betalt bestilling på denne siden', async () => {
  assert.equal((await post({ pin: '123456', handling: 'sendt', id: 'x' })).kode, 400);
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal((await post({ pin: '123456', handling: 'sendt', id })).kode, 200);
  assert.equal(kall.at(-1).metode, 'PATCH');
  assert.match(kall.at(-1).url, new RegExp(`id=eq\\.${id}&side=eq\\.meg%2Fside&status=eq\\.betalt`));
  assert.equal(kall.at(-1).kropp.status, 'sendt');
});

test('data-panel-bestillinger gir fanen Bestillinger', () => {
  assert.equal(lagPanel([lesPanel(parse('<p>Hei</p>'), 'om')]).bestillinger, false);
  assert.equal(lagPanel([lesPanel(parse('<form data-panel-bestillinger></form>'), 'bok')]).bestillinger, true);
});
