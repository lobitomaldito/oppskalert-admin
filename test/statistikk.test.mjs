// test/statistikk.test.mjs
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import statistikk, { nullstill } from '../api/statistikk.js';
import { nullstill as nullstillPin } from '../api/_rateLimit.mjs';

let kall;
const ekteFetch = globalThis.fetch;
const ekteEnv = { ...process.env };
beforeEach(() => {
  nullstill(); nullstillPin();
  kall = [];
  Object.assign(process.env, { ADMIN_PIN: '123456', VERCEL_STATISTIKK_TOKEN: 'tok', VERCEL_PROJECT_ID: 'prj_1', VERCEL_PROJECT_PRODUCTION_URL: 'www.kunde.no' });
  delete process.env.STATISTIKK_DOMENE;
  globalThis.fetch = async (url, init = {}) => {
    const kropp = init.body ? JSON.parse(init.body) : null;
    kall.push({ url: String(url), kropp, auth: init.headers && init.headers.Authorization });
    if (String(url).includes('/v9/projects/')) return Response.json({ accountId: 'team_1' });
    const g = (kropp.groupBy || [])[0];
    const v = kropp.aggregation === 'unique/visitor_id' ? 'vercel_analytics_pageview_count_unique_visitor_id' : 'vercel_analytics_pageview_count_sum';
    if (g) return Response.json({ summary: [{ [v]: 9, [g]: g === 'request_path' ? '/' : '' }, { [v]: 3, [g]: 'x' }] });
    return Response.json({ summary: [{ [v]: 40 }], data: [{ timestamp: '2026-12-06T23:00:00.000Z', [v]: 12 }, { timestamp: '2026-12-07T23:00:00.000Z', [v]: null }] });
  };
});
afterEach(() => { globalThis.fetch = ekteFetch; process.env = { ...ekteEnv }; });

function lagRes() {
  const r = { kode: 0, kropp: null };
  r.status = (k) => { r.kode = k; return r; };
  r.json = (b) => { r.kropp = b; return r; };
  return r;
}
const post = async (body) => {
  const res = lagRes();
  await statistikk({ method: 'POST', body, headers: { 'x-vercel-forwarded-for': '9.9.9.9' }, socket: {} }, res);
  return res;
};

test('feil PIN gir 401 og spør ikke Vercel', async () => {
  const res = await post({ pin: 'feil', dager: 30 });
  assert.equal(res.kode, 401);
  assert.equal(kall.length, 0);
});

test('uten token: ikke-koblet, ingen kall', async () => {
  delete process.env.VERCEL_STATISTIKK_TOKEN;
  const res = await post({ pin: '123456' });
  assert.deepEqual([res.kode, res.kropp.ok, res.kropp.kode], [200, false, 'ikke-koblet']);
  assert.equal(kall.length, 0);
});

test('henter tallene for produksjonsdomenet med og uten www', async () => {
  const res = await post({ pin: '123456', dager: 7 });
  assert.equal(res.kode, 200);
  const k = res.kropp;
  assert.deepEqual([k.ok, k.dager, k.besokende, k.forrige, k.visninger], [true, 7, 40, 40, 40]);
  assert.deepEqual(k.perDag, [{ dato: '2026-12-07', besokende: 12 }, { dato: '2026-12-08', besokende: 0 }]);
  assert.deepEqual(k.sider[0], { sti: '/', visninger: 9 });
  assert.deepEqual(k.kilder[0], { kilde: '', visninger: 9 });
  const sporring = kall.find((x) => x.kropp);
  assert.equal(sporring.kropp.filter, "request_hostname eq 'kunde.no' or request_hostname eq 'www.kunde.no'");
  assert.deepEqual(sporring.kropp.scope, { type: 'project', ownerId: 'team_1', projectIds: ['prj_1'] });
  assert.equal(sporring.auth, 'Bearer tok');
});

test('ukjent periode blir 30 dager, og svaret mellomlagres', async () => {
  await post({ pin: '123456', dager: 365 });
  const antall = kall.length;
  const res = await post({ pin: '123456', dager: 365 });
  assert.equal(res.kropp.dager, 30);
  assert.equal(kall.length, antall);
});

test('domene med rare tegn slipper aldri inn i filteret', async () => {
  process.env.STATISTIKK_DOMENE = "kunde.no' or 1 eq 1";
  const res = await post({ pin: '123456' });
  assert.equal(res.kropp.kode, 'ikke-koblet');
  assert.equal(kall.length, 0);
});

test('Vercel-feil gir 502 med norsk melding', async () => {
  globalThis.fetch = async () => new Response('nei', { status: 403 });
  const res = await post({ pin: '123456' });
  assert.equal(res.kode, 502);
  assert.match(res.kropp.feil, /Vercel/);
});
