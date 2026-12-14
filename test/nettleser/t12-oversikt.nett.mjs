// Oppdrag 12 og T10: startsiden paa /admin med ingen, noen og alle moduler,
// tomme og utilgjengelige tjenester, utlogget bruker og offentlig side.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startProsjekt, aapne, lukkAlle, bilde, PIN } from './_felles.mjs';

let a, b, c;
before(async () => {
  a = await startProsjekt('a-enkel');
  // B med innstillinger: to eksisterende felt merkes, ingen nye felt.
  b = await startProsjekt('b-modulrik', { foer: (kopi) => {
    const f = join(kopi, 'templates', 'index.html');
    writeFileSync(f, readFileSync(f, 'utf8')
      .replace('<span data-edit="antall_show_tekst">', '<span data-edit="antall_show_tekst" data-panel-innstilling="kontakt">')
      .replace('data-edit="nyhetsbrev_etikett"', 'data-edit="nyhetsbrev_etikett" data-panel-innstilling="aapningstider"'));
  } });
  c = await startProsjekt('c-samling');
  // Én publisering hver, slik at «Siste endringer» har noe å vise. Oppstarten
  // av dev-serveren teller ikke som en endring.
  await lagre(a, 'index', { tittel: 'Ny tittel (syntetisk)' });
  await lagre(b, 'en', { tittel: 'New title (synthetic)' });
});
after(async () => { await lukkAlle(); a.stopp(); b.stopp(); c.stopp(); });

async function lagre(p, page, edits) {
  const r = await fetch(p.url + '/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN, page, edits }) });
  assert.equal(r.status, 200);
}
async function inn(side, url) {
  await side.goto(url + '/admin');
  await side.fill('#pin', PIN);
  await side.click('button[type="submit"]');
  await side.waitForSelector('h1:text("Hva vil du gjøre?")');
}
const valg = (side) => side.$$eval('.valgliste a', (x) => x.map((e) => e.querySelector('span').firstChild.textContent.trim()));
const svar = (status, kropp) => (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(kropp) });

test('T10: enkel side uten panel.json gir en meningsfull start med siste endring', async () => {
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await inn(n.side, a.url);
  await n.side.waitForSelector('.endringsliste li');
  assert.deepEqual(await valg(n.side), ['Rediger nettsiden']);
  assert.match(await n.side.textContent('.endringsliste li'), /Forsiden/);
  await n.side.waitForSelector('.besok:not([hidden])');
  assert.match(await n.side.textContent('.besok'), /eksempeltall fra testserveren/);
  await bilde(n.side, '12-start-enkel-390');
  await n.lukk();
});

test('T10: modulrik side viser kontrollpanel og innstillinger fra merkene, og innstillinger åpner riktig fane', async () => {
  const n = await aapne({ bredde: 390, hoyde: 844 });
  await inn(n.side, b.url);
  await n.side.waitForSelector('.valgliste a[href="/admin/panel#Innstillinger"]');
  assert.deepEqual(await valg(n.side), ['Rediger nettsiden', 'Kontrollpanel', 'Innstillinger']);
  assert.match(await n.side.textContent('.valgliste a[href="/admin/panel#Innstillinger"] small'), /Kontakt/);
  await n.side.waitForSelector('.endringsliste li');
  assert.doesNotMatch(await n.side.textContent('.endringer'), /null|undefined/);
  // Sidens tittel fra bygget, ikke adressen.
  assert.equal(await n.side.textContent('.endringsliste li a'), 'Test comedian Kari Prøve');
  assert.equal(await n.side.getAttribute('.endringsliste li a', 'href'), '/en');
  await bilde(n.side, '12-start-modulrik-390');
  await n.side.click('.valgliste a[href="/admin/panel#Innstillinger"]');
  await n.side.waitForSelector('h1:text("Innstillinger")');
  const tekst = await n.side.textContent('main, #app');
  assert.match(tekst, /Kontakt/);
  assert.match(tekst, /Åpningstider/);
  await bilde(n.side, '12-innstillinger-390');
  await n.lukk();
});

