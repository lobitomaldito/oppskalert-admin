#!/usr/bin/env node
// Intern driftsoversikt (oppdrag 13). Bygger på kartlegg.mjs og lager en
// CSV, en selvstendig HTML-fil med filter og en JSON-fil per kjøring.
// Leser bare prosjektmappene, skriver aldri i dem, gjør ingen nettverkskall
// og oppgraderer ingenting. Ikke en del av npm-pakken (se "files").
//
//   node verktoy/driftsoversikt.mjs [rot] --ut <mappe>
//        [--uten-doctor] [--doctor-for <tekst>]... [--forrige <driftsoversikt.json>]
//
// rot er standard ~/Desktop/Antigravity/Nettsider. --ut må ligge utenfor rot.
// --doctor-for begrenser doctor til prosjekter der navnet inneholder teksten
// (kan gjentas). --forrige henter doctor-resultat og dato for prosjekter som
// ikke ble kontrollert nå, fra en tidligere driftsoversikt.json.
//
// Rapporten tar aldri med innhold fra prosjektene: ingen tekst fra content/,
// skjemaer eller .env, ingen doctor-meldinger (de kan sitere kundetekst),
// bare antall og regelnavn. Brukernavn og nøkler i URL-er fjernes.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { finnProsjekter, analyser, duplikater } from './kartlegg.mjs';
import { kjor as kjorDoctor } from '../doctor/index.mjs';
import { lesProsjekt } from '../bin/_les-prosjekt.mjs';

const SISTE = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

function lesJson(fil) { try { return JSON.parse(readFileSync(fil, 'utf8')); } catch (e) { return null; } }
function liste(mappe) { try { return readdirSync(mappe).sort(); } catch (e) { return []; } }

// Fjerner brukernavn og passord/token fra URL-er (https://token@github.com).
export const vask = (s) => String(s ?? '').replace(/\/\/[^@/\s]+@/g, '//');

