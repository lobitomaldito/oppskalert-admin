// Oppdrag 08: felles innlogging paa /admin, Mer-meny og T6 (bredder,
// trykkflater, tastatur). Testprosjekt A (enkel) og B (med kontrollpanel).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startProsjekt, aapne, lukkAlle, loggInn, trykk, bilde, PIN } from './_felles.mjs';

let a, b;
before(async () => { a = await startProsjekt('a-enkel'); b = await startProsjekt('b-modulrik'); });
after(async () => { await lukkAlle(); a.stopp(); b.stopp(); });

async function skrivPin(side, pin) {
  await side.fill('#pin', pin);
  await side.click('button[type="submit"]');
}

test('T6: Logg inn i bunnteksten gir PIN-skjema og fører tilbake til siden i redigering', async () => {
  const n = await aapne();
  await n.side.goto(a.url + '/');
  await n.side.evaluate(() => localStorage.setItem('oppskalert-veiledning-sett', '1'));
  await n.side.click('[data-admin-login]');
  await n.side.waitForURL(/\/admin\/logg-inn(\.html)?\?til=%2F/);
  assert.equal(await n.side.getAttribute('#pin', 'type'), 'password');
  assert.equal(await n.side.getAttribute('#pin', 'inputmode'), 'numeric');
  assert.equal(await n.side.textContent('label[for="pin"]'), 'PIN-kode');

  await skrivPin(n.side, '0000');
  await n.side.waitForSelector('.melding--feil');
  assert.match(await n.side.textContent('.melding--feil'), /PIN/);

  await skrivPin(n.side, PIN);
  await n.side.waitForURL(a.url + '/');
  await n.side.waitForSelector('.adm');
  assert.equal(await n.side.getAttribute('h1[data-edit="tittel"]', 'contenteditable'), 'true');
  await n.lukk();
});

test('T6: «admin» på tastaturet og ?edit sender også til skjemaet, med retur til samme side', async () => {
  const n = await aapne();
  await n.side.goto(a.url + '/?x=1');
  await n.side.keyboard.type('admin');
  await n.side.waitForURL(/logg-inn(\.html)?\?til=%2F%3Fx%3D1/);
  await n.side.goto(a.url + '/?edit');
  await n.side.waitForURL(/logg-inn(\.html)?\?til=%2F$/);
  await n.lukk();
});

test('T6: /admin viser skjemaet og deretter alt som kan redigeres (B har kontrollpanel)', async () => {
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await n.side.goto(b.url + '/admin');
  await skrivPin(n.side, PIN);
  await n.side.waitForSelector('h1:text("Hva vil du gjøre?")');
  await n.side.waitForSelector('.valgliste a[href="/admin/panel"]');
  const valg = await n.side.$$eval('.valgliste a', (x) => x.map((e) => e.textContent));
  assert.match(valg[0], /Rediger nettsiden/);
  assert.ok(valg.some((v) => /Kontrollpanel/.test(v)));
  await bilde(n.side, '08-admin-oversikt-390');
  await n.side.click('button:text("Logg ut")');
  await n.side.waitForSelector('#pin');
  assert.equal(await n.side.evaluate(() => sessionStorage.getItem('admin_pin')), null);
  await n.lukk();
});

test('T6: til-adressen kan ikke sende videre til et annet nettsted', async () => {
  const n = await aapne();
  for (const ond of ['//evil.example/', '/\\evil.example', 'https://evil.example/', '/\t/evil.example/']) {
    await n.side.goto(a.url + '/');
    await n.side.evaluate(() => sessionStorage.clear());
    await n.side.goto(a.url + '/admin/logg-inn?til=' + encodeURIComponent(ond));
    await skrivPin(n.side, PIN);
    await n.side.waitForSelector('h1:text("Hva vil du gjøre?")');
    assert.equal(new URL(n.side.url()).host, new URL(a.url).host);
  }
  await n.lukk();
});

