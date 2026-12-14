// T1 og T4 for direkteredigering (edit.js) paa testprosjekt A.
// Testene beskriver oensket oppfoersel. Kort 01 merket feilene i v1.13.0 som
// todo. Kort 04 koblet utkastmodulen til edit.js og fjernet merkene. A har
// ingen panel.json, saa alt her gjelder ogsaa en side uten kontrollpanel.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { malKnapper, startProsjekt, aapne, lukkAlle, loggInn, lagringer, bilde } from './_felles.mjs';

let p;
before(async () => { p = await startProsjekt('a-enkel'); });
after(async () => { await lukkAlle(); p.stopp(); });

const rekke = (side) => side.$$eval('[data-editable-list="tjenester"] [data-list-field="navn"]', (e) => e.map((x) => x.textContent));
const tittel = (side) => side.textContent('h1[data-edit="tittel"]');
const utkastNokler = (side) => side.evaluate(() => Object.keys(sessionStorage).filter((k) => k.indexOf('oppskalert-utkast:') === 0));
const utkastet = (side) => side.evaluate(() => {
  const k = Object.keys(sessionStorage).find((x) => x.indexOf('oppskalert-utkast:') === 0);
  return k ? JSON.parse(sessionStorage.getItem(k)).felt : null;
});
const ORIGINAL = { tittel: 'Ferskt brød hver morgen', rekke: ['Grovbrød', 'Kanelsnurr', 'Surdeig'] };
// 1x1 png, nok til aa gaa gjennom prepImage uten krymping.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function skrivTittel(side, tekst) {
  await side.click('h1[data-edit="tittel"]');
  await side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await side.keyboard.type(tekst);
}

async function lastPaaNytt(side) {
  await side.reload();
  await side.waitForSelector('.adm');
}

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

test('T1: tittel og listerekkefølge overlever omlasting', async () => {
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
  assert.match(await n.side.textContent('.adm-utkast'), /i dag kl\. \d\d:\d\d.*«Testbakeriet Solstreif» \(\/\)/);
  await fortsett.click();
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), foer.tittel);
  assert.deepEqual(await rekke(n.side), foer.rekke);
  assert.deepEqual(lagringer(n.nett), []);
  await n.lukk();
});

for (const inngang of ['verktøylinjen', 'bunnteksten']) {
  test(`T4: Logg ut fra ${inngang} med ulagret arbeid varsler først`, async () => {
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

test('T1: Fortsett, så Angre tilbake til originalen fjerner endret-status, så Forkast', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await redigerA(n.side);
  await lastPaaNytt(n.side);
  await n.side.getByRole('button', { name: 'Fortsett' }).click();
  assert.equal(await tittel(n.side), 'Ny tittel fra testen');
  await n.side.click('[data-act="undo"]');
  assert.equal(await tittel(n.side), ORIGINAL.tittel);
  assert.deepEqual(await rekke(n.side), ORIGINAL.rekke);
  assert.equal(await n.side.textContent('.adm__utkast'), '');
  assert.equal(await n.side.isHidden('[data-act="forkast"]'), true);
  assert.deepEqual(await utkastNokler(n.side), []);

  await skrivTittel(n.side, 'Skal forkastes');
  await n.side.waitForFunction(() => /Utkast lagret i denne fanen/.test(document.querySelector('.adm__utkast').textContent));
  await n.side.click('[data-act="forkast"]');
  assert.match(n.dialoger.at(-1).tekst, /Forkaste alle endringer/);
  assert.equal(await tittel(n.side), ORIGINAL.tittel);
  assert.deepEqual(await utkastNokler(n.side), []);
  await lastPaaNytt(n.side);
  assert.equal(await n.side.getByRole('button', { name: 'Fortsett' }).count(), 0);
  assert.deepEqual(lagringer(n.nett), []);
  await n.lukk();
});

test('T1: Forkast i spørsmålet etter innlogging sletter utkastet og viser originalen', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await redigerA(n.side);
  await lastPaaNytt(n.side);
  await n.side.getByRole('button', { name: 'Forkast' }).click();
  assert.equal(await tittel(n.side), ORIGINAL.tittel);
  assert.deepEqual(await utkastNokler(n.side), []);
  await lastPaaNytt(n.side);
  assert.equal(await n.side.getByRole('button', { name: 'Fortsett' }).count(), 0);
  await n.lukk();
});

test('T1: tekst registreres under skriving, før feltet forlates', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.click('[data-act="toggle"]');
  await skrivTittel(n.side, 'Midt i en setning');
  assert.equal(await n.side.evaluate(() => document.activeElement.getAttribute('data-edit')), 'tittel');
  await n.side.waitForFunction(() => /Utkast lagret i denne fanen/.test(document.querySelector('.adm__utkast').textContent));
  assert.equal((await utkastet(n.side)).tittel, 'Midt i en setning');
  await n.lukk();
});

