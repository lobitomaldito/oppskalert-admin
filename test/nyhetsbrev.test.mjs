// test/nyhetsbrev.test.mjs
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import nyhetsbrev, { nullstill } from '../api/nyhetsbrev.js';
import { nullstill as nullstillPin } from '../api/_rateLimit.mjs';

let kall;
const ekteFetch = globalThis.fetch;
beforeEach(() => {
  nullstill(); nullstillPin();
  kall = [];
  Object.assign(process.env, { GITHUB_REPO: 'meg/side', ADMIN_PIN: '123456', SUPABASE_URL: 'https://sb', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' });
  globalThis.fetch = async (url, init = {}) => {
    kall.push({ url: String(url), metode: init.method || 'GET', kropp: init.body && JSON.parse(init.body) });
    const kropp = (init.method || 'GET') === 'GET' ? JSON.stringify([{ id: 'a', navn: 'Kari' }]) : '';
    return new Response(kropp, { status: init.method === 'POST' ? 201 : 200 });
  };
});
afterEach(() => { globalThis.fetch = ekteFetch; });

function lagRes() {
  const r = { kode: 0, kropp: null };
  r.status = (k) => { r.kode = k; return r; };
  r.json = (b) => { r.kropp = b; return r; };
  return r;
}
const post = async (body, ip = '9.9.9.9') => {
  const res = lagRes();
  await nyhetsbrev({ method: 'POST', body, headers: { 'x-vercel-forwarded-for': ip }, socket: {} }, res);
  return res;
};

test('påmelding lagres med siden, små bokstaver og uten duplikat', async () => {
  const res = await post({ epost: ' Kari@Example.NO ', sprak: 'en', _t: 8000 });
  assert.deepEqual([res.kode, res.kropp], [200, { ok: true }]);
  assert.equal(kall[0].url, 'https://sb/rest/v1/nyhetsbrev?on_conflict=side,epost');
  assert.deepEqual(kall[0].kropp, { side: 'meg/side', epost: 'kari@example.no', sprak: 'en' });
});

test('ugyldig adresse gir 400 og lagrer ingenting', async () => {
  const res = await post({ epost: 'kari@', _t: 8000 });
  assert.equal(res.kode, 400);
  assert.equal(kall.length, 0);
});

test('honningkrukke og for rask utfylling gir ok uten lagring', async () => {
  assert.equal((await post({ epost: 'a@b.no', nettside: 'x' })).kode, 200);
  assert.equal((await post({ epost: 'a@b.no', _t: 200 })).kode, 200);
  assert.equal(kall.length, 0);
});

test('uten gyldig _t er skjemaet postet utenom scriptet: avvises, ingenting lagres', async () => {
  for (const _t of [undefined, 'abc']) assert.equal((await post({ epost: 'a@b.no', _t })).kode, 400);
  assert.equal(kall.length, 0);
});

test('panelet trenger riktig PIN, lister og fjerner', async () => {
  assert.equal((await post({ pin: 'feil', handling: 'liste' })).kode, 401);
  const res = await post({ pin: '123456', handling: 'liste' });
  assert.equal(res.kode, 200);
  assert.match(kall.at(-1).url, /nyhetsbrev\?side=eq\.meg%2Fside/);
  assert.equal((await post({ pin: '123456', handling: 'fjern', id: 'x' })).kode, 400);
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal((await post({ pin: '123456', handling: 'fjern', id })).kode, 200);
  assert.equal(kall.at(-1).metode, 'DELETE');
});

test('adresser som starter som en regnearkformel avvises', async () => {
  for (const epost of ['=cmd@x.no', '+1@x.no', '-a@x.no', 'a"b@x.no']) assert.equal((await post({ epost, _t: 8000 }, epost)).kode, 400);
  assert.equal(kall.length, 0);
});
