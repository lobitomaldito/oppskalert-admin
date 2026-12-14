/* ============================================================
   Kontrollpanelet: /admin/panel
   Kopiert til dist/admin/ av bygget, lastet av editor/panel.html.

   Fanene kommer fra dist/admin/panel.json (build/panel.mjs):
   - Omtaler: nye omtaler fra /api/tilbakemelding. «Publiser» legger omtalen
     foerst i listene merket data-panel-omtaler, med logo, i ETT commit
     (/api/save med sider), og merker den publisert.
   - Nyhetsbrev (data-panel-nyhetsbrev i en mal): påmeldingene fra
     /api/nyhetsbrev, med nedlasting som CSV-fil og fjerning.
   - Bestillinger (data-panel-bestillinger i en mal): betalte bestillinger fra
     /api/bestillinger, som kunden merker som sendt.
   - Én fane per data-panel-verdi: listene i fanen redigeres som skjema
     (legg til, endre, flytt, fjern) og tekstfeltene som enkle felt.

   Innholdet leses fra GitHub (/api/save med les), aldri fra dist/, saa panelet
   ser det kunden lagret sist, ogsaa foer Vercel har bygget.

   Utkast (editor/utkast.js): lister og tekstfelt lever i `lister` og
   `tekstTilstand`, ikke i tegningen, saa fanebytte ikke mister noe. Hver
   liste har sitt eget utkast i fanen (side + liste), med listen etter Ferdig
   og et aapent skjema foer Ferdig. Omtaler, paameldte og bestillinger lagres
   aldri som utkast.
   ES5 med vilje, samme som edit.js.
   ============================================================ */
