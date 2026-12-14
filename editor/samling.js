/* ============================================================
   Redigeringssiden for samlinger: /admin/samling?navn=<samling>[&slug=<innlegg>]
   Kopiert til dist/admin/ av bygget, lastet av editor/samling.html.

   Liste over innleggene, en stor knapp for nytt innlegg, og et skjema for aa
   skrive, rette, skjule og slette. Feltene kommer fra dist/admin/samlinger.json,
   som bygget lager av samlingens egen mal (build/innleggside.mjs), saa en
   nettbutikk faar pris og status og en blogg faar ingress og broedtekst uten
   at denne fila vet forskjell.

   Innleggene hentes fra /api/save med handling "les", aldri fra dist/: der
   ligger ikke utkastene, og der er de ikke oppdatert foer Vercel har bygget.
   Hvert trykk paa Publiser er ett kall, ett commit og ett bygg, bildene med.

   ES5 med vilje, samme som edit.js: klienten kan sitte paa en eldre iPad.
   ============================================================ */
(function () {
  'use strict';

  // -------------------------------------------------------
  //  RENE HJELPERE (testet i test/samling-side.test.mjs)
  // -------------------------------------------------------
  // ES5-tvillingen til lagSlug() i build/samling.mjs. Kollisjoner (-2, -3)
  // loeses av serveren, som ser alle slugene.
  function lagSlug(tittel) {
    var s = String(tittel || '').trim().toLowerCase();
    s = s.replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa');
    s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || 'innlegg';
  }

  // Feltene er HTML: bygget setter dem inn raatt. Det klienten skriver, er
  // tekst, og maa escapes paa vei inn. & foerst, ellers escapes escapingen.
  function escapeHtml(tekst) {
    return String(tekst == null ? '' : tekst)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Tom linje skiller avsnitt, enkelt linjeskift blir <br>.
  function tekstTilHtml(tekst) {
    var deler = escapeHtml(tekst).replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/);
    var ut = [];
    for (var i = 0; i < deler.length; i++) {
      var avsnitt = deler[i].trim();
      if (avsnitt) ut.push('<p>' + avsnitt.replace(/\n/g, '<br>') + '</p>');
    }
    return ut.join('');
  }

  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

  // Motsatt vei, naar et lagret innlegg skal inn i skjemaet igjen.
  function htmlTilTekst(html) {
    var s = String(html == null ? '' : html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, function (m, e) { return ENT[e]; });
    return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // rensHtml slipper bare gjennom formateringen tekstfeltet tilbyr: avsnitt,
  // mellomtittel (h2, h3), fet, kursiv, lister og lenker. Alt annet blir ren
  // tekst eller forsvinner: stiler og klasser fra Word, span, font, bilder,
  // skript. Brukes paa alt som skal inn i eller ut av et formatert felt, ogsaa
  // det som limes inn. Tekst som ligger loest, eller i en div (Chrome lager
  // div-linjer), pakkes i <p>. Tomme avsnitt fjernes.
  var BLOKK = { p: 'p', h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3' };
  var LISTE = { ul: 'ul', ol: 'ol' };
  var INLINE = { strong: 'strong', b: 'strong', em: 'em', i: 'em', a: 'a' };
  var GRENSE = /^(div|blockquote|section|article|header|footer|figure|table|thead|tbody|tr|td|th|pre|hr)$/;
  var TRYGG_LENKE = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

  function rensHtml(html) {
    var s = String(html == null ? '' : html)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|head|title|xml|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
    var ut = '', blokk = null, blokkStart = 0, liste = null, dybde = 0, inline = [];
    var bit = /<(\/?)([a-zA-Z][\w:-]*)([^>]*)>|([^<]+)|</g, m;

    function lukkListe() {
      if (liste) ut += '</' + liste + '>';
      liste = null; dybde = 0;
    }
    function lukkBlokk() {
      if (!blokk) return;
      for (var i = inline.length - 1; i >= 0; i--) ut += '</' + inline[i] + '>';
      inline = [];
      ut += '</' + blokk + '>';
      var innhold = ut.slice(blokkStart).replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '');
      if (!innhold) ut = ut.slice(0, blokkStart);
      blokk = null;
    }
    function aapneBlokk(tag) {
      blokkStart = ut.length;
      ut += '<' + tag + '>';
      blokk = tag;
    }
    function sikreBlokk() {
      if (!blokk) aapneBlokk(liste ? 'li' : 'p');
    }

    while ((m = bit.exec(s))) {
      if (m[4] !== undefined || m[0] === '<') {
        var tekst = m[0] === '<' ? '&lt;' : m[4].replace(/>/g, '&gt;');
        if (!blokk && !/\S/.test(tekst.replace(/&nbsp;/g, ' '))) continue;
        sikreBlokk();
        ut += tekst;
        continue;
      }
      var slutt = m[1] === '/', navn = m[2].toLowerCase(), attr = m[3];

      if (navn === 'br') { if (blokk) ut += '<br>'; continue; }

      if (BLOKK[navn]) {
        if (blokk === 'li') continue; // Word legger <p> inne i <li>
        lukkBlokk();
        if (!slutt) { lukkListe(); aapneBlokk(BLOKK[navn]); }
        continue;
      }
      if (LISTE[navn]) {
        lukkBlokk();
        if (!slutt) {
          if (liste) dybde++;
          else { liste = LISTE[navn]; dybde = 1; ut += '<' + liste + '>'; }
        } else if (liste && --dybde <= 0) {
          lukkListe();
        }
        continue;
      }
      if (navn === 'li') {
        lukkBlokk();
        if (!slutt) {
          if (!liste) { liste = 'ul'; dybde = 1; ut += '<ul>'; }
          aapneBlokk('li');
        }
        continue;
      }
      if (INLINE[navn]) {
        var tag = INLINE[navn];
        if (slutt) {
          var pos = inline.lastIndexOf(tag);
          if (pos < 0) continue;
          for (var j = inline.length - 1; j >= pos; j--) ut += '</' + inline[j] + '>';
          inline.length = pos;
          continue;
        }
        var start = '<' + tag + '>';
        if (tag === 'a') {
          var h = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attr);
          var href = h ? (h[1] || h[2] || h[3] || '').trim() : '';
          if (!TRYGG_LENKE.test(href)) continue;
          start = '<a href="' + href.replace(/"/g, '&quot;') + '"' +
            (/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : '') + '>';
        }
        sikreBlokk();
        ut += start;
        inline.push(tag);
        continue;
      }
      if (GRENSE.test(navn) && blokk !== 'li') lukkBlokk();
      // alt annet (span, font, u, o:p, img ...) slippes, teksten inni beholdes
    }
    lukkBlokk();
    lukkListe();
    return ut.replace(/<(ul|ol)><\/\1>/g, '');
  }

  function iDag() {
    var d = new Date();
    function to(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + to(d.getMonth() + 1) + '-' + to(d.getDate());
  }

  // Nyeste foerst, samme rekkefoelge som lista paa nettsiden.
  function sorter(liste) {
    return liste.slice().sort(function (a, b) {
      var da = String(a.dato || ''), db = String(b.dato || '');
      return da === db ? 0 : (da > db ? -1 : 1);
    });
  }

  window.oppskalertSamling = {
    lagSlug: lagSlug, escapeHtml: escapeHtml, tekstTilHtml: tekstTilHtml,
    htmlTilTekst: htmlTilTekst, sorter: sorter, rensHtml: rensHtml,
    // Hvor lenge Publiser venter paa svar foer det regnes som tidsavbrudd.
    ventetid: 90000
  };

  var app = document.getElementById('samling-app');
  if (!app) return;

  // -------------------------------------------------------
  //  TILSTAND
  // -------------------------------------------------------
  var param = new URLSearchParams(location.search);
  var navn = param.get('navn') || '';
  var foersteSlug = param.get('slug') || '';
  var spec = null;
  var innlegg = [];
  var pin = lesPin();
  // Nye bilder som ikke er publisert: adresse -> data-URL. Reiser med neste
  // Publiser, og bare de som fortsatt er i bruk i skjemaet.
  var ventende = {};
  // Serveren tar 3,0 MB dekodet. Hold igjen litt til teksten.
  var MAKS = 2.9 * 1024 * 1024;
  var MAKS_GALLERI = 8;
  var loggut = document.getElementById('loggut');
  // Skjemaet som er aapent naa: { u, id, fang, harNyttBilde }. Ett om gangen.
  var aktiv = null;
  // Arbeidet som var i gang da innloggingen gikk ut (401). Aapnes igjen,
  // med bildene som fortsatt er i minnet, etter ny innlogging.
  var etterInnlogging = null;

  function lesPin() { try { return sessionStorage.getItem('admin_pin') || ''; } catch (e) { return ''; } }
  function lagrePin(p) {
    try { if (p) sessionStorage.setItem('admin_pin', p); else sessionStorage.removeItem('admin_pin'); } catch (e) {}
  }

  // -------------------------------------------------------
  //  DOM
  // -------------------------------------------------------
  // All tekst fra innleggene settes med textContent. Det eneste unntaket er det
  // formaterte tekstfeltet, og det faar bare HTML som har gaatt gjennom rensHtml.
  function el(tag, egenskaper, barn) {
    var e = document.createElement(tag);
    var k;
    for (k in egenskaper || {}) {
      if (!Object.prototype.hasOwnProperty.call(egenskaper, k)) continue;
      if (k === 'tekst') e.textContent = egenskaper[k];
      else if (k === 'klasse') e.className = egenskaper[k];
      else if (k === 'paa') { for (var h in egenskaper.paa) e.addEventListener(h, egenskaper.paa[h]); }
      else if (k in e && k !== 'list') e[k] = egenskaper[k];
      else e.setAttribute(k, egenskaper[k]);
    }
    (barn || []).forEach(function (b) { if (b) e.appendChild(typeof b === 'string' ? document.createTextNode(b) : b); });
    return e;
  }

  function lukkSkjema() {
    if (aktiv) { aktiv.u.avslutt(); aktiv = null; }
  }
  // Hver endring i skjemaet (tekst, valg, avkrysning, bilde, utsnitt) gaar
  // til utkastet i fanen. Bilder og utsnitt gir ingen input-hendelse og
  // kaller endret() selv.
  function endret() { if (aktiv) aktiv.fang(); }
  app.addEventListener('input', endret);
  app.addEventListener('change', endret);

  function vis(barn) {
    lukkSkjema();
    app.innerHTML = '';
    barn.forEach(function (b) { if (b) app.appendChild(b); });
    window.scrollTo(0, 0);
  }

  var meldingEl = null;
  function melding(tekst, type) {
    if (!meldingEl) return;
    meldingEl.textContent = tekst || '';
    meldingEl.className = 'melding' + (type ? ' melding--' + type : '');
  }
  function nyMelding() { meldingEl = el('p', { klasse: 'melding', role: 'status' }); return meldingEl; }

  // -------------------------------------------------------
  //  SERVER
  // -------------------------------------------------------
  // Leser svaret som tekst foerst: svarer Vercel med en HTML-feilside, skal
  // klienten faa en setning, ikke en SyntaxError.
  // Uten svar innen ventetid avbrytes kallet ({ tid: true }). Serveren kan
  // likevel ha lagret, saa et nytt innlegg sjekkes foer neste forsoek (lagre).
  // Revisjon og konflikt (oppdrag 07). Lesingen gir revisjonen til
  // samlingsfila. Hver skriving sender den med og venter til forrige skriving
  // er ferdig. Har noen andre endret det samme innlegget siden, svarer
  // serveren 409, og kunden velger hvilken versjon som skal staa.
  var samRev = null, ko = Promise.resolve();
  function samFil() { return 'content/samlinger/' + navn + '.json'; }
  function husk(res) {
    var j = res && res.j;
    if (j && j.revisjon) samRev = j.revisjon;
    if (j && j.revisjoner && j.revisjoner[samFil()]) samRev = j.revisjoner[samFil()];
    return res;
  }
  function send(url, kropp) {
    var sm = kropp && kropp.samling;
    if (!sm || sm.handling === 'les') return sendRaa(url, kropp).then(husk);
    var jobb = ko.then(function () { return skriv(url, kropp); });
    ko = jobb.then(null, function () {});
    return jobb;
  }
  function skriv(url, kropp) {
    if (samRev) { kropp.revisjoner = {}; kropp.revisjoner[samFil()] = samRev; }
    return sendRaa(url, kropp).then(husk).then(function (res) {
      if (res.status !== 409 || !res.j.konflikter || !window.oppskalertKonflikt) return res;
      var sm = kropp.samling, slug = (sm.innlegg && sm.innlegg.slug) || sm.slug;
      var mine = {}; mine[samFil()] = {};
      mine[samFil()][slug] = sm.handling === 'slett' ? null : sm.innlegg || finn(slug);
      return window.oppskalertKonflikt.vis({
        konflikter: res.j.konflikter, mine: mine,
        navn: function (f, n) { var p = finn(n); return 'Innlegget «' + (p ? tittelAv(p) : n) + '»'; }
      }).then(function (valg) {
        if (!valg) return { ok: false, status: 409, j: { error: 'Noen andre har endret innlegget i mellomtiden.' } };
        if ((valg[samFil()] || {})[slug] === 'deres') {
          var naa = null;
          res.j.konflikter.forEach(function (k) { if (k.naa && k.naa[slug] !== undefined) naa = k.naa[slug]; });
          if (naa) erstatt(naa); else innlegg = innlegg.filter(function (i) { return i && i.slug !== slug; });
          return { ok: false, status: 409, j: { error: 'Du beholdt versjonen som allerede er publisert.' } };
        }
        return skriv(url, kropp);
      });
    });
  }

  function sendRaa(url, kropp) {
    var styr = window.AbortController ? new AbortController() : null;
    var tid = false;
    var klokke = styr ? setTimeout(function () { tid = true; styr.abort(); }, window.oppskalertSamling.ventetid) : null;
    function ferdig(svar) { clearTimeout(klokke); return svar; }
    return fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(kropp),
      signal: styr ? styr.signal : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = JSON.parse(t); } catch (e) {}
        if (!j || typeof j !== 'object') j = { error: 'Serveren svarte ' + r.status + '. Prøv igjen om litt.' };
        return ferdig({ ok: r.ok && j.ok, status: r.status, j: j });
      });
    }).then(null, function () {
      return ferdig({ ok: false, status: 0, tid: tid, j: { error: 'Fikk ikke kontakt. Sjekk nettet og prøv igjen.' } });
    });
  }

  // Konkret beskjed for en mislykket publisering. Ingen av dem lover at noe
  // er publisert, og alle sier at teksten er tatt vare paa.
  function feiltekst(res) {
    var s = res.status, e = res.j && res.j.error;
    var trygt = ' Det du skrev, er tatt vare på i denne fanen.';
    if (res.tid) return 'Serveren svarte ikke i tide. Trykk Publiser igjen om litt. Det blir ikke dobbelt.' + trygt;
    if (s === 0) return (navigator.onLine === false ? 'Du er ikke koblet til nettet. Trykk Publiser når nettet er tilbake.'
      : 'Fikk ikke kontakt med serveren. Sjekk nettet og trykk Publiser igjen.') + trygt;
    if (s === 413) return (e || 'Innlegget er for stort til å sendes.') + ' Bruk færre eller mindre bilder.' + trygt;
    if (s === 429) return 'For mange forsøk på kort tid. Vent et minutt og trykk Publiser igjen.' + trygt;
    if (s >= 500) return 'Serveren fikk ikke publisert (feil ' + s + '). Prøv igjen om litt.' + trygt;
    return (e || 'Fikk ikke publisert.') + ' Ingenting er publisert.' + trygt;
  }

  function finn(slug) {
    for (var i = 0; i < innlegg.length; i++) if (innlegg[i] && innlegg[i].slug === slug) return innlegg[i];
    return null;
  }
  function tittelAv(p) { return htmlTilTekst(p && p.tittel) || '(uten tittel)'; }
  function feltAvType(type) {
    for (var i = 0; i < spec.felt.length; i++) if (spec.felt[i].type === type) return spec.felt[i];
    return null;
  }

  // -------------------------------------------------------
  //  OPPSTART
  // -------------------------------------------------------
  function start() {
    fetch('/admin/samlinger.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (alle) {
      spec = alle && Object.prototype.hasOwnProperty.call(alle, navn) ? alle[navn] : null;
      if (!spec) return visFeil('Fant ikke noe å redigere her. Åpne redigeringen fra knappen på nettsiden.');
      document.title = 'Rediger: ' + spec.tittel;
      if (!pin) return visLogin();
      hent();
    }, function () { visFeil('Fikk ikke lastet redigeringen. Last inn siden på nytt.'); });
  }

  function hent() {
    vis([el('p', { tekst: 'Henter …' })]);
    send('/api/save', { pin: pin, samling: { navn: navn, handling: 'les' } }).then(function (res) {
      if (res.status === 401) return utlogget('PIN-koden ble ikke godtatt. Prøv igjen.');
      if (!res.ok) return visFeil(res.j.error || 'Fikk ikke hentet innholdet.');
      innlegg = res.j.innlegg || [];
      loggut.hidden = false;
      if (etterInnlogging) {
        var g = etterInnlogging;
        etterInnlogging = null;
        visSkjema(g.slug ? finn(g.slug) : null, g.id, g.utkast);
        melding('Du er logget inn igjen, og det du skrev, står her. Trykk Publiser når du er klar.', 'ok');
        return;
      }
      var slug = foersteSlug;
      foersteSlug = '';
      if (slug === 'ny') return visSkjema(null);
      if (slug && finn(slug)) return visSkjema(finn(slug));
      visListe();
    });
  }

  // Innloggingen gikk ut (401): utkastene blir liggende i fanen.
  function utlogget(grunn) {
    pin = '';
    lagrePin('');
    loggut.hidden = true;
    visLogin(grunn);
  }
  // Kunden trykket Logg ut: spoer foerst hvis noe ikke er publisert, og rydd
  // utkastene og bildene i minnet ved ja.
  loggut.addEventListener('click', function () {
    endret();
    if (!window.oppskalertUtkast.loggUt()) return;
    ventende = {};
    etterInnlogging = null;
    utlogget();
  });

  function visFeil(tekst) {
    vis([el('h1', { tekst: 'Noe gikk galt' }), el('p', { tekst: tekst })]);
  }

  // -------------------------------------------------------
  //  LOGG INN
  // -------------------------------------------------------
  function visLogin(feil) {
    var inn = el('input', { type: 'password', inputMode: 'numeric', autocomplete: 'current-password', id: 'pin' });
    var knapp = el('button', { klasse: 'stor', type: 'submit', tekst: 'Logg inn' });
    var skjema = el('form', { paa: { submit: function (e) {
      e.preventDefault();
      var p = inn.value.trim();
      if (!p) { melding('Skriv inn PIN-koden.', 'feil'); return; }
      knapp.disabled = true;
      melding('Sjekker …');
      send('/api/verify-pin', { pin: p }).then(function (res) {
        knapp.disabled = false;
        if (!res.ok) { melding(res.j.error || 'Feil PIN.', 'feil'); return; }
        pin = p;
        lagrePin(p);
        hent();
      });
    } } }, [
      el('label', { klasse: 'felt', htmlFor: 'pin' }, [el('span', { tekst: 'PIN-kode' }), inn]),
      nyMelding(),
      knapp
    ]);
    vis([el('h1', { tekst: 'Logg inn for å redigere ' + spec.tittel.toLowerCase() }), skjema]);
    if (feil) melding(feil, 'feil');
    inn.focus();
  }

  // -------------------------------------------------------
  //  UTKAST I FANEN (editor/utkast.js)
  // -------------------------------------------------------
  // Ett utkast per innlegg. Noekkelen har innleggets slug, eller for et nytt
  // innlegg en lokal id ("ny:...", aldri en gyldig slug) som lages naar skjemaet aapnes, saa to nye
  // innlegg aldri deler utkast. Utkastet har bare feltene som er endret fra
  // det lagrede innlegget, og aldri nye bildefiler (de er bare i minnet).
  // Et utkast er ulagret arbeid i denne fanen. En kladd (_kladd) er et
  // lagret, skjult innlegg. De to blandes aldri.
  function nyId() { return 'ny:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function lagU(id, onStatus) {
    return window.oppskalertUtkast.lag({
      side: 'samling', modul: 'samling', liste: navn, element: id, skjema: 1,
      felt: function (n) {
        if (n === '_kladd' || n === '_nyttBilde' || n === '_sendt') return true;
        var f = feltMedNavn(n.replace(/@pos$/, ''));
        return !!f && (n.indexOf('@pos') === -1 || f.type === 'bilde');
      },
      onStatus: onStatus
    });
  }

  function feltMedNavn(n) {
    for (var i = 0; i < spec.felt.length; i++) if (spec.felt[i].navn === n) return spec.felt[i];
    return null;
  }

  // Id-ene til alle utkast for denne samlingen i fanen.
  function utkastIder() {
    var ut = [];
    var start = window.oppskalertUtkast.PREFIKS + [location.host, document.documentElement.lang || '', 'samling', 'samling', navn]
      .map(function (d) { return encodeURIComponent(d); }).join('|') + '|';
    try {
      for (var i = 0; i < sessionStorage.length; i++) {
        var k = sessionStorage.key(i);
        if (k && k.indexOf(start) === 0) ut.push(decodeURIComponent(k.slice(start.length)));
      }
    } catch (e) {}
    return ut;
  }

  function lesUtkast(id) {
    var u = lagU(id);
    var lest = u.les();
    u.avslutt();
    return lest && lest.felt ? lest : null;
  }

  function trygAdresse(v) { return typeof v === 'string' && /^\/(?!\/)[^\s"'<>\\]*$/.test(v); }

  // Legger et lagret utkast inn i skjemaets verdier. Alt renses paa nytt, som
  // naar et lagret innlegg aapnes: rik tekst gjennom rensHtml, vanlig tekst
  // escapes, bilder bare som adresser paa nettstedet. Synligheten foelger det
  // lagrede innlegget. Et utkast kan skjule, men aldri gjoere et skjult
  // innlegg offentlig: det maa kunden gjoere selv i skjemaet.
  function gjenopprett(utkast, d, base) {
    var merknader = [];
    spec.felt.forEach(function (f) {
      var n = f.navn, v = d[n];
      if (f.type === 'bilde' && Object.prototype.hasOwnProperty.call(d, n + '@pos')) {
        if (/^\d{1,3}% \d{1,3}%$/.test(d[n + '@pos'])) utkast[n + '@pos'] = d[n + '@pos'];
        else if (d[n + '@pos'] === '') delete utkast[n + '@pos'];
      }
      if (!Object.prototype.hasOwnProperty.call(d, n)) return;
      if (f.type === 'lang') utkast[n] = rensHtml(v);
      else if (f.type === 'linje' || f.type === 'kort') utkast[n] = escapeHtml(htmlTilTekst(v)).replace(/\n/g, '<br>');
      else if (f.type === 'valg') { if (f.valg.indexOf(htmlTilTekst(v)) !== -1) utkast[n] = escapeHtml(htmlTilTekst(v)); }
      else if (f.type === 'bilde') { if (v === '' || trygAdresse(v)) utkast[n] = v; }
      else if (f.type === 'galleri' && Array.isArray(v)) utkast[n] = v.filter(trygAdresse);
    });
    if (d._kladd === true) utkast._kladd = true;
    else if (d._kladd === false && !base._kladd) utkast._kladd = false;
    else if (d._kladd === false) merknader.push('Innlegget er fortsatt skjult fra nettsiden. Fjern haken selv hvis det skal vises.');
    if (d._nyttBilde) merknader.push('Bildet du valgte, må velges på nytt fordi siden ble lastet på nytt.');
    return merknader;
  }

  function klokkeslett(tid) {
    var d = new Date(tid), i = new Date();
    function to(n) { return (n < 10 ? '0' : '') + n; }
    var kl = 'kl. ' + to(d.getHours()) + ':' + to(d.getMinutes());
    return d.toDateString() === i.toDateString() ? kl : d.getDate() + '.' + (d.getMonth() + 1) + '. ' + kl;
  }

  // Boksen oeverst i lista: arbeid i fanen som ikke er publisert.
  function utkastBoks() {
    var rader = [];
    utkastIder().forEach(function (id) {
      var lest = lesUtkast(id);
      if (!lest) return;
      var ny = id.indexOf('ny:') === 0;
      var base = ny ? null : finn(id);
      var tittel = htmlTilTekst(lest.felt.tittel || (base && base.tittel)) || '(uten tittel)';
      var hva = ny ? 'Nytt innlegg' : !base ? 'Innlegget finnes ikke lenger' : base._kladd ? 'Endring i skjult innlegg' : 'Endring i publisert innlegg';
      var knapper = [];
      if (ny || base) knapper.push(el('button', { klasse: 'knapp', type: 'button', tekst: 'Fortsett', 'aria-label': 'Fortsett på «' + tittel + '»',
        paa: { click: function () { visSkjema(base, id); } } }));
      knapper.push(el('button', { klasse: 'knapp knapp--stille knapp--fare', type: 'button', tekst: 'Forkast', 'aria-label': 'Forkast endringene i «' + tittel + '»',
        paa: { click: function () {
          if (!window.confirm('Forkaste endringene i «' + tittel + '»? De kan ikke hentes tilbake.')) return;
          var u = lagU(id); u.forkast(); u.avslutt();
          visListe('Endringene i «' + tittel + '» er forkastet.');
        } } }));
      rader.push(el('li', { klasse: 'utkast-rad' }, [
        el('div', {}, [
          el('h3', { tekst: tittel }),
          el('p', { tekst: hva + ', sist endret ' + klokkeslett(lest.tid) + '. Ikke publisert.' })
        ]),
        el('div', { klasse: 'knapper' }, knapper)
      ]));
    });
    if (!rader.length) return null;
    return el('section', { klasse: 'utkast-boks', 'aria-labelledby': 'utkast-tittel' }, [
      el('h2', { id: 'utkast-tittel', tekst: 'Ulagrede endringer' }),
      el('p', { tekst: 'Dette ligger bare i denne fanen. Lukker du fanen, er det borte.' }),
      el('ul', {}, rader)
    ]);
  }

  // -------------------------------------------------------
  //  LISTE
  // -------------------------------------------------------
  function visListe(statusTekst) {
    lukkSkjema();
    var valgFelt = feltAvType('valg');
    var ny = el('button', { klasse: 'stor', type: 'button', tekst: '+ ' + spec.ny, paa: { click: function () { visSkjema(null); } } });
    var rader = sorter(innlegg).map(function (p) {
      var sammendrag = [];
      spec.felt.forEach(function (f) {
        if ((f.type === 'valg' || f.navn === 'pris') && p[f.navn]) sammendrag.push(htmlTilTekst(p[f.navn]));
      });
      var knapper = [el('button', { klasse: 'knapp', type: 'button', tekst: 'Rediger', paa: { click: function () { visSkjema(p); } } })];
      // Hurtigknappen er for statusbytte (Til salgs|Solgt). Med flere valg er
      // feltet en kategori, og ett trykk ville flyttet innlegget.
      if (valgFelt && valgFelt.valg.length === 2) {
        var naa = htmlTilTekst(p[valgFelt.navn]);
        var annen = naa === valgFelt.valg[0] ? valgFelt.valg[1] : valgFelt.valg[0];
        knapper.push(el('button', { klasse: 'knapp', type: 'button',
          tekst: 'Merk som ' + annen.charAt(0).toLowerCase() + annen.slice(1),
          paa: { click: function (e) { byttValg(p, valgFelt, annen, e.currentTarget); } } }));
      }
      if (!p._kladd) knapper.push(el('a', { klasse: 'knapp', href: '/' + navn + '/' + p.slug + '/', target: '_blank', tekst: 'Se på nettsiden' }));
      var bildeFelt = feltAvType('bilde');
      var url = bildeFelt && p[bildeFelt.navn];
      var miniatyr = url ? el('img', { src: url, alt: '' }) : el('div', { klasse: 'tom' });
      if (url && p[bildeFelt.navn + '@pos']) miniatyr.style.objectPosition = p[bildeFelt.navn + '@pos'];
      return el('li', { klasse: 'rad' }, [
        miniatyr,
        el('div', {}, [
          el('h2', {}, [tittelAv(p), p._kladd ? el('span', { klasse: 'merke', tekst: 'Skjult' }) : null]),
          sammendrag.length ? el('p', { tekst: sammendrag.join(' · ') }) : null,
          el('div', { klasse: 'knapper' }, knapper)
        ])
      ]);
    });
    vis([
      el('h1', { tekst: spec.tittel }),
      ny,
      nyMelding(),
      utkastBoks(),
      rader.length ? el('ul', { klasse: 'liste' }, rader)
        : el('p', { tekst: 'Ingenting her ennå. Trykk på knappen over for å legge ut det første.' })
    ]);
    if (statusTekst) melding(statusTekst, 'ok');
  }

  function byttValg(p, felt, verdi, knapp) {
    var kopi = JSON.parse(JSON.stringify(p));
    kopi[felt.navn] = escapeHtml(verdi);
    knapp.disabled = true;
    melding('Lagrer …');
    send('/api/save', { pin: pin, bilder: [], samling: { navn: navn, handling: 'oppdater', innlegg: kopi } }).then(function (res) {
      if (res.status === 401) return utlogget('PIN-koden ble ikke godtatt. Logg inn på nytt.');
      if (!res.ok) { knapp.disabled = false; melding('✗ ' + (res.j.error || 'Fikk ikke lagret.'), 'feil'); return; }
      erstatt(kopi);
      var sek = Math.round((res.j.rebuildMs || 50000) / 1000);
      visListe('✓ «' + tittelAv(kopi) + '» er nå merket ' + verdi.toLowerCase() + '. ' +
        (sek > 1 ? 'Nettsiden er oppdatert om ca. ' + sek + ' sekunder.' : 'Nettsiden er oppdatert.'));
    });
  }

  function erstatt(p) {
    for (var i = 0; i < innlegg.length; i++) if (innlegg[i] && innlegg[i].slug === p.slug) { innlegg[i] = p; return; }
    innlegg.unshift(p);
  }

  // -------------------------------------------------------
  //  BILDER
  // -------------------------------------------------------
  // Alt blir jpg, maks 1600 px paa den lengste siden. Varesiden viser et bilde
  // paa inntil ca. 700 px, saa 1600 dekker skarp skjerm, og sju-aatte bilder
  // faar plass i ett kall. avif og heic gjoeres om her; serveren tar dem ikke.
  function forbered(fil, ferdig) {
    var levert = false;
    function tegn(kilde, b, h) {
      if (levert) return;
      levert = true;
      var skala = Math.min(1, 1600 / Math.max(b, h));
      var c = document.createElement('canvas');
      c.width = Math.round(b * skala);
      c.height = Math.round(h * skala);
      var ctx = c.getContext('2d');
      // jpg kan ikke vaere gjennomsiktig. Uten hvit bunn blir gjennomsiktige
      // piksler i en png, webp eller avif svarte.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(kilde, 0, 0, c.width, c.height);
      if (kilde.close) kilde.close();
      try { ferdig(null, c.toDataURL('image/jpeg', 0.82)); } catch (e) { ferdig(e); }
    }
    function viaImg() {
      var url = URL.createObjectURL(fil);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); tegn(img, img.naturalWidth, img.naturalHeight); };
      img.onerror = function () { URL.revokeObjectURL(url); ferdig(new Error('uleselig')); };
      img.src = url;
    }
    if (window.createImageBitmap) {
      createImageBitmap(fil, { imageOrientation: 'from-image' }).then(function (bm) { tegn(bm, bm.width, bm.height); }, viaImg);
    } else viaImg();
  }

  function nyttBilde(fil, ferdig) {
    forbered(fil, function (feil, data) {
      if (feil) return ferdig(feil);
      var rent = String(fil.name || 'bilde').replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'bilde';
      var url = '/assets/uploads/' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) + '-' + rent + '.jpg';
      ventende[url] = data;
      ferdig(null, url);
    });
  }

  function velger(flere, ved) {
    var inn = el('input', {
      type: 'file', hidden: true, multiple: !!flere,
      accept: '.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif'
    });
    inn.addEventListener('change', function () {
      var filer = [].slice.call(inn.files || []);
      inn.value = '';
      if (filer.length) ved(filer);
    });
    return inn;
  }

  function bildeSrc(url) { return ventende[url] || url; }

  // Utsnitt: hun trykker paa det som alltid skal synes (ansiktene), og punktet
  // lagres som <felt>@pos, f.eks. "50% 20%". Bygget setter det som
  // object-position, som legger nettopp det punktet i bildet paa samme sted i
  // rammen, saa det synes uansett form: kvadratisk kort, bredt toppbilde.
  // Forhaandsvisningene viser de to ytterpunktene.
  function lagUtsnitt(utkast, felt, kvadrat) {
    var nokkel = felt + '@pos';
    var hel = el('img', { alt: '', draggable: false });
    var prikk = el('span', { klasse: 'utsnitt__prikk', 'aria-hidden': 'true' });
    var flate = el('div', { klasse: 'utsnitt__hel', tabIndex: 0,
      'aria-label': 'Velg utsnitt. Piltastene flytter punktet.' }, [hel, prikk]);
    var bred = el('img', { alt: '', klasse: 'utsnitt__bred' });
    var midt = el('button', { klasse: 'knapp', type: 'button', tekst: 'Midtstill' });
    var boks = el('div', { klasse: 'utsnitt' }, [
      el('small', { tekst: 'Trykk på det som alltid skal synes, for eksempel ansiktene. Bildet beskjæres ulikt på forsiden og på egen side, men punktet du velger, er alltid med.' }),
      flate,
      el('small', { tekst: 'Slik blir det i bredt format:' }),
      bred,
      midt
    ]);

    function punkt() {
      var m = /^([\d.]+)% ([\d.]+)%$/.exec(utkast[nokkel] || '');
      return m ? [parseFloat(m[1]), parseFloat(m[2])] : [50, 50];
    }
    function tegn() {
      var url = utkast[felt];
      boks.hidden = !url;
      if (!url) return;
      hel.src = bred.src = bildeSrc(url);
      var p = punkt();
      prikk.style.left = p[0] + '%';
      prikk.style.top = p[1] + '%';
      bred.style.objectPosition = kvadrat.style.objectPosition = p[0] + '% ' + p[1] + '%';
    }
    function sett(x, y) {
      x = Math.max(0, Math.min(100, Math.round(x)));
      y = Math.max(0, Math.min(100, Math.round(y)));
      utkast[nokkel] = x + '% ' + y + '%';
      tegn();
      endret();
    }
    function fraPeker(e) {
      var r = hel.getBoundingClientRect();
      if (r.width && r.height) sett((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
    }

    var drar = false;
    flate.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      drar = true;
      try { flate.setPointerCapture(e.pointerId); } catch (x) {}
      fraPeker(e);
    });
    flate.addEventListener('pointermove', function (e) { if (drar) fraPeker(e); });
    flate.addEventListener('pointerup', function () { drar = false; });
    flate.addEventListener('pointercancel', function () { drar = false; });
    flate.addEventListener('keydown', function (e) {
      var p = punkt(), steg = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowLeft') sett(p[0] - steg, p[1]);
      else if (e.key === 'ArrowRight') sett(p[0] + steg, p[1]);
      else if (e.key === 'ArrowUp') sett(p[0], p[1] - steg);
      else if (e.key === 'ArrowDown') sett(p[0], p[1] + steg);
      else return;
      e.preventDefault();
    });
    midt.addEventListener('click', function () { delete utkast[nokkel]; tegn(); endret(); });

    tegn();
    return { el: boks, tegn: tegn };
  }

  // -------------------------------------------------------
  //  SKJEMA
  // -------------------------------------------------------
  // -------------------------------------------------------
  //  FORMATERT TEKSTFELT (felttypen lang)
  // -------------------------------------------------------
  // Et contenteditable-felt med en knapperad. Klienten ser formateringen mens
  // hun skriver, ingen koder. Alt som kommer inn (lagret innlegg, innliming fra
  // Word eller nettsider) og alt som gaar ut, gaar gjennom rensHtml, saa bare
  // avsnitt, h2, h3, fet, kursiv, lister og lenker kan havne paa siden.
  // execCommand er formelt utgaatt, men er det eneste som gir nettleserens egen
  // angre-historikk i et redigerbart felt, og virker i alle nettlesere i dag.
  var RIK_KNAPPER = [
    { tekst: 'Mellomtittel', kmd: 'h2', hint: 'Gjør avsnittet til en mellomtittel, trykk igjen for vanlig tekst' },
    { tekst: 'Fet', kmd: 'bold', stil: 'font-weight:700', hint: 'Fet (Cmd/Ctrl+B)' },
    { tekst: 'Kursiv', kmd: 'italic', stil: 'font-style:italic', hint: 'Kursiv (Cmd/Ctrl+I)' },
    { tekst: '• Punktliste', kmd: 'insertUnorderedList', hint: 'Punktliste' },
    { tekst: '1. Nummerert', kmd: 'insertOrderedList', hint: 'Nummerert liste' },
    { tekst: 'Lenke', kmd: 'lenke', hint: 'Lag lenke av den merkede teksten' }
  ];

  function lagRikTekst(id, html) {
    var flate = el('div', { klasse: 'rik__flate', id: id, contenteditable: 'true', role: 'textbox',
      'aria-multiline': 'true', 'aria-labelledby': id + '-etikett' });
    flate.innerHTML = rensHtml(html) || '<p><br></p>';

    function blokkNaa() { return String(document.queryCommandValue('formatBlock') || '').toLowerCase(); }

    function utfoer(kmd) {
      flate.focus();
      document.execCommand('defaultParagraphSeparator', false, 'p');
      if (kmd === 'h2') {
        document.execCommand('formatBlock', false, blokkNaa() === 'h2' ? 'p' : 'h2');
      } else if (kmd === 'lenke') {
        var url = window.prompt('Adressen lenken skal gå til (tomt felt fjerner lenken):', 'https://');
        if (url === null) return;
        url = url.trim();
        if (!url || url === 'https://') { document.execCommand('unlink'); return; }
        if (!TRYGG_LENKE.test(url)) url = (url.indexOf('@') > 0 ? 'mailto:' : 'https://') + url;
        var valg = window.getSelection();
        // ingen tekst merket: adressen selv blir lenketeksten
        if (valg && valg.isCollapsed) document.execCommand('insertHTML', false, '<a href="' + escapeHtml(url).replace(/"/g, '&quot;') + '">' + escapeHtml(url) + '</a>');
        else document.execCommand('createLink', false, url);
      } else if (kmd === 'insertUnorderedList' || kmd === 'insertOrderedList') {
        // Chrome legger lista inne i <p> og flytter markoeren til starten av
        // linja. Lista loeftes ut av avsnittet, og markoeren settes tilbake.
        var s = window.getSelection();
        var a = s.anchorNode, ao = s.anchorOffset, fn = s.focusNode, fo = s.focusOffset;
        document.execCommand(kmd);
        Array.prototype.forEach.call(flate.querySelectorAll('p > ul, p > ol'), function (liste) {
          var p = liste.parentNode;
          while (p.firstChild) p.parentNode.insertBefore(p.firstChild, p);
          p.parentNode.removeChild(p);
        });
        if (a && fn && flate.contains(a) && flate.contains(fn)) {
          try { s.setBaseAndExtent(a, ao, fn, fo); } catch (e) { /* noden endret lengde, la markoeren staa */ }
        }
      } else {
        document.execCommand(kmd);
      }
      oppdater();
    }

    var knapper = RIK_KNAPPER.map(function (k) {
      var b = el('button', { type: 'button', tekst: k.tekst, title: k.hint, 'aria-pressed': 'false' });
      if (k.stil) b.setAttribute('style', k.stil);
      // mousedown ville flyttet fokus ut av feltet og mistet markeringen
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { utfoer(k.kmd); });
      b._kmd = k.kmd;
      return b;
    });

    function oppdater() {
      var valg = window.getSelection();
      if (!valg || !valg.anchorNode || !flate.contains(valg.anchorNode)) return;
      knapper.forEach(function (b) {
        var paa = false;
        try {
          if (b._kmd === 'h2') paa = blokkNaa() === 'h2';
          else if (b._kmd !== 'lenke') paa = document.queryCommandState(b._kmd);
        } catch (e) { paa = false; }
        b.setAttribute('aria-pressed', paa ? 'true' : 'false');
      });
    }
    document.addEventListener('selectionchange', oppdater);

    flate.addEventListener('paste', function (e) {
      var d = e.clipboardData;
      if (!d) return;
      e.preventDefault();
      var h = d.getData('text/html');
      document.execCommand('insertHTML', false, h ? rensHtml(h) : tekstTilHtml(d.getData('text/plain')));
    });
    // Bilder skal inn via bildefeltet, ikke dras inn i teksten
    flate.addEventListener('drop', function (e) { e.preventDefault(); });
    flate.addEventListener('focus', function () { document.execCommand('defaultParagraphSeparator', false, 'p'); });

    return { flate: flate, el: el('div', { klasse: 'rik' }, [el('div', { klasse: 'rik__verktoy', role: 'toolbar', 'aria-label': 'Formatering' }, knapper), flate]) };
  }

  // eksisterende: det lagrede innlegget, eller null for et nytt. id: utkastets
  // id (slug, eller "ny:..." for et nytt). minne: skjemaets verdier slik de
  // var i minnet, naar arbeidet tas opp igjen etter ny innlogging.
  function visSkjema(eksisterende, id, minne) {
    lukkSkjema();
    id = eksisterende ? eksisterende.slug : (id || nyId());
    var base = eksisterende ? JSON.parse(JSON.stringify(eksisterende)) : { dato: iDag() };
    var utkast = minne || JSON.parse(JSON.stringify(base));
    var lesere = [];   // funksjoner som skriver feltverdiene inn i utkast
    var foersteInn = null;
    var utkastStatus = el('p', { klasse: 'utkast-status', role: 'status' });
    var u = lagU(id, function (status) {
      utkastStatus.textContent = status === 'ulagret' ? 'Ulagrede endringer'
        : status === 'lokal' ? 'Utkast lagret i denne fanen. Ikke publisert.'
        : status === 'feil' ? 'Fikk ikke lagret utkastet i fanen. Publiser før du lukker siden.' : '';
    });
    var lest = u.les();
    var merknader = [];
    if (lest && lest.felt) {
      if (!minne) merknader = ['Du fortsetter på endringer fra ' + klokkeslett(lest.tid) + ' som ikke er publisert.'].concat(gjenopprett(utkast, lest.felt, base));
      u.gjenoppta(lest);
    }
    var sendt = lest && lest.felt && lest.felt._sendt;

    var felt = spec.felt.map(function (f) {
      var id = 'f-' + f.navn;
      var hjelp = f.hjelp ? el('small', { tekst: f.hjelp }) : null;

      if (f.type === 'lang') {
        var rik = lagRikTekst(id, utkast[f.navn]);
        if (!foersteInn) foersteInn = rik.flate;
        if (!hjelp) hjelp = el('small', { tekst: 'Enter gir nytt avsnitt. Merk tekst og bruk knappene for mellomtittel, fet, kursiv, lister og lenker.' });
        lesere.push(function () { utkast[f.navn] = rensHtml(rik.flate.innerHTML); });
        return el('div', { klasse: 'felt' }, [el('span', { id: id + '-etikett', tekst: f.etikett }), hjelp, rik.el]);
      }

      if (f.type === 'linje' || f.type === 'kort') {
        var inn = f.type === 'linje'
          ? el('input', { type: 'text', id: id, value: htmlTilTekst(utkast[f.navn]) })
          : el('textarea', { id: id, rows: 3, value: htmlTilTekst(utkast[f.navn]) });
        if (!foersteInn) foersteInn = inn;
        lesere.push(function () {
          utkast[f.navn] = escapeHtml(inn.value.trim()).replace(/\r?\n/g, '<br>');
        });
        return el('label', { klasse: 'felt', htmlFor: id }, [el('span', { tekst: f.etikett }), hjelp, inn]);
      }

      if (f.type === 'valg') {
        var naa = htmlTilTekst(utkast[f.navn]) || f.valg[0];
        var radioer = f.valg.map(function (v) {
          return el('input', { type: 'radio', name: id, value: v, checked: v === naa });
        });
        lesere.push(function () {
          radioer.forEach(function (r) { if (r.checked) utkast[f.navn] = escapeHtml(r.value); });
        });
        return el('fieldset', { klasse: 'felt' }, [
          el('span', { tekst: f.etikett }), hjelp,
          el('div', { klasse: 'valg' }, radioer.map(function (r) { return el('label', {}, [r, r.value]); }))
        ]);
      }

      if (f.type === 'bilde') {
        var forh = el('img', { alt: '', hidden: !utkast[f.navn] });
        if (utkast[f.navn]) forh.src = bildeSrc(utkast[f.navn]);
        var knapp = el('button', { klasse: 'knapp', type: 'button', tekst: utkast[f.navn] ? 'Bytt bilde' : 'Velg bilde' });
        var utsnitt = lagUtsnitt(utkast, f.navn, forh);
        var fil = velger(false, function (filer) {
          melding('Gjør klar bildet …');
          nyttBilde(filer[0], function (feil, url) {
            if (feil) { melding('✗ Klarte ikke å lese bildet. Prøv et jpg- eller png-bilde.', 'feil'); return; }
            utkast[f.navn] = url;
            // Punktet hoerte til det gamle bildet.
            delete utkast[f.navn + '@pos'];
            forh.src = bildeSrc(url);
            forh.hidden = false;
            knapp.textContent = 'Bytt bilde';
            utsnitt.tegn();
            endret();
            melding('✓ Bildet er klart. Det lastes opp når du trykker Publiser. Bildet må velges på nytt hvis du laster siden på nytt.', 'ok');
          });
        });
        knapp.addEventListener('click', function () { fil.click(); });
        return el('div', { klasse: 'felt' }, [el('span', { tekst: f.etikett }), hjelp, el('div', { klasse: 'bilde' }, [forh, knapp, fil]), utsnitt.el]);
      }

      if (f.type === 'galleri') {
        if (!Array.isArray(utkast[f.navn])) utkast[f.navn] = [];
        var rutenett = el('div', { klasse: 'galleri' });
        var leggTil = el('button', { klasse: 'knapp', type: 'button', tekst: '+ Legg til bilder' });
        var tegnGalleri = function () {
          rutenett.innerHTML = '';
          utkast[f.navn].forEach(function (url, i) {
            rutenett.appendChild(el('figure', {}, [
              el('img', { src: bildeSrc(url), alt: '' }),
              el('button', { type: 'button', tekst: 'Fjern', 'aria-label': 'Fjern bilde ' + (i + 1),
                paa: { click: function () { utkast[f.navn].splice(i, 1); tegnGalleri(); endret(); } } })
            ]));
          });
          leggTil.hidden = utkast[f.navn].length >= MAKS_GALLERI;
        };
        var filer = velger(true, function (valgte) {
          var plass = MAKS_GALLERI - utkast[f.navn].length;
          var ta = valgte.slice(0, plass);
          var igjen = ta.length;
          // Bildene gjoeres klare samtidig og blir ferdige i tilfeldig
          // rekkefoelge. De legges inn i den rekkefoelgen hun valgte dem.
          var klare = [];
          melding('Gjør klar ' + igjen + (igjen === 1 ? ' bilde' : ' bilder') + ' …');
          ta.forEach(function (fil, i) {
            nyttBilde(fil, function (feil, url) {
              if (!feil) klare[i] = url;
              igjen--;
              if (igjen === 0) {
                klare.forEach(function (u) { if (u) utkast[f.navn].push(u); });
                tegnGalleri();
                endret();
                melding(valgte.length > plass ? 'Plass til ' + MAKS_GALLERI + ' bilder. De første er lagt til.'
                  : '✓ Bildene er klare. De lastes opp når du trykker Publiser. Bildene må velges på nytt hvis du laster siden på nytt.', valgte.length > plass ? 'feil' : 'ok');
              }
            });
          });
        });
        leggTil.addEventListener('click', function () { filer.click(); });
        tegnGalleri();
        return el('div', { klasse: 'felt' }, [el('span', { tekst: f.etikett }), hjelp || el('small', { tekst: 'Inntil ' + MAKS_GALLERI + ' bilder.' }), rutenett, leggTil, filer]);
      }
      return null;
    });

    var kladd = el('input', { type: 'checkbox', checked: !!utkast._kladd });

    function nyeBilder(alle) {
      var ut = [];
      spec.felt.forEach(function (f) {
        var v = utkast[f.navn];
        if (f.type === 'bilde' && v && ventende[v]) ut.push(v);
        if (f.type === 'galleri' && Array.isArray(v)) v.forEach(function (x) { if (ventende[x]) ut.push(x); });
      });
      return alle ? ut : ut.length > 0;
    }

    // Skjemaet slik det staar, som endringer fra det lagrede innlegget.
    function fang() {
      lesere.forEach(function (les) { les(); });
      var naa = {};
      spec.felt.forEach(function (f) {
        var v = utkast[f.navn];
        if (f.type === 'bilde') {
          // Et nytt bilde er bare i minnet, og utsnittet hoerer til det.
          if (v && ventende[v]) return;
          naa[f.navn] = v || '';
          naa[f.navn + '@pos'] = utkast[f.navn + '@pos'] || '';
        } else if (f.type === 'galleri') {
          naa[f.navn] = (v || []).filter(function (x) { return !ventende[x]; });
        } else naa[f.navn] = v == null ? '' : v;
      });
      naa._kladd = kladd.checked;
      if (nyeBilder()) naa._nyttBilde = true;
      if (sendt) naa._sendt = sendt;
      var har = u.felt(), k;
      function lik(a, b) { return JSON.stringify(a == null ? '' : a) === JSON.stringify(b == null ? '' : b); }
      for (k in naa) {
        var b = k === '_kladd' ? !!base._kladd : base[k];
        if (k !== '_sendt' && lik(naa[k], b)) { if (Object.prototype.hasOwnProperty.call(har, k)) u.fjernFelt(k); }
        else if (!lik(naa[k], har[k])) u.endre(k, naa[k]);
      }
      for (k in har) if (!Object.prototype.hasOwnProperty.call(naa, k)) u.fjernFelt(k);
    }

    var skjema = {
      u: u, id: id, fang: fang, harNyttBilde: function () { return nyeBilder(); },
      // Et nytt innlegg ble sendt uten sikkert svar. Huskes i utkastet, saa
      // neste forsoek ser etter det foerst (ingen duplikater).
      settSendt: function (s) { if (!sendt) { sendt = s; fang(); } },
      sendt: function () { return sendt; }
    };

    var publiser = el('button', { klasse: 'stor', type: 'button', tekst: 'Publiser', paa: { click: function () {
      fang();
      u.lagreNaa();
      utkast._kladd = kladd.checked;
      lagre(utkast, eksisterende, publiser, skjema);
    } } });
    var tilbake = el('button', { klasse: 'knapp', type: 'button', tekst: 'Tilbake til listen', paa: { click: function () { visListe(); } } });

    vis([
      el('h1', { tekst: eksisterende ? 'Rediger: ' + tittelAv(eksisterende) : spec.ny }),
      el('div', {}, felt),
      el('label', { klasse: 'avkryss' }, [kladd, 'Skjul fra nettsiden foreløpig']),
      nyMelding(),
      utkastStatus,
      el('div', { klasse: 'handlinger' }, [publiser, tilbake]),
      eksisterende ? el('div', { klasse: 'slett' }, [
        el('button', { klasse: 'knapp knapp--fare', type: 'button', tekst: 'Slett for godt',
          paa: { click: function (e) { slett(eksisterende, e.currentTarget); } } })
      ]) : null
    ]);
    aktiv = skjema;
    if (merknader.length) melding(merknader.join(' '), 'ok');
    if (foersteInn && !eksisterende) foersteInn.focus();
  }

  // Et nytt innlegg som ble sendt uten sikkert svar (tidsavbrudd, frakobling,
  // 5xx), kan vaere lagret likevel. Finnes det nå, med tittelen som ble sendt
  // og en slug som ikke fantes da, er det vaart.
  function finnSendt(s) {
    var rot = lagSlug(htmlTilTekst(s.tittel));
    for (var i = 0; i < innlegg.length; i++) {
      var p = innlegg[i];
      if (!p || p.tittel !== s.tittel || s.kjente.indexOf(p.slug) !== -1) continue;
      if (p.slug === rot || (p.slug.indexOf(rot + '-') === 0 && /^\d+$/.test(p.slug.slice(rot.length + 1)))) return p;
    }
    return null;
  }

  function lagre(utkast, eksisterende, knapp, skjema) {
    var tittel = htmlTilTekst(utkast.tittel);
    if (!tittel) { melding('✗ Skriv en tittel først.', 'feil'); return; }
    if (!eksisterende && skjema.sendt()) {
      knapp.disabled = true;
      melding('Sjekker om innlegget ble lagret forrige gang …');
      send('/api/save', { pin: pin, samling: { navn: navn, handling: 'les' } }).then(function (res) {
        if (res.status === 401) { etterInnlogging = { id: skjema.id, utkast: utkast }; return utlogget('PIN-koden ble ikke godtatt. Logg inn på nytt. Det du skrev, er tatt vare på.'); }
        knapp.disabled = false;
        if (!res.ok) { melding('✗ ' + feiltekst(res), 'feil'); return; }
        innlegg = res.j.innlegg || [];
        var funnet = finnSendt(skjema.sendt());
        if (funnet) utkast.slug = funnet.slug;
        publiserNaa(utkast, funnet, knapp, skjema);
      });
      return;
    }
    publiserNaa(utkast, eksisterende, knapp, skjema);
  }

  function publiserNaa(utkast, eksisterende, knapp, skjema) {
    var tittel = htmlTilTekst(utkast.tittel);
    if (!eksisterende) utkast.slug = lagSlug(tittel);
    var kjente = innlegg.map(function (p) { return p && p.slug; });
    var innsendt = skjema.u.innsendt();

    // Bare nye bilder som fortsatt er i bruk, reiser med.
    var brukt = [];
    spec.felt.forEach(function (f) {
      if (f.type === 'bilde' && utkast[f.navn]) brukt.push(utkast[f.navn]);
      if (f.type === 'galleri' && Array.isArray(utkast[f.navn])) brukt = brukt.concat(utkast[f.navn]);
    });
    var bilder = [];
    var storrelse = 0;
    brukt.forEach(function (url) {
      if (!ventende[url]) return;
      bilder.push({ sti: 'static' + url, data: ventende[url] });
      storrelse += Math.floor(ventende[url].length * 3 / 4);
    });
    if (storrelse > MAKS) {
      melding('✗ For mange nye bilder på én gang. Publiser med færre bilder, og legg til resten etterpå med Rediger.', 'feil');
      return;
    }

    knapp.disabled = true;
    melding(bilder.length ? 'Laster opp ' + bilder.length + (bilder.length === 1 ? ' bilde' : ' bilder') + ' og publiserer …' : 'Publiserer …');
    send('/api/save', {
      pin: pin, bilder: bilder,
      samling: { navn: navn, handling: eksisterende ? 'oppdater' : 'ny', innlegg: utkast }
    }).then(function (res) {
      if (res.status === 401) {
        etterInnlogging = { slug: eksisterende && eksisterende.slug, id: skjema.id, utkast: utkast };
        return utlogget('PIN-koden ble ikke godtatt. Logg inn på nytt. Det du skrev, er tatt vare på.');
      }
      if (!res.ok) {
        knapp.disabled = false;
        if (!eksisterende && (res.status === 0 || res.status >= 500)) skjema.settSendt({ tittel: utkast.tittel, kjente: kjente });
        melding('✗ ' + feiltekst(res), 'feil');
        return;
      }
      bilder.forEach(function (b) { delete ventende[b.sti.slice('static'.length)]; });
      if (res.j.slug) utkast.slug = res.j.slug;
      // Rydd bare det som ble sendt. Det som ble skrevet mens lagringen gikk,
      // blir staaende, for et nytt innlegg under den nye slugen.
      var u = skjema.u;
      u.bekreft(innsendt);
      if (skjema.id !== utkast.slug && u.harUlagret()) {
        var rest = u.felt();
        delete rest._sendt;
        u.forkast();
        var flyttet = lagU(utkast.slug);
        flyttet.endreMange(rest);
        flyttet.avslutt();
      }
      erstatt(utkast);
      visFerdig(utkast, res.j.rebuildMs, eksisterende ? 'endret' : 'ny', res.j.revisjoner);
    });
  }

  function slett(p, knapp) {
    if (!window.confirm('Slette «' + tittelAv(p) + '» for godt? Det kan ikke angres.')) return;
    knapp.disabled = true;
    melding('Sletter …');
    send('/api/save', { pin: pin, samling: { navn: navn, handling: 'slett', slug: p.slug } }).then(function (res) {
      if (res.status === 401) return utlogget('PIN-koden ble ikke godtatt. Logg inn på nytt.');
      if (!res.ok) { knapp.disabled = false; melding('✗ ' + (res.j.error || 'Fikk ikke slettet.'), 'feil'); return; }
      innlegg = innlegg.filter(function (i) { return i && i.slug !== p.slug; });
      visFerdig(p, res.j.rebuildMs, 'slettet', res.j.revisjoner);
    });
  }

  // -------------------------------------------------------
  //  FERDIG
  // -------------------------------------------------------
  function visFerdig(p, ms, hva, revisjoner) {
    var sek = Math.round((ms || 50000) / 1000);
    var tekst = el('p', {});
    var oppdater = function () {
      tekst.textContent = sek > 0
        ? 'Nettsiden oppdateres. Det tar omtrent ' + sek + ' sekunder før endringen vises.'
        : 'Nettsiden er oppdatert.';
    };
    oppdater();
    var tikk = setInterval(function () { sek--; oppdater(); if (sek <= 0) clearInterval(tikk); }, 1000);
    var ferdig = function (etter) { return function () { clearInterval(tikk); etter(); }; };

    var knapper = [];
    if (hva !== 'slettet' && !p._kladd) {
      knapper.push(el('a', { klasse: 'stor', href: '/' + navn + '/' + p.slug + '/', tekst: 'Se på nettsiden' }));
    }
    if (hva === 'ny') knapper.push(el('button', { klasse: 'knapp', type: 'button', tekst: '+ ' + spec.ny, paa: { click: ferdig(function () { visSkjema(null); }) } }));
    knapper.push(el('button', { klasse: 'knapp', type: 'button', tekst: 'Tilbake til listen', paa: { click: ferdig(function () { visListe(); }) } }));

    // «Publisert» foerst naar den bygde siden har den nye versjonen
    // (/admin/revisjoner.json). Til da: sendt, med anslaget.
    var overskrift = hva === 'slettet' ? 'Sletting av «' + tittelAv(p) + '» er sendt'
      : p._kladd ? '✓ Lagret, men skjult fra nettsiden'
      : 'Sendt til publisering';
    var h1 = el('h1', { tekst: overskrift });
    vis([el('div', { klasse: 'ferdig' }, [h1, tekst, el('div', { klasse: 'knapper' }, knapper)])]);
    if (revisjoner && window.oppskalertKonflikt) {
      window.oppskalertKonflikt.ventPaaLevering(revisjoner, { maks: Math.max(60000, (ms || 50000) * 3), hvert: Math.min(5000, Math.max(300, (ms || 50000) / 10)) }).then(function (ok) {
        if (!ok || !h1.isConnected) return;
        clearInterval(tikk);
        h1.textContent = hva === 'slettet' ? '✓ «' + tittelAv(p) + '» er slettet' : p._kladd ? '✓ Lagret, men skjult fra nettsiden' : '✓ Publisert';
        tekst.textContent = 'Endringen er ute på nettsiden.';
      });
    }
  }

  // Et nytt bilde finnes bare i minnet. Nettleseren spoer foer siden lukkes
  // eller lastes paa nytt mens det ikke er publisert.
  window.addEventListener('beforeunload', function (e) {
    if (!aktiv || !aktiv.harNyttBilde()) return;
    e.preventDefault();
    e.returnValue = '';
    return '';
  });

  start();
})();
