// test/media.test.mjs
// Oppdrag 11: medieindeksen (build/media.mjs), alt-tekst per bruk i bygget og
// utsnittsregningen i editor/media.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';
import vm from 'node:vm';
import { build } from '../build/index.mjs';
import { bildemaal } from '../build/media.mjs';

// Minste gyldige png-hode med valgt bredde og hoeyde (resten trengs ikke for maal).
function png(b, h) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf);
  buf.writeUInt32BE(13, 8); buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(b, 16); buf.writeUInt32BE(h, 20);
  return Buffer.concat([buf, deflateSync(Buffer.alloc(1))]);
}

test('bildemaal leser png, gif, jpg, webp og svg', () => {
  assert.deepEqual(bildemaal(png(640, 480)), { b: 640, h: 480 });
  const gif = Buffer.alloc(24); gif.write('GIF89a', 0, 'latin1'); gif.writeUInt16LE(30, 6); gif.writeUInt16LE(20, 8);
  assert.deepEqual(bildemaal(gif), { b: 30, h: 20 });
  // jpg: SOI, en APP0 paa 16 byte, saa SOF0 med hoeyde 300 og bredde 500.
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(14),
    Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0xf4]), Buffer.alloc(16)]);
  assert.deepEqual(bildemaal(jpg), { b: 500, h: 300 });
  const webp = Buffer.alloc(30); webp.write('RIFF', 0, 'latin1'); webp.write('WEBPVP8X', 8, 'latin1');
  webp.writeUIntLE(799, 24, 3); webp.writeUIntLE(599, 27, 3);
  assert.deepEqual(bildemaal(webp), { b: 800, h: 600 });
  assert.deepEqual(bildemaal(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240"><rect/></svg>')), { b: 400, h: 240 });
  assert.equal(bildemaal(Buffer.from('ikke et bilde, bare tekst som er lang nok')), null);
});

function prosjekt() {
  const rot = mkdtempSync(join(tmpdir(), 'oa-media-'));
  for (const m of ['templates', 'content/samlinger', 'static/assets/uploads', 'static/img', 'static/hemmelig']) mkdirSync(join(rot, m), { recursive: true });
  writeFileSync(join(rot, 'templates', 'index.html'), `<html><head></head><body data-page-key="index"><main>
    <img data-edit-image="hero" src="/assets/a.png" alt="Disken">
    <img data-edit-image="banner" src="/assets/b.png" alt="">
    <div data-edit="tekst"><p>Hei</p></div>
    <ul data-editable-list="kort"><li data-list-item><img data-list-image-field="bilde" src="/assets/a.png" alt="Kort"></li></ul>
    <div data-content-src="annen"><img data-edit-image="speil" src="/assets/a.png" alt="speil"></div>
    <ul data-samling="aktuelt"><li data-list-item><a data-samling-lenke><img data-list-image-field="bilde" src="/assets/a.png" alt=""></a></li></ul>
  </main></body></html>`);
  writeFileSync(join(rot, 'templates', '_innlegg.html'), '<html><body><h1 data-innlegg="tittel"></h1></body></html>');
  writeFileSync(join(rot, 'content', 'index.json'), JSON.stringify({
    banner: '/assets/a.png', 'banner@alt': 'Disken sett ovenfra', 'hero@alt': 'Disken med brød',
    tekst: '<p>Se <img src="/img/i-tekst.png?v=2"></p>',
    ekstern: 'https://andre.no/x.png', mangler: '/assets/finnes-ikke.png', ut: '/../hemmelig/x.png'
  }));
  writeFileSync(join(rot, 'content', 'samlinger', 'aktuelt.json'), JSON.stringify([
    { slug: 'synlig', tittel: 'Synlig', bilde: '/assets/uploads/synlig.png', dato: '2026-01-01' },
    { slug: 'kladd', tittel: 'Kladd', bilde: '/assets/uploads/bare-kladd.png', dato: '2026-02-01', _kladd: true }
  ]));
  for (const f of ['assets/a.png', 'assets/b.png', 'assets/ubrukt.png', 'assets/uploads/synlig.png', 'assets/uploads/bare-kladd.png', 'img/i-tekst.png', 'img/ikke-godkjent.png', 'hemmelig/x.png']) {
    writeFileSync(join(rot, 'static', f), png(200, 100));
  }
  writeFileSync(join(rot, 'static', 'assets', 'notat.txt'), 'ikke et bilde');
  return rot;
}

