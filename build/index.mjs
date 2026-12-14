// Byggesteget: templates/*.html + content/<side>.json -> dist/*.html
// Besoekende faar ren statisk HTML. Ingen kall paa lesestien, ingen blink.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, cpSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lesPanel, lagPanel, lesNettsted, bakDatoer, DATOSKRIPT } from './panel.mjs';
import { parse } from 'node-html-parser';
import { lagOppslag } from './mirror.mjs';
import { bakeTekst, bakeBilder, bakeLister, bakeLenker, settStilProp, settFokuspunkt } from './bake.mjs';
import { lesSamlinger, synlige, slugErGyldig } from './samling.mjs';
import { bakInnleggside, lagSkjema, renTekst } from './innleggside.mjs';
import { blobSha, MANGLER } from '../api/_git.mjs';
import { skrivMedieindeks } from './media.mjs';

const EDITOR = fileURLToPath(new URL('../editor/', import.meta.url));

// Disse tre klassene bakes inn i den statiske HTML-en av bake.mjs, men er ellers
// bare definert i editor/edit.css, som bare en verifisert admin faar lastet.
// Uten dem ser klienten et kort som skjult hos seg selv mens alle besokende ser
// det. Inline i head er den ene formen som ikke kan glemmes.
//
// [data-list-detail] hoerer til samme klasse feil. Detaljblokken er den lange
// teksten bak et kort, og skal bare vises i overlegget som detail-modal.js
// aapner. La den regelen ligge i detail-modal.js, holdt den bare saa lenge
// scriptet faktisk kjoerte: en 404, en blokkert script-tag eller en relativ
// sti fra en undermappe-mal ga hver besoekende hele detaljteksten til hvert
// kort dumpet rett inn i lista. Inline i head virker foer forste maling, saa
// den rekker heller ikke aa blinke mens den deferrede scripten laster.
// body.adm-editing slaar den paa igjen for admin, som skal se og redigere
// detaljteksten i sidefloten.
const PUBLIKUMSSTIL = '<style>.is-hidden-item{display:none}.txt-lg{font-size:1.25em}.txt-sm{font-size:0.85em}' +
  '[data-list-detail]{display:none}body.adm-editing [data-list-detail]{display:block}</style>';

// Synlige innlegg, nyeste dato foerst. Samme rekkefoelge i lista paa
// foreldresiden og blant de relaterte paa innleggssiden.
function sorterte(liste) {
  return synlige(liste).slice().sort((a, b) => {
    const da = String(a.dato || '');
    const db = String(b.dato || '');
    if (da === db) return 0;
    return da > db ? -1 : 1;
  });
}

