// Demonstrasjon for milepael D (kjoeres for haand, ikke del av testpakken):
//   BILDER=docs/admin-2/bilder node test/nettleser/demo-milepael-d.mjs
// Syntetiske data. Lager skjermbilder av:
//   1. Gjenopprett side: historikk, sammenligning, hent inn som utkast
//   2. Gjenbruk bilde: samme fil (foto.png) to steder, ulikt utsnitt og alt-tekst
//   3. To kundepaneler: enkel side og modulrik side med Innstillinger
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { startProsjekt, aapne, lukkAlle, loggInn, bilde, trykk, lagringer, PIN } from './_felles.mjs';

// Syntetisk fargeprøve, samme som i t9-mediebibliotek.
function png(b, h) {
  const rad = (y) => { const r = Buffer.alloc(1 + b * 3); for (let x = 0; x < b; x++) r.set([Math.round(255 * x / b), Math.round(255 * y / h), 120], 1 + x * 3); return r; };
  const del = (type, data) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'latin1'); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([l, t, data, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(b, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), del('IHDR', ihdr),
    del('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => rad(y))))), del('IEND', Buffer.alloc(0))]);
}

const prosjekter = [];
const sjekk = (ok, tekst) => { console.log((ok ? 'OK: ' : 'FEIL: ') + tekst); if (!ok) process.exitCode = 1; };
const post = (p, sti, kropp) => fetch(p.url + sti, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN, ...kropp }) });
async function adminStart(side, url) {
  await side.goto(url + '/admin');
  await side.fill('#pin', PIN);
  await side.click('button[type="submit"]');
  await side.waitForSelector('h1:text("Hva vil du gjøre?")');
}
try {
  // 1. Gjenopprett side
  const a = await startProsjekt('a-enkel'); prosjekter.push(a);
  await post(a, '/api/save', { page: 'index', edits: { tittel: 'Julebakst hele desember (syntetisk)' } });
  const fil = () => readFileSync(join(a.kopi, 'content', 'index.json'), 'utf8');
  const foer = fil();
  for (const [navn, bredde, hoyde] of [['pc', 1440, 900], ['telefon', 390, 844]]) {
    const n = await aapne({ bredde, hoyde });
    await loggInn(n.side, a.url + '/');
    await n.side.waitForSelector('.adm');
    await trykk(n.side, 'historikk');
    await n.side.locator('.ohk__versjon').nth(1).waitFor();
    await bilde(n.side, `D-${navn}-1-historikk`);
    await n.side.locator('.ohk__versjon').nth(1).click();
    await n.side.locator('.ohk__rad').first().waitFor();
    await bilde(n.side, `D-${navn}-2-sammenligning`);
    await n.side.getByRole('button', { name: 'Gjenopprett denne versjonen' }).click();
    await n.side.getByRole('button', { name: 'Hent inn som utkast' }).click();
    await n.side.locator('.ohk').waitFor({ state: 'detached' });
    await bilde(n.side, `D-${navn}-3-utkast`);
    sjekk((await n.side.textContent('h1[data-edit="tittel"]')) === 'Ferskt brød hver morgen', `${navn}: forrige tittel er hentet inn som utkast`);
    sjekk(lagringer(n.nett).length === 0 && fil() === foer, `${navn}: ingenting publisert eller endret i fila`);
    await n.lukk();
  }

  // 2. Gjenbruk bilde: foto.png fra static/assets settes inn to steder.
  const m = await startProsjekt('a-enkel', { foer(kopi) {
    const f = join(kopi, 'templates', 'index.html');
    writeFileSync(f, readFileSync(f, 'utf8').replace('<section id="tjenester">',
      '<img data-edit-image="banner_1" src="/assets/bilde-2.svg" alt="" style="width:320px;height:100px;object-fit:cover">\n' +
      '  <img data-edit-image="banner_2" src="/assets/bilde-3.svg" alt="Tredje testbilde" style="width:200px;height:200px;object-fit:cover">\n' +
      '  <section id="tjenester">'));
    writeFileSync(join(kopi, 'static', 'assets', 'foto.png'), png(600, 300));
  } }); prosjekter.push(m);
  const n = await aapne();
  await loggInn(n.side, m.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  const velg = async (felt, fx, fy, alt, nr) => {
    await n.side.click(`img[data-edit-image="${felt}"]`);
    await n.side.click('.adm-imgmenu [data-ia="bibliotek"]');
    await n.side.waitForSelector('.adm-media .adm-media__kort');
    await n.side.waitForFunction(() => !/Henter/.test(document.querySelector('.adm-media__antall').textContent));
    if (nr === 1) await bilde(n.side, 'D-pc-4-bibliotek');
    await n.side.click('.adm-media__kort[data-sti="/assets/foto.png"]');
    await n.side.waitForFunction(() => { const i = document.querySelector('.adm-media__fokus img'); return i && i.complete && i.getBoundingClientRect().height > 20; });
    const r = await n.side.locator('.adm-media__fokus img').boundingBox();
    await n.side.mouse.click(r.x + r.width * fx, r.y + r.height * fy);
    await n.side.fill('.adm-media input[type="text"]', alt);
    if (nr === 2) await bilde(n.side, 'D-pc-5-utsnitt-og-alt');
    await n.side.getByRole('button', { name: 'Bruk bildet' }).click();
  };
  await velg('banner_1', 0.15, 0.3, 'Fargeprøve, venstre del', 1);
  await velg('banner_2', 0.85, 0.7, 'Fargeprøve, høyre del', 2);
  await n.side.locator('img[data-edit-image="banner_2"]').scrollIntoViewIfNeeded();
  await bilde(n.side, 'D-pc-6-samme-bilde-to-steder');
  const src = await n.side.$$eval('img[data-edit-image^="banner_"]', (x) => x.map((e) => [e.getAttribute('src'), e.getAttribute('alt'), e.style.objectPosition]));
  sjekk(src.every(([s]) => /foto\.png$/.test(s)), 'samme fil på begge plassene');
  sjekk(src[0][1] !== src[1][1] && src[0][2] !== src[1][2], 'ulik alt-tekst og ulikt utsnitt per plass');
  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  sjekk(lagringer(n.nett).pop().kropp.bilder.length === 0, 'ingen ny fil lastet opp');
  await n.lukk();

  // 3. To kundepaneler
  const b = await startProsjekt('b-modulrik', { foer(kopi) {
    const f = join(kopi, 'templates', 'index.html');
    writeFileSync(f, readFileSync(f, 'utf8').replace('</main>',
      '  <p data-edit="kontakt_epost" data-panel-innstilling="kontakt">booking@eksempel.test</p>\n' +
      '  <p data-edit="aapningstider" data-panel-innstilling="aapningstider">Svarer på e-post hverdager 9 til 15</p>\n</main>'));
  } }); prosjekter.push(b);
  await post(b, '/api/save', { page: 'en', edits: { tittel: 'New title (synthetic)' } });
  for (const [navn, p] of [['enkel', a], ['modulrik', b]]) {
    const t = await aapne({ bredde: 390, hoyde: 844 });
    await adminStart(t.side, p.url);
    await t.side.waitForSelector('.endringsliste li');
    await bilde(t.side, `D-telefon-7-start-${navn}`);
    const valg = await t.side.$$eval('.valgliste a', (x) => x.length);
    sjekk(navn === 'enkel' ? valg === 1 : valg === 3, `${navn}: ${valg} valg på startsiden`);
    if (navn === 'modulrik') {
      await t.side.click('.valgliste a[href="/admin/panel#Innstillinger"]');
      await t.side.waitForSelector('h1:text("Innstillinger")');
      await bilde(t.side, 'D-telefon-8-innstillinger');
      await t.side.goto(p.url + '/admin/panel');
      await t.side.click('#menyknapp');
      await bilde(t.side, 'D-telefon-9-panelmeny');
    }
    await t.lukk();
  }
} finally {
  await lukkAlle();
  prosjekter.forEach((p) => p.stopp());
}