test('medieindeksen har bare godkjente offentlige bilder med maal og bruk', () => {
  const rot = prosjekt();
  build({ rot });
  const { bilder, ...resten } = JSON.parse(readFileSync(join(rot, 'dist', 'admin', 'media.json'), 'utf8'));
  assert.deepEqual(resten, {});
  const stier = bilder.map((b) => b.sti);
  assert.deepEqual(stier, ['/assets/a.png', '/assets/b.png', '/assets/ubrukt.png', '/assets/uploads/synlig.png', '/img/i-tekst.png']);
  // Aldri: ekstern adresse, manglende fil, sti ut av static/, bilde bare en
  // kladd bruker, bilde utenfor static/assets som innholdet ikke peker paa.
  for (const b of bilder) {
    assert.deepEqual(Object.keys(b), ['sti', 'b', 'h', 'bruk']);
    assert.deepEqual([b.b, b.h], [200, 100]);
    for (const x of b.bruk) assert.deepEqual(Object.keys(x), ['side', 'felt', 'alt']);
  }
  const a = bilder.find((b) => b.sti === '/assets/a.png');
  assert.deepEqual(a.bruk, [
    { side: 'index', felt: 'hero', alt: 'Disken med brød' },
    { side: 'index', felt: 'banner', alt: 'Disken sett ovenfra' },
    { side: 'index', felt: 'kort nr. 1, bilde', alt: 'Kort' }
  ]);
  assert.deepEqual(bilder.find((b) => b.sti === '/assets/uploads/synlig.png').bruk, [{ side: 'index', felt: 'innlegg aktuelt/synlig', alt: 'Synlig' }]);
  assert.deepEqual(bilder.find((b) => b.sti === '/img/i-tekst.png').bruk, [{ side: 'index', felt: 'tekst', alt: '' }]);
  assert.deepEqual(bilder.find((b) => b.sti === '/assets/ubrukt.png').bruk, []);
  assert.doesNotMatch(JSON.stringify(bilder), /kladd|Kladd|hemmelig|andre\.no/);
});

test('indeksen nevnes ikke i offentlig HTML, og bygget roerer ikke bildefilene', () => {
  const rot = prosjekt();
  const foer = readFileSync(join(rot, 'static', 'assets', 'a.png'));
  build({ rot });
  for (const f of readdirSync(join(rot, 'dist')).filter((f) => f.endsWith('.html'))) {
    assert.doesNotMatch(readFileSync(join(rot, 'dist', f), 'utf8'), /media\.json/);
  }
  assert.deepEqual(readFileSync(join(rot, 'static', 'assets', 'a.png')), foer);
});

test('alt-tekst foelger bruken: samme fil to steder med hver sin tekst', () => {
  const rot = prosjekt();
  build({ rot });
  const html = readFileSync(join(rot, 'dist', 'index.html'), 'utf8');
  assert.match(html, /<img data-edit-image="hero" src="\/assets\/a.png" alt="Disken med brød" data-alt-egen(="")?>/);
  assert.match(html, /<img data-edit-image="banner" src="\/assets\/a.png" alt="Disken sett ovenfra" data-alt-egen(="")?>/);
  // Uten @alt staar malens alt, og ingen markering legges paa.
  assert.match(html, /data-edit-image="speil" src="\/assets\/a.png" alt="speil">/);
});

test('utsnitt regner ut beskjaeringen slik object-position gjoer', () => {
  const ctx = {};
  vm.runInNewContext(readFileSync(new URL('../editor/media.js', import.meta.url), 'utf8'), ctx);
  const { utsnitt } = ctx.oppskalertMedia;
  // Bredt bilde til kvadrat: hele hoeyden, x styrer.
  assert.deepEqual({ ...utsnitt(400, 200, 1, 0, 50) }, { x: 0, y: 0, b: 200, h: 200 });
  assert.deepEqual({ ...utsnitt(400, 200, 1, 100, 50) }, { x: 200, y: 0, b: 200, h: 200 });
  // Hoeyt bilde til 2:1: hele bredden, y styrer.
  assert.deepEqual({ ...utsnitt(300, 600, 2, 50, 25) }, { x: 0, y: 113, b: 300, h: 150 });
  // Samme form: ingenting kuttes.
  assert.deepEqual({ ...utsnitt(400, 200, 2, 30, 70) }, { x: 0, y: 0, b: 400, h: 200 });
});