// Fyller listeseksjonen [data-samling="navn"] paa foreldresiden med de synlige
// innleggene i den samlingen, nyeste dato foerst. Seksjonen laases med samme
// attributt som resten av motoren bruker for skrivebeskyttede speil
// (data-content-src, sjekket av editor/edit.js sin inMirror()): kilden er
// samlingen, og et innlegg redigeres der, ikke i lista paa foreldresiden.
// Laasen dekker HELE beholderen, saa et [data-samling]-element skal ikke
// inneholde egne data-edit/data-edit-image utenom listemalen (se README).
//
// Hvert kort faar data-samling-post="navn/slug", saa editor/edit.js vet
// hvilket innlegg et utsnitt som dras paa plass her, skal lagres i.
//
// BEVISSTE FORSKJELLER fra bakeLister() i build/bake.mjs. Endres bakeLister,
// er dette de tre stedene som IKKE foelger med av seg selv:
//   1. Mal-valg: bakeLister rendrer post i fra malStrenger[i], saa et
//      framhevet kort 2 beholder formen sin. bakSamlinger bruker alltid den
//      foerste malen, fordi antall innlegg i en samling er ukjent og vokser.
//   2. Fokuspunkt: begge leser felt@pos. Bare bakeLister leser
//      felt@pos-modal: samlinger har ingen "Les mer"-modal, innlegget har sin
//      egen side, og den bruker felt@pos (se fyllInnlegg i innleggside.mjs).
//   3. _skjult: bakeLister legger paa .is-hidden-item. Samlinger skjuler med
//      _kladd i stedet, og et utkast bygges aldri (se synlige() i
//      build/samling.mjs). De to er ulike mekanismer med vilje.
function bakSamlinger(dom, samlinger) {
  let treff = 0;

  for (const beholder of dom.querySelectorAll('[data-samling]')) {
    const navn = beholder.getAttribute('data-samling');
    beholder.setAttribute('data-content-src', `samling:${navn}`);

    const liste = samlinger[navn];
    if (!Array.isArray(liste) || liste.length === 0) continue;

    // synlige() filtreres FOER malen fjernes: en samling der alt som finnes
    // er utkast har liste.length > 0, men ingenting aa vise. Uten dette sjekket
    // fjernet koden malen og satte ingenting tilbake, saa hele seksjonen ble
    // tom paa den ferdige siden i stedet for aa la plassholderen staa urort.
    let poster = sorterte(liste);
    // data-samling-sist="status=solgt": innlegg der feltet inneholder verdien,
    // legges bakerst, foer data-samling-antall kutter lista.
    const [sistFelt, sistVerdi] = String(beholder.getAttribute('data-samling-sist') || '').split('=');
    if (sistFelt && sistVerdi) {
      const treff = (p) => renTekst(p[sistFelt]).toLowerCase().includes(sistVerdi.toLowerCase());
      poster = [...poster.filter((p) => !treff(p)), ...poster.filter(treff)];
    }
    if (poster.length === 0) continue;

    const maler = beholder.querySelectorAll('[data-list-item]');
    if (maler.length === 0) continue;

    const malStreng = maler[0].toString();
    maler.forEach((el) => el.remove());

    // Number('tre') er NaN, og slice(0, NaN) gir en tom liste: en skrivefeil i
    // ett attributt slettet foer hele seksjonen fra den ferdige siden, stille.
    // Et ugyldig tall skal heller vise alt og si fra.
    const antall = beholder.getAttribute('data-samling-antall');
    if (antall != null) {
      const n = Number(antall);
      if (Number.isFinite(n) && n > 0) poster = poster.slice(0, n);
      else console.warn(`  ! data-samling-antall="${antall}" er ikke et gyldig tall, viser alle innlegg`);
    }

    poster.forEach((post) => {
      const rotNode = parse(malStreng);
      const element = rotNode.querySelector('[data-list-item]');
      if (!element) return;

      for (const felt of element.querySelectorAll('[data-list-field]')) {
        const k = felt.getAttribute('data-list-field');
        if (post[k] != null) felt.set_content(post[k]);
      }

      for (const felt of element.querySelectorAll('[data-list-image-field]')) {
        const k = felt.getAttribute('data-list-image-field');
        if (post[k] == null) continue;
        if (felt.tagName === 'IMG') {
          felt.setAttribute('src', post[k]);
          if (post.tittel) felt.setAttribute('alt', post.tittel);
        } else {
          settStilProp(felt, 'background-image', `url('${post[k]}')`);
        }
        settFokuspunkt(felt, post[`${k}@pos`]);
      }
      element.setAttribute('data-samling-post', `${navn}/${post.slug}`);

      for (const lenke of element.querySelectorAll('[data-samling-lenke]')) {
        lenke.setAttribute('href', `/${navn}/${post.slug}/`);
      }

      beholder.appendChild(element);
      treff++;
    });
  }

  return treff;
}

