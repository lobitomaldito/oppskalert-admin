// Oppdrag 11 og T9: mediebiblioteket i direkteredigering. Last opp, velg et
// eksisterende bilde, ulikt utsnitt og ulik alt-tekst to steder, avviste filer
// og en beskaaret kopi som lar originalen vaere.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { startProsjekt, aapne, lukkAlle, loggInn, trykk, bilde, lagringer, malKnapper } from './_felles.mjs';
import { bildemaal } from '../../build/media.mjs';

const prosjekter = [];
after(async () => { await lukkAlle(); prosjekter.forEach((p) => p.stopp()); });

// Syntetisk png med en fargeovergang, saa beskjaering og fokuspunkt synes.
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
const FOTO = png(600, 300);

// A med to beskaarne plasser (object-fit: cover) i tillegg til hero_bilde,
// som viser hele bildet. foto.png ligger i static/assets og brukes ingen steder.
async function prosjekt() {
  const p = await startProsjekt('a-enkel', {
    foer(kopi) {
      const mal = join(kopi, 'templates', 'index.html');
      writeFileSync(mal, readFileSync(mal, 'utf8').replace('<section id="tjenester">',
        '<img data-edit-image="banner_1" src="/assets/bilde-2.svg" alt="" style="width:320px;height:100px;object-fit:cover">\n' +
        '  <img data-edit-image="banner_2" src="/assets/bilde-3.svg" alt="Tredje testbilde" style="width:200px;height:200px;object-fit:cover">\n' +
        '  <section id="tjenester">'));
      writeFileSync(join(kopi, 'static', 'assets', 'foto.png'), FOTO);
    }
  });
  prosjekter.push(p);
  return p;
}
const json = (p, f) => JSON.parse(readFileSync(join(p.kopi, f), 'utf8'));
const opplastet = (p) => { const m = join(p.kopi, 'static', 'assets', 'uploads'); return existsSync(m) ? readdirSync(m) : []; };

async function aapneBibliotek(side, felt) {
  await side.click(`img[data-edit-image="${felt}"]`);
  await side.click('.adm-imgmenu [data-ia="bibliotek"]');
  await side.waitForSelector('.adm-media .adm-media__kort');
  await side.waitForFunction(() => !/Henter/.test(document.querySelector('.adm-media__antall').textContent));
}
async function velgFokus(side, fx, fy) {
  const r = await side.locator('.adm-media__fokus img').boundingBox();
  await side.mouse.click(r.x + r.width * fx, r.y + r.height * fy);
}
const posisjon = (side, felt) => side.$eval(`img[data-edit-image="${felt}"]`, (el) => el.style.objectPosition.split(' ').map(parseFloat));

