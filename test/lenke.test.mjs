// Lenkemerket data-edit-lenke og sjekken av bildeadresser (Admin 2.0, pilot).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { lenkeFra, bildeErGyldig } from '../build/bake.mjs';
import { build } from '../build/index.mjs';
import { kjor } from '../doctor/index.mjs';

test('lenkeFra: telefon og e-post fra feltets tekst', () => {
  assert.equal(lenkeFra('tel', '+47 988 90 308'), 'tel:+4798890308');
  assert.equal(lenkeFra('tel', '<b>22&nbsp;33 44 55</b>'), 'tel:22334455');
  assert.equal(lenkeFra('tel', 'ring meg'), null);
  assert.equal(lenkeFra('mailto', ' post@firma.no '), 'mailto:post@firma.no');
  assert.equal(lenkeFra('mailto', 'post@firma'), null);
  assert.equal(lenkeFra('mailto', 'a@b.no" onclick="x'), null);
});

test('bildeErGyldig: stier og http(s), aldri tekst eller javascript:', () => {
  for (const ok of ['/assets/a.jpg', 'assets/a.jpg', 'https://x.no/a.png', 'data:image/png;base64,AA', '']) assert.ok(bildeErGyldig(ok), ok);
  for (const nei of ['Testendring (syntetisk)', 'javascript:alert(1)', '/a.jpg" onerror="x', 'vbscript:x', null]) assert.ok(!bildeErGyldig(nei), String(nei));
});

function prosjekt(maler, innhold) {
  const rot = mkdtempSync(join(tmpdir(), 'lenke-'));
  mkdirSync(join(rot, 'templates')); mkdirSync(join(rot, 'content'));
  for (const [f, t] of Object.entries(maler)) writeFileSync(join(rot, 'templates', f), t);
  for (const [f, t] of Object.entries(innhold)) writeFileSync(join(rot, 'content', f), JSON.stringify(t));
  build({ rot });
  return (f) => readFileSync(join(rot, 'dist', f), 'utf8');
}

const KONTAKT = '<html><body><p><a href="tel:+4711111111" data-edit-lenke="tel:telefon"><span data-edit="telefon">+47 11 11 11 11</span></a>' +
  '<a href="mailto:a@b.no" data-edit-lenke="mailto:epost"><span data-edit="epost">a@b.no</span></a></p></body></html>';
const SPEIL = '<html><body><a class="dokk" href="tel:+4711111111" data-content-src="kontakt" data-edit-lenke="tel:telefon">Ring</a>' +
  '<img data-edit-image="bilde" src="/mal.jpg" alt=""></body></html>';

test('bygget: href følger feltet på eiersiden og i speilet, også når lenketeksten er «Ring»', () => {
  const les = prosjekt({ 'kontakt.html': KONTAKT, 'index.html': SPEIL }, { 'kontakt.json': { telefon: '+47 22 22 22 22', epost: 'ny@firma.no' } });
  assert.match(les('kontakt.html'), /href="tel:\+4722222222"/);
  assert.match(les('kontakt.html'), /href="mailto:ny@firma.no"/);
  assert.match(les('index.html'), /<a class="dokk" href="tel:\+4722222222"/);
});

test('bygget: uten innhold står malens href, og ugyldig verdi gir ingen href', () => {
  const uten = prosjekt({ 'kontakt.html': KONTAKT }, {});
  assert.match(uten('kontakt.html'), /href="tel:\+4711111111"/);
  const ugyldig = prosjekt({ 'kontakt.html': KONTAKT }, { 'kontakt.json': { telefon: 'ring meg' } });
  assert.doesNotMatch(ugyldig('kontakt.html'), /href="tel:/);
  assert.match(ugyldig('kontakt.html'), /href="mailto:a@b.no"/, 'e-posten uten innhold står');
});

test('bygget: vanlig tekst som bildeadresse bakes ikke inn', () => {
  const les = prosjekt({ 'index.html': SPEIL }, { 'index.json': { bilde: 'Testendring (syntetisk)' } });
  assert.match(les('index.html'), /src="\/mal.jpg"/);
});

test('doctor: ugyldig lenkemerke er feil, tel-lenke med redigerbar tekst uten merke er varsel', () => {
  const p = { rot: '/x', filer: [{ sti: 'templates/index.html', tekst: '<body data-page-key="index">\n' +
    '<a href="tel:1" data-edit-lenke="telefon">x</a>\n' +
    '<a href="tel:+4711111111" data-edit="telefon">11</a>\n' +
    '<a href="mailto:a@b.no"><span data-edit="epost">a@b.no</span></a>\n' +
    '<a href="tel:+4711111111" data-edit-lenke="tel:telefon"><span data-edit="telefon">11</span></a>\n' +
    '<a href="tel:+4711111111">Ring</a></body>' }] };
  const r = kjor(p);
  assert.deepEqual(r.feil.filter((f) => f.regel === 'edit-lenke').map((f) => f.linje), [2]);
  assert.deepEqual(r.varsler.filter((f) => f.regel === 'edit-lenke').map((f) => f.linje), [3, 4]);
  assert.ok(r.feil.every((f) => !('alvor' in f)));
});