(function () {
  'use strict';

  var app = document.getElementById('panel-app');
  var loggut = document.getElementById('loggut');
  var fanerEl = document.getElementById('faner');
  var nettstedEl = document.getElementById('nettsted');
  var pin = lesPin();
  var panel = null;      // panel.json
  var innhold = {};      // side -> content/<side>.json
  var revisjon = {};     // 'content/<side>.json' -> revisjonen innholdet bygger paa (07)
  var omtaler = null;    // nye omtaler, eller null foer de er hentet
  var pameldte = null;   // nyhetsbrev-paameldinger, eller null foer de er hentet
  var ordrer = null;     // betalte bestillinger, eller null foer de er hentet
  var forhand = {};      // opplastet sti -> data-url, saa nye bilder vises foer bygget
  var aktiv = '';
  var statKoblet = false; // /api/statistikk svarte med tall eller en ekte feil
  var stat = null;        // besøkstallene, null mens de hentes
  var statDager = 30;

  // Lucide-ikoner (ISC), samme strek overalt.
  var IKON = {
    innstilling: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    omtale: '<path d="M14 14a2 2 0 0 0 2-2V8h-2"/><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/><path d="M8 14a2 2 0 0 0 2-2V8H8"/>',
    show: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
    logo: '<path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/>',
    media: '<path d="M15 18h-5"/><path d="M18 14h-8"/><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="10" y="6" rx="1"/>',
    video: '<path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z"/><circle cx="12" cy="12" r="10"/>',
    tall: '<path d="M5 21v-6"/><path d="M12 21V3"/><path d="M19 21V9"/>',
    post: '<path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/>',
    bilde: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    liste: '<path d="M3 5h.01"/><path d="M3 12h.01"/><path d="M3 19h.01"/><path d="M8 5h13"/><path d="M8 12h13"/><path d="M8 19h13"/>',
    endre: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    fjern: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    opp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    ned: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    pluss: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    hake: '<path d="M20 6 9 17l-5-5"/>',
    pakke: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><polyline points="3.29 7 12 12 20.71 7"/><path d="m7.5 4.27 9 5.15"/>',
    stjerne: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'
  };
  function ikon(navn, str) {
    var b = document.createElement('span');
    b.innerHTML = '<svg width="' + (str || 20) + '" height="' + (str || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IKON[navn] + '</svg>';
    return b.firstChild;
  }
  function fanIkon(n) {
    var s = String(n).toLowerCase();
    if (/omtal|sitat/.test(s)) return 'omtale';
    if (/nyhetsbrev/.test(s)) return 'post';
    if (/bestilling|ordre/.test(s)) return 'pakke';
    if (/besøk|statist|tall/.test(s)) return 'tall';
    if (/show|forestill|arrangement|kalender|konsert|kurs/.test(s)) return 'show';
    if (/logo|kunde|partner/.test(s)) return 'logo';
    if (/media|presse|artik/.test(s)) return 'media';
    if (/video|film/.test(s)) return 'video';
    if (/bilde|galleri|foto/.test(s)) return 'bilde';
    if (/innstilling/.test(s)) return 'innstilling';
    return 'liste';
  }
  function stjerneEl(n) {
    var s = el('div', { class: 'stjerner', role: 'img', 'aria-label': n + ' av 5 stjerner' });
    for (var i = 1; i <= 5; i++) { var k = ikon('stjerne', 18); if (i > n) k.setAttribute('class', 'av'); s.appendChild(k); }
    return s;
  }

  // ---------- Hjelpere

  function lesPin() { try { return sessionStorage.getItem('admin_pin') || ''; } catch (e) { return ''; } }
  function settPin(p) { try { if (p) sessionStorage.setItem('admin_pin', p); else sessionStorage.removeItem('admin_pin'); } catch (e) {} }

  // Svar uten JSON (fra Vercel foran funksjonen, f.eks. 413 og 504).
  var STATUSFEIL = {
    401: 'Innloggingen gjelder ikke lenger.',
    413: 'Endringen er for stor til å sendes. Velg mindre bilder, eller publiser litt om gangen.',
    429: 'For mange forsøk på kort tid. Vent litt og prøv igjen.',
    500: 'Serveren fikk det ikke til. Prøv igjen om litt.', 502: 'Serveren fikk det ikke til. Prøv igjen om litt.',
    503: 'Serveren svarer ikke nå. Prøv igjen om litt.', 504: 'Serveren brukte for lang tid. Endringen kan være lagret likevel: se på siden om litt, eller prøv igjen.'
  };
  var TIDSAVBRUDD = window.oaPanelTidsavbrudd || 45000; // testene setter den kortere

  function send(url, body) {
    var styr = window.AbortController ? new AbortController() : null;
    var tid = styr ? setTimeout(function () { styr.abort(); }, TIDSAVBRUDD) : null;
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: styr ? styr.signal : undefined })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: STATUSFEIL[r.status] || 'Uventet svar fra serveren (' + r.status + ').' }; })
          .then(function (j) { clearTimeout(tid); j.status = r.status; return j; });
      }, function (e) {
        clearTimeout(tid);
        // Tidsavbrudd er ingen bekreftelse, verken paa at det gikk eller ikke.
        if (e && e.name === 'AbortError') return { ok: false, error: 'Fikk ikke svar fra serveren i tide. Endringen kan være lagret likevel: se på siden om litt, eller prøv igjen.' };
        return { ok: false, error: 'Fikk ikke kontakt med serveren. Sjekk nettet og prøv igjen.' };
      });
  }

  // Publisering (oppdrag 07). Sender revisjonen innholdet bygger paa, saa
  // serveren avviser en endring som ville overskrevet noe andre har publisert
  // siden. En publisering venter til den forrige er ferdig, og bruker
  // revisjonen den ga. Ved 409 velger kunden hva som skal staa (konflikt.js),
  // og valget sendes paa nytt. res.deres har verdiene kunden valgte aa beholde
  // fra den publiserte versjonen: { side: { nokkel: verdi } }.
  var ko = Promise.resolve();
  function filFor(side) { return 'content/' + side + '.json'; }
  function publiser(body, vedKonflikt) {
    var jobb = ko.then(function () { return publiserNaa(body, vedKonflikt, {}); });
    ko = jobb.then(null, function () {});
    return jobb;
  }
  function publiserNaa(body, vedKonflikt, deres) {
    var mine = {}, rev = {}, f;
    if (body.page) mine[filFor(body.page)] = body.edits;
    for (var s in body.sider || {}) mine[filFor(s)] = body.sider[s];
    for (f in mine) if (revisjon[f]) rev[f] = revisjon[f];
    body.revisjoner = rev;
    return send('/api/save', body).then(function (res) {
      for (var f2 in res.revisjoner || {}) revisjon[f2] = res.revisjoner[f2];
      if (res.status !== 409 || !res.konflikter) { res.deres = deres; return res; }
      var ny = vedKonflikt && vedKonflikt(res);
      if (ny) return publiserNaa(ny, vedKonflikt, deres);
      if (!window.oppskalertKonflikt) return res;
      return window.oppskalertKonflikt.vis({ konflikter: res.konflikter, mine: mine, navn: konfliktNavn }).then(function (valg) {
        if (!valg) return { ok: false, status: 409, error: 'Ingenting er publisert.' };
        res.konflikter.forEach(function (k) {
          var side = k.fil.slice(8, -5);
          k.nokler.forEach(function (n) {
            if ((valg[k.fil] || {})[n] !== 'deres') return;
            (deres[side] = deres[side] || {})[n] = k.naa[n];
            innhold[side] = innhold[side] || {};
            innhold[side][n] = k.naa[n];
          });
        });
        var neste = {}, igjen = 0;
        for (var k2 in body) neste[k2] = body[k2];
        if (body.page) { neste.edits = window.oppskalertKonflikt.anvend(body.edits, filFor(body.page), valg); igjen += Object.keys(neste.edits).length; }
        if (body.sider) {
          neste.sider = {};
          for (var s2 in body.sider) {
            var e = window.oppskalertKonflikt.anvend(body.sider[s2], filFor(s2), valg);
            if (Object.keys(e).length) { neste.sider[s2] = e; igjen++; }
          }
        }
        if (!igjen && !(body.bilder || []).length) return { ok: true, status: 200, sha: null, ingenting: true, deres: deres };
        if (body.page && !Object.keys(neste.edits).length) { delete neste.page; delete neste.edits; neste.sider = {}; }
        return publiserNaa(neste, vedKonflikt, deres);
      });
    });
  }
  function konfliktNavn(fil, nokkel) {
    var side = fil.slice(8, -5), navn = nokkel;
    (panel && panel.faner || []).forEach(function (fane) {
      fane.lister.concat(fane.tekster).forEach(function (l) {
        if (l.side === side && (l.liste === nokkel || l.nokkel === nokkel)) navn = l.etikett || fane.navn;
      });
    });
    return navn + ' (' + sidenavn(side) + ')';
  }
  // «Sendt til publisering» straks Git har tatt imot. «Publisert» foerst naar
  // den bygde siden viser riktig versjon. Uten bekreftelse: anslaget.
  function meldLevering(m, res) {
    if (res.ingenting) { m.className = 'melding melding--ok'; m.textContent = 'Ingenting nytt å publisere: du beholdt versjonen som allerede er ute.'; return; }
    m.className = 'melding'; m.textContent = ferdigTekst(res);
    if (!window.oppskalertKonflikt || !res.revisjoner) return;
    window.oppskalertKonflikt.ventPaaLevering(res.revisjoner, { maks: Math.max(60000, (res.rebuildMs || 50000) * 3), hvert: Math.min(5000, Math.max(300, (res.rebuildMs || 50000) / 10)) }).then(function (ok) {
      if (ok && m.isConnected) { m.className = 'melding melding--ok'; m.textContent = '✓ Publisert. Endringen er ute på siden.'; }
    });
  }

  // Beskjed naar publisering av en liste eller tekst feiler. Utkastet roeres ikke.
  function lagrefeil(res) {
    var t = res.status === 401 ? 'Innloggingen gjelder ikke lenger. Last siden på nytt og logg inn.' : res.error || res.feil || 'Publiseringen feilet.';
    return t + ' Endringene ligger fortsatt som utkast i denne fanen.';
  }

  function el(tag, attr, barn) {
    var e = document.createElement(tag);
    for (var k in attr || {}) {
      if (k === 'tekst') e.textContent = attr[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attr[k]);
      else if (attr[k] === true) e.setAttribute(k, '');
      else if (attr[k] != null && attr[k] !== false) e.setAttribute(k, attr[k]);
    }
    (barn || []).forEach(function (b) { if (b) e.appendChild(typeof b === 'string' ? document.createTextNode(b) : b); });
    return e;
  }

  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
  function tilTekst(html) {
    return String(html == null ? '' : html).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, function (m, e) { return ENT[e]; }).trim();
  }
  function tilHtml(tekst, lang) { var e = esc(String(tekst || '').trim()); return lang ? e.replace(/\r?\n/g, '<br>') : e.replace(/\s*\r?\n\s*/g, ' '); }
  function kopi(o) { return JSON.parse(JSON.stringify(o)); }
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  function visDato(v) { return ISO.test(v) ? v.slice(8, 10) + '.' + v.slice(5, 7) + '.' + v.slice(0, 4) : v; }
  function sidenavn(s) { return s === 'index' ? 'Forsiden' : '/' + s; }
  function slug(t) {
    var s = String(t || '').toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return (s || 'bilde').slice(0, 40);
  }
  function kortnavn(navn) {
    var d = String(navn || '').trim().split(/\s+/);
    return d.length > 1 ? d[0] + ' ' + d[d.length - 1].charAt(0) + '.' : d[0] || '';
  }

  // Stjerner lagres som ferdig HTML i innholdet: tall for skjermlesere, tegn for oeyet.
  function stjerneHtml(n) {
    n = Number(n) || 0;
    if (n < 1 || n > 5) return '';
    return '<span class="sr-only">' + n + ' av 5 stjerner</span><span aria-hidden="true">' + new Array(n + 1).join('★') + new Array(6 - n).join('☆') + '</span>';
  }
  function stjerneTall(html) { var m = String(html || '').match(/★/g); return m ? m.length : 0; }

  function liste(side, navn, standard) {
    var i = innhold[side] || {};
    return Array.isArray(i[navn]) ? kopi(i[navn]) : kopi(standard || []);
  }
  function bildeSrc(v) { return forhand[v] || v; }
  function melding(tekst, type) { return el('p', { class: 'melding' + (type ? ' melding--' + type : ''), role: type === 'feil' ? 'alert' : 'status', tekst: tekst }); }
  function ferdigTekst(res) { return 'Sendt til publisering. Endringen er ute på siden om ca. ' + Math.max(1, Math.round((res.rebuildMs || 50000) / 60000)) + ' minutt.'; }

  // Last opp et bilde: logo eller foto, gir { sti (i innholdet), bilde (til /api/save) }.
  function lastOpp(fil, type, navn, ferdig) {
    var fn = type === 'logo' ? window.oaBilde.logo : window.oaBilde.foto;
    fn(fil, function (data, feil, ext) {
      if (!data) return ferdig(null, feil);
      var fil2 = slug(navn) + '-' + Date.now().toString(36) + '.' + ext;
      var sti = '/assets/uploads/' + fil2;
      forhand[sti] = data;
      ferdig({ sti: sti, bilde: { sti: 'static/assets/uploads/' + fil2, data: data } });
    });
  }

  // ---------- Innlogging

  function visLogin(feil) {
    loggut.hidden = true;
    document.body.classList.add('ute');
    var inn = el('input', { type: 'password', inputmode: 'numeric', autocomplete: 'current-password', id: 'pin' });
    var knapp = el('button', { class: 'stor', type: 'submit', tekst: 'Logg inn' });
    var m = melding(feil || '', feil ? 'feil' : '');
    var skjema = el('form', { onsubmit: function (e) {
      e.preventDefault();
      knapp.disabled = true;
      send('/api/verify-pin', { pin: inn.value }).then(function (res) {
        knapp.disabled = false;
        if (!res.ok) { m.className = 'melding melding--feil'; m.textContent = res.error || 'Feil PIN.'; return; }
        pin = inn.value; settPin(pin); start();
      });
    } }, [el('label', { class: 'felt', for: 'pin' }, [el('span', { tekst: 'PIN-kode' }), inn]), knapp, m]);
    app.replaceChildren(el('h1', { tekst: 'Kontrollpanel' }), skjema);
    inn.focus();
  }

  // Spoer hvis noe er ulagret. Ja rydder alle utkast i fanen (utkast.js).
  loggut.addEventListener('click', function () {
    if (!window.oppskalertUtkast.loggUt()) return;
    var k;
    for (k in lister) lister[k].u.avslutt();
    for (k in tekstTilstand) tekstTilstand[k].u.avslutt();
    lister = {}; tekstTilstand = {}; venter = null;
    settPin(''); pin = ''; visLogin();
  });

  // ---------- Oppstart

  function start() {
    if (!pin) return visLogin();
    app.replaceChildren(melding('Henter innholdet …'));
    fetch('/admin/panel.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (p) {
      if (!p) { app.replaceChildren(el('h1', { tekst: 'Kontrollpanel' }), melding('Denne siden har ikke noe kontrollpanel ennå.', 'feil')); return; }
      panel = p;
      var sider = {};
      panel.omtaler.forEach(function (l) { sider[l.side] = 1; });
      panel.faner.forEach(function (f) { f.lister.concat(f.tekster).forEach(function (l) { sider[l.side] = 1; }); });
      return Promise.all(Object.keys(sider).map(function (s) {
        return send('/api/save', { pin: pin, les: s }).then(function (res) {
          if (res.status === 401 || res.status === 429) throw res;
          if (!res.ok) throw res;
          innhold[s] = res.innhold || {};
          if (res.revisjon) revisjon['content/' + s + '.json'] = res.revisjon;
        });
      })).then(function () {
        loggut.hidden = false;
        document.body.classList.remove('ute');
        if (panel.nettsted) { nettstedEl.textContent = panel.nettsted; document.title = 'Kontrollpanel | ' + panel.nettsted; }
        hentStatistikk();
        finnUtkast();
        aktiv = decodeURIComponent(location.hash.slice(1)) || (panel.bestillinger ? 'Bestillinger' : panel.omtaler.length ? 'Omtaler' : panel.faner.length ? panel.faner[0].navn : 'Nyhetsbrev');
        tegn();
        if (panel.omtaler.length) hentOmtaler();
        if (panel.nyhetsbrev) hentPameldte();
        if (panel.bestillinger) hentOrdrer();
      });
    }).catch(function (res) {
      if (res && (res.status === 401 || res.status === 429)) { settPin(''); pin = ''; return visLogin(res.error); }
      app.replaceChildren(el('h1', { tekst: 'Kontrollpanel' }), melding((res && res.error) || 'Noe gikk galt. Last siden på nytt.', 'feil'));
    });
  }

  function hentOmtaler() {
    send('/api/tilbakemelding', { pin: pin, handling: 'liste' }).then(function (res) {
      omtaler = res.ok ? res.omtaler : [];
      if (!res.ok) omtaler.feil = res.feil || 'Fikk ikke hentet omtalene.';
      tegn();
    });
  }

  function hentPameldte() {
    send('/api/nyhetsbrev', { pin: pin, handling: 'liste' }).then(function (res) {
      pameldte = res.ok ? res.pameldte : [];
      if (!res.ok) pameldte.feil = res.feil || 'Fikk ikke hentet påmeldingene.';
      tegn();
    });
  }

  function hentOrdrer() {
    send('/api/bestillinger', { pin: pin, handling: 'liste' }).then(function (res) {
      ordrer = res.ok ? res.bestillinger : [];
      if (!res.ok) ordrer.feil = res.feil || 'Fikk ikke hentet bestillingene.';
      tegn();
    });
  }

  // ---------- Tegning

  var INGRESS = {
    Omtaler: 'Omtaler kundene har skrevet på siden. De vises ikke for andre før du trykker Publiser.',
    'Besøk': 'Hvor mange som har vært inne på siden, og hvor de kom fra.',
    Bestillinger: 'Betalte bestillinger fra siden. Pengene er trukket i Vipps. Send varen til adressen, og trykk Sendt når den er postet.',
    Nyhetsbrev: 'De som har meldt seg på nyhetsbrevet. Last ned lista og legg den inn i tjenesten du sender fra. Ber noen om å bli fjernet, trykker du Fjern.'
  };

  // Mobilmenyen (oppdrag 08). Paa bred skjerm er knappen skjult og menyen
  // alltid synlig til venstre.
  var menyknapp = document.getElementById('menyknapp');
  function visMeny(paa) {
    if (!menyknapp) return;
    menyknapp.closest('.meny').classList.toggle('aapen', paa);
    menyknapp.setAttribute('aria-expanded', paa ? 'true' : 'false');
  }
  if (menyknapp) {
    menyknapp.addEventListener('click', function () { visMeny(menyknapp.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menyknapp.getAttribute('aria-expanded') === 'true') { visMeny(false); menyknapp.focus(); }
    });
  }

  function tegn() {
    var navn = [];
    if (panel.bestillinger) navn.push('Bestillinger');
    if (panel.omtaler.length) navn.push('Omtaler');
    panel.faner.forEach(function (f) { navn.push(f.navn); });
    var egenBesok = statKoblet && !(panel.statistikk && navn.indexOf(panel.statistikk) > -1);
    if (egenBesok) navn.push('Besøk');
    if (panel.nyhetsbrev) navn.push('Nyhetsbrev');
    if (navn.indexOf(aktiv) < 0) aktiv = navn[0];

    fanerEl.replaceChildren.apply(fanerEl, navn.map(function (n) {
      var tall = n === 'Omtaler' && omtaler ? omtaler.length : n === 'Bestillinger' && ordrer ? ordrer.filter(function (o) { return o.status === 'betalt'; }).length : 0;
      var antall = tall ? el('span', { class: 'teller', tekst: String(tall) }) : null;
      var prikk = !tall && faneHarUtkast(n) ? el('span', { class: 'fane-utkast', title: 'Ulagrede endringer' }, [el('span', { class: 'sr-only', tekst: 'Ulagrede endringer' })]) : null;
      return el('button', { type: 'button', 'aria-current': n === aktiv ? 'page' : false, onclick: function () {
        aktiv = n; history.replaceState(null, '', '#' + encodeURIComponent(n)); visMeny(false); tegn(); window.scrollTo(0, 0);
      } }, [ikon(fanIkon(n)), el('span', { tekst: n }), antall, prikk].filter(Boolean));
    }));

    var innholdEl;
    if (venter) innholdEl = tegnUtkastValg();
    else if (aktiv === 'Omtaler') innholdEl = tegnOmtaler();
    else if (aktiv === 'Nyhetsbrev') innholdEl = tegnNyhetsbrev();
    else if (aktiv === 'Bestillinger') innholdEl = tegnBestillinger();
    else if (aktiv === 'Besøk') innholdEl = tegnStatistikk();
    else {
      innholdEl = tegnFane(panel.faner.filter(function (f) { return f.navn === aktiv; })[0]);
      if (statKoblet && aktiv === panel.statistikk) innholdEl.insertBefore(tegnStatistikk(), innholdEl.firstChild);
    }
    var hode = el('div', { class: 'hode' }, [el('div', {}, [el('h1', { tekst: aktiv }), INGRESS[aktiv] ? el('p', { class: 'ingress', tekst: INGRESS[aktiv] }) : null].filter(Boolean))]);
    app.replaceChildren(hode, innholdEl);
  }

  // ---------- Omtaler

  function tegnOmtaler() {
    var boks = el('div');
    if (omtaler === null) { boks.appendChild(melding('Henter nye omtaler …')); return boks; }
    if (omtaler.feil) { boks.appendChild(melding(omtaler.feil, 'feil')); return boks; }
    if (!omtaler.length) { boks.appendChild(melding('Ingen nye omtaler nå.')); return boks; }
    var ul = el('ul', { class: 'liste' });
    omtaler.forEach(function (o) { ul.appendChild(el('li', {}, [tegnOmtale(o)])); });
    boks.appendChild(ul);
    return boks;
  }

  function tegnOmtale(o) {
    var dato = new Date(o.opprettet).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
    var meta = [o.rolle, o.firma, o.arrangement, o.oppdrag, dato].filter(Boolean).join(' · ');
    var knapper = el('div', { class: 'knapper' }, [
      el('button', { type: 'button', class: 'knapp knapp--stille knapp--fare', tekst: 'Avvis', onclick: function () {
        if (!confirm('Avvise omtalen fra ' + o.navn + '? Den vises ikke på siden.')) return;
        merk(o, 'avvist', kort);
      } }),
      el('button', { type: 'button', class: 'stor stor--liten', onclick: function () { knapper.hidden = true; kort.appendChild(publiserSkjema(o, function () { knapper.hidden = false; })); } }, [ikon('hake', 18), 'Publiser'])
    ]);
    var kort = el('article', { class: 'kort omtale' }, [
      o.stjerner ? stjerneEl(o.stjerner) : null,
      el('blockquote', { tekst: '«' + String(o.tekst).replace(/^«|»$/g, '') + '»' }),
      el('div', { class: 'fot' }, [el('p', { class: 'meta' }, [el('b', { tekst: o.navn }), meta ? ' · ' + meta : '']), knapper])
    ].filter(Boolean));
    return kort;
  }

  function merk(o, status, kort, etter) {
    return send('/api/tilbakemelding', { pin: pin, handling: 'merk', id: o.id, status: status }).then(function (res) {
      if (!res.ok) { kort.appendChild(melding(res.feil || 'Fikk ikke lagret.', 'feil')); return; }
      omtaler = omtaler.filter(function (x) { return x.id !== o.id; });
      tegn();
      if (etter) app.appendChild(melding(etter, 'ok'));
    });
  }

  function publiserSkjema(o, avbryt) {
    var logo = null;
    var prove = el('div', { class: 'logoprove' }, [el('span', { class: 'meta', tekst: 'Ingen logo' })]);
    var lm = melding('');
    var fil = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', onchange: function () {
      if (!fil.files[0]) return;
      lm.textContent = 'Gjør logoen klar …';
      lastOpp(fil.files[0], 'logo', o.firma, function (r, feil) {
        if (!r) { lm.className = 'melding melding--feil'; lm.textContent = feil; return; }
        logo = r; lm.className = 'melding'; lm.textContent = 'Kanten er kuttet og hvit bakgrunn fjernet.';
        prove.replaceChildren(el('img', { src: r.bilde.data, alt: '' }));
      });
    } });
    var fra = el('input', { type: 'text', value: [kortnavn(o.navn), o.firma, o.arrangement].filter(Boolean).join(', ') });
    var tekst = el('textarea', { rows: '6' }); tekst.value = o.tekst;
    var valg = panel.omtaler.map(function (l) {
      var cb = el('input', { type: 'checkbox' });
      cb.checked = !l.oppdrag || (o.oppdrag && l.oppdrag.toLowerCase() === String(o.oppdrag).toLowerCase());
      return { l: l, cb: cb, label: el('label', { class: 'avkryss' }, [cb, l.etikett || sidenavn(l.side)]) };
    });
    var m = melding('');
    var knapp = el('button', { type: 'button', class: 'stor', tekst: 'Publiser på siden', onclick: function () {
      var maal = valg.filter(function (v) { return v.cb.checked; }).map(function (v) { return v.l; });
      if (!maal.length) { m.className = 'melding melding--feil'; m.textContent = 'Kryss av for minst ett sted omtalen skal vises.'; return; }
      var t = tekst.value.trim();
      var verdi = {
        tekst: tilHtml(/^«/.test(t) ? t : '«' + t + '»', true), fra: tilHtml(fra.value), navn: tilHtml(o.navn), firma: tilHtml(o.firma),
        rolle: tilHtml(o.rolle), arrangement: tilHtml(o.arrangement), oppdrag: tilHtml(o.oppdrag), tittel: tilHtml(o.firma),
        logo: logo ? logo.sti : '', bilde: logo ? logo.sti : '', stjerner: stjerneHtml(o.stjerner)
      };
      var sider = {};
      maal.forEach(function (l) {
        var post = {};
        l.felt.forEach(function (f) { post[f.navn] = verdi[f.navn] != null ? verdi[f.navn] : ''; });
        sider[l.side] = sider[l.side] || {};
        sider[l.side][l.liste] = [post].concat(sider[l.side][l.liste] || liste(l.side, l.liste, l.standard));
      });
      knapp.disabled = true; m.className = 'melding'; m.textContent = 'Publiserer …';
      // En omtale legges foerst i lista. Har lista endret seg siden den ble
      // hentet, bygges den paa nytt fra det som ligger publisert naa.
      publiser({ pin: pin, sider: sider, bilder: logo ? [logo.bilde] : [] }, function (res) {
        var ny = {};
        res.konflikter.forEach(function (k) {
          var side = k.fil.slice(8, -5);
          k.nokler.forEach(function (n) {
            var gammel = sider[side] && sider[side][n];
            if (!gammel) return;
            (ny[side] = ny[side] || {})[n] = [gammel[0]].concat(Array.isArray(k.naa[n]) ? k.naa[n] : []);
          });
        });
        for (var s in sider) { ny[s] = ny[s] || {}; for (var n in sider[s]) if (!(n in ny[s])) ny[s][n] = sider[s][n]; }
        sider = ny;
        return { pin: pin, sider: ny, bilder: logo ? [logo.bilde] : [] };
      }).then(function (res) {
        knapp.disabled = false;
        if (!res.ok) { m.className = 'melding melding--feil'; m.textContent = res.error || 'Publiseringen feilet.'; return; }
        Object.keys(sider).forEach(function (s) { innhold[s] = innhold[s] || {}; for (var k in sider[s]) { innhold[s][k] = sider[s][k]; frisk(s, k); } });
        merk(o, 'publisert', m.parentNode, ferdigTekst(res));
      });
    } });
    return el('div', { class: 'skjema' }, [
      el('label', { class: 'felt' }, [el('span', { tekst: 'Firmalogo' }), el('small', { tekst: 'Png, jpg eller svg. Tom kant og hvit bakgrunn fjernes av seg selv.' }), prove, fil, lm]),
      el('label', { class: 'felt' }, [el('span', { tekst: 'Avsender på siden' }), fra]),
      el('label', { class: 'felt' }, [el('span', { tekst: 'Omtalen' }), el('small', { tekst: 'Du kan rette skrivefeil, men ikke endre hva kunden mener.' }), tekst]),
      el('fieldset', { class: 'felt' }, [el('span', { tekst: 'Vis omtalen her' })].concat(valg.map(function (v) { return v.label; }))),
      el('div', { class: 'handlinger' }, [knapp, el('button', { type: 'button', class: 'knapp', tekst: 'Avbryt', onclick: function (e) { e.target.closest('.skjema').remove(); avbryt(); } })]),
      m
    ]);
  }

  // ---------- Nyhetsbrev

  function tegnNyhetsbrev() {
    var boks = el('div');
    if (pameldte === null) { boks.appendChild(melding('Henter påmeldingene …')); return boks; }
    if (pameldte.feil) { boks.appendChild(melding(pameldte.feil, 'feil')); return boks; }
    if (!pameldte.length) { boks.appendChild(melding('Ingen påmeldinger ennå.')); return boks; }
    var m = melding('');
    boks.appendChild(el('div', { class: 'handlinger' }, [
      el('button', { type: 'button', class: 'stor', tekst: 'Last ned alle (' + pameldte.length + ')', onclick: function () {
        // Hvert felt i anførselstegn, og ' foran det et regneark kunne lest som formel.
        var celle = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
        var csv = 'epost,sprak,dato\n' + pameldte.map(function (p) { return [p.epost, p.sprak || '', String(p.opprettet).slice(0, 10)].map(celle).join(','); }).join('\n') + '\n';
        var a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'nyhetsbrev-' + new Date().toISOString().slice(0, 10) + '.csv' });
        document.body.appendChild(a); a.click(); a.remove();
      } }),
      el('button', { type: 'button', class: 'knapp', tekst: 'Kopier adressene', onclick: function () {
        var t = pameldte.map(function (p) { return p.epost; }).join(', ');
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { m.className = 'melding melding--ok'; m.textContent = 'Kopiert. Lim dem inn i Til- eller Bcc-feltet.'; }, function () { m.className = 'melding melding--feil'; m.textContent = 'Fikk ikke kopiert. Bruk Last ned i stedet.'; });
      } })
    ]));
    boks.appendChild(m);
    var ul = el('ul', { class: 'liste' });
    pameldte.forEach(function (p) {
      var dato = new Date(p.opprettet).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
      var rad = el('li', { class: 'rad rad--uten-bilde' }, [el('div', {}, [
        el('p', { tekst: p.epost + ' · ' + (p.sprak === 'en' ? 'engelsk' : 'norsk') + ' · ' + dato }),
        el('div', { class: 'knapper' }, [el('button', { type: 'button', class: 'knapp knapp--stille knapp--fare', tekst: 'Fjern', onclick: function () {
          if (!confirm('Fjerne ' + p.epost + ' fra lista?')) return;
          send('/api/nyhetsbrev', { pin: pin, handling: 'fjern', id: p.id }).then(function (res) {
            if (!res.ok) { rad.appendChild(melding(res.feil || 'Fikk ikke fjernet.', 'feil')); return; }
            pameldte = pameldte.filter(function (x) { return x.id !== p.id; });
            tegn();
          });
        } })])
      ])]);
      ul.appendChild(rad);
    });
    boks.appendChild(ul);
    return boks;
  }

  // ---------- Bestillinger

  function tegnBestillinger() {
    var boks = el('div');
    if (ordrer === null) { boks.appendChild(melding('Henter bestillingene …')); return boks; }
    if (ordrer.feil) { boks.appendChild(melding(ordrer.feil, 'feil')); return boks; }
    if (!ordrer.length) { boks.appendChild(melding('Ingen bestillinger ennå.')); return boks; }
    var dato = function (v) { return new Date(v).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }); };
    [['betalt', 'Skal sendes'], ['sendt', 'Sendt']].forEach(function (gruppe) {
      var liste = ordrer.filter(function (o) { return o.status === gruppe[0]; });
      if (!liste.length) return;
      var del = el('section', { class: 'del' }, [el('h2', { tekst: gruppe[1] + ' (' + liste.length + ')' })]);
      var ul = el('ul', { class: 'liste' });
      liste.forEach(function (o) {
        var linjer = [
          el('p', {}, [el('strong', { tekst: o.antall + ' × ' + o.vare }), document.createTextNode(' · ' + (o.belop_ore / 100).toLocaleString('nb-NO') + ' kr · ' + o.ordre)]),
          el('p', { tekst: o.navn + ', ' + o.adresse + ', ' + o.postnr + ' ' + o.sted }),
          el('p', { class: 'dempet', tekst: o.epost + ' · ' + o.telefon + ' · betalt ' + dato(o.betalt) + (o.sendt ? ' · sendt ' + dato(o.sendt) : '') })
        ];
        if (o.melding) linjer.push(el('p', { class: 'dempet', tekst: '«' + o.melding + '»' }));
        var rad = el('li', { class: 'rad rad--uten-bilde' }, [el('div', {}, linjer)]);
        if (o.status === 'betalt') {
          linjer.push(el('div', { class: 'knapper' }, [el('button', { type: 'button', class: 'knapp', tekst: 'Sendt', onclick: function () {
            send('/api/bestillinger', { pin: pin, handling: 'sendt', id: o.id }).then(function (res) {
              if (!res.ok) { rad.appendChild(melding(res.feil || 'Fikk ikke lagret.', 'feil')); return; }
              o.status = 'sendt'; o.sendt = new Date().toISOString(); tegn();
            });
          } })]));
          rad.firstChild.appendChild(linjer[linjer.length - 1]);
        }
        ul.appendChild(rad);
      });
      del.appendChild(ul);
      boks.appendChild(del);
    });
    return boks;
  }

  // ---------- Utkast: lister og tekstfelt overlever fanebytte og omlasting

  var lister = {};        // 'side|liste' -> { poster, endret, bilder, aapent, status, statusEl, u }
  var tekstTilstand = {}; // fanenavn -> { verdier, u }
  var venter = null;      // utkast fra foer som venter paa Fortsett eller Forkast
  var STATUS = { ulagret: 'Ulagrede endringer', lokal: 'Utkast lagret i denne fanen', feil: 'Fikk ikke lagret utkastet i fanen. Publiser før du lukker eller laster siden på nytt.' };
  var BILDE_MINNE = 'Bildet må velges på nytt hvis du laster siden på nytt.';

  function statusTekst(t) { var s = STATUS[t.status] || ''; return t.bilder.length ? (s ? s + '. ' : '') + BILDE_MINNE : s; }

  function listeTilstand(l) {
    var k = l.side + '|' + l.liste;
    if (lister[k]) return lister[k];
    var t = lister[k] = { poster: null, endret: false, bilder: [], aapent: null, status: 'tom', statusEl: null };
    // bilder har data:-adresser og blir derfor bare i minnet (utkast.js), saa
    // nettleseren spoer foer omlasting mens et nytt bilde ikke er publisert.
    t.u = window.oppskalertUtkast.lag({ side: l.side, modul: 'panel', liste: l.liste, skjema: 1, felt: ['poster', 'skjema', 'bilder'],
      onStatus: function (s) { t.status = s; if (t.statusEl) t.statusEl.textContent = statusTekst(t); } });
    return t;
  }

  function tekstFor(f) {
    return tekstTilstand[f.navn] || (tekstTilstand[f.navn] = { verdier: {}, u: window.oppskalertUtkast.lag({
      side: '', modul: 'panel-tekst', liste: f.navn, skjema: 1, felt: f.tekster.map(function (x) { return x.side + ':' + x.nokkel; })
    }) });
  }

  // En liste uten egne endringer leser innholdet paa nytt neste gang den tegnes.
  function frisk(side, navn) { var t = lister[side + '|' + navn]; if (t && !t.endret && !t.aapent) t.poster = null; }

  function faneHarUtkast(n) {
    var f = panel.faner.filter(function (x) { return x.navn === n; })[0];
    if (!f) return false;
    var t = tekstTilstand[n];
    if (t && Object.keys(t.verdier).length) return true;
    return f.lister.some(function (l) { var x = lister[l.side + '|' + l.liste]; return x && (x.endret || x.aapent); });
  }

  // Utkast fra tidligere i fanen. Tilbys med Fortsett og Forkast foer noe annet.
  function finnUtkast() {
    venter = [];
    panel.faner.forEach(function (f) {
      f.lister.forEach(function (l) {
        if (lister[l.side + '|' + l.liste]) return;
        var t = listeTilstand(l), lest = t.u.les();
        if (!lest || !lest.felt) return;
        var poster = Array.isArray(lest.felt.poster) ? lest.felt.poster : null;
        var s = lest.felt.skjema;
        var skjema = s && typeof s.indeks === 'number' && s.verdier && typeof s.verdier === 'object' ? s : null;
        if (!poster && !skjema) { t.u.forkast(); return; }
        venter.push({ navn: (l.etikett || f.navn) + ' (' + sidenavn(l.side) + ')', lest: lest, skjema: !!skjema, u: t.u, ta: function () {
          t.u.gjenoppta(lest);
          if (poster) { t.poster = poster; t.endret = true; }
          if (skjema) t.aapent = { indeks: skjema.indeks, verdier: skjema.verdier, bilder: {} };
        } });
      });
      if (!f.tekster.length || tekstTilstand[f.navn]) return;
      var tt = tekstFor(f), lest = tt.u.les();
      if (!lest || !lest.felt || !Object.keys(lest.felt).length) return;
      venter.push({ navn: 'Tekst på siden i ' + f.navn, lest: lest, u: tt.u, ta: function () { tt.u.gjenoppta(lest); tt.verdier = kopi(lest.felt); } });
    });
    if (!venter.length) venter = null;
  }

  function tegnUtkastValg() {
    var tid = function (ms) { return new Date(ms).toLocaleString('nb-NO', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
    return el('section', { class: 'kort utkastvalg' }, [
      el('h2', { tekst: 'Endringer som ikke er publisert' }),
      el('p', { class: 'ingress', tekst: 'Du har utkast fra tidligere i denne fanen. Vil du fortsette der du slapp?' }),
      el('ul', {}, venter.map(function (v) { return el('li', { tekst: v.navn + ': sist endret ' + tid(v.lest.tid) + (v.skjema ? ', med et skjema som ikke er ferdig' : '') }); })),
      el('div', { class: 'knapper' }, [
        el('button', { type: 'button', class: 'stor stor--liten', tekst: 'Fortsett', onclick: function () { venter.forEach(function (v) { v.ta(); }); venter = null; tegn(); } }),
        el('button', { type: 'button', class: 'knapp', tekst: 'Forkast', onclick: function () {
          if (!confirm('Slette utkastene? Endringene kan ikke hentes tilbake.')) return;
          venter.forEach(function (v) { v.u.forkast(); }); venter = null; tegn();
        } })
      ])
    ]);
  }

  // ---------- Faner med lister og tekstfelt

  function tegnFane(f) {
    var boks = el('div');
    if (!f) return boks;
    // Oppdrag 09: vis hvilke sider endringene i fanen havner paa.
    var sider = [];
    f.lister.concat(f.tekster).forEach(function (l) {
      [l.side].concat(l.ogsaa || []).forEach(function (s) { if (sider.indexOf(s) < 0) sider.push(s); });
    });
    // Speilede felt kan staa paa mange sider: tre navn, saa antallet.
    var vis = sider.length > 4 ? sider.slice(0, 3) : sider;
    if (sider.length) boks.appendChild(el('p', { class: 'vises-paa' }, [el('span', { tekst: 'Vises på: ' })].concat(vis.map(function (s, i) {
      return el('span', {}, [i ? ', ' : '', el('a', { href: s === 'index' ? '/' : '/' + s, tekst: sidenavn(s) })]);
    })).concat(sider.length > vis.length ? [el('span', { tekst: ' og ' + (sider.length - vis.length) + ' andre sider' })] : [])));
    f.lister.forEach(function (l) { boks.appendChild(tegnListe(l)); });
    if (f.tekster.length) boks.appendChild(tegnTekster(f));
    return boks;
  }

  function sammendrag(l, post, utenDato) {
    var deler = [];
    l.felt.forEach(function (f) {
      if (f.type === 'bilde' || f.type === 'logo' || f.type === 'lenke' || !post[f.navn]) return;
      if (utenDato && f.type === 'dato') return;
      if (f.type === 'stjerner') { if (stjerneTall(post[f.navn])) deler.push(stjerneTall(post[f.navn]) + ' ★'); return; }
      deler.push(f.type === 'dato' ? visDato(post[f.navn]) : tilTekst(post[f.navn]));
    });
    var t = deler.join(' · ');
    return t.length > 120 ? t.slice(0, 117) + '…' : t || '(tomt)';
  }

  function tegnListe(l) {
    var t = listeTilstand(l);
    var bildefelt = l.felt.filter(function (f) { return f.type === 'bilde' || f.type === 'logo'; })[0];
    var datofelt = l.felt.filter(function (f) { return f.type === 'dato'; })[0];
    if (!t.poster) {
      t.poster = liste(l.side, l.liste, l.standard);
      // Show som har vaert, vises ikke paa siden, og skal ikke forvirre her heller.
      // De forsvinner fra innholdet neste gang lista lagres.
      if (datofelt) {
        var d = new Date(), idag = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        t.poster = t.poster.filter(function (p) { return !ISO.test(p[datofelt.navn]) || p[datofelt.navn] >= idag; });
      }
    }
    var boks = el('section', { class: 'del' });
    var m = melding('');
    var tittel = l.etikett || (aktiv + (l.side !== 'index' ? ' på ' + sidenavn(l.side) : ''));
    // Logoer vises i rutenett, alt annet som rader.
    var rutenett = bildefelt && bildefelt.type === 'logo';

    // Et nytt bilde fra foer en omlasting finnes ikke lenger: stien peker paa
    // en fil som aldri ble sendt. Slike poster kan ikke publiseres.
    function manglerBilde(post) {
      return l.felt.some(function (f) {
        var v = post[f.navn];
        if ((f.type !== 'bilde' && f.type !== 'logo') || !v || forhand[v]) return false;
        return !liste(l.side, l.liste, l.standard).some(function (p) { return p[f.navn] === v; });
      });
    }

    function datoblokk(v) {
      if (!ISO.test(v)) return el('div', { class: 'dato' }, [el('b', { tekst: '?' }), el('span', { tekst: 'uten dato' })]);
      var d = new Date(v + 'T12:00:00');
      return el('div', { class: 'dato' }, [el('b', { tekst: String(d.getDate()) }), el('span', { tekst: d.toLocaleDateString('nb-NO', { month: 'short', year: 'numeric' }) })]);
    }

    function startVerdier(post) {
      var v = {};
      l.felt.forEach(function (f) {
        var x = post[f.navn] || '';
        if (f.type === 'bilde' || f.type === 'logo') return;
        v[f.navn] = f.type === 'stjerner' ? String(stjerneTall(x) || '') : f.type === 'dato' ? (ISO.test(x) ? x : '') : f.type === 'lenke' ? x : tilTekst(x);
      });
      return v;
    }

    // Ett skjema om gangen per liste. Mens det er aapent, staar resten stille,
    // saa posisjonen det gjelder ikke flytter seg.
    function apne(i) {
      t.aapent = { indeks: i, verdier: startVerdier(i < 0 ? {} : t.poster[i]), bilder: {} };
      tegnPaa();
      var forste = boks.querySelector('li.skjema input,li.skjema textarea,li.skjema select'); if (forste) forste.focus();
    }
    function lagreUtkast() {
      t.endret = true;
      t.u.endre('poster', t.poster);
      if (t.bilder.length) t.u.endre('bilder', t.bilder);
    }
    function bytt() { lagreUtkast(); m.textContent = ''; tegnPaa(); }

    function tegnPaa() {
      if (t.aapent && t.aapent.indeks >= t.poster.length) { t.aapent = null; t.u.fjernFelt('skjema'); }
      var laast = !!t.aapent;
      var ul = el('ul', { class: 'liste' + (rutenett ? ' liste--rutenett' : '') });
      if (laast && t.aapent.indeks < 0) ul.appendChild(skjema());
      t.poster.forEach(function (post, i) {
        if (laast && t.aapent.indeks === i) { ul.appendChild(skjema()); return; }
        var navn = sammendrag(l, post, !!datofelt);
        var knapper = el('div', { class: 'knapper' }, [
          rutenett
            ? el('button', { type: 'button', class: 'ikonknapp', 'aria-label': 'Endre ' + navn, disabled: laast, onclick: function () { apne(i); } }, [ikon('endre', 18)])
            : el('button', { type: 'button', class: 'knapp knapp--stille', disabled: laast, onclick: function () { apne(i); } }, [ikon('endre', 18), 'Endre']),
          datofelt ? null : el('button', { type: 'button', class: 'ikonknapp', 'aria-label': 'Flytt opp', disabled: laast || i === 0, onclick: function () { t.poster.splice(i - 1, 0, t.poster.splice(i, 1)[0]); bytt(); } }, [ikon('opp', 18)]),
          datofelt ? null : el('button', { type: 'button', class: 'ikonknapp', 'aria-label': 'Flytt ned', disabled: laast || i === t.poster.length - 1, onclick: function () { t.poster.splice(i + 1, 0, t.poster.splice(i, 1)[0]); bytt(); } }, [ikon('ned', 18)]),
          el('button', { type: 'button', class: 'ikonknapp ikonknapp--fare', 'aria-label': 'Fjern ' + navn, disabled: laast, onclick: function () { if (confirm('Fjerne «' + navn + '»?')) { t.poster.splice(i, 1); bytt(); } } }, [ikon('fjern', 18)])
        ].filter(Boolean));
        var bildeVerdi = bildefelt && post[bildefelt.navn] && !manglerBilde(post) ? post[bildefelt.navn] : '';
        var rad;
        if (datofelt) rad = el('li', { class: 'rad rad--dato' }, [datoblokk(post[datofelt.navn]), el('div', { class: 'rad__tekst' }, [el('p', { tekst: navn })]), knapper]);
        else rad = el('li', { class: 'rad' + (bildefelt ? '' : ' rad--uten-bilde') }, [
          bildefelt ? (bildeVerdi ? el('img', { src: bildeSrc(bildeVerdi), alt: '' }) : el('span', { class: 'tom' })) : null,
          el('div', { class: 'rad__tekst' }, [el('p', { tekst: navn }), knapper])
        ].filter(Boolean));
        ul.appendChild(rad);
      });
      var leggTil = el('button', { type: 'button', class: 'stor stor--liten', disabled: laast, onclick: function () { apne(-1); } }, [ikon('pluss', 18), 'Legg til']);
      // data-panel-synk: henter lista fra en annen kilde (f.eks. Linktree) og lagrer den.
      var synk = l.synk ? el('button', { type: 'button', class: 'knapp', tekst: l.synkTekst, onclick: function () {
        if ((t.endret || t.aapent) && !confirm('Du har endringer i «' + tittel + '» som ikke er publisert. Henter du, blir de erstattet. Hente likevel?')) return;
        synk.disabled = true; synk.textContent = 'Henter …'; m.className = 'melding'; m.textContent = '';
        send(l.synk, { pin: pin }).then(function (res) {
          synk.disabled = false; synk.textContent = l.synkTekst;
          if (!res.ok) { m.className = 'melding melding--feil'; m.textContent = res.error || res.feil || 'Hentingen feilet.'; return; }
          if (res.poster) {
            t.poster = res.poster; innhold[l.side] = innhold[l.side] || {}; innhold[l.side][l.liste] = kopi(res.poster);
            t.endret = false; t.aapent = null; t.bilder = []; t.u.forkast(); tegnPaa();
          }
          m.className = 'melding melding--ok'; m.textContent = res.melding || 'Hentet.';
        });
      } }) : null;
      t.statusEl = el('p', { class: 'utkaststatus', role: 'status', tekst: statusTekst(t) });
      var lagre = el('div', { class: 'lagre' }, [t.statusEl, el('button', { type: 'button', class: 'stor', tekst: 'Publiser endringer', onclick: lagreListe })]);
      // replaceChildren skriver null som teksten «null», saa tomme deler filtreres bort.
      boks.replaceChildren.apply(boks, [
        el('div', { class: 'del__hode' }, [el('h2', { tekst: tittel }), el('div', { class: 'knapper' }, [synk, leggTil].filter(Boolean))]),
        datofelt ? el('p', { class: 'ingress', tekst: 'Det som har vært, forsvinner fra siden av seg selv.' }) : null,
        ul, t.endret ? lagre : null, m
      ].filter(Boolean));
    }

    function lagreListe(e) {
      var knapp = e.currentTarget;
      var brutt = t.poster.filter(manglerBilde)[0];
      if (brutt) {
        m.className = 'melding melding--feil';
        m.textContent = 'Bildet til «' + sammendrag(l, brutt, false) + '» må velges på nytt før du publiserer. Det ble ikke tatt vare på da siden ble lastet på nytt.';
        return;
      }
      if (datofelt) {
        t.poster.sort(function (a, b) {
          var x = ISO.test(a[datofelt.navn]) ? a[datofelt.navn] : '9999', y = ISO.test(b[datofelt.navn]) ? b[datofelt.navn] : '9999';
          return x < y ? -1 : x > y ? 1 : 0;
        });
        t.u.endre('poster', t.poster);
      }
      // Det som sendes. Et aapent skjema i samme liste er ikke med, og ryddes ikke.
      var sendt = t.u.innsendt(); delete sendt.felt.skjema;
      var json = JSON.stringify(t.poster), bilder = t.bilder.slice();
      var edits = {}; edits[l.liste] = t.poster;
      knapp.disabled = true; knapp.textContent = 'Publiserer …';
      publiser({ pin: pin, page: l.side, edits: edits, bilder: bilder }).then(function (res) {
        if (!res.ok) { knapp.disabled = false; knapp.textContent = 'Publiser endringer'; m.className = 'melding melding--feil'; m.textContent = lagrefeil(res); return; }
        innhold[l.side] = innhold[l.side] || {}; innhold[l.side][l.liste] = JSON.parse(json);
        // Bare det som ble sendt, ryddes. Endret kunden lista mens den ble sendt, blir utkastet staaende.
        t.u.bekreft(sendt);
        // Valgte kunden den publiserte versjonen i en konflikt, er det den som gjelder.
        var valgt = res.deres && res.deres[l.side];
        if (valgt && l.liste in valgt) {
          innhold[l.side][l.liste] = Array.isArray(valgt[l.liste]) ? kopi(valgt[l.liste]) : [];
          t.poster = kopi(innhold[l.side][l.liste]);
          t.u.endre('poster', t.poster);
          var s2 = t.u.innsendt(); delete s2.felt.skjema; t.u.bekreft(s2);
          json = JSON.stringify(t.poster);
        }
        t.bilder = t.bilder.slice(bilder.length);
        if (JSON.stringify(t.poster) === json) t.endret = false;
        if (!boks.isConnected) return tegn();
        tegnPaa();
        meldLevering(m, res);
      });
    }

    function skjema() {
      var a = t.aapent;
      var post = a.indeks < 0 ? {} : t.poster[a.indeks];
      function husk() { t.u.endre('skjema', { indeks: a.indeks, verdier: a.verdier }); }
      var feltEl = l.felt.map(function (f) {
        var v = post[f.navn] || '';
        if (f.type === 'bilde' || f.type === 'logo') {
          var valgt = a.bilder[f.navn];
          var vis = valgt ? valgt.bilde.data : v && !manglerBilde(post) ? bildeSrc(v) : '';
          var prove = el('div', { class: 'logoprove' }, [vis ? el('img', { src: vis, alt: '' }) : el('span', { class: 'meta', tekst: 'Ingen bilde' })]);
          var fm = melding(valgt ? BILDE_MINNE : '');
          var fil = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' + (f.type === 'logo' ? ',image/svg+xml' : ''), onchange: function () {
            if (!fil.files[0]) return;
            fm.textContent = f.type === 'logo' ? 'Gjør logoen klar …' : 'Gjør bildet klart …';
            lastOpp(fil.files[0], f.type, a.verdier.tittel || f.navn, function (r, feil) {
              if (!r) { fm.className = 'melding melding--feil'; fm.textContent = feil; return; }
              a.bilder[f.navn] = { value: r.sti, bilde: r.bilde };
              fm.className = 'melding'; fm.textContent = (f.type === 'logo' ? 'Kanten er kuttet og hvit bakgrunn fjernet. ' : 'Bildet er klart. ') + BILDE_MINNE;
              prove.replaceChildren(el('img', { src: r.bilde.data, alt: '' }));
            });
          } });
          return el('div', { class: 'felt' }, [el('span', { tekst: f.etikett }), f.type === 'logo' ? el('small', { tekst: 'Tom kant og hvit bakgrunn fjernes av seg selv, så alle logoene blir like store.' }) : null, prove, fil, fm]);
        }
        var input;
        if (f.type === 'stjerner') input = el('select', {}, ['', '5', '4', '3', '2', '1'].map(function (n) { return el('option', { value: n, tekst: n ? n + ' ★' : 'Ingen stjerner' }); }));
        else if (f.type === 'dato') input = el('input', { type: 'date' });
        else if (f.type === 'lenke') input = el('input', { type: 'url', placeholder: 'https://' });
        else if (f.type === 'lang') input = el('textarea', { rows: '5' });
        else input = el('input', { type: 'text' });
        input.value = a.verdier[f.navn] || '';
        input.addEventListener('input', function () { a.verdier[f.navn] = input.value; husk(); });
        return el('label', { class: 'felt' }, [el('span', { tekst: f.etikett }), f.type === 'dato' && v && !ISO.test(v) ? el('small', { tekst: 'Står som «' + v + '» i dag. Velg datoen på nytt.' }) : null, input]);
      });
      var fm2 = melding('');
      return el('li', { class: 'skjema', style: rutenett ? 'grid-column:1/-1' : null }, feltEl.concat([
        el('div', { class: 'handlinger' }, [
          el('button', { type: 'button', class: 'stor', tekst: 'Ferdig', onclick: function () {
            if (datofelt && !a.verdier[datofelt.navn]) { fm2.className = 'melding melding--feil'; fm2.textContent = 'Velg en dato.'; return; }
            var ny = kopi(post);
            l.felt.forEach(function (f) {
              var v = a.verdier[f.navn] || '';
              if (f.type === 'bilde' || f.type === 'logo') { var b = a.bilder[f.navn]; ny[f.navn] = b ? b.value : post[f.navn] || ''; if (b) t.bilder.push(b.bilde); }
              else if (f.type === 'stjerner') ny[f.navn] = stjerneHtml(v);
              else if (f.type === 'dato' || f.type === 'lenke') ny[f.navn] = v.trim();
              else ny[f.navn] = tilHtml(v, f.type === 'lang');
            });
            if (a.indeks < 0) t.poster.unshift(ny); else t.poster[a.indeks] = ny;
            t.aapent = null;
            lagreUtkast();
            t.u.fjernFelt('skjema');
            m.textContent = '';
            tegnPaa();
          } }),
          el('button', { type: 'button', class: 'knapp', tekst: 'Avbryt', onclick: function () { t.aapent = null; t.u.fjernFelt('skjema'); tegnPaa(); } })
        ]), fm2
      ]));
    }

    tegnPaa();
    return boks;
  }

  function tegnTekster(f) {
    var tt = tekstFor(f);
    var inn = f.tekster.map(function (t) {
      var n = t.side + ':' + t.nokkel;
      var v = (innhold[t.side] || {})[t.nokkel];
      var input = el('input', { type: 'text' });
      input.value = Object.prototype.hasOwnProperty.call(tt.verdier, n) ? tt.verdier[n] : tilTekst(v != null ? v : t.standard);
      input.addEventListener('input', function () { tt.verdier[n] = input.value; tt.u.endre(n, input.value); });
      return { t: t, input: input };
    });
    var m = melding('');
    var knapp = el('button', { type: 'button', class: 'stor stor--liten', tekst: 'Lagre', onclick: function () {
      var sider = {};
      inn.forEach(function (x) { sider[x.t.side] = sider[x.t.side] || {}; sider[x.t.side][x.t.nokkel] = tilHtml(x.input.value); });
      var sendt = tt.u.innsendt();
      knapp.disabled = true; m.className = 'melding'; m.textContent = 'Lagrer …';
      publiser({ pin: pin, sider: sider }).then(function (res) {
        knapp.disabled = false;
        if (!res.ok) { m.className = 'melding melding--feil'; m.textContent = lagrefeil(res); return; }
        Object.keys(sider).forEach(function (s) { innhold[s] = innhold[s] || {}; for (var k in sider[s]) innhold[s][k] = sider[s][k]; });
        tt.u.bekreft(sendt);
        for (var n in sendt.felt) if (tt.verdier[n] === sendt.felt[n]) delete tt.verdier[n];
        inn.forEach(function (x) {
          var d = res.deres && res.deres[x.t.side];
          if (d && x.t.nokkel in d) { innhold[x.t.side][x.t.nokkel] = d[x.t.nokkel]; x.input.value = tilTekst(d[x.t.nokkel]); }
        });
        meldLevering(m, res);
      });
    } });
    return el('section', { class: 'del' }, [
      el('div', { class: 'del__hode' }, [el('h2', { tekst: 'Tekst på siden' })]),
      el('div', { class: 'kort tekster', style: 'margin-top:16px' }, inn.map(function (x) { return el('label', { class: 'felt' }, [el('span', { tekst: x.t.etikett }), x.input]); }).concat([el('div', { style: 'margin-bottom:24px' }, [knapp, m])]))
    ]);
  }

  // ---------- Besøk (Vercel Web Analytics via /api/statistikk)

  function hentStatistikk() {
    stat = null;
    send('/api/statistikk', { pin: pin, dager: statDager }).then(function (res) {
      // Mangler API-filen (404) eller tokenet, vises ingen besøkstall.
      if (res.status === 404 || res.kode === 'ikke-koblet' || res.status === 405) { statKoblet = false; stat = null; tegn(); return; }
      statKoblet = true;
      stat = res.ok ? res : { feil: res.feil || res.error || 'Fikk ikke hentet besøkstallene.' };
      tegn();
    });
  }

  var KILDER = { '': 'Direkte eller ukjent', 'google.com': 'Google', 'bing.com': 'Bing', 'duckduckgo.com': 'DuckDuckGo', 'l.instagram.com': 'Instagram', 'instagram.com': 'Instagram', 'facebook.com': 'Facebook', 'm.facebook.com': 'Facebook', 'l.facebook.com': 'Facebook', 'lm.facebook.com': 'Facebook', 'linkedin.com': 'LinkedIn', 'lnkd.in': 'LinkedIn', 'com.google.android.googlequicksearchbox': 'Google-appen' };
  function kildenavn(k) { return KILDER[k] || String(k).replace(/^www\./, ''); }
  function sidenavnSti(sti) { return sti === '/' ? 'Forsiden' : sti; }
  function heltall(n) { return Number(n || 0).toLocaleString('nb-NO'); }

  function topp5(tittel, rader, navnFn) {
    var maks = rader.reduce(function (m, r) { return Math.max(m, r.visninger); }, 0) || 1;
    return el('div', { class: 'kort topp5' }, [el('h3', { tekst: tittel }), rader.length ? el('ol', {}, rader.slice(0, 5).map(function (r) {
      return el('li', {}, [el('span', { tekst: navnFn(r) }), el('em', { tekst: heltall(r.visninger) }), el('s', { 'aria-hidden': 'true' }, [el('i', { style: 'width:' + Math.round(r.visninger / maks * 100) + '%' })])]);
    })) : el('p', { class: 'fotnote', tekst: 'Ingen tall ennå.' })]);
  }

  function tegnStatistikk() {
    var boks = el('section', { class: 'del' });
    var periode = el('div', { class: 'periode', role: 'group', 'aria-label': 'Periode' }, [7, 30, 90].map(function (d) {
      return el('button', { type: 'button', 'aria-pressed': String(d === statDager), tekst: d + ' dager', onclick: function () { if (d === statDager) return; statDager = d; hentStatistikk(); tegn(); } });
    }));
    boks.appendChild(el('div', { class: 'del__hode' }, [el('h2', { tekst: 'Besøk på siden' }), periode]));
    if (stat === null) { boks.appendChild(melding('Henter besøkstallene …')); return boks; }
    if (stat.feil) { boks.appendChild(melding(stat.feil, 'feil')); return boks; }

    var mobil = 0, alle = 0;
    stat.enheter.forEach(function (e) { alle += e.visninger; if (e.enhet === 'mobile') mobil += e.visninger; });
    var endring = null;
    if (stat.forrige > 0) {
      var p = Math.round((stat.besokende - stat.forrige) / stat.forrige * 100);
      endring = (p > 0 ? '+' : p < 0 ? '−' : '±') + Math.abs(p) + ' % fra de ' + stat.dager + ' dagene før';
    }
    boks.appendChild(el('div', { class: 'kort besok' }, [
      el('div', {}, [el('b', { tekst: heltall(stat.besokende) }), el('span', { tekst: 'besøkende' }), endring ? el('em', { class: 'endring', tekst: endring }) : null].filter(Boolean)),
      el('div', {}, [el('b', { tekst: heltall(stat.visninger) }), el('span', { tekst: 'sider vist' })]),
      el('div', {}, [el('b', { tekst: alle ? Math.round(mobil / alle * 100) + ' %' : '–' }), el('span', { tekst: 'fra mobil' })])
    ]));

    // Besøkende per dag: én serie, så tittelen navngir den og ingen tegnforklaring trengs.
    var dager = stat.perDag;
    var maks = dager.reduce(function (m, d) { return Math.max(m, d.besokende); }, 0) || 1;
    var tips = el('div', { class: 'tips', hidden: true });
    var kortDato = function (iso, lang) { return new Date(iso + 'T12:00:00').toLocaleDateString('nb-NO', lang ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }); };
    var graf = el('div', { class: 'kort graf' }, [
      el('h3', { tekst: 'Besøkende per dag' }),
      el('div', { class: 'stolper', 'aria-hidden': 'true' }, dager.map(function (d) {
        var tekst = kortDato(d.dato, true) + ': ' + heltall(d.besokende) + ' besøkende';
        return el('div', { class: 'stolpe', onmouseenter: function (e) {
          var r = e.currentTarget.getBoundingClientRect(), g = graf.getBoundingClientRect();
          tips.textContent = tekst; tips.hidden = false;
          tips.style.left = Math.min(Math.max(r.left - g.left + r.width / 2, 70), g.width - 70) + 'px';
          tips.style.top = (r.bottom - g.top - r.height * (d.besokende / maks)) + 'px';
        }, onmouseleave: function () { tips.hidden = true; } }, [el('i', { style: 'height:' + (d.besokende / maks * 100) + '%' })]);
      })),
      dager.length ? el('div', { class: 'akse', 'aria-hidden': 'true' }, [el('span', { tekst: kortDato(dager[0].dato) }), el('span', { tekst: 'høyest ' + heltall(maks) }), el('span', { tekst: kortDato(dager[dager.length - 1].dato) })]) : null,
      el('table', { class: 'sr-only' }, [el('caption', { tekst: 'Besøkende per dag' }), el('tbody', {}, dager.map(function (d) { return el('tr', {}, [el('th', { tekst: kortDato(d.dato, true) }), el('td', { tekst: String(d.besokende) })]); }))]),
      tips
    ].filter(Boolean));
    boks.appendChild(graf);

    boks.appendChild(el('div', { class: 'topp5-par' }, [
      topp5('Mest besøkte sider', stat.sider, function (r) { return sidenavnSti(r.sti); }),
      topp5('Hvor de kom fra', stat.kilder, function (r) { return kildenavn(r.kilde); })
    ]));
    boks.appendChild(el('p', { class: 'fotnote', tekst: (stat.eksempel ? 'Eksempeltall: dette er den lokale testserveren. ' : '') + 'Tallene kommer fra Vercel, uten informasjonskapsler. En som kommer tilbake en annen dag, telles på nytt.' }));
    return boks;
  }

  start();
})();
