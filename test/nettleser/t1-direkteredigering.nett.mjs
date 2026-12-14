// T1 og T4 for direkteredigering (edit.js) paa testprosjekt A.
// Testene beskriver oensket oppfoersel. Det som feiler i v1.13.0, er merket
// todo med kortet som skal rette det, og teller ikke som feil i kjoeringen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { malKnapper, startProsjekt, aapne, lukkAlle, loggInn, lagringer, bilde } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('a-enkel'); });
after(async () => { await lukkAlle(); p.stopp(); });

async function redigerA(side) {
  await side.waitForSelector('.adm');
  await side.click('[data-act="toggle"]');
  await side.click('h1[data-edit="tittel"]');
  await side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await side.keyboard.type('Ny tittel fra testen');
  await side.click('[data-editable-list="tjenester"] [data-list-item]:first-child .adm-list__ctrl [data-a="down"]');
  return {
    tittel: await side.textContent('h1[data-edit="tittel"]'),
    rekke: await side.$$eval('[data-editable-list="tjenester"] [data-list-field="navn"]', (e) => e.map((x) => x.textContent))
  };
}

test('T1 førbilder: A i redigering, 1440 og 390 px', async (t) => {
  for (const bredde of [1440, 390]) {
    const n = await aapne({ bredde, hoyde: bredde === 390 ? 844 : 900 });
    await loggInn(n.side, p.url + '/');
    await n.side.waitForSelector('.adm');
    await n.side.click('[data-act="toggle"]');
    await bilde(n.side, `t1-a-redigering-${bredde}`);
    t.diagnostic(`${bredde} px: ${JSON.stringify(await malKnapper(n.side, '.adm'))}`);
    await n.lukk();
  }
});

test('T1: ingen lagring til Git før Publiser, også ved omlasting', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await redigerA(n.side);
  await n.side.reload();
  await n.side.waitForSelector('.adm');
  assert.deepEqual(lagringer(n.nett), []);
  await n.lukk();
});

test('T1: tittel og listerekkefølge overlever omlasting', { todo: 'kjent feil i v1.13.0, rettes i 03 og 04' }, async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  const foer = await redigerA(n.side);
  assert.equal(foer.tittel, 'Ny tittel fra testen');
  await bilde(n.side, 't1-a-redigert-foer-omlasting-1440');
  await n.side.reload();
  await n.side.waitForSelector('.adm');
  await bilde(n.side, 't1-a-etter-omlasting-1440');
  // Kontrakten: etter verifisert innlogging tilbys «Fortsett». Uten den
  // knappen er arbeidet borte, og det er feilen som gjenskapes her.
  const fortsett = n.side.getByRole('button', { name: 'Fortsett' });
  assert.ok(await fortsett.count(), 'ingen «Fortsett» etter omlasting: tittel og liste er tilbake til originalen');
  await fortsett.click();
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), foer.tittel);
  await n.lukk();
});

for (const inngang of ['verktøylinjen', 'bunnteksten']) {
  test(`T4: Logg ut fra ${inngang} med ulagret arbeid varsler først`, { todo: 'kjent feil i v1.13.0, rettes i 03 og 04' }, async () => {
    const n = await aapne();
    await loggInn(n.side, p.url + '/');
    await redigerA(n.side);
    if (inngang === 'verktøylinjen') await n.side.click('[data-act="logout"]');
    else await n.side.click('.footer__admin-link');
    await n.side.waitForLoadState('load');
    assert.ok(n.dialoger.length > 0, `ingen advarsel: Logg ut fra ${inngang} kastet tittel og liste uten å spørre`);
    await n.lukk();
  });
}

for (const [kode, svar] of [[500, { ok: false, error: 'Intern feil i testen.' }], [413, { ok: false, error: 'Publiseringen er for stor (testsvar).' }], [0, null]]) {
  test(`T4: Publiser med svar ${kode || 'frakoblet'} gir norsk beskjed og beholder teksten på siden`, async () => {
    const n = await aapne();
    await loggInn(n.side, p.url + '/');
    await n.side.route('**/api/save', (r) => {
      const k = r.request().postDataJSON();
      if (k && k.les !== undefined) return r.continue();
      return kode ? r.fulfill({ status: kode, contentType: 'application/json', body: JSON.stringify(svar) }) : r.abort('internetdisconnected');
    });
    await redigerA(n.side);
    await n.side.click('[data-act="publish"]');
    await n.side.waitForFunction(() => /✗/.test(document.querySelector('.adm__status').textContent));
    const status = await n.side.textContent('.adm__status');
    assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), 'Ny tittel fra testen');
    assert.match(status, /✗/);
    if (kode) assert.match(status, kode === 500 ? /Intern feil/ : /for stor/);
    n.status = status;
    await n.lukk();
  });
}

test('T4: frakoblet Publiser gir en beskjed på norsk', { todo: 'kjent feil i v1.13.0: viser «✗ TypeError: Failed to fetch». Rettes i 04 og 07' }, async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.route('**/api/save', (r) => (r.request().postDataJSON() || {}).les !== undefined ? r.continue() : r.abort('internetdisconnected'));
  await redigerA(n.side);
  await n.side.click('[data-act="publish"]');
  await n.side.waitForFunction(() => /✗/.test(document.querySelector('.adm__status').textContent));
  const status = await n.side.textContent('.adm__status');
  assert.doesNotMatch(status, /TypeError|Failed to fetch|Load failed|NetworkError/, `statuslinja viser: ${status}`);
  await n.lukk();
});
