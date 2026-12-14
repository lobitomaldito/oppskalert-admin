#!/usr/bin/env node
// Kartlegger hvilke lokale prosjekter som bruker oppskalert-admin, og hvordan.
// Leser bare: package.json, package-lock.json, node_modules/oppskalert-admin/
// package.json, api/*.js, templates/*.html, content/samlinger/ og
// .vercel/project.json. Skriver aldri i prosjektmappene.
//
//   node verktoy/kartlegg.mjs [rot] [--json] [--status fil.json]
//
// --status leser { "<stage>": ["mappenavn", ...] } fra ringeappens prospects
// (sold, demo_sent, lost ...). Mapper som ikke er koblet der, blir «ukjent».
//
// rot er standard ~/Desktop/Antigravity/Nettsider. Uten --json skrives en
// markdown-rapport til stdout. Ikke en del av npm-pakken (se "files").
import { readFileSync, readdirSync, existsSync, statSync, lstatSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HOPP = new Set(['node_modules', '.git', 'dist', '.vercel', '.next', '.nuxt', '.output']);

function lesJson(fil) {
  try { return JSON.parse(readFileSync(fil, 'utf8')); } catch (e) { return null; }
}
function les(fil) { try { return readFileSync(fil, 'utf8'); } catch (e) { return ''; } }
function filer(mappe, endelse) {
  try { return readdirSync(mappe).filter((f) => f.endsWith(endelse)).map((f) => join(mappe, f)); } catch (e) { return []; }
}

// Alle package.json under rot som har oppskalert-admin i dependencies eller
// devDependencies, ned til `dybde` mapper. node_modules og bygg hoppes over.
export function finnProsjekter(rot, dybde = 3) {
  const funn = [];
  (function gaa(mappe, niva) {
    const pakke = join(mappe, 'package.json');
    if (existsSync(pakke)) {
      const p = lesJson(pakke);
      const dekl = p && ((p.dependencies || {})['oppskalert-admin'] || (p.devDependencies || {})['oppskalert-admin']);
      if (dekl) funn.push(mappe);
    }
    if (niva >= dybde) return;
    let barn = [];
    try { barn = readdirSync(mappe, { withFileTypes: true }); } catch (e) { return; }
    for (const b of barn) {
      if (!b.isDirectory() || HOPP.has(b.name) || b.name.startsWith('.')) continue;
      gaa(join(mappe, b.name), niva + 1);
    }
  })(rot, 0);
  return funn.sort();
}

// Deklarert versjon: taggen etter # i github-spesifikasjonen. Alt annet
// (file:, latest, en commit) rapporteres som det staar, merket uten tagg.
export function deklarert(spes) {
  const m = String(spes).match(/#v?(\d+\.\d+\.\d+)$/);
  if (m) return { versjon: m[1], kilde: 'tagg' };
  if (/^file:|^link:/.test(spes)) return { versjon: null, kilde: 'lokal sti' };
  return { versjon: null, kilde: 'uten tagg' };
}

// En api-fil er pakkens egen naar den bare re-eksporterer fra pakken.
const REEKSPORT = /^\s*export\s*\{\s*default\s*\}\s*from\s*['"]oppskalert-admin\/api\/([\w.-]+)['"];?\s*$/;
const MODULER = [
  ['panel', /data-panel[=\s>]/],
  ['omtaler', /data-panel-omtaler/],
  ['nyhetsbrev', /data-panel-nyhetsbrev/],
  ['bestillinger', /data-panel-bestillinger/],
  ['statistikk', /data-panel-statistikk/],
  ['samlingsskjema', /\/admin\/skjema\.js/],
  ['instagram', /data-editable-list="insta"/],
  ['henvendelse', /data-henvendelse/]
];

export function analyser(mappe) {
  const p = lesJson(join(mappe, 'package.json')) || {};
  const spes = (p.dependencies || {})['oppskalert-admin'] || (p.devDependencies || {})['oppskalert-admin'];
  const dekl = deklarert(spes);

  const lock = lesJson(join(mappe, 'package-lock.json'));
  const lockPost = lock && lock.packages && lock.packages['node_modules/oppskalert-admin'];
  const laast = lockPost ? { versjon: lockPost.version || null, resolved: lockPost.resolved || null } : null;

  const nmSti = join(mappe, 'node_modules', 'oppskalert-admin');
  let installert = null;
  if (existsSync(join(nmSti, 'package.json'))) {
    const ip = lesJson(join(nmSti, 'package.json'));
    let symlenke = false;
    try { symlenke = lstatSync(nmSti).isSymbolicLink(); } catch (e) {}
    installert = { versjon: ip && ip.version, symlenke, til: symlenke ? realpathSync(nmSti) : null };
  }

  const api = filer(join(mappe, 'api'), '.js').concat(filer(join(mappe, 'api'), '.mjs'));
  const pakkeApi = [];
  const egneApi = [];
  for (const f of api) {
    const navn = f.split('/').pop();
    if (navn.startsWith('_')) { egneApi.push(navn); continue; }
    const m = les(f).trim().match(REEKSPORT);
    if (m) pakkeApi.push(navn); else egneApi.push(navn);
  }

  const maler = filer(join(mappe, 'templates'), '.html');
  const malTekst = maler.map(les).join('\n');
  const moduler = MODULER.filter(([, re]) => re.test(malTekst)).map(([n]) => n);
  if (pakkeApi.includes('instagram.js') && !moduler.includes('instagram')) moduler.push('instagram');
  if (pakkeApi.includes('henvendelse.js') && !moduler.includes('henvendelse')) moduler.push('henvendelse');
  const samlinger = filer(join(mappe, 'content', 'samlinger'), '.json').map((f) => f.split('/').pop().replace(/\.json$/, ''));

  const vercel = lesJson(join(mappe, '.vercel', 'project.json'));
  const harEditSkript = /\/admin\/edit\.js/.test(malTekst);

  const avvik = [];
  if (!lock) avvik.push('mangler låsefil');
  else if (!lockPost) avvik.push('låsefila mangler pakken');
  if (dekl.versjon && laast && laast.versjon && laast.versjon !== dekl.versjon) avvik.push(`låst ${laast.versjon}, deklarert ${dekl.versjon}`);
  if (!installert) avvik.push('ikke installert');
  else if (dekl.versjon && installert.versjon !== dekl.versjon) avvik.push(`installert ${installert.versjon}, deklarert ${dekl.versjon}`);
  if (!maler.length) avvik.push('ingen templates/');
  else if (!harEditSkript) avvik.push('malene laster ikke edit.js');

  return {
    mappe, spes, deklarert: dekl.versjon, kilde: dekl.kilde, laast, installert,
    pakkeApi, egneApi, moduler, samlinger, maler: maler.length,
    vercelProsjekt: vercel ? vercel.projectName || vercel.projectId || 'koblet' : null,
    avvik
  };
}

// Mulige duplikater: samme Vercel-prosjekt, eller mappenavn som er like
// etter at versjonsmerker som «v2», «ny», «2» og «neon» er tatt bort.
export function duplikater(rader) {
  const grupper = new Map();
  const legg = (nokkel, r) => { if (!grupper.has(nokkel)) grupper.set(nokkel, []); grupper.get(nokkel).push(r); };
  for (const r of rader) {
    const navn = r.navn.toLowerCase().split('/')[0]
      .replace(/\b(v\d+|ny|neon|neon-test|test|kopi|backup|\d)\b/g, '').replace(/[^a-zæøå]+/g, '');
    legg('navn:' + navn, r);
    if (r.vercelProsjekt && r.vercelProsjekt !== 'koblet') legg('vercel:' + r.vercelProsjekt, r);
  }
  const ut = [];
  const sett = new Set();
  for (const [nokkel, g] of grupper) {
    if (g.length < 2) continue;
    const id = g.map((r) => r.navn).sort().join('|');
    if (sett.has(id)) continue;
    sett.add(id);
    ut.push({ grunn: nokkel.startsWith('vercel:') ? 'samme Vercel-prosjekt' : 'likt navn', navn: g.map((r) => r.navn) });
  }
  return ut;
}

const norm = (s) => String(s).normalize('NFC').trim().toLowerCase();

export function kartlegg(rot, status = null) {
  const oppslag = new Map();
  for (const [stage, mapper] of Object.entries(status || {})) for (const m of mapper) oppslag.set(norm(m), stage);
  const rader = finnProsjekter(rot).map((m) => {
    const navn = relative(rot, m);
    return { ...analyser(m), navn, status: status ? oppslag.get(norm(navn)) || 'ukjent' : null };
  });
  return { rot, tid: new Date().toISOString(), rader, duplikater: duplikater(rader) };
}

function tell(liste, f) {
  const m = new Map();
  for (const x of liste) { const k = f(x); m.set(k, (m.get(k) || 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}

export function rapport(k) {
  const r = k.rader;
  const ut = [];
  ut.push(`# Versjonskart for oppskalert-admin`, '', `Lest ${k.tid.slice(0, 10)} fra \`${k.rot}\`. ${r.length} prosjektmapper har pakken i package.json.`, '');
  ut.push('## Deklarert versjon', '', '| Versjon | Antall |', '|---|---|');
  for (const [v, n] of tell(r, (x) => x.deklarert || `(${x.kilde}: ${x.spes})`)) ut.push(`| ${v} | ${n} |`);
  ut.push('', '## Installert versjon i node_modules', '', '| Versjon | Antall |', '|---|---|');
  for (const [v, n] of tell(r, (x) => x.installert ? x.installert.versjon + (x.installert.symlenke ? ' (symlenke)' : '') : 'ikke installert')) ut.push(`| ${v} | ${n} |`);
  if (r.some((x) => x.status)) {
    ut.push('', '## Status i ringeappen og deklarert versjon', '', '| Status | Antall | Versjoner |', '|---|---|---|');
    for (const [s, n] of tell(r, (x) => x.status)) ut.push(`| ${s} | ${n} | ${tell(r.filter((x) => x.status === s), (x) => x.deklarert || x.kilde).map(([v, c]) => `${v} (${c})`).join(', ')} |`);
  }
  ut.push('', '## Moduler', '', '| Modul | Prosjekter |', '|---|---|');
  for (const [v, n] of tell(r.flatMap((x) => x.moduler.length ? x.moduler : ['(bare direkteredigering)']), (x) => x)) ut.push(`| ${v} | ${n} |`);
  const medSamling = r.filter((x) => x.samlinger.length);
  const medEgne = r.filter((x) => x.egneApi.length);
  ut.push('', `Samlinger: ${medSamling.length} prosjekter. Egne API-filer i api/: ${medEgne.length} prosjekter.`, '');
  ut.push('## Avvik', '', '| Prosjekt | Avvik |', '|---|---|');
  for (const x of r.filter((x) => x.avvik.length)) ut.push(`| ${x.navn} | ${x.avvik.join('; ')} |`);
  ut.push('', '## Mulige duplikater', '', '| Grunn | Mapper |', '|---|---|');
  for (const d of k.duplikater) ut.push(`| ${d.grunn} | ${d.navn.join(', ')} |`);
  ut.push('', '## Alle prosjekter', '', '| Prosjekt | Status | Deklarert | Låst | Installert | Moduler | Samlinger | Egne API | Vercel |', '|---|---|---|---|---|---|---|---|---|');
  for (const x of r) {
    ut.push(`| ${x.navn} | ${x.status || '–'} | ${x.deklarert || x.kilde} | ${x.laast ? x.laast.versjon || '?' : '–'} | ${x.installert ? x.installert.versjon : '–'} | ${x.moduler.join(', ') || '–'} | ${x.samlinger.join(', ') || '–'} | ${x.egneApi.join(', ') || '–'} | ${x.vercelProsjekt ? 'ja' : 'nei'} |`);
  }
  return ut.join('\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const rot = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--status') || join(homedir(), 'Desktop/Antigravity/Nettsider');
  if (!existsSync(rot) || !statSync(rot).isDirectory()) { console.error(`Fant ikke mappa ${rot}`); process.exit(1); }
  const si = args.indexOf('--status');
  const status = si > -1 ? JSON.parse(readFileSync(args[si + 1], 'utf8')) : null;
  const k = kartlegg(rot, status);
  process.stdout.write(args.includes('--json') ? JSON.stringify(k, null, 2) + '\n' : rapport(k));
}
