// Medieindeksen (oppdrag 11): dist/admin/media.json, som mediebiblioteket i
// editor/media.js leser. Kjoeres av build() etter at sidene er bygget.
//
// Indeksen tar bare med godkjente offentlige bilder: filer under
// static/assets/ og bilder innholdet (content/*.json og samlingene) peker paa,
// og bare naar fila faktisk ligger i static/. Et bilde som bare en skjult
// kladd bruker, tas ikke med. For hvert bilde: stien, maalene og hvor det
// brukes (side, felt og alternativ tekst for den bruken), lest fra de bygde
// sidene. Ingen innhold, ingen hemmeligheter, og ingen offentlig side lenker hit.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { parse } from 'node-html-parser';

const BILDE = /\.(jpe?g|png|webp|gif|avif|svg)$/i;

// Bredde og hoeyde fra filhodet. Ukjent format gir null; da viser biblioteket
// bildet uten maal.
export function bildemaal(buf) {
  if (!buf || buf.length < 24) return null;
  const tekst = (a, b) => buf.toString('latin1', a, b);
  if (buf.readUInt32BE(0) === 0x89504e47) return { b: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (tekst(0, 4) === 'GIF8') return { b: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  if (tekst(0, 4) === 'RIFF' && tekst(8, 12) === 'WEBP' && buf.length >= 30) {
    const type = tekst(12, 16);
    if (type === 'VP8 ') return { b: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (type === 'VP8L') {
      return { b: 1 + (((buf[22] & 0x3f) << 8) | buf[21]), h: 1 + (((buf[24] & 0x0f) << 10) | (buf[23] << 2) | ((buf[22] & 0xc0) >> 6)) };
    }
    if (type === 'VP8X') return { b: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    return null;
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { b: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return null;
  }
  const svg = buf.toString('utf8', 0, Math.min(buf.length, 4096));
  const rot = svg.match(/<svg\b[^>]*>/i);
  if (rot) {
    const attr = (n) => { const m = rot[0].match(new RegExp(`\\s${n}=["']\\s*([\\d.]+)(px)?\\s*["']`, 'i')); return m ? Number(m[1]) : 0; };
    const vb = rot[0].match(/viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    const b = attr('width') || (vb ? Number(vb[1]) : 0);
    const h = attr('height') || (vb ? Number(vb[2]) : 0);
    return b && h ? { b: Math.round(b), h: Math.round(h) } : null;
  }
  return null;
}

// "/assets/a.jpg?v=2" -> "/assets/a.jpg". Alt annet enn en egen sti (http,
// data:, //andre.no) gir null.
function egenSti(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().split(/[?#]/)[0];
  if (!/^\/(?!\/)/.test(s) || !BILDE.test(s)) return null;
  try { return decodeURI(s); } catch { return null; }
}

// Alle bildestier i en verdi fra innholdet: rene stier og src/url() i HTML.
function stierI(verdi, ut) {
  if (typeof verdi === 'string') {
    const s = egenSti(verdi);
    if (s) ut.add(s);
    for (const m of verdi.matchAll(/(?:src=["']|url\(["']?)(\/[^"')\s>]+)/gi)) {
      const t = egenSti(m[1]);
      if (t) ut.add(t);
    }
  } else if (verdi && typeof verdi === 'object') {
    for (const v of Object.values(verdi)) stierI(v, ut);
  }
  return ut;
}

function lesJson(fil) {
  try { return JSON.parse(readFileSync(fil, 'utf8')); } catch { return null; }
}

function jsonFiler(mappe) {
  return existsSync(mappe) ? readdirSync(mappe).filter((f) => f.endsWith('.json')).map((f) => join(mappe, f)) : [];
}

function alleFiler(mappe, ut = []) {
  if (!existsSync(mappe)) return ut;
  for (const f of readdirSync(mappe, { withFileTypes: true })) {
    const p = join(mappe, f.name);
    if (f.isDirectory()) alleFiler(p, ut);
    else ut.push(p);
  }
  return ut;
}

function bildeSrc(el) {
  if (el.tagName === 'IMG') return el.getAttribute('src');
  const m = String(el.getAttribute('style') || '').match(/url\(["']?([^"')]+)["']?\)/);
  return m ? m[1] : null;
}

// Hvor hvert bilde brukes, lest fra de bygde sidene i dist/ (bare sidene,
// ikke innleggssidene: et innleggsbilde vises som kortet paa foreldresiden).
function finnBruk(dist) {
  const bruk = [];
  const legg = (side, felt, el) => {
    const sti = egenSti(bildeSrc(el));
    if (sti) bruk.push({ sti, side, felt, alt: el.tagName === 'IMG' ? (el.getAttribute('alt') || '') : null });
  };
  for (const fil of readdirSync(dist)) {
    if (!fil.endsWith('.html')) continue;
    const side = fil.slice(0, -5);
    const dom = parse(readFileSync(join(dist, fil), 'utf8'));
    const iSpeil = (el) => !!el.closest('[data-content-src]');
    for (const el of dom.querySelectorAll('[data-edit-image]')) {
      if (!iSpeil(el)) legg(side, el.getAttribute('data-edit-image'), el);
    }
    for (const el of dom.querySelectorAll('[data-edit] img')) {
      if (!iSpeil(el)) legg(side, el.closest('[data-edit]').getAttribute('data-edit'), el);
    }
    for (const liste of dom.querySelectorAll('[data-editable-list]')) {
      if (iSpeil(liste)) continue;
      const navn = liste.getAttribute('data-editable-list');
      liste.querySelectorAll('[data-list-item]').forEach((post, i) => {
        for (const el of post.querySelectorAll('[data-list-image-field]')) {
          legg(side, `${navn} nr. ${i + 1}, ${el.getAttribute('data-list-image-field')}`, el);
        }
      });
    }
    for (const kort of dom.querySelectorAll('[data-samling-post]')) {
      for (const el of kort.querySelectorAll('[data-list-image-field]')) {
        legg(side, `innlegg ${kort.getAttribute('data-samling-post')}`, el);
      }
    }
  }
  return bruk;
}

export function lagMedieindeks({ statisk, innhold, dist }) {
  const offentlig = new Set();
  const kladd = new Set();
  for (const f of jsonFiler(innhold)) stierI(lesJson(f), offentlig);
  for (const f of jsonFiler(join(innhold, 'samlinger'))) {
    const liste = lesJson(f);
    if (!Array.isArray(liste)) continue;
    for (const post of liste) stierI(post, post && post._kladd ? kladd : offentlig);
  }
  const bruk = finnBruk(dist);
  for (const b of bruk) offentlig.add(b.sti);

  const kandidater = new Set(offentlig);
  for (const f of alleFiler(join(statisk, 'assets'))) {
    if (BILDE.test(f)) kandidater.add('/' + f.slice(statisk.length + 1).split(sep).join('/'));
  }

  const bilder = [];
  for (const sti of [...kandidater].sort()) {
    if (kladd.has(sti) && !offentlig.has(sti)) continue;
    const fil = join(statisk, ...sti.split('/').filter(Boolean));
    // Bare filer som ligger i static/ (og ikke under static/admin).
    if (!fil.startsWith(statisk + sep) || fil.startsWith(join(statisk, 'admin') + sep)) continue;
    if (!existsSync(fil) || !statSync(fil).isFile()) continue;
    const maal = bildemaal(readFileSync(fil));
    bilder.push({
      sti,
      b: maal ? maal.b : null,
      h: maal ? maal.h : null,
      bruk: bruk.filter((x) => x.sti === sti).map(({ side, felt, alt }) => ({ side, felt, alt }))
    });
  }
  return { bilder };
}

export function skrivMedieindeks({ statisk, innhold, dist }) {
  const indeks = lagMedieindeks({ statisk, innhold, dist });
  writeFileSync(join(dist, 'admin', 'media.json'), JSON.stringify(indeks, null, 2));
  return indeks;
}