test('T1: gjenåpnet utkast dupliserer ikke listeelementer', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.click('[data-act="toggle"]');
  await n.side.click('.adm-list__add[data-for="tjenester"]');
  await n.side.keyboard.type('Rosinbolle');
  assert.equal((await rekke(n.side)).length, 4);
  for (let gang = 0; gang < 2; gang++) {
    await lastPaaNytt(n.side);
    await n.side.getByRole('button', { name: 'Fortsett' }).click();
    assert.deepEqual(await rekke(n.side), [...ORIGINAL.rekke, 'Rosinbolle']);
    assert.equal(await n.side.locator('[data-editable-list="tjenester"] .adm-list__ctrl').count(), 4);
  }
  await n.lukk();
});

test('T1: Angre virker etter forhåndsvisning (Avslutt redigering og Rediger)', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.click('[data-act="toggle"]');
  await skrivTittel(n.side, 'Sett i forhåndsvisning');
  await n.side.getByRole('button', { name: 'Avslutt redigering' }).click();
  assert.match(await n.side.textContent('.adm__status'), /ikke publisert/);
  assert.equal(await n.side.isVisible('[data-act="publish"]'), true);
  assert.equal(await n.side.getAttribute('h1[data-edit="tittel"]', 'contenteditable'), 'false');
  await n.side.getByRole('button', { name: 'Rediger' }).click();
  await n.side.click('[data-act="undo"]');
  assert.equal(await tittel(n.side), ORIGINAL.tittel);
  assert.deepEqual(await utkastNokler(n.side), []);
  await n.lukk();
});

test('T1 uten panel.json: A har ingen, Kontrollpanel-knappen skjules og utkastmodulen lastes først etter PIN', async () => {
  const n = await aapne();
  const hentet = [];
  n.side.on('request', (r) => hentet.push(new URL(r.url()).pathname));
  await n.side.goto(p.url + '/');
  await n.side.waitForLoadState('networkidle');
  assert.ok(!hentet.includes('/admin/utkast.js'), 'besøkende hentet utkast.js');
  await n.side.evaluate((pin) => sessionStorage.setItem('admin_pin', pin), '1234');
  await lastPaaNytt(n.side);
  await n.side.waitForLoadState('networkidle');
  assert.equal(await n.side.evaluate(() => fetch('/admin/panel.json').then((r) => r.status)), 404);
  assert.equal(await n.side.isHidden('[data-act="panel"]'), true);
  assert.ok(hentet.indexOf('/admin/utkast.js') > hentet.indexOf('/api/verify-pin'), hentet.join(', '));
  await n.lukk();
});

test('T1: nytt bilde blir i minnet, aldri i utkastet, og et gjenopprettet utkast peker ikke på en manglende fil', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.click('[data-act="toggle"]');
  await skrivTittel(n.side, 'Tittel med nytt bilde');
  await n.side.click('img[data-edit-image="hero_bilde"]');
  const velger = n.side.waitForEvent('filechooser');
  await n.side.click('.adm-imgmenu [data-ia="swap"]');
  await (await velger).setFiles({ name: 'disk.png', mimeType: 'image/png', buffer: PNG });
  await n.side.waitForFunction(() => /Bildet må velges på nytt hvis du laster siden på nytt/.test(document.querySelector('.adm__status').textContent));
  await n.side.waitForFunction(() => /Utkast lagret/.test(document.querySelector('.adm__utkast').textContent));
  const raa = await n.side.evaluate(() => JSON.stringify(Object.keys(sessionStorage).map((k) => sessionStorage.getItem(k))));
  assert.doesNotMatch(raa, /data:|assets\/uploads/);
  await lastPaaNytt(n.side);
  await n.side.getByRole('button', { name: 'Fortsett' }).click();
  assert.equal(await tittel(n.side), 'Tittel med nytt bilde');
  assert.equal(await n.side.getAttribute('img[data-edit-image="hero_bilde"]', 'src'), '/assets/bilde-1.svg');
  await n.lukk();
});

test('T4: full lagringsplass gir beskjed, arbeidet står og utlogging varsler', async () => {
  const n = await aapne();
  await n.kontekst.addInitScript(() => {
    const ekte = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (String(k).indexOf('oppskalert-utkast:') === 0) throw new DOMException('full', 'QuotaExceededError');
      return ekte.call(this, k, v);
    };
  });
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.click('[data-act="toggle"]');
  await skrivTittel(n.side, 'Får ikke plass');
  await n.side.waitForFunction(() => /kan ikke lagres i denne fanen/.test(document.querySelector('.adm__utkast').textContent));
  assert.equal(await tittel(n.side), 'Får ikke plass');
  await n.side.click('[data-act="logout"]');
  assert.match(n.dialoger.at(-1).tekst, /ikke er publisert/);
  await n.lukk();
});