test('T9: samme fil to steder med ulikt utsnitt og ulik alt-tekst, uten nye filer', async () => {
  const p = await prosjekt();
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');

  await aapneBibliotek(n.side, 'banner_1');
  // Indeksen: bare bildene i static/assets, med bruk og manglende alt-tekst.
  const kort = await n.side.$$eval('.adm-media__kort', (k) => k.map((x) => x.getAttribute('data-sti')));
  assert.deepEqual(kort.slice().sort(), ['/assets/bilde-1.svg', '/assets/bilde-2.svg', '/assets/bilde-3.svg', '/assets/foto.png']);
  assert.match(await n.side.textContent('.adm-media__kort[data-sti="/assets/bilde-2.svg"]'), /Står her nå.*Mangler alt-tekst/);
  assert.match(await n.side.textContent('.adm-media__kort[data-sti="/assets/foto.png"]'), /Ikke i bruk/);
  await n.side.fill('.adm-media input[type="search"]', 'foto');
  assert.deepEqual(await n.side.$$eval('.adm-media__kort', (k) => k.map((x) => x.getAttribute('data-sti'))), ['/assets/foto.png']);
  await n.side.click('.adm-media__kort[data-sti="/assets/foto.png"]');
  await velgFokus(n.side, 0.1, 0.2);
  await n.side.fill('.adm-media input[type="text"]', 'Fargeprøve, venstre del');
  await n.side.getByRole('button', { name: 'Bruk bildet' }).click();
  assert.equal(await n.side.isVisible('.adm-media'), false);

  await aapneBibliotek(n.side, 'banner_2');
  await n.side.click('.adm-media__kort[data-sti="/assets/foto.png"]');
  await velgFokus(n.side, 0.9, 0.8);
  // Manglende alt-tekst stopper valget med en feltnaer beskjed.
  await n.side.getByRole('button', { name: 'Bruk bildet' }).click();
  assert.match(await n.side.textContent('.adm-media [role="alert"]:not([hidden])'), /Skriv hva bildet viser/);
  assert.equal(await n.side.evaluate(() => document.activeElement.type), 'text');
  await n.side.fill('.adm-media input[type="text"]', 'Fargeprøve, høyre del');
  await n.side.getByRole('button', { name: 'Bruk bildet' }).click();

  const [x1, y1] = await posisjon(n.side, 'banner_1');
  const [x2, y2] = await posisjon(n.side, 'banner_2');
  assert.ok(Math.abs(x1 - 10) < 2 && Math.abs(y1 - 20) < 2, `${x1} ${y1}`);
  assert.ok(Math.abs(x2 - 90) < 2 && Math.abs(y2 - 80) < 2, `${x2} ${y2}`);

  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  const sendt = lagringer(n.nett).pop().kropp;
  assert.deepEqual(sendt.bilder, [], 'et valgt bilde lastes ikke opp på nytt');
  const innhold = json(p, 'content/index.json');
  assert.equal(innhold.banner_1, '/assets/foto.png');
  assert.equal(innhold.banner_2, '/assets/foto.png');
  assert.equal(innhold['banner_1@alt'], 'Fargeprøve, venstre del');
  assert.equal(innhold['banner_2@alt'], 'Fargeprøve, høyre del');
  assert.notEqual(innhold['banner_1@pos'], innhold['banner_2@pos']);
  assert.equal(innhold.hero_bilde, undefined, 'urørte felt sendes ikke');
  assert.deepEqual(opplastet(p), [], 'ingen nye filer');
  assert.deepEqual(readFileSync(join(p.kopi, 'static', 'assets', 'foto.png')), FOTO, 'originalen er urørt');

  // Bygget: hver plass har sin alt-tekst, og indeksen viser begge bruksstedene.
  const html = readFileSync(join(p.kopi, 'dist', 'index.html'), 'utf8');
  assert.match(html, /data-edit-image="banner_1" src="\/assets\/foto.png" alt="Fargeprøve, venstre del"/);
  assert.match(html, /data-edit-image="banner_2" src="\/assets\/foto.png" alt="Fargeprøve, høyre del"/);
  const foto = json(p, 'dist/admin/media.json').bilder.find((b) => b.sti === '/assets/foto.png');
  assert.deepEqual([foto.b, foto.h], [600, 300]);
  assert.deepEqual(foto.bruk.map((b) => b.alt), ['Fargeprøve, venstre del', 'Fargeprøve, høyre del']);
  await n.lukk();
});

test('T9: avviste filer (feil type, for stor) lar teksten stå, og en ny fil kan velges', async () => {
  const p = await prosjekt();
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  await n.side.click('h1[data-edit="tittel"]');
  await n.side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await n.side.keyboard.type('Ferskt brød hver morgen med bilde');

  await aapneBibliotek(n.side, 'hero_bilde');
  async function lastOpp(fil) {
    const velger = n.side.waitForEvent('filechooser');
    await n.side.getByRole('button', { name: 'Last opp nytt bilde' }).click();
    await (await velger).setFiles(fil);
  }
  await lastOpp({ name: 'notat.txt', mimeType: 'text/plain', buffer: Buffer.from('ikke et bilde') });
  await n.side.waitForSelector('.adm-media__bunn .adm-media__feil:not([hidden])');
  assert.match(await n.side.textContent('.adm-media__bunn .adm-media__feil'), /Formatet støttes ikke.*Velg en annen fil/);

  const stor = Buffer.alloc(3.3 * 1024 * 1024); stor.write('GIF89a', 0, 'latin1');
  await lastOpp({ name: 'stor.gif', mimeType: 'image/gif', buffer: stor });
  await n.side.waitForFunction(() => /for stort/.test(document.querySelector('.adm-media__bunn .adm-media__feil').textContent));
  assert.equal(await n.side.isVisible('.adm-media'), true, 'dialogen står');
  assert.equal(await n.side.textContent('h1[data-edit="tittel"]'), 'Ferskt brød hver morgen med bilde');

  const KVADRAT = png(300, 300);
  await lastOpp({ name: 'kvadrat.png', mimeType: 'image/png', buffer: KVADRAT });
  await n.side.getByRole('button', { name: 'Bruk bildet' }).waitFor();
  assert.match(await n.side.textContent('.adm-media'), /Nytt bilde, publiseres sammen med siden/);
  // Feltet viser hele bildet, og formen er en annen: kopi tilbys, men er av.
  assert.equal(await n.side.isChecked('.adm-media__valg input >> nth=0'), false);
  await n.side.fill('.adm-media input[type="text"]', 'Kvadratisk prøvebilde');
  await n.side.getByRole('button', { name: 'Bruk bildet' }).click();
  const url = await n.side.getAttribute('img[data-edit-image="hero_bilde"]', 'data-img-url');
  assert.match(url, /^\/assets\/uploads\/\d+-kvadrat\.png$/);

  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  assert.equal(lagringer(n.nett).length, 1);
  const innhold = json(p, 'content/index.json');
  assert.equal(innhold.tittel, 'Ferskt brød hver morgen med bilde');
  assert.equal(innhold.hero_bilde, url);
  assert.equal(innhold['hero_bilde@alt'], 'Kvadratisk prøvebilde');
  assert.deepEqual(opplastet(p), [url.split('/').pop()], 'bare den ene fila');
  assert.deepEqual(readFileSync(join(p.kopi, 'static', url)), KVADRAT, 'en liten png lastes opp uendret');
  await n.lukk();
});