const tall = (v) => String(v).split('.').map(Number);
function eldre(a, b) {
  const [x, y] = [tall(a), tall(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
}

// Taggene v1.0.0 og v1.3.0 har "version": "0.1.0" (se 02-versjonskart.md).
const KJENT_AVVIK = { '1.0.0': '0.1.0', '1.3.0': '0.1.0' };

// ukjent: ingen versjon å lese. lokal: versjonen finnes bare i package.json
// eller node_modules, eller peker på en lokal kopi. bekreftet aktiv: låsefila
// har pakken løst til en ekstern kilde og stemmer med taggen.
export function versjonsstatus(r) {
  const laastV = r.laast && r.laast.versjon;
  const versjon = r.deklarert || laastV || (r.installert && r.installert.versjon) || null;
  if (r.kilde === 'lokal sti' || (r.installert && r.installert.symlenke)) return { versjon, status: 'lokal', grunn: 'peker på en lokal kopi av pakken' };
  if (laastV && r.laast.resolved) {
    if (!r.deklarert || laastV === r.deklarert || KJENT_AVVIK[r.deklarert] === laastV) return { versjon, status: 'bekreftet aktiv', grunn: '' };
    return { versjon, status: 'lokal', grunn: `låsefila sier ${laastV}, package.json ${r.deklarert}` };
  }
  if (!versjon) return { versjon, status: 'ukjent', grunn: 'ingen tagg, låsefil eller installert pakke' };
  return { versjon, status: 'lokal', grunn: r.laast ? 'låsefila mangler løst kilde' : 'mangler låsefil med pakken' };
}

// Tilpasninger som en oppgradering må ta hensyn til.
export function tilpasninger(mappe, r) {
  const ut = [];
  const egenRute = ['templates/admin.html', 'templates/admin/index.html', 'static/admin/index.html'].filter((f) => existsSync(join(mappe, f)));
  if (egenRute.length) ut.push('egen adminrute (' + egenRute.join(', ') + ')');
  const editorfiler = liste(join(mappe, 'static', 'admin')).filter((f) => f !== 'index.html' && !f.startsWith('.'));
  if (editorfiler.length) ut.push('egne editorfiler (static/admin/' + editorfiler.join(', static/admin/') + ')');
  const v = lesJson(join(mappe, 'vercel.json'));
  if (v) {
    const regler = ['rewrites', 'redirects', 'routes', 'headers'].flatMap((k) => (Array.isArray(v[k]) ? v[k] : []).map((x) => [k, x && (x.source || x.src)]));
    const admin = [...new Set(regler.filter(([, s]) => typeof s === 'string' && /admin/i.test(s)).map(([k]) => k))];
    if (admin.length) ut.push('vercel.json berører /admin (' + admin.join(', ') + ')');
  }
  if (r.egneApi.length) ut.push('egne API-filer (' + r.egneApi.join(', ') + ')');
  return ut;
}

// Fingeravtrykk av package.json-navnet og malene: samme avtrykk på to
// steder betyr at prosjektet er kopiert. Bare hashen brukes videre.
function avtrykk(mappe) {
  const h = createHash('sha256');
  h.update(String((lesJson(join(mappe, 'package.json')) || {}).name));
  for (const f of liste(join(mappe, 'templates')).filter((f) => f.endsWith('.html'))) {
    h.update('\0' + f + '\0');
    try { h.update(readFileSync(join(mappe, 'templates', f))); } catch (e) {}
  }
  return h.digest('hex');
}

function doctor(mappe) {
  try {
    const { feil, varsler } = kjorDoctor(lesProsjekt(mappe));
    return { feil: feil.length, varsler: varsler.length, regler: [...new Set(feil.map((f) => f.regel))].sort() };
  } catch (e) {
    return { feil: null, varsler: null, regler: [], feilet: e.code || 'feilet' };
  }
}

// Én handling per prosjekt, den første som gjelder. Avklaringene (hvilken
// kopi, skal siden redigeres) kommer før doctor-feil: det er bortkastet å
// rette en kopi som ikke er i bruk.
export function nesteHandling(x) {
  if (x.versjonsstatus === 'ukjent') return 'Finn versjonen for hånd';
  if (x.duplikat.length) return 'Avklar hvilken kopi som er i bruk';
  if (x.avvik.includes('malene laster ikke edit.js') || x.avvik.includes('ingen templates/')) return 'Avklar om siden skal kunne redigeres';
  if (x.versjonsstatus === 'lokal') return 'Lås versjonen (låsefil og tagg)';
  if (x.doctor && x.doctor.feilet) return 'Doctor feilet: sjekk mappa';
  if (x.doctor && x.doctor.feil) return 'Rett doctor-feil først';
  if (x.tilpasninger.length) return 'Egen gjennomgang før oppgradering';
  if (x.versjon && eldre(x.versjon, SISTE)) return `Kan oppgraderes til ${SISTE} (manuelt)`;
  return 'Ingen';
}

export function driftsoversikt(rot, { doctor: kjorD = true, doctorFor = [], forrige = null, naa = new Date() } = {}) {
  const tid = naa.toISOString();
  const tidligere = new Map(((forrige && forrige.rader) || []).map((r) => [r.prosjekt, r]));
  const filter = doctorFor.map((t) => t.toLowerCase());
  const mapper = finnProsjekter(rot);
  const rader = mapper.map((m) => {
    const navn = relative(rot, m);
    const a = analyser(m);
    return { m, navn, a, avtrykk: avtrykk(m), vercelProsjekt: a.vercelProsjekt };
  });

  // Dubletter: likt navn eller samme Vercel-prosjekt (fra 02) og identisk avtrykk.
  const med = new Map(rader.map((r) => [r.navn, new Set()]));
  const knytt = (navn) => { for (const n of navn) for (const o of navn) if (n !== o) med.get(n).add(o); };
  for (const d of duplikater(rader)) knytt(d.navn);
  const perAvtrykk = new Map();
  for (const r of rader) perAvtrykk.set(r.avtrykk, [...(perAvtrykk.get(r.avtrykk) || []), r.navn]);
  for (const navn of perAvtrykk.values()) if (navn.length > 1) knytt(navn);

  const ut = rader.map(({ m, navn, a }) => {
    const v = versjonsstatus(a);
    const skalKjores = kjorD && (!filter.length || filter.some((t) => navn.toLowerCase().includes(t)));
    let d = null, kontrollert = '';
    if (skalKjores) { d = doctor(m); kontrollert = tid; }
    else if (tidligere.has(navn) && tidligere.get(navn).doctor) { d = tidligere.get(navn).doctor; kontrollert = tidligere.get(navn).sisteKontroll || ''; }
    const x = {
      prosjekt: navn,
      versjon: v.versjon,
      versjonsstatus: v.status,
      versjonsgrunn: v.grunn,
      deklarert: a.deklarert || vask(a.spes),
      laast: (a.laast && a.laast.versjon) || '',
      installert: a.installert ? a.installert.versjon + (a.installert.symlenke ? ' (symlenke)' : '') : '',
      moduler: a.moduler.slice().sort(),
      samlinger: a.samlinger.slice().sort(),
      tilpasninger: tilpasninger(m, a),
      vercel: a.vercelProsjekt ? 'ja' : 'nei',
      duplikat: [...med.get(navn)].sort(),
      avvik: a.avvik,
      sisteKontroll: kontrollert,
      doctor: d
    };
    x.nesteHandling = nesteHandling(x);
    return x;
  });
  return { rot, tid, sisteVersjon: SISTE, rader: ut };
}

// CSV med komma som skille og anførselstegn rundt felt som trenger det.
// Felt som starter med = + - @ får en apostrof, så regneark ikke tolker dem som formler.
const KOLONNER = [
  ['prosjekt', (x) => x.prosjekt], ['versjon', (x) => x.versjon || ''], ['versjonsstatus', (x) => x.versjonsstatus],
  ['versjonsgrunn', (x) => x.versjonsgrunn], ['deklarert', (x) => x.deklarert], ['låst', (x) => x.laast], ['installert', (x) => x.installert],
  ['moduler', (x) => x.moduler.join(' ')], ['samlinger', (x) => x.samlinger.join(' ')], ['tilpasninger', (x) => x.tilpasninger.join('; ')],
  ['vercel', (x) => x.vercel], ['dublett med', (x) => x.duplikat.join('; ')], ['avvik', (x) => x.avvik.join('; ')],
  ['siste kontroll', (x) => x.sisteKontroll], ['doctor feil', (x) => x.doctor ? x.doctor.feil ?? 'feilet' : ''],
  ['doctor varsler', (x) => x.doctor ? x.doctor.varsler ?? '' : ''], ['doctor-regler med feil', (x) => x.doctor ? x.doctor.regler.join(' ') : ''],
  ['neste handling', (x) => x.nesteHandling]
];
function celle(v) {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function csv(o) {
  return [KOLONNER.map(([k]) => k), ...o.rader.map((x) => KOLONNER.map(([, f]) => f(x)))].map((r) => r.map(celle).join(',')).join('\n') + '\n';
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function tell(rader, f) {
  const m = new Map();
  for (const r of rader) m.set(f(r), (m.get(f(r)) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

export function html(o) {
  const r = o.rader;
  const valg = (f) => tell(r, f).map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (${n})</option>`).join('');
  const oppsummer = (tittel, f) => `<div><h2>${tittel}</h2><ul>${tell(r, f).map(([v, n]) => `<li>${esc(v)}: ${n}</li>`).join('')}</ul></div>`;
  const rad = (x) => `<tr data-status="${esc(x.versjonsstatus)}" data-handling="${esc(x.nesteHandling)}">${KOLONNER.map(([, f]) => `<td>${esc(f(x))}</td>`).join('')}</tr>`;
  return `<!DOCTYPE html>
<html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Driftsoversikt oppskalert-admin</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1c1b1a;background:#fbfaf8}
h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:0 0 6px}
.sammendrag{display:flex;gap:32px;flex-wrap:wrap;margin:16px 0}.sammendrag ul{margin:0;padding-left:18px}
.filter{display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin:16px 0}
label{display:flex;flex-direction:column;font-size:12px;gap:4px}
input,select{font:inherit;padding:6px 8px;min-height:36px;border:1px solid #bbb;border-radius:6px;background:#fff}
.tabell{overflow-x:auto}table{border-collapse:collapse;font-size:13px}
th,td{border-bottom:1px solid #e2dfda;padding:6px 8px;text-align:left;vertical-align:top}
th{position:sticky;top:0;background:#f0ede8}tr[hidden]{display:none}
</style></head><body>
<h1>Driftsoversikt for oppskalert-admin</h1>
<p>Laget <span id="tid">${esc(o.tid)}</span>. ${r.length} prosjekter. Nyeste pakkeversjon: ${esc(o.sisteVersjon)}. Bare lest lokalt, ingen nettverkskall.</p>
<div class="sammendrag">${oppsummer('Versjonsstatus', (x) => x.versjonsstatus)}${oppsummer('Versjon', (x) => x.versjon || 'ukjent')}${oppsummer('Neste handling', (x) => x.nesteHandling)}</div>
<div class="filter">
<label>Søk<input id="sok" type="search" placeholder="prosjekt, modul, versjon"></label>
<label>Versjonsstatus<select id="status"><option value="">Alle</option>${valg((x) => x.versjonsstatus)}</select></label>
<label>Neste handling<select id="handling"><option value="">Alle</option>${valg((x) => x.nesteHandling)}</select></label>
<span id="antall" aria-live="polite">${r.length} vist</span>
</div>
<div class="tabell"><table><thead><tr>${KOLONNER.map(([k]) => `<th>${esc(k)}</th>`).join('')}</tr></thead>
<tbody>
${r.map(rad).join('\n')}
</tbody></table></div>
<script>
(function () {
  var sok = document.getElementById('sok'), st = document.getElementById('status'), ha = document.getElementById('handling');
  var rader = document.querySelectorAll('tbody tr'), antall = document.getElementById('antall');
  function filtrer() {
    var q = sok.value.trim().toLowerCase(), n = 0;
    rader.forEach(function (tr) {
      var vis = (!st.value || tr.dataset.status === st.value) && (!ha.value || tr.dataset.handling === ha.value) && (!q || tr.textContent.toLowerCase().indexOf(q) > -1);
      tr.hidden = !vis; if (vis) n++;
    });
    antall.textContent = n + ' vist';
  }
  [sok, st, ha].forEach(function (e) { e.addEventListener('input', filtrer); });
})();
</script>
</body></html>
`;
}

export function skrivRapport(o, ut) {
  const rot = resolve(o.rot), mal = resolve(ut);
  if (mal === rot || mal.startsWith(rot + sep)) throw new Error(`--ut (${mal}) ligger inne i ${rot}. Velg en mappe utenfor prosjektmappene.`);
  mkdirSync(mal, { recursive: true });
  writeFileSync(join(mal, 'driftsoversikt.json'), JSON.stringify(o, null, 2) + '\n');
  writeFileSync(join(mal, 'driftsoversikt.csv'), csv(o));
  writeFileSync(join(mal, 'driftsoversikt.html'), html(o));
  return mal;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const verdi = (flagg) => args.flatMap((a, i) => (a === flagg && args[i + 1] ? [args[i + 1]] : []));
  const medVerdi = new Set(['--ut', '--doctor-for', '--forrige']);
  const rot = resolve(args.find((a, i) => !a.startsWith('--') && !medVerdi.has(args[i - 1])) || join(homedir(), 'Desktop/Antigravity/Nettsider'));
  const [ut] = verdi('--ut');
  if (!ut) { console.error('Mangler --ut <mappe>.'); process.exit(1); }
  if (!existsSync(rot) || !statSync(rot).isDirectory()) { console.error(`Fant ikke mappa ${rot}`); process.exit(1); }
  const [forrigeFil] = verdi('--forrige');
  const o = driftsoversikt(rot, {
    doctor: !args.includes('--uten-doctor'),
    doctorFor: verdi('--doctor-for'),
    forrige: forrigeFil ? lesJson(forrigeFil) : null
  });
  try {
    const mal = skrivRapport(o, ut);
    console.log(`${o.rader.length} prosjekter. Skrev driftsoversikt.csv, .html og .json til ${mal}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