test('T10: samlinger vises som egne valg', async () => {
  const n = await aapne();
  await inn(n.side, c.url);
  await n.side.waitForFunction(() => document.querySelectorAll('.valgliste a').length > 1);
  assert.ok((await n.side.$$('.valgliste a[href^="/admin/samling?navn="]')).length >= 1);
  await n.lukk();
});

test('T10: ventende, tom, utilgjengelig og feil per modul, uten at resten stopper', async () => {
  const n = await aapne();
  // Ventende: historikken svarer sent.
  const venter = [];
  await n.side.route('**/api/historikk', (r) => { venter.push(r); });
  await inn(n.side, b.url);
  await n.side.waitForSelector('.endringer :text("Henter siste endringer")');
  await n.side.waitForSelector('.valgliste a[href="/admin/panel"]');
  while (!venter.length) await n.side.waitForTimeout(20);
  await n.side.waitForTimeout(200);
  assert.equal(venter.length, 1, 'ett kall for hele nettstedet');
  assert.deepEqual(JSON.parse(venter[0].request().postData()).alle, true);
  venter.forEach((r) => svar(200, { ok: true, endringer: [] })(r));
  // Tom.
  await n.side.waitForSelector('.endringer :text("Ingen endringer er publisert ennå.")');

  // Utilgjengelig: API-fila mangler (404), og statistikken er ikke koblet.
  await n.side.unroute('**/api/historikk');
  await n.side.route('**/api/historikk', svar(404, { ok: false }));
  await n.side.route('**/api/statistikk', svar(200, { ok: false, kode: 'ikke-koblet' }));
  await n.side.reload();
  await n.side.waitForSelector('.endringer :text("ikke koblet til")');
  assert.equal(await n.side.isHidden('.besok'), true);
  assert.deepEqual(await valg(n.side), ['Rediger nettsiden', 'Kontrollpanel', 'Innstillinger']);

  // Feil: GitHub svarer ikke, og statistikken feiler. Prøv igjen henter på nytt.
  await n.side.unroute('**/api/historikk');
  await n.side.unroute('**/api/statistikk');
  let kall = 0;
  await n.side.route('**/api/historikk', (r) => { kall++; return svar(502, { ok: false, error: 'Fikk ikke hentet historikken' })(r); });
  await n.side.route('**/api/statistikk', svar(500, { ok: false, feil: 'x' }));
  await n.side.reload();
  await n.side.waitForSelector('.endringer .melding--feil');
  await n.side.waitForSelector('.besok .melding--feil');
  assert.equal(await n.side.isVisible('.valgliste a[href="/admin/panel"]'), true);
  const foer = kall;
  await n.side.click('.endringer button:text("Prøv igjen")');
  await n.side.waitForSelector('.endringer .melding--feil');
  assert.ok(kall > foer);
  await bilde(n.side, '12-start-feil-1440');
  await n.lukk();
});

test('T10: utlogget bruker ser bare skjemaet, og ingen private data hentes', async () => {
  const n = await aapne();
  const hentet = [];
  n.side.on('request', (r) => hentet.push(new URL(r.url()).pathname));
  await n.side.goto(b.url + '/admin');
  await n.side.waitForSelector('#pin');
  assert.equal(await n.side.$('.valgliste'), null);
  assert.deepEqual(hentet.filter((s) => /^\/api\/(historikk|statistikk|nyhetsbrev|bestillinger)/.test(s) || /panel\.json|felt\.json/.test(s)), []);
  await n.lukk();
});

test('T10: offentlig side gjør ingen API-kall og ingen kall til andre nettsteder', async () => {
  const n = await aapne();
  const andre = [];
  n.side.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== new URL(b.url).origin || u.pathname.startsWith('/api/')) andre.push(r.url()); });
  await n.side.goto(b.url + '/');
  await n.side.waitForLoadState('networkidle');
  assert.deepEqual(andre, []);
  await n.lukk();
});