test('T9: beskåret kopi blir en ny fil, og originalen er urørt', async () => {
  const p = await prosjekt();
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  await aapneBibliotek(n.side, 'hero_bilde');
  await n.side.click('.adm-media__kort[data-sti="/assets/foto.png"]');
  await n.side.getByText('Beskjær bildet til formen på denne plassen').click();
  await velgFokus(n.side, 0, 0.5);
  await n.side.fill('.adm-media input[type="text"]', 'Venstre del av fargeprøven');
  await n.side.getByRole('button', { name: 'Bruk bildet' }).click();
  await n.side.waitForFunction(() => /utsnitt\.jpg$/.test(document.querySelector('img[data-edit-image="hero_bilde"]').getAttribute('data-img-url') || ''));

  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  const filer = opplastet(p);
  assert.equal(filer.length, 1);
  assert.match(filer[0], /^\d+-foto-utsnitt\.jpg$/);
  const maal = bildemaal(readFileSync(join(p.kopi, 'static', 'assets', 'uploads', filer[0])));
  assert.ok(Math.abs(maal.b / maal.h - 400 / 240) < 0.02, JSON.stringify(maal));
  assert.equal(maal.h, 300);
  assert.deepEqual(readFileSync(join(p.kopi, 'static', 'assets', 'foto.png')), FOTO, 'originalen er urørt');
  assert.equal(json(p, 'content/index.json').hero_bilde, '/assets/uploads/' + filer[0]);
  await n.lukk();
});

test('T9/T6: biblioteket på 390 og 1440 px har 44 px trykkflater og ingen vannrett rulling', async () => {
  const p = await prosjekt();
  for (const bredde of [390, 1440]) {
    const n = await aapne({ bredde, hoyde: bredde === 390 ? 844 : 900 });
    await loggInn(n.side, p.url + '/');
    await n.side.waitForSelector('.adm');
    await trykk(n.side, 'toggle');
    await aapneBibliotek(n.side, 'banner_1');
    await n.side.waitForFunction(() => /\d+ bilder/.test(document.querySelector('.adm-media__antall').textContent));
    const m = await malKnapper(n.side, '.adm-media');
    assert.ok(m.minsteHoyde >= 44, JSON.stringify(m.knapper));
    assert.ok(m.scrollWidth <= m.innerWidth, `${m.scrollWidth} > ${m.innerWidth}`);
    await bilde(n.side, `11-bibliotek-${bredde}`);
    await n.side.click('.adm-media__kort[data-sti="/assets/foto.png"]');
    const d = await malKnapper(n.side, '.adm-media');
    assert.ok(d.minsteHoyde >= 44, JSON.stringify(d.knapper));
    assert.ok(d.scrollWidth <= d.innerWidth);
    await n.side.keyboard.press('Tab');
    assert.equal(await n.side.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid', 'synlig fokus');
    await bilde(n.side, `11-bruk-bildet-${bredde}`);
    // Escape lukker uten endring.
    await n.side.keyboard.press('Escape');
    assert.equal(await n.side.isVisible('.adm-media'), false);
    assert.equal(await n.side.getAttribute('img[data-edit-image="banner_1"]', 'src'), '/assets/bilde-2.svg');
    await n.lukk();
  }
});