// Samlingsnavnet kommer fra et JSON-filnavn og gaar ikke gjennom slugErGyldig,
// saa en samling som heter noe med & gir ugyldig XML uten dette steget.
function xmlTrygg(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Utvider dist/sitemap.xml med innleggssidenes stier. Kalles aldri naar stier
// er tom, saa et prosjekt uten samling rorer aldri en static/sitemap.xml som
// allerede ble kopiert som den er (se cpSync(STATISK, DIST, ...) over).
//
// Motoren har ingen domene-konfigurasjon noe sted (bevisst, se de relative
// stiene ellers i denne fila). Domenet leses derfor ut av den foerste
// <loc>-verdien i en sitemap prosjektet allerede har, og de nye oppfoeringene
// gjenbruker noeyaktig samme skjema+host.
//
// Finnes ingen slik base, skrives INGEN fil. Sitemaps.org-protokollen krever
// at <loc> er en fullt kvalifisert URL med protokoll, og Google Search Console
// forkaster hele fila naar en oppfoering er rot-relativ. En ufullstendig
// sitemap som dessuten bare ville listet innleggene, og verken forsiden eller
// de andre bygde sidene, er verre enn ingen sitemap.
function oppdaterSitemap(DIST, stier) {
  if (stier.length === 0) return;

  const sitemapSti = join(DIST, 'sitemap.xml');
  const varsle = () => console.warn(
    '  ! prosjektet har innlegg, men ingen sitemap med domene aa bygge videre paa. ' +
    'Legg en static/sitemap.xml med minst en absolutt URL i seg ' +
    '(f.eks. <url><loc>https://kundedomene.no/</loc></url>) om du vil ha innleggene i sitemapen.');

  if (!existsSync(sitemapSti)) { varsle(); return; }

  let xml = readFileSync(sitemapSti, 'utf8');
  const forsteLoc = xml.match(/<loc>([^<]+)<\/loc>/);
  const domene = forsteLoc ? (forsteLoc[1].match(/^https?:\/\/[^/]+/) || [''])[0] : '';
  if (!domene) { varsle(); return; }

  const nyeUrler = stier.map((s) => `<url><loc>${domene}${xmlTrygg(s)}</loc></url>`).join('');
  // Ingen </urlset>-tag betyr en oedelagt fil fra foer: xml staar da uroert,
  // ingenting skrives, samme "krasj aldri paa daarlig innhold"-prinsipp som
  // resten av bygget.
  if (!xml.includes('</urlset>')) return;
  xml = xml.replace('</urlset>', `${nyeUrler}</urlset>`);
  writeFileSync(sitemapSti, xml);
}

// Samme kildeoppslag som lagOppslag: naermeste data-content-src, ellers siden selv.
// standard: malens eget innhold per felt (tekst og bildesti), foer bakingen.
// Historikken bruker det naar en eldre versjon mangler feltet, altsaa da siden
// viste malens tekst (oppdrag 10 og 12).
function noterFelt(dom, side, ut, standard = {}) {
  for (const [attr, medPos] of [['data-edit', false], ['data-edit-image', true], ['data-editable-list', false]]) {
    for (const el of dom.querySelectorAll(`[${attr}]`)) {
      let kilde = side;
      for (let n = el; n; n = n.parentNode) { const k = n.getAttribute && n.getAttribute('data-content-src'); if (k) { kilde = k; break; } }
      const fil = `content/${kilde}.json`, navn = el.getAttribute(attr);
      const std = (standard[fil] ||= {});
      if (!(navn in std) && attr !== 'data-editable-list') std[navn] = attr === 'data-edit' ? el.innerHTML.trim() : (el.getAttribute('src') || '');
      (ut[fil] ||= new Set()).add(navn);
      if (medPos) { ut[fil].add(`${navn}@pos`); ut[fil].add(`${navn}@alt`); } // @alt: mediebiblioteket (11)
    }
  }
}

export function build(config = {}) {
  const rot = config.rot || process.cwd();
  const sti = (s, standard) => {
    const v = s || standard;
    return isAbsolute(v) ? v : join(rot, v);
  };

  const TPL = sti(config.templates, 'templates');
  const INNHOLD = sti(config.content, 'content');
  // static/ er ikke konfigurerbar: api/_stier.mjs laaser opplastingsstien til
  // static/assets/uploads/, og de to maa peke samme sted. Var den konfigurerbar,
  // kunne et prosjekt bygge groent og likevel gi 404 paa hvert opplastet bilde.
  const STATISK = join(rot, 'static');
  const DIST = sti(config.dist, 'dist');

  // OEdelagt JSON skal aldri stoppe et bygg. En kundeside som ikke lar seg
  // deploye fordi en fil har en komma-feil, er verre enn en side som viser
  // standardteksten sin til noen retter opp.
  function lastInnhold(side) {
    const f = join(INNHOLD, `${side}.json`);
    if (!existsSync(f)) return {};
    try { return JSON.parse(readFileSync(f, 'utf8')); }
    catch { console.warn(`  ! ${side}.json lar seg ikke lese som JSON, bruker malens standardtekst`); return {}; }
  }

  // rmSync er den ene destruktive operasjonen i pakken. Vakten maa fange baade
  // dist som forelder til en kildemappe OG dist lik en av dem: dist: 'templates'
  // slettet malene og meldte "Bygde 0 sider" som en suksess.
  if (DIST === rot || [TPL, INNHOLD, STATISK].some((k) => k === DIST || k.startsWith(DIST + sep))) {
    throw new Error(`dist-mappa (${DIST}) inneholder kildefilene og kan ikke slettes. Velg en egen mappe.`);
  }

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  if (existsSync(STATISK)) cpSync(STATISK, DIST, { recursive: true });
  cpSync(EDITOR, join(DIST, 'admin'), { recursive: true });

  const samlinger = lesSamlinger(rot, (f) => readFileSync(f, 'utf8'), existsSync, (m) => readdirSync(m));

  // post.slug havner rett i en filsti (join(DIST, navn, post.slug)) og i en
  // href lenger ned. Et innlegg uten slug, eller med en slug som ikke matcher
  // det trygge moensteret lagSlug produserer (f.eks. "../../evil"), hopper vi
  // over her, foer noe annet bruker samlingen. Ett odelagt innlegg skal aldri
  // stoppe resten av bygget, samme prinsipp som lastInnhold() og lesSamlinger().
  for (const [navn, liste] of Object.entries(samlinger)) {
    samlinger[navn] = liste.filter((post) => {
      if (slugErGyldig(post.slug)) return true;
      console.warn(`  ! "${navn}": et innlegg har en manglende eller ugyldig slug (${JSON.stringify(post.slug)}), hoppes over`);
      return false;
    });
  }

  let sider = 0, treff = 0, innlegg = 0;
  const innleggStier = [];
  const panelFunn = [];
  let nettsted = { navn: '', fonter: [] };
  const etiketter = {};
  // Feltene malene faktisk bruker, per innholdsfil, ogsaa gjennom
  // data-content-src fra andre sider (oppdrag 10). Historikken fjerner bare
  // felt som ingen mal bruker. Bare navn, aldri innhold.
  const brukteFelt = {}, malStandard = {}, sideTitler = {};

  for (const fil of readdirSync(TPL)) {
    if (!fil.endsWith('.html')) continue;
    // Maler som starter med _ hoerer til en samling (f.eks. _innlegg.html) og
    // bygges aldri som en egen side. Se lenger ned for hvordan de faktisk brukes.
    // Regelen er ubetinget, og gjelder ogsaa prosjekter uten samlinger. Et
    // eksisterende prosjekt kan ha en understrek-mal av en helt annen grunn og
    // miste siden sin stille, saa alt annet enn _innlegg.html sier fra.
    if (fil.startsWith('_')) {
      const navn = fil.slice(1, -'.html'.length);
      if (fil !== '_innlegg.html' && !(navn in samlinger)) {
        console.warn(`  ! ${fil} hoppes over (starter med _, bygges ikke som egen side). Var dette meningen?`);
      }
      continue;
    }
    const side = fil.replace(/\.html$/, '');
    const dom = parse(readFileSync(join(TPL, fil), 'utf8'), { comment: true });
    const slaOpp = lagOppslag(lastInnhold(side), lastInnhold);
    // Panelet trenger malens eget standardinnhold, saa merkene leses foer bakingen.
    panelFunn.push(lesPanel(dom, side));
    noterFelt(dom, side, brukteFelt, malStandard);
    if (side === 'index') nettsted = lesNettsted(dom);

    treff += bakeTekst(dom, slaOpp);
    bakeLenker(dom, slaOpp);
    treff += bakeBilder(dom, slaOpp);
    treff += bakeLister(dom, slaOpp);
    // Lesbart sidenavn til startsidens «Siste endringer»: <title> foer « | ».
    sideTitler[side] = (dom.querySelector('title')?.textContent || '').split(/\s+[|–·]\s+/)[0].trim() || side;
    // Knappeteksten og overskriften redigeringssiden bruker, satt paa lista.
    for (const b of dom.querySelectorAll('[data-samling]')) {
      const navn = b.getAttribute('data-samling');
      etiketter[navn] = etiketter[navn] || {};
      for (const [attr, k] of [['data-samling-ny', 'ny'], ['data-samling-tittel', 'tittel']]) {
        if (b.getAttribute(attr) && !etiketter[navn][k]) etiketter[navn][k] = b.getAttribute(attr);
      }
    }
    treff += bakSamlinger(dom, samlinger);
    if (bakDatoer(dom) > 0) dom.querySelector('body')?.insertAdjacentHTML('beforeend', DATOSKRIPT);

    const head = dom.querySelector('head');
    if (head) head.insertAdjacentHTML('beforeend', PUBLIKUMSSTIL);

    let html = dom.toString();
    if (!/^\s*<!doctype/i.test(html)) html = `<!DOCTYPE html>\n${html}`;
    writeFileSync(join(DIST, fil), html);
    sider++;
  }

  // En side per innlegg, fra templates/_innlegg.html. Mangler samlingsmappa
  // helt, er samlinger {} og loekka under gjoer ingenting. Mangler bare malen
  // (en samling finnes, men ingen _innlegg.html), skal bygget IKKE kaste: det
  // er doctor sin jobb aa si fra om det.
  // En side per innlegg, fra templates/_<samling>.html eller, uten den,
  // templates/_innlegg.html. Mangler begge, skal bygget IKKE kaste: det er
  // doctor sin jobb aa si fra. Skjemaet redigeringssiden trenger, lages av
  // samme mal og skrives til dist/admin/samlinger.json.
  const skjema = {};
  for (const [navn, liste] of Object.entries(samlinger)) {
    const malSti = [join(TPL, `_${navn}.html`), join(TPL, '_innlegg.html')].find((f) => existsSync(f));
    if (!malSti) continue;
    const malRaw = readFileSync(malSti, 'utf8');
    skjema[navn] = { tittel: navn, ny: 'Legg ut nytt innlegg', ...etiketter[navn], felt: lagSkjema(malRaw) };

    const poster = sorterte(liste);
    poster.forEach((post, i) => {
      const dom = parse(malRaw, { comment: true });
      bakInnleggside(dom, poster, i, navn);

      const head = dom.querySelector('head');
      if (head) head.insertAdjacentHTML('beforeend', PUBLIKUMSSTIL);

      let html = dom.toString();
      if (!/^\s*<!doctype/i.test(html)) html = `<!DOCTYPE html>\n${html}`;

      const utMappe = join(DIST, navn, post.slug);
      mkdirSync(utMappe, { recursive: true });
      writeFileSync(join(utMappe, 'index.html'), html);
      innlegg++;
      innleggStier.push(`/${navn}/${post.slug}/`);
    });
  }
  const panel = { nettsted: nettsted.navn, ...lagPanel(panelFunn) };
  // Admin-sidene bruker sidens egne fonter (se lesNettsted i panel.mjs).
  for (const f of ['panel.html', 'samling.html', 'logg-inn.html']) {
    const sti = join(DIST, 'admin', f);
    if (!existsSync(sti)) continue;
    const lenker = nettsted.fonter.map((h) => `<link rel="stylesheet" href="${h.replace(/"/g, '&quot;')}">`).join('\n');
    writeFileSync(sti, readFileSync(sti, 'utf8').replace('<!-- sidens-fonter -->', lenker));
  }
  // /admin er den felles innloggingen (oppdrag 08), med mindre prosjektet har
  // sin egen adminrute fra foer. /admin/logg-inn finnes uansett, og det er
  // den alle innganger paa nettsiden sender til.
  const egenAdminrute = ['admin.html', join('admin', 'index.html')].some((f) => existsSync(join(TPL, f)))
    || existsSync(join(STATISK, 'admin', 'index.html'));
  if (!egenAdminrute) copyFileSync(join(DIST, 'admin', 'logg-inn.html'), join(DIST, 'admin', 'index.html'));
  if (panel.faner.length || panel.omtaler.length || panel.nyhetsbrev || panel.bestillinger) {
    writeFileSync(join(DIST, 'admin', 'panel.json'), JSON.stringify(panel, null, 2));
  }
  if (Object.keys(skjema).length) {
    writeFileSync(join(DIST, 'admin', 'samlinger.json'), JSON.stringify(skjema, null, 2));
  }

  // Revisjonen (Git sin blob-sha) for innholdet hver side ble bygget fra.
  // Direkteredigering sender den med ved publisering, saa en side bygget fra
  // utdatert innhold oppdages i stedet for aa overskrive nyere publiseringer.
  // Ligger under /admin/ og inneholder bare sjekksummer, aldri innhold.
  const revisjon = (f) => (existsSync(f) ? blobSha(readFileSync(f, 'utf8')) : MANGLER);
  const revisjoner = {};
  for (const fil of readdirSync(TPL)) {
    if (!fil.endsWith('.html') || fil.startsWith('_')) continue;
    const side = fil.slice(0, -5);
    revisjoner[`content/${side}.json`] = revisjon(join(INNHOLD, `${side}.json`));
  }
  for (const navn of Object.keys(samlinger)) {
    revisjoner[`content/samlinger/${navn}.json`] = revisjon(join(rot, 'content', 'samlinger', `${navn}.json`));
  }
  writeFileSync(join(DIST, 'admin', 'revisjoner.json'), JSON.stringify(revisjoner, null, 2));
  writeFileSync(join(DIST, 'admin', 'felt.json'), JSON.stringify(
    Object.fromEntries(Object.entries(brukteFelt).map(([f, s]) => [f, [...s].sort()])), null, 2));
  writeFileSync(join(DIST, 'admin', 'standard.json'), JSON.stringify(malStandard, null, 2));
  writeFileSync(join(DIST, 'admin', 'sider.json'), JSON.stringify(sideTitler, null, 2));
  // Mediebiblioteket (oppdrag 11): bare offentlige bildestier, maal og bruk.
  skrivMedieindeks({ statisk: STATISK, innhold: INNHOLD, dist: DIST });

  // Etter alle innleggssidene er skrevet, saa sitemap-en teller faktisk
  // bygde stier og ikke bare content/samlinger/-JSON-en (et innlegg med
  // ugyldig slug ble filtrert bort lenger opp og skal ikke faa en <loc>).
  oppdaterSitemap(DIST, innleggStier);

  console.log(`✓ Bygde ${sider} sider (${innlegg} innlegg) med ${treff} innholdstreff -> dist/`);
  return { sider, treff, innlegg };
}