const svarFor = {
  400: { ok: false, error: 'Ugyldige data (testsvar).' },
  401: { ok: false, error: 'Feil PIN. 4 forsøk igjen.' },
  413: { ok: false, error: 'Publiseringen er for stor (testsvar).' },
  429: { ok: false, error: 'For mange forsøk. Prøv igjen om 15 min.' },
  500: { ok: false, error: 'Intern feil i testen.' }
};
const ventet = {
  400: /Ugyldige data.*Ingenting er publisert/, 401: /Feil PIN.*Ingenting er publisert/, 413: /for stor.*Ingenting er publisert/,
  429: /For mange forsøk.*Ingenting er publisert/, 500: /Intern feil.*Ingenting er publisert/,
  frakoblet: /Fikk ikke kontakt med serveren.*Ingenting er publisert/,
  504: /vet ikke om publiseringen gikk gjennom/, tidsavbrudd: /vet ikke om publiseringen gikk gjennom/
};

for (const tilfelle of [400, 401, 413, 429, 500, 'frakoblet', 504, 'tidsavbrudd']) {
  test(`T4: Publiser med ${typeof tilfelle === 'number' ? 'svar ' + tilfelle : tilfelle} gir norsk beskjed, ingen falsk bekreftelse og urørt utkast`, async () => {
    const n = await aapne();
    if (tilfelle === 'tidsavbrudd') await n.side.clock.install();
    await loggInn(n.side, p.url + '/');
    await n.side.route('**/api/save', (r) => {
      if (tilfelle === 'tidsavbrudd') return; // svarer aldri
      if (tilfelle === 'frakoblet') return r.abort('internetdisconnected');
      if (tilfelle === 504) return r.fulfill({ status: 504, contentType: 'text/html', body: '<html>Gateway Timeout</html>' });
      return r.fulfill({ status: tilfelle, contentType: 'application/json', body: JSON.stringify(svarFor[tilfelle]) });
    });
    const foer = await redigerA(n.side);
    await n.side.waitForFunction(() => /Utkast lagret/.test(document.querySelector('.adm__utkast').textContent));
    const utkastFoer = await utkastet(n.side);
    await n.side.click('[data-act="publish"]');
    if (tilfelle === 'tidsavbrudd') {
      await n.side.waitForFunction(() => /Publiserer/.test(document.querySelector('.adm__status').textContent));
      await n.side.clock.fastForward(121000);
    }
    await n.side.waitForFunction(() => /✗/.test(document.querySelector('.adm__status').textContent));
    const status = await n.side.textContent('.adm__status');
    assert.match(status, ventet[tilfelle]);
    assert.doesNotMatch(status, /TypeError|Failed to fetch|Load failed|NetworkError|AbortError|✓/);
    assert.equal(await n.side.locator('.adm-modal').count(), 0, 'publiseringsvinduet vises uten godkjent svar');
    assert.equal(await tittel(n.side), foer.tittel);
    assert.deepEqual(await rekke(n.side), foer.rekke);
    assert.deepEqual(await utkastet(n.side), utkastFoer);
    assert.equal(await n.side.isEnabled('[data-act="publish"]'), true);
    await n.lukk();
  });
}

test('T4: godkjent lagring rydder bare det som ble sendt', async () => {
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  let slipp;
  const holdt = new Promise((ok) => { slipp = ok; });
  await n.side.route('**/api/save', async (r) => {
    await holdt;
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rebuildMs: 600000 }) });
  });
  await redigerA(n.side);
  await n.side.click('[data-act="publish"]');
  await n.side.click('p[data-edit="ingress"]');
  await n.side.keyboard.press('End');
  await n.side.keyboard.type(' Skrevet under lagringen.');
  slipp();
  await n.side.waitForSelector('.adm-modal');
  await n.side.waitForFunction(() => /Utkast lagret/.test(document.querySelector('.adm__utkast').textContent));
  const felt = await utkastet(n.side);
  assert.deepEqual(Object.keys(felt), ['ingress']);
  assert.match(felt.ingress, /Skrevet under lagringen\.$/);
  assert.equal(lagringer(n.nett).length, 1);
  await n.lukk();
});

test('T4: Kontrollpanel-lenken (side med panel.json, B) tar vare på utkastet', async () => {
  const b = await startProsjekt('b-modulrik');
  try {
    const n = await aapne();
    await loggInn(n.side, b.url + '/');
    await n.side.waitForSelector('[data-act="panel"]:not([hidden])');
    await n.side.click('[data-act="toggle"]');
    await skrivTittel(n.side, 'Før panelet');
    await n.side.click('[data-act="panel"]');
    await n.side.waitForURL('**/admin/panel');
    await n.side.goBack();
    await n.side.waitForSelector('.adm');
    await n.side.getByRole('button', { name: 'Fortsett' }).click();
    assert.equal(await tittel(n.side), 'Før panelet');
    assert.deepEqual(lagringer(n.nett), []);
    await n.lukk();
  } finally { b.stopp(); }
});