// Maaler alle synlige knapper i baren og i Mer: minst 44 x 44, ingen kuttet
// tekst, ingenting utenfor skjermen og ingen vannrett rulling.
async function maal(side) {
  return side.evaluate(() => {
    const feil = [];
    const vb = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('.adm button, .adm a')) {
      const r = el.getBoundingClientRect();
      if (!r.width || getComputedStyle(el).display === 'none' || el.closest('[hidden]')) continue;
      const navn = el.getAttribute('data-act') || el.textContent.trim();
      if (r.width < 44 || r.height < 44) feil.push(`${navn}: ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (el.scrollWidth > el.clientWidth + 1) feil.push(`${navn}: kuttet`);
      if (r.left < 0 || r.right > vb + 0.5) feil.push(`${navn}: utenfor skjermen`);
    }
    if (document.documentElement.scrollWidth > vb + 1) feil.push('vannrett rulling');
    return feil;
  });
}

for (const [bredde, hoyde] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
  test(`T6: baren på ${bredde} px, med endring og åpen Mer`, async () => {
    const n = await aapne({ bredde, hoyde });
    await loggInn(n.side, b.url + '/');
    await n.side.waitForSelector('.adm');
    await trykk(n.side, 'toggle');
    await n.side.click('h1[data-edit]');
    await n.side.keyboard.type(' endret');
    await n.side.waitForSelector('[data-act="publish"]:visible');
    assert.deepEqual(await maal(n.side), []);
    for (const act of ['undo', 'forhandsvis', 'publish', 'mer']) assert.equal(await n.side.isVisible(`.adm [data-act="${act}"]`), true, act);
    await bilde(n.side, `08-bar-${bredde}`);

    await n.side.click('[data-act="mer"]');
    await n.side.waitForSelector('.adm__meny:not([hidden])');
    for (const act of ['toggle', 'forkast', 'panel', 'oversikt', 'veiledning', 'logout']) {
      assert.equal(await n.side.isVisible(`.adm__meny [data-act="${act}"]`), true, act);
    }
    assert.deepEqual(await maal(n.side), []);
    await bilde(n.side, `08-mer-${bredde}`);
    await n.lukk();
  });
}

test('T6: Mer med tastaturet: Enter åpner med fokus på første valg, Escape lukker og fokus går tilbake', async () => {
  const n = await aapne();
  await loggInn(n.side, a.url + '/');
  await n.side.waitForSelector('.adm');
  await n.side.focus('[data-act="mer"]');
  await n.side.keyboard.press('Enter');
  assert.equal(await n.side.getAttribute('[data-act="mer"]', 'aria-expanded'), 'true');
  assert.equal(await n.side.evaluate(() => document.activeElement.classList.contains('adm__valg')), true);
  await n.side.keyboard.press('Escape');
  assert.equal(await n.side.isHidden('.adm__meny'), true);
  assert.equal(await n.side.evaluate(() => document.activeElement.getAttribute('data-act')), 'mer');
  await n.lukk();
});

test('T6: 200 prosent zoom (720 px vindu som 1440 px skjerm) gir ingen kuttede knapper', async () => {
  const n = await aapne({ bredde: 720, hoyde: 450 });
  await loggInn(n.side, b.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  await n.side.click('h1[data-edit]');
  await n.side.keyboard.type(' x');
  assert.deepEqual(await maal(n.side), []);
  await n.lukk();
});

test('T6: kontrollpanelet på 390 px har én tydelig meny med alle faner, Se nettsiden og Logg ut', async () => {
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await loggInn(n.side, b.url + '/admin/panel');
  await n.side.waitForSelector('#faner button', { state: 'attached' });
  assert.equal(await n.side.isVisible('#faner'), false);
  await n.side.click('#menyknapp');
  assert.equal(await n.side.getAttribute('#menyknapp', 'aria-expanded'), 'true');
  const faner = await n.side.$$eval('#faner button', (x) => x.map((b) => [b.textContent.trim(), Math.round(b.getBoundingClientRect().height)]));
  assert.ok(faner.length >= 3, JSON.stringify(faner));
  for (const [navn, h] of faner) assert.ok(h >= 44, `${navn}: ${h}`);
  for (const t of ['Se nettsiden', 'Alt du kan redigere', 'Logg ut']) assert.equal(await n.side.getByText(t, { exact: true }).isVisible(), true, t);
  assert.equal(await n.side.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await bilde(n.side, '08-panel-meny-390');
  await n.side.click('#faner button:nth-child(2)');
  assert.match(await n.side.textContent('.vises-paa'), /^Vises på: (Forsiden|\/)/);
  assert.equal(await n.side.getAttribute('#menyknapp', 'aria-expanded'), 'false');
  assert.equal(await n.side.isVisible('#faner'), false);
  await n.lukk();
});
