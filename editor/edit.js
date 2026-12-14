/* Admin inline-editor (deploy-on-save).
   ACTIVATION (no URL param needed):
     Desktop: type "admin" on keyboard (not inside a field)
     Mobile:  tap the footer "oppskalert." logo 5× within 3 s
   Once activated, toolbar appears on every page for the session.
   "Publiser" commits content/<page>.json to git → Vercel rebuilds (~45 s).
*/
(function () {
  'use strict';
  var pageKey = document.body.getAttribute('data-page-key');
  if (!pageKey) return;

  // Verifies a PIN against /api/verify-pin, behind the same rate limiter as
  // save (5 wrong guesses from one IP -> 15 min lockout).
  // The editor is never built for an unverified PIN, so guessing or forging
  // a sessionStorage value pops nothing but a "wrong PIN" message.
  function verifyPin(pin) {
    return fetch('/api/verify-pin', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pin })
    })
      // Leser som tekst først. Svarer serveren med noe annet enn JSON (404 fra en
      // feilrutet /api, en 502-side, vedlikehold), skal brukeren få en setning
      // som er til å forstå, ikke en rå SyntaxError.
      .then(function (r) {
        return r.text().then(function (t) {
          var j = {};
          try { j = JSON.parse(t); } catch (e) {}
          return {
            ok: r.ok && j.ok === true,
            status: r.status,
            error: j.error || ('Innlogging feilet. Serveren svarte ' + r.status + ' uten forklaring.')
          };
        });
      })
      .catch(function () {
        return { ok: false, status: 0, error: 'Fikk ikke kontakt med serveren. Sjekk nettforbindelsen og prøv igjen.' };
      });
  }

  // --- Activation via keyboard sequence "admin" ---
  var SEQ = 'admin', buf = '', bufTimer;
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
    buf += e.key.toLowerCase();
    clearTimeout(bufTimer);
    bufTimer = setTimeout(function () { buf = ''; }, 3000);
    if (buf.slice(-SEQ.length) === SEQ) { buf = ''; promptPin(); }
  });

  // --- Activation via 5× tap on the footer credit line ---
  // Lytteren ligger på omslaget, ikke på selve kredittlenken, og teller bare
  // trykk utenfor <a>. Ellers ville preventDefault gjort lenken til Oppskalert
  // uklikkbar, og den lenken er en del av leveransen.
  var tapEl = document.querySelector('.footer__credit');
  if (tapEl) {
    var taps = 0, tapTimer;
    tapEl.addEventListener('click', function (e) {
      if (e.target.closest('a')) return;
      taps++;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(function () { taps = 0; }, 3000);
      if (taps >= 5) { taps = 0; promptPin(); }
    });
  }

  // Alle innganger (tastaturkoden, fem trykk, ?edit og «Logg inn») sender til
  // det felles innloggingsskjemaet med retur hit (oppdrag 08). prompt() var
  // liten, uten etikett og uten passordtastatur paa mobil. /admin/logg-inn.html
  // virker med og uten cleanUrls og ogsaa der prosjektet har egen /admin.
  function promptPin() {
    if (sessionStorage.getItem('admin_pin')) return;
    var p = new URLSearchParams(location.search);
    p.delete('edit');
    var her = location.pathname + (p.toString() ? '?' + p : '') + location.hash;
    location.href = '/admin/logg-inn.html?til=' + encodeURIComponent(her);
  }

  // «Logg inn» i bunnteksten. Lenken lagret tidligere PIN-en usjekket og lastet
  // siden på nytt; var den feil, ble den forkastet i stillhet og siden så helt
  // vanlig ut. Nå går den gjennom promptPin, som viser svaret fra serveren.
  [].slice.call(document.querySelectorAll('[data-admin-login]')).forEach(function (el) {
    el.addEventListener('click', function (e) { e.preventDefault(); promptPin(); });
  });

  // Backward-compat: ?edit in URL still works
  if (new URLSearchParams(location.search).has('edit') && !sessionStorage.getItem('admin_pin')) {
    promptPin();
  }

  var storedPin = sessionStorage.getItem('admin_pin');
  if (!storedPin) return; // public visitor, zero extra requests, nothing loads

  // sessionStorage can be forged from devtools, so re-verify server-side
  // before building anything below. Nothing renders for an unverified PIN.
  verifyPin(storedPin).then(function (res) {
    if (res.ok) lastUtkast(function () { initEditor(storedPin); });
    else sessionStorage.removeItem('admin_pin'); // stale/rotated/forged -> back to public view, silently
  });

  // Utkastmodulen (editor/utkast.js) hentes foerst her, etter at PIN-en er
  // verifisert, saa en besoekende aldri laster den. Feiler hentingen, bygges
  // editoren likevel, bare uten utkast i fanen (se utkastStatus).
  // konflikt.js (oppdrag 07) hentes paa samme maate: dialogen ved 409 og
  // sjekken av at siden er bygget med riktig versjon.
  function lastUtkast(ferdig) {
    var filer = [];
    if (!window.oppskalertUtkast) filer.push('/admin/utkast.js');
    if (!window.oppskalertKonflikt) filer.push('/admin/konflikt.js');
    if (!window.oppskalertForhandsvis) filer.push('/admin/forhandsvis.js');
    if (!window.oppskalertVeiledning) filer.push('/admin/veiledning.js');
    if (!window.oppskalertHistorikk) filer.push('/admin/historikk.js');
    if (!window.oppskalertMedia) filer.push('/admin/media.js'); // oppdrag 11
    var igjen = filer.length;
    if (!igjen) return ferdig();
    filer.forEach(function (src) {
      var s = document.createElement('script'), kalt = false;
      s.src = src;
      s.onload = s.onerror = function () { if (!kalt) { kalt = true; if (--igjen === 0) ferdig(); } };
      document.head.appendChild(s);
    });
  }

  function initEditor(pin) {

  // Admin-stilarket lastes først her, slik at besøkende slipper å hente
  // det på hver sidevisning (denne siden linker det ikke i <head>).
  if (!document.querySelector('link[data-admin-css]')) {
    var admCss = document.createElement('link');
    admCss.rel = 'stylesheet';
    admCss.href = '/admin/edit.css';
    admCss.setAttribute('data-admin-css', '');
    admCss.onload = settPaaAksent;
    document.head.appendChild(admCss);
  }
  settPaaAksent();

  // Tekst paa aksentfargen (Publiser m.fl.) var alltid --adm-flate. Med moerk
  // aksent ble den moerk paa moerk: 34 kundesider hadde en nesten usynlig
  // Publiser-knapp (Vertical Decisions 2026-12-14). Velg den av --adm-flate og
  // --adm-tekst som gir best kontrast. En side som setter --adm-paa-aksent
  // selv, beholder sin.
  function settPaaAksent() {
    var rot = document.documentElement;
    var merke = rot.getAttribute('data-adm-paa-aksent');
    if (merke === 'side') return;
    if (merke === null && getComputedStyle(rot).getPropertyValue('--adm-paa-aksent').trim()) { rot.setAttribute('data-adm-paa-aksent', 'side'); return; }
    var aksent = farge('--adm-aksent', '#3d6be0'), flate = farge('--adm-flate', '#1c1b1a'), tekst = farge('--adm-tekst', '#f5f4f2');
    var valgt = kontrast(aksent, flate) >= kontrast(aksent, tekst) ? 'var(--adm-flate)' : 'var(--adm-tekst)';
    rot.style.setProperty('--adm-paa-aksent', valgt);
    rot.setAttribute('data-adm-paa-aksent', 'motor');
  }
  // Nettleseren regner ut fargen (hex, rgb, var(), navn) via et proeve-element.
  function farge(navn, reserve) {
    var el = document.createElement('i');
    el.style.cssText = 'display:none;color:' + reserve + ';color:var(' + navn + ',' + reserve + ')';
    document.body.appendChild(el);
    var m = getComputedStyle(el).color.match(/[\d.]+/g) || [0, 0, 0];
    el.remove();
    return [+m[0], +m[1], +m[2]];
  }
  function kontrast(a, b) {
    var l = function (c) {
      var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    var x = l(a), y = l(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  // Always read the PIN back from sessionStorage when talking to the API, never
  // from the `pin` snapshot above. The PIN is only ever verified server-side at
  // save time, so a wrong one is discovered after a session of editing. If the
  // request used the captured value, the only way to correct it would be a
  // reload, which throws away every unsaved edit. Reading it fresh lets us swap
  // in a corrected PIN in place (see the 401 branch in publish()).
  function currentPin() { return sessionStorage.getItem('admin_pin') || pin; }

  var editing = false;

  // Paste as PLAIN TEXT. Strips foreign formatting (colors, fonts, nested tags)
  // that would otherwise follow text copied from other sites and break the design.
  document.addEventListener('paste', function (e) {
    var t = e.target;
    if (!t || !t.isContentEditable) return;
    e.preventDefault();
    var text = ((e.clipboardData || window.clipboardData).getData('text/plain') || '');
    document.execCommand('insertText', false, text);
  });

  // Normalise browser bold/italic tags to the semantic ones the site styles use.
  // Et felt som ikke kan holde blokker (<p>, overskrift, span) faar linjeskift
  // i stedet for <div>/<p>: en <div> inne i <p> lukker avsnittet i nettleseren,
  // og teksten etter faller ut av feltets stil (annen farge, annen plass).
  function normalizeHtml(s, el) {
    s = s.replace(/<(\/?)b>/gi, '<$1strong>').replace(/<(\/?)i>/gi, '<$1em>');
    return el && !tarBlokker(el) ? flatBlokker(s) : s;
  }
  var BLOKKFELT = /^(DIV|SECTION|ARTICLE|ASIDE|BLOCKQUOTE|FIGURE|DETAILS|MAIN|HEADER|FOOTER|TD|TH|DD)$/;
  function tarBlokker(el) { return BLOKKFELT.test(el.tagName); }
  function flatBlokker(s) {
    return s
      .replace(/<(div|p)(\s[^>]*)?>\s*<br\s*\/?>\s*<\/\1>/gi, '<br>')
      .replace(/^\s*<(div|p)(\s[^>]*)?>/i, '')
      .replace(/<(div|p)(\s[^>]*)?>/gi, '<br>')
      .replace(/<\/(div|p)>/gi, '')
      .replace(/(&nbsp;|\s)+<br>/gi, '<br>')
      .replace(/(<br>)+$/i, '');
  }

  // Enter i et felt som ikke tar blokker gir <br>. Ellers legger nettleseren
  // inn en <div>, som normalizeHtml uansett ville gjort om ved lagring.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    var t = e.target;
    if (!t || !t.isContentEditable) return;
    var felt = t.closest('[data-edit], [data-list-field]');
    if (!felt || tarBlokker(felt)) return;
    e.preventDefault();
    document.execCommand('insertLineBreak');
  });

  // --- Floating format toolbar: bold / italic / clear (appears on text selection) ---
  (function () {
    var fbar = document.createElement('div');
    fbar.className = 'adm-fmt';
    fbar.style.display = 'none';
    fbar.innerHTML =
      '<button type="button" data-f="bold" title="Fet (Cmd/Ctrl+B)"><b>B</b></button>' +
      '<button type="button" data-f="italic" title="Kursiv (Cmd/Ctrl+I)"><i>I</i></button>' +
      '<button type="button" data-f="sm" title="Mindre tekst" style="font-size:12px">A−</button>' +
      '<button type="button" data-f="lg" title="Større tekst" style="font-size:17px">A+</button>' +
      '<button type="button" data-f="clear" title="Fjern formatering">⨯</button>';
    document.body.appendChild(fbar);

    // Wrap (or toggle off) the selection in a size class, using safe predefined steps
    function sizeAncestor(node, cls) {
      while (node && node !== document.body) {
        if (node.nodeType === 1 && node.classList && node.classList.contains(cls)) return node;
        node = node.parentNode;
      }
      return null;
    }
    function applySize(cls) {
      var sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return;
      var range = sel.getRangeAt(0);
      var existing = sizeAncestor(range.startContainer, cls);
      if (existing) { // toggle off
        var par = existing.parentNode;
        while (existing.firstChild) par.insertBefore(existing.firstChild, existing);
        par.removeChild(existing);
        return;
      }
      var span = document.createElement('span');
      span.className = cls;
      try { range.surroundContents(span); }
      catch (e) { span.appendChild(range.extractContents()); range.insertNode(span); }
      sel.removeAllRanges();
    }

    function editableAncestor(node) {
      while (node && node !== document.body) {
        if (node.nodeType === 1 && node.getAttribute && node.getAttribute('contenteditable') === 'true') return node;
        node = node.parentNode;
      }
      return null;
    }
    function hide() { fbar.style.display = 'none'; }
    function update() {
      if (!editing) return hide();
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return hide();
      var range = sel.getRangeAt(0);
      if (!editableAncestor(range.startContainer)) return hide();
      var r = range.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return hide();
      fbar.style.display = 'flex';
      var left = window.scrollX + r.left + r.width / 2 - fbar.offsetWidth / 2;
      left = Math.max(8, Math.min(left, window.scrollX + document.documentElement.clientWidth - fbar.offsetWidth - 8));
      fbar.style.top = (window.scrollY + r.top - fbar.offsetHeight - 8) + 'px';
      fbar.style.left = left + 'px';
    }
    document.addEventListener('selectionchange', update);
    window.addEventListener('scroll', hide, true);
    fbar.addEventListener('mousedown', function (e) { e.preventDefault(); }); // keep the selection
    fbar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      e.preventDefault();
      try { document.execCommand('styleWithCSS', false, false); } catch (x) {}
      var f = b.getAttribute('data-f');
      if (f === 'bold') document.execCommand('bold');
      else if (f === 'italic') document.execCommand('italic');
      else if (f === 'sm') applySize('txt-sm');
      else if (f === 'lg') applySize('txt-lg');
      else if (f === 'clear') document.execCommand('removeFormat');
      update();
    });
  })();

  // Fields are re-queried after an undo restore. Anything inside a
  // [data-content-src] block is a read-only MIRROR of another page's content
  // (e.g. the full CV shown on Om). Editing happens on its source page only.
  var textFields = [], imageFields = [], listContainers = [];
  function inMirror(el) { return !!(el.closest && el.closest('[data-content-src]')); }
  function refreshFields() {
    textFields     = [].slice.call(document.querySelectorAll('[data-edit]')).filter(function (el) { return !inMirror(el); });
    imageFields    = [].slice.call(document.querySelectorAll('[data-edit-image]')).filter(function (el) { return !inMirror(el); });
    // Lister med data-panel eies av kontrollpanelet (/admin/panel), der de har
    // datoer, lenker og logoformat som inline-redigering ikke kan ta vare paa.
    listContainers = [].slice.call(document.querySelectorAll('[data-editable-list]')).filter(function (el) { return !inMirror(el) && !el.hasAttribute('data-panel'); });
  }
  refreshFields();

  // data-edit-lenke="tel:telefon" (se build/bake.mjs): lenken faar href fra
  // feltet mens hun skriver, saa forhaandsvisningen ringer det nye nummeret.
  // Samme regler som bygget. Speilede felt redigeres ikke her, og da staar href.
  function lenkeFra(type, html) {
    var t = String(html).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
    if (type === 'tel') {
      var sifre = t.replace(/[^\d]/g, '');
      return sifre.length >= 3 ? 'tel:' + (t.charAt(0) === '+' ? '+' : '') + sifre : null;
    }
    return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(t) ? 'mailto:' + t : null;
  }
  function oppdaterLenker() {
    [].forEach.call(document.querySelectorAll('[data-edit-lenke]'), function (a) {
      var m = /^(tel|mailto):([\w.-]+)$/.exec(a.getAttribute('data-edit-lenke') || '');
      if (!m) return;
      var felt = null;
      textFields.forEach(function (el) { if (!felt && el.getAttribute('data-edit') === m[2]) felt = el; });
      if (!felt) return;
      // Uendret felt (ogsaa etter Angre): malens href, som i bygget.
      if (felt.__admLenkeStart === undefined) felt.__admLenkeStart = felt.innerHTML;
      if (a.__admHrefStart === undefined) a.__admHrefStart = a.getAttribute('href');
      // Bare naar den faktisk endres: samle() kalles fra en MutationObserver,
      // og en ny href ville utloest den igjen i en evig loekke.
      var href = felt.innerHTML === felt.__admLenkeStart ? a.__admHrefStart : lenkeFra(m[1], felt.innerHTML);
      if (href && a.getAttribute('href') !== href) a.setAttribute('href', href);
      else if (!href && a.hasAttribute('href')) a.removeAttribute('href');
    });
  }
  oppdaterLenker(); // husker feltene slik de var ved start
  document.addEventListener('input', oppdaterLenker);

  // --- Toolbar ---
  var bar = document.createElement('div');
  bar.className = 'adm';
  // Oppdrag 08: tre handlinger i baren (Angre, Forhaandsvis, Publiser) og
  // resten i Mer. Utenfor redigering er Rediger hovedhandlingen. Knappene
  // beholder data-act, saa lytteren under og testene treffer dem som foer.
  bar.innerHTML =
    '<span class="adm__tag">✎ Admin</span>' +
    '<button type="button" class="adm__btn" data-act="toggle">Rediger</button>' +
    '<button type="button" class="adm__btn" data-act="undo" hidden title="Angre siste endring (Cmd/Ctrl+Z)">↶ Angre</button>' +
    '<button type="button" class="adm__btn" data-act="forhandsvis" hidden>Forhåndsvis</button>' +
    '<button type="button" class="adm__btn adm__btn--primary" data-act="publish" hidden>Publiser endringer</button>' +
    '<button type="button" class="adm__btn adm__btn--mer" data-act="mer" aria-expanded="false" aria-controls="adm-mer" aria-haspopup="true">Mer</button>' +
    '<div class="adm__meny" id="adm-mer" hidden>' +
      '<button type="button" class="adm__valg" data-act="toggle" hidden>Avslutt redigering</button>' +
      '<button type="button" class="adm__valg" data-act="forkast" hidden>Forkast endringer</button>' +
      '<a class="adm__valg" data-act="panel" href="/admin/panel" hidden>Kontrollpanel</a>' +
      '<a class="adm__valg" data-act="oversikt" href="/admin/">Alt du kan redigere</a>' +
      '<button type="button" class="adm__valg" data-act="historikk">Historikk</button>' +
      '<button type="button" class="adm__valg" data-act="veiledning">Vis veiledningen</button>' +
      '<button type="button" class="adm__valg" data-act="logout">Logg ut</button>' +
    '</div>' +
    '<span class="adm__utkast" aria-live="polite"></span>' +
    '<span class="adm__status" aria-live="polite"></span>';
  document.body.appendChild(bar);

  // Swap footer "Logg inn" link to "Logg ut" behavior when admin is active
  var adminFooterLink = document.querySelector('.footer__admin-link');
  if (adminFooterLink) {
    adminFooterLink.textContent = 'Logg ut';
    adminFooterLink.onclick = function (e) {
      e.preventDefault();
      loggUt();
    };
  }

  // Kontrollpanel-knappen vises bare naar siden har et panel, med et tall naar
  // det ligger nye omtaler fra kundene og venter.
  (function () {
    var panelBtn = bar.querySelector('[data-act="panel"]');
    // Panelet ligger i samme fane, saa utkastet venter her til hun kommer
    // tilbake. Skrives straks, ikke etter 500 ms, foer siden forlates.
    panelBtn.addEventListener('click', function () { sync(); if (u) u.lagreNaa(); });
    fetch('/admin/panel.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (p) {
      if (!p) return;
      panelBtn.hidden = false;
      if (!p.omtaler || !p.omtaler.length) return;
      return fetch('/api/tilbakemelding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: currentPin(), handling: 'liste' }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j.ok || !j.omtaler.length) return;
          panelBtn.textContent = 'Kontrollpanel (' + j.omtaler.length + ' nye)';
          // Valget ligger i Mer, saa tallet vises ogsaa paa selve knappen.
          var mer = bar.querySelector('[data-act="mer"]');
          mer.insertAdjacentHTML('beforeend', ' <span class="adm__teller">' + j.omtaler.length + '</span>');
          mer.setAttribute('aria-label', 'Mer, ' + j.omtaler.length + ' nye omtaler');
        });
    }).catch(function () {});
  })();

  var status     = bar.querySelector('.adm__status');
  var publishBtn = bar.querySelector('[data-act="publish"]');
  var toggleBtn  = bar.querySelector('.adm__btn[data-act="toggle"]');
  var avsluttBtn = bar.querySelector('.adm__valg[data-act="toggle"]');
  var forhBtn    = bar.querySelector('[data-act="forhandsvis"]');
  var merBtn     = bar.querySelector('[data-act="mer"]');
  var meny       = bar.querySelector('.adm__meny');
  var undoBtn    = bar.querySelector('[data-act="undo"]');
  var forkastBtn = bar.querySelector('[data-act="forkast"]');
  var utkastEl   = bar.querySelector('.adm__utkast');

  // Single hidden file-input reused for all uploads
  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  // De fire formatene serveren godtar, pluss avif og heic, som prepImage gjoer
  // om til jpg foer opplasting. 'image/*' slapp inn svg, bmp og tiff, og en fil
  // nettleseren ikke kan lese ble foerst avvist ved publisering. Avif kom inn
  // 2026-09-28: Schei sine varebilder kommer som .avif, og uten dem i lista
  // saa hun ikke filene sine i velgeren i det hele tatt.
  fileInput.accept = '.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif';
  fileInput.style.display = 'none';
  document.body.appendChild(fileInput);
  var pendingEl = null, pendingAddGalleri = null, MAX_GALLERI = 6;
  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    if (pendingAddGalleri) {
      var gal = pendingAddGalleri; pendingAddGalleri = null;
      uploadImage(f, null, function (url, forhaandsvisning) {
        var fig = document.createElement('figure');
        fig.className = 'galleri__item';
        var img = document.createElement('img');
        img.setAttribute('src', forhaandsvisning);
        img.setAttribute('data-img-url', url);
        img.setAttribute('loading', 'lazy');
        var cap = document.createElement('figcaption');
        cap.className = 'galleri__credit';
        cap.setAttribute('data-placeholder', 'Foto');
        fig.appendChild(img);
        fig.appendChild(cap);
        var tile = gal.querySelector('.adm-gallery-add');
        gal.insertBefore(fig, tile || null);
        decorateGalleries(true); // hides the "+" once we hit MAX_GALLERI
      });
    } else if (pendingEl) {
      uploadImage(f, pendingEl);
    }
    fileInput.value = '';
  });

  function pickImage(el) { pendingEl = el; pendingAddGalleri = null; fileInput.click(); }
  function addGalleryImage(gal) { pendingAddGalleri = gal; pendingEl = null; fileInput.click(); }

  // Add a clickable "+ Bilde" tile to each gallery in edit mode (up to MAX_GALLERI).
  // The tile lives inside the editable content but is stripped on save (see cleanFieldHtml).
  function decorateGalleries(on) {
    [].slice.call(editRegion().querySelectorAll('.galleri')).forEach(function (gal) {
      var tile = gal.querySelector('.adm-gallery-add');
      if (on) {
        var count = gal.querySelectorAll('img').length;
        if (count < MAX_GALLERI && !tile) {
          tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'adm-gallery-add';
          tile.setAttribute('contenteditable', 'false');
          tile.textContent = '+ Bilde';
          tile.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); addGalleryImage(gal); });
          gal.appendChild(tile);
        } else if (count >= MAX_GALLERI && tile) {
          tile.remove();
        }
      } else if (tile) {
        tile.remove();
      }
    });
  }
  // innerHTML of a field, minus any admin-injected gallery "+ Bilde" tiles, and
  // with untouched photo-credit captions normalized (a caption that was clicked
  // into and left empty can pick up a stray <br> from the browser).
  function cleanFieldHtml(el) {
    if (!el.querySelector('.adm-gallery-add') && !el.querySelector('.galleri__credit') &&
        !el.querySelector('[data-img-url]')) return el.innerHTML;
    var c = el.cloneNode(true);
    c.querySelectorAll('.adm-gallery-add').forEach(function (n) { n.remove(); });
    c.querySelectorAll('.galleri__credit').forEach(function (n) { if (!n.textContent.trim()) n.innerHTML = ''; });
    // Et ventende bilde viser data-URL-en og baerer den endelige stien i
    // data-img-url. Her byttes den tilbake, saa innholdet som publiseres peker
    // paa fila og ikke paa en base64-streng. Gjelder begge formene applyImage
    // skriver: src paa en <img>, og background-image paa alt annet. Uten den
    // andre ville en div med bakgrunnsbilde inne i et rikt felt baaret hele
    // base64-strengen inn i content/<side>.json.
    c.querySelectorAll('[data-img-url]').forEach(function (n) {
      var sti = n.getAttribute('data-img-url');
      if (n.tagName === 'IMG') {
        n.setAttribute('src', sti);
      } else {
        // Bare url(...) byttes, saa oevrige deklarasjoner blir staaende, blant
        // dem background-position fra "Flytt utsnitt".
        var stil = n.getAttribute('style') || '';
        n.setAttribute('style', stil.replace(/url\(["']?[^"')]*["']?\)/, "url('" + sti + "')"));
      }
      n.removeAttribute('data-img-url');
    });
    return c.innerHTML;
  }
  // True if a field's cleaned HTML has no real content (only whitespace/<br>/&nbsp;).
  // Embedded media counts as content: an images-only field (e.g. the CV portfolio,
  // whose whole body is a gallery) has no text but must NEVER be treated as empty,
  // or publishing would silently wipe it.
  function fieldIsEmpty(html) {
    if (/<(?:img|iframe|video|source|embed)\b/i.test(html)) return false;
    return !html.replace(/<br\s*\/?>/gi, '').replace(/&nbsp;/gi, ' ').replace(/<[^>]+>/g, '').trim();
  }

  // -------------------------------------------------------
  //  UNDO: snapshot-based, covers text, images and list ops
  // -------------------------------------------------------
  var undoStack = [], MAX_UNDO = 50;
  var skipFocusSnap = false; // suppress the focus snapshot triggered by auto-focusing a new row
  function editRegion() { return document.querySelector('main') || document.body; }
  // Snapshot the editable area WITHOUT admin-only scaffolding, so restoring a
  // snapshot re-injects fresh controls instead of duplicating the old ones.
  function captureState() {
    var clone = editRegion().cloneNode(true);
    clone.querySelectorAll('.adm-list__ctrl, .adm-list__add, .adm-gallery-add').forEach(function (n) { n.remove(); });
    clone.querySelectorAll('[contenteditable]').forEach(function (n) { n.removeAttribute('contenteditable'); });
    ['adm-editable', 'adm-image', 'adm-image-hit', 'adm-posing', 'is-dragging'].forEach(function (cls) {
      clone.querySelectorAll('.' + cls).forEach(function (n) { n.classList.remove(cls); });
    });
    return clone.innerHTML;
  }
  function pushUndo() {
    var snap = captureState();
    if (undoStack.length && undoStack[undoStack.length - 1] === snap) return; // no change
    undoStack.push(snap);
    // Med ventende bilder ligger data-URL-ene i hvert snapshot. 50 av dem er
    // hundrevis av MB strenger, nok til aa drepe en fane paa mobil.
    var tak = ventendeBilder.length ? 12 : MAX_UNDO;
    while (undoStack.length > tak) undoStack.shift();
    refreshUndoBtn();
  }
  function refreshUndoBtn() { if (undoBtn) { undoBtn.hidden = !editing; undoBtn.disabled = undoStack.length === 0; } }
  function undo() {
    if (!undoStack.length) return;
    endPosMode();              // the element being positioned is about to be replaced
    editRegion().innerHTML = undoStack.pop();
    // Angret forbi en innhentet versjon: feltene den skulle fjerne, blir staaende.
    if (fjernVed && undoStack.length < fjernVed) { fjernVed = 0; if (u) u.fjernFelt(FJERN); }
    refreshFields();
    applyEditingState();
    refreshUndoBtn();
    // Replacing the innerHTML threw away every listener the site bound at
    // DOMContentLoaded (detail modal, "Vis mer"). Tell main.js to re-init now
    // that the restored DOM and the editing state are settled.
    document.dispatchEvent(new Event('adm:restored'));
    status.textContent = '↶ Angret';
  }

  // -------------------------------------------------------
  //  EDIT MODE ON / OFF
  // -------------------------------------------------------
  // Images can sit behind overlays or inside a link (e.g. the front-page
  // "doors"). Bind the click to the nearest <a> wrapper so the picker opens
  // and navigation is suppressed while editing.
  function decorateImageField(el, on) {
    el.classList.toggle('adm-image', on);
    var hit = el.closest('a') || el;
    if (on) {
      if (!hit.__admImg) {
        hit.__admImg = function (e) {
          e.preventDefault();
          // Tekst i samme lenke som bildet skal faa markoeren, ikke bildemenyen.
          var felt = e.target.closest('[data-edit]');
          if (felt && hit.contains(felt) && !felt.contains(el)) return;
          e.stopPropagation();
          if (posEl === el) return;          // being repositioned, taps belong to the drag
          openImgMenu(el, { del: false });
        };
        hit.addEventListener('click', hit.__admImg, true);
      }
      if (hit !== el) hit.classList.add('adm-image-hit');
    } else {
      if (hit.__admImg) { hit.removeEventListener('click', hit.__admImg, true); hit.__admImg = null; }
      hit.classList.remove('adm-image-hit');
    }
  }

  function applyEditingState() {
    var on = editing;
    if (!on) endPosMode();
    document.body.classList.toggle('adm-editing', on); // lets the site know (e.g. suppress detail-modal clicks)
    textFields.forEach(function (el) {
      el.contentEditable = on ? 'true' : 'false';
      el.classList.toggle('adm-editable', on);
    });
    imageFields.forEach(function (el) { decorateImageField(el, on); });
    listContainers.forEach(function (c) { activateList(c, on); });
    decorateGalleries(on);
    [].slice.call(document.querySelectorAll('[data-content-src], [data-editable-list][data-panel]')).forEach(function (m) {
      m.classList.toggle('adm-readonly', on);
    });
    // Rediger staar i baren utenfor redigering, Avslutt redigering i Mer under.
    toggleBtn.hidden = on;
    avsluttBtn.hidden = !on;
    forhBtn.hidden = !on;
    bar.classList.toggle('adm--redigerer', on);
    oppdaterKnapper();
    refreshUndoBtn();
    status.textContent = on ? 'Klikk i teksten eller på et bilde for å bytte …'
      : antallEndret ? 'Slik ser siden ut. Endringene er ikke publisert ennå.' : '';
  }

  // Avslutt redigering er en forhaandsvisning: utkast og angrehistorikk blir
  // staaende, saa Angre virker ogsaa etter at hun har sett paa resultatet.
  // Bare Forkast og en godkjent publisering starter historikken paa nytt.
  function setEditing(on) {
    editing = on;
    applyEditingState();
    if (on) visVeiledning(false);
  }

  // -------------------------------------------------------
  //  LIST EDITING
  // -------------------------------------------------------
  function itemCount(container) { return container.querySelectorAll('[data-list-item]').length; }

  // Per-item control bar: move up/down, hide/show, delete
  function makeControls(container, item) {
    var ctrl = document.createElement('div');
    ctrl.className = 'adm-list__ctrl';
    function btn(act, label, title) {
      return '<button type="button" data-a="' + act + '" title="' + title + '">' + label + '</button>';
    }
    // Ord, ikke oeye-ikon: et oeye leses som «forhaandsvis», og en klient skjulte
    // sin egen profil uten aa merke det (Lin Advokater, 1.11.2026).
    function hideLabel() { return item.classList.contains('is-hidden-item') ? 'Vis' : 'Skjul'; }
    ctrl.innerHTML = btn('up', '↑', 'Flytt opp') + btn('down', '↓', 'Flytt ned') +
                     btn('hide', hideLabel(), 'Skjul / vis') + btn('del', '×', 'Fjern');
    ctrl.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var a = b.getAttribute('data-a');
      if (a === 'del' && itemCount(container) > 1 &&
          !window.confirm('Fjerne dette fra siden? Du kan angre før du publiserer.')) return;
      pushUndo();
      if (a === 'up') {
        var p = item.previousElementSibling;
        if (p && p.hasAttribute('data-list-item')) container.insertBefore(item, p);
      } else if (a === 'down') {
        var n = item.nextElementSibling;
        if (n && n.hasAttribute('data-list-item')) container.insertBefore(n, item);
      } else if (a === 'hide') {
        item.classList.toggle('is-hidden-item');
        b.textContent = hideLabel();
        status.textContent = item.classList.contains('is-hidden-item')
          ? 'Skjult: vises ikke for besøkende. Trykk Vis for å hente det tilbake.'
          : 'Vises igjen for besøkende.';
      } else if (a === 'del') {
        if (itemCount(container) > 1) item.remove();
        else status.textContent = 'Kan ikke fjerne det siste elementet';
      }
    });
    return ctrl;
  }

  function activateItem(container, item, on) {
    [].slice.call(item.querySelectorAll('[data-list-field]')).forEach(function (el) {
      el.contentEditable = on ? 'true' : 'false';
      el.classList.toggle('adm-editable', on);
    });
    [].slice.call(item.querySelectorAll('[data-list-image-field]')).forEach(function (el) {
      el.classList.toggle('adm-image', on);
      el.onclick = on ? function (e) {
        e.preventDefault();
        if (posEl === el) return;            // being repositioned, taps belong to the drag
        openImgMenu(el, { del: false });
      } : null;
    });
    var existing = item.querySelector('.adm-list__ctrl');
    if (on && !existing) {
      if (getComputedStyle(item).position === 'static') item.style.position = 'relative';
      item.appendChild(makeControls(container, item));
    } else if (!on && existing) {
      existing.remove();
    }
  }

  function activateList(container, on) {
    [].slice.call(container.querySelectorAll('[data-list-item]')).forEach(function (item) {
      activateItem(container, item, on);
    });

    var key = container.getAttribute('data-editable-list');
    var addBtn = container.parentNode && container.parentNode.querySelector('.adm-list__add[data-for="' + key + '"]');
    if (on && !addBtn) {
      addBtn = document.createElement('button');
      addBtn.className = 'adm-list__add adm__btn';
      addBtn.textContent = '+ Legg til';
      addBtn.setAttribute('data-for', key);
      addBtn.onclick = function (e) { e.preventDefault(); addListItem(container); };
      container.insertAdjacentElement('afterend', addBtn);
    } else if (!on && addBtn) {
      addBtn.remove();
    }
  }

  function addListItem(container) {
    var existing = [].slice.call(container.querySelectorAll('[data-list-item]'));
    if (!existing.length) return;
    pushUndo();
    // Clone structure from the last item and clear its content
    var clone = existing[existing.length - 1].cloneNode(true);
    clone.classList.remove('is-hidden-item');
    [].slice.call(clone.querySelectorAll('[data-list-field]')).forEach(function (el) {
      el.innerHTML = '';
    });
    [].slice.call(clone.querySelectorAll('[data-list-image-field]')).forEach(function (el) {
      if (el.tagName === 'IMG') { el.setAttribute('src', ''); el.setAttribute('alt', ''); }
      else el.style.backgroundImage = '';
      el.removeAttribute('data-img-url');
    });
    var oldCtrl = clone.querySelector('.adm-list__ctrl'); if (oldCtrl) oldCtrl.remove();
    container.appendChild(clone);
    activateItem(container, clone, true);
    clone.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    var firstField = clone.querySelector('[data-list-field]');
    if (firstField) { skipFocusSnap = true; firstField.focus(); }
  }

  function collectList(container) {
    return [].slice.call(container.querySelectorAll('[data-list-item]')).map(function (item) {
      var obj = {};
      [].slice.call(item.querySelectorAll('[data-list-field]')).forEach(function (el) {
        var html = normalizeHtml(cleanFieldHtml(el).trim(), el);
        obj[el.getAttribute('data-list-field')] = fieldIsEmpty(html) ? '' : html;
      });
      [].slice.call(item.querySelectorAll('[data-list-image-field]')).forEach(function (el) {
        var url = currentImageUrl(el), k = el.getAttribute('data-list-image-field'), pos = savedPos(el);
        if (url) obj[k] = url;
        if (pos) obj[k + '@pos'] = pos;
        var modalPos = el.getAttribute('data-pos-modal');   // set by repositioning inside a "Les mer"
        if (modalPos) obj[k + '@pos-modal'] = modalPos;
        // Bildets beskrivelse foelger bildet, ikke plassen i lista. bake.mjs leser
        // den fra «tittel», som panelet ogsaa redigerer. Har lista et synlig
        // tittelfelt, er det beskrivelsen, og da roeres det ikke.
        if (el.tagName === 'IMG' && url && !('tittel' in obj) &&
            !item.querySelector('[data-list-field="tittel"]')) obj.tittel = el.getAttribute('alt') || '';
      });
      if (item.classList.contains('is-hidden-item')) obj._skjult = '1';
      return obj;
    });
  }

  // -------------------------------------------------------
  //  IMAGE HELPERS
  // -------------------------------------------------------
  // Shrink large images in the browser BEFORE upload, so uploads stay web-sized
  // (max 1800px long side, JPEG q82). Small images pass through untouched. EXIF
  // orientation is baked in via createImageBitmap so photos never come out rotated.
  // Bonus: the upload payload drops from tens of MB to a few hundred KB.
  // avif og heic tar serveren ikke imot, saa de gjoeres alltid om til jpg, ogsaa
  // naar de er smaa. Kan ikke nettleseren lese fila (heic utenfor Safari), gaar
  // den videre som den er og avvises av endelsessjekken med en melding hun forstaar.
  // png forblir png bare naar bildet faktisk har gjennomsiktige piksler. Kvaliteten
  // 0.82 virker ikke paa png, saa et skjermbilde eller et bokomslag lagret som png
  // var fortsatt flere MB etter krympingen og sprengte koeen alene.
  var TIL_JPG = /^image\/(avif|heic|heif)$|\.(avif|heic|heif)$/i;
  function harAlfa(px) {
    for (var i = 3; i < px.length; i += 4) if (px[i] < 255) return true;
    return false;
  }
  function prepImage(file, cb) {
    var pass = function () { var r = new FileReader(); r.onload = function () { cb(r.result, file.name, file.type); }; r.readAsDataURL(file); };
    var tilJpg = TIL_JPG.test(file.type) || TIL_JPG.test(file.name);
    if (!tilJpg && !/^image\/(jpeg|png|webp)$/.test(file.type)) return pass(); // leave gif/svg/etc. alone
    var done = false;
    function finish(src, sw, sh) {
      if (done) return; done = true;
      if (!tilJpg && Math.max(sw, sh) <= 1800 && file.size < 800 * 1024) { if (src.close) src.close(); return pass(); } // already small
      var scale = Math.min(1, 1800 / Math.max(sw, sh));
      var w = Math.round(sw * scale), h = Math.round(sh * scale);
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      var isPng = file.type === 'image/png';
      // jpg kan ikke vaere gjennomsiktig, og gjennomsiktige piksler blir svarte
      // uten en hvit bunn under (webp og avif kan ha alfa). En png uten alfa
      // trenger ingen bunn, den dekker hele lerretet selv.
      if (!isPng) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(src, 0, 0, w, h);
      if (src.close) src.close();
      var type = isPng && harAlfa(ctx.getImageData(0, 0, w, h).data) ? 'image/png' : 'image/jpeg';
      var data = c.toDataURL(type, 0.82);
      var navn = file.name;
      if (type === 'image/jpeg' && !/\.jpe?g$/i.test(navn)) navn = navn.replace(/\.[^.]+$/, '') + '.jpg';
      cb(data, navn, type);
    }
    function viaImage() {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); finish(img, img.naturalWidth, img.naturalHeight); };
      img.onerror = function () { URL.revokeObjectURL(url); pass(); };
      img.src = url;
    }
    if (window.createImageBitmap) {
      createImageBitmap(file, { imageOrientation: 'from-image' })
        .then(function (bm) { finish(bm, bm.width, bm.height); })
        .catch(viaImage);
    } else { viaImage(); }
  }

  // Bilder lastes IKKE opp med det samme lenger. De legges til side og reiser
  // med publiseringen, slik at tekst og bilder blir ett commit og ett
  // Vercel-bygg. Koeen ryddes ikke av undo(): den bytter innerHTML og roerer
  // aldri denne lista. Filtreringen i publish() er det som holder et angret
  // bilde ute av repoet.
  var ventendeBilder = [];

  // Serveren tar 3,0 MB dekodet, men teller ogsaa med teksten paa siden.
  // Klienten kjenner ikke tekststoerrelsen paa opplastingstidspunktet, saa den
  // holder igjen 100 kB. Aa nekte et bilde litt for tidlig er riktig vei aa
  // feile: alternativet er en 413 klienten ikke kan gjore noe med.
  var MAKS_KOE = 3.0 * 1024 * 1024 - 100 * 1024;
  function koeStorrelse() {
    var sum = 0;
    for (var i = 0; i < ventendeBilder.length; i++) {
      sum += Math.floor(String(ventendeBilder[i].data).length * 3 / 4);
    }
    return sum;
  }
  // Et bilde som alene er over grensen, kommer aldri inn, uansett hvor mye
  // som publiseres foerst. Da skal meldingen si at bildet er for stort.
  function koeFeil(bilde, koe) {
    if (bilde > MAKS_KOE) return '✗ Bildet er for stort. Prøv et mindre bilde eller lagre det som JPG.';
    if (koe + bilde > MAKS_KOE) return '✗ For mange bilder på én gang. Trykk Publiser først, så legger du til resten etterpå.';
    return '';
  }

  // onFeil (oppdrag 11): mediebiblioteket viser avvisningen i dialogen.
  function uploadImage(file, el, onUrl, onFeil) {
    status.textContent = 'Behandler bilde …';
    prepImage(file, function (data, navn) {
      var trygtNavn = navn.replace(/[^a-zA-Z0-9._-]/g, '_');
      // Samme endelsessjekk som serveren gjoer. Uten den blir en heic eller en
      // svg liggende i koeen og gi 400 ved hver eneste Publiser, og den eneste
      // veien ut er aa laste siden paa nytt og miste alle tekstendringene.
      var filnavn = Date.now() + '-' + trygtNavn.replace(/\.{2,}/g, '.');
      if (!/\.(jpe?g|png|webp|gif)$/i.test(filnavn)) {
        status.textContent = '✗ Formatet støttes ikke. Bruk jpg, png, webp eller gif.';
        if (onFeil) onFeil(status.textContent);
        return;
      }
      var feil = koeFeil(Math.floor(String(data).length * 3 / 4), koeStorrelse());
      if (feil) { status.textContent = feil; if (onFeil) onFeil(feil); return; }
      var url = '/assets/uploads/' + filnavn;

      ventendeBilder.push({ sti: 'static/assets/uploads/' + filnavn, data: data });

      pushUndo();
      // Vis data-URL-en med en gang saa klienten ser bildet, men skriv den
      // ENDELIGE stien i data-img-url. Det er den som havner i innholdet ved
      // publisering, og den peker paa fila commit-et legger igjen.
      if (onUrl) { onUrl(url, data); }
      else { applyImage(el, data); el.setAttribute('data-img-url', url); }
      // Bildefila ligger bare i minnet, aldri i utkastet (KONTRAKT.md).
      if (koeStorrelse() > MAKS_KOE * 0.8) {
        status.textContent = '✓ Bilde klart. Køen er nesten full, trykk Publiser snart. Bildet må velges på nytt hvis du laster siden på nytt.';
      } else {
        status.textContent = '✓ Bilde klart. Bildet må velges på nytt hvis du laster siden på nytt.';
      }
    });
  }

  function applyImage(el, url) {
    // Et nytt bilde i en liste har ingen kjent beskrivelse. Den gamle alt-teksten
    // beskrev bildet som ble erstattet, saa den toemmes (skjermlesere hopper over).
    if (el.tagName === 'IMG' && el.hasAttribute('data-list-image-field')) el.setAttribute('alt', '');
    if (el.tagName === 'IMG') el.setAttribute('src', url);
    else el.style.backgroundImage = "url('" + url + "')";
  }

  function currentImageUrl(el) {
    if (el.getAttribute('data-img-url')) return el.getAttribute('data-img-url');
    if (el.tagName === 'IMG') return el.getAttribute('src');
    var m = (el.getAttribute('style') || '').match(/url\(["']?([^"')]+)["']?\)/);
    return m ? m[1] : null;
  }

  // -------------------------------------------------------
  //  FOCAL POINT: drag a cropped image to pick what shows
  // -------------------------------------------------------
  // Cropped images are object-fit / background-size: cover, so the browser keeps
  // the CENTRE by default and happily cuts off heads. Dragging writes an explicit
  // object-position (or background-position) pair of percentages instead.
  // Persistence: a keyed image saves as "<key>@pos" (see build.mjs); an image inside
  // rich content (a gallery in a "Les mer") already saves its inline style with the
  // surrounding HTML, so nothing extra is needed there.
  var posEl = null, posBar = null, posDrag = null, posStart = '';

  // Et trykk i en lenke under redigering. Et listeelement kan ligge i en lenke
  // eller ha en lenke rundt innholdet (kort som lenker til en underside), og et
  // tekstfelt kan sitte i en knapp. Da skal trykket aldri navigere, ellers
  // forsvinner det som ikke er publisert. Tekst faar markoeren, resten av kortet
  // aapner bildemenyen, ogsaa naar et overlegg (a::after) ligger over bildet.
  // Kom fra Cécile Moroni 27.11.2026. Gir null for en vanlig lenke, ellers
  // { bilde }: bildefeltet menyen skal aapnes for, eller null for bare aa bli.
  function lenkeTrykk(t, lister) {
    var lenke = t.closest('a');
    if (!lenke) return null;
    var item = t.closest('[data-list-item]') || lenke.querySelector('[data-list-item]');
    if (!item && !lenke.querySelector('[data-edit], [data-list-field], [data-list-image-field], [data-edit-image]')) return null;
    var bilde = null;
    if (item && lister.indexOf(item.closest('[data-editable-list]')) !== -1 && !t.closest('[data-list-field], .adm-list__ctrl')) {
      bilde = t.closest('[data-list-image-field]') ||
        (item.closest('a') === lenke ? item : lenke).querySelector('[data-list-image-field]');
    }
    return { bilde: bilde };
  }

  // Et bilde i en samling (kortene for arrangementer, blogginnlegg, varer) eies
  // av innlegget, ikke av denne siden, og Publiser roerer det ikke. Utsnittet
  // lagres derfor rett i innlegget naar posisjoneringen avsluttes, med
  // handlingen "utsnitt" (api/_samling.mjs). Bygget merker kortet med
  // data-samling-post="navn/slug".
  function samlingsBilde(el) {
    if (!el || el.tagName !== 'IMG' || !el.closest) return null;
    var felt = el.getAttribute('data-list-image-field') || el.getAttribute('data-innlegg-image');
    var kort = el.closest('[data-samling-post]');
    if (!felt || !kort) return null;
    var d = kort.getAttribute('data-samling-post').split('/');
    return d.length === 2 ? { navn: d[0], slug: d[1], felt: felt } : null;
  }
  function posTekst(el, tekst) {
    return tekst + (samlingsBilde(el) ? ' – lagres når du trykker Ferdig' : ' – husk å Publisere');
  }
  function lagreSamlingsUtsnitt(info, pos) {
    status.textContent = 'Lagrer utsnittet …';
    fetch('/api/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: currentPin(), samling: { navn: info.navn, handling: 'utsnitt', slug: info.slug, felt: info.felt, pos: pos } })
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t) || {}; } catch (e) {}
        return { ok: r.ok && j.ok === true, status: r.status, j: j };
      });
    }, function () {
      return { ok: false, status: 0, j: { error: 'Fikk ikke kontakt. Sjekk nettet og prøv igjen.' } };
    }).then(function (res) {
      if (res.ok) {
        var sek = Math.round((res.j.rebuildMs || 50000) / 1000);
        status.textContent = '✓ Utsnittet er lagret. ' + (sek > 1 ? 'Nettsiden er oppdatert om ca. ' + sek + ' sekunder.' : 'Nettsiden er oppdatert.');
      } else if (res.status === 401) {
        status.textContent = '✗ Utsnittet ble ikke lagret: feil PIN. Logg ut og inn igjen.';
      } else {
        status.textContent = '✗ Utsnittet ble ikke lagret: ' + (res.j.error || 'serveren svarte ' + res.status);
      }
    });
  }

  // Pixels of image hidden outside the box, per axis, also the drag distance that
  // moves the crop from one edge to the other, so dragging tracks the finger 1:1.
  function cropOverflow(el) {
    var W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return null;
    if (el.tagName === 'IMG') {
      if (getComputedStyle(el).objectFit !== 'cover') return null;
      var nw = el.naturalWidth, nh = el.naturalHeight;
      // Not decoded yet (a lazy image only just scrolled into view): fall back to
      // the same half-box guess as a background. Drag start recomputes this, and
      // by then the photo is on screen and loaded.
      if (!nw || !nh) return { x: W * 0.5, y: H * 0.5 };
      var s = Math.max(W / nw, H / nh);
      return { x: Math.max(0, nw * s - W), y: Math.max(0, nh * s - H) };
    }
    if (!/cover/.test(getComputedStyle(el).backgroundSize)) return null;
    // A background image's natural size isn't readable synchronously, so assume a
    // half-box overflow, which gives a sane drag speed on the front-page "doors".
    return { x: W * 0.5, y: H * 0.5 };
  }
  function canReposition(el) {
    var o = cropOverflow(el);
    return !!o && (o.x > 2 || o.y > 2);
  }

  function readPos(el) {
    var v = el.tagName === 'IMG'
      ? (el.style.objectPosition || getComputedStyle(el).objectPosition)
      : (el.style.backgroundPosition || getComputedStyle(el).backgroundPosition);
    var m = String(v || '').match(/(-?[\d.]+)%\s+(-?[\d.]+)%/);
    return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: 50, y: 50 };
  }
  function writePos(el, x, y) {
    x = Math.max(0, Math.min(100, x));
    y = Math.max(0, Math.min(100, y));
    var v = (Math.round(x * 10) / 10) + '% ' + (Math.round(y * 10) / 10) + '%';
    if (el.tagName === 'IMG') el.style.objectPosition = v; else el.style.backgroundPosition = v;
    // The image inside a "Les mer" modal is built by main.js and thrown away on
    // close, so its own style can't be saved. Mirror the value onto the card image
    // it came from, where collectList picks it up as "<felt>@pos-modal".
    if (el.__srcCard) el.__srcCard.setAttribute('data-pos-modal', v);
  }
  // Only ever set by a drag. An untouched image saves nothing, so the stylesheet
  // keeps deciding (e.g. the top-anchored clown portraits).
  function savedPos(el) {
    return ((el.tagName === 'IMG' ? el.style.objectPosition : el.style.backgroundPosition) || '').trim();
  }

  function startPosMode(el) {
    if (posEl === el) return;
    endPosMode();
    pushUndo();                    // one snapshot covers the whole reposition
    posEl = el;
    posStart = savedPos(el);
    el.classList.add('adm-posing');
    el.addEventListener('pointerdown', onPosDown);
    showPosBar(el);
    status.textContent = 'Dra bildet dit du vil ha det – piltaster finjusterer';
  }
  function endPosMode() {
    if (!posEl) return;
    // Hver vei ut av posisjoneringen (Ferdig, Esc, et klikk et annet sted,
    // Avslutt) lagrer et endret samlingsbilde, saa det aldri blir staaende et
    // utsnitt paa skjermen som ikke finnes i innlegget.
    var info = samlingsBilde(posEl), pos = savedPos(posEl);
    if (info && pos && pos !== posStart) lagreSamlingsUtsnitt(info, pos);
    posEl.classList.remove('adm-posing', 'is-dragging');
    posEl.removeEventListener('pointerdown', onPosDown);
    posEl = null; posDrag = null;
    if (posBar) posBar.style.display = 'none';
  }

  function onPosDown(e) {
    if (!posEl) return;
    var o = cropOverflow(posEl); if (!o) return;
    e.preventDefault(); e.stopPropagation();
    var p = readPos(posEl);
    posDrag = { x: e.clientX, y: e.clientY, px: p.x, py: p.y, o: o };
    try { posEl.setPointerCapture(e.pointerId); } catch (x) {}
    posEl.classList.add('is-dragging');
    posEl.addEventListener('pointermove', onPosMove);
    posEl.addEventListener('pointerup', onPosUp);
    posEl.addEventListener('pointercancel', onPosUp);
  }
  function onPosMove(e) {
    if (!posDrag) return;
    e.preventDefault();
    // The photo follows the finger: drag DOWN to bring what's above into view,
    // which means a SMALLER y percentage. Same logic horizontally.
    var dx = posDrag.o.x > 2 ? ((e.clientX - posDrag.x) / posDrag.o.x) * 100 : 0;
    var dy = posDrag.o.y > 2 ? ((e.clientY - posDrag.y) / posDrag.o.y) * 100 : 0;
    writePos(posEl, posDrag.px - dx, posDrag.py - dy);
  }
  function onPosUp(e) {
    if (!posEl) return;
    posDrag = null;
    posEl.classList.remove('is-dragging');
    posEl.removeEventListener('pointermove', onPosMove);
    posEl.removeEventListener('pointerup', onPosUp);
    posEl.removeEventListener('pointercancel', onPosUp);
    try { posEl.releasePointerCapture(e.pointerId); } catch (x) {}
    status.textContent = posTekst(posEl, '✓ Utsnitt endret');
  }

  function showPosBar(el) {
    if (!posBar) {
      posBar = document.createElement('div');
      posBar.className = 'adm-imgmenu adm-posbar';
      posBar.innerHTML =
        '<span class="adm-posbar__hint">✥ Dra bildet</span>' +
        '<button type="button" data-pa="center">Midtstill</button>' +
        '<button type="button" data-pa="done">✓ Ferdig</button>';
      document.body.appendChild(posBar);
      posBar.addEventListener('mousedown', function (e) { e.preventDefault(); });
      posBar.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b || !posEl) return;
        e.preventDefault(); e.stopPropagation();
        if (b.getAttribute('data-pa') === 'center') {
          writePos(posEl, 50, 50);
          status.textContent = posTekst(posEl, '✓ Midtstilt');
        } else {
          if (!samlingsBilde(posEl)) status.textContent = '✓ Utsnitt satt – husk å Publisere';
          endPosMode();
        }
      });
    }
    posBar.style.display = 'flex';
    placeFloating(posBar, el);
  }

  // Arrow keys nudge the same way a drag would; Esc leaves positioning mode.
  document.addEventListener('keydown', function (e) {
    if (!posEl) return;
    if (e.key === 'Escape') { endPosMode(); return; }
    var step = e.shiftKey ? 5 : 1, p = readPos(posEl);
    if (e.key === 'ArrowDown')       writePos(posEl, p.x, p.y - step);
    else if (e.key === 'ArrowUp')    writePos(posEl, p.x, p.y + step);
    else if (e.key === 'ArrowLeft')  writePos(posEl, p.x + step, p.y);
    else if (e.key === 'ArrowRight') writePos(posEl, p.x - step, p.y);
    else return;
    e.preventDefault();
    status.textContent = posTekst(posEl, '✓ Utsnitt endret');
  });

  // -------------------------------------------------------
  //  TOOLBAR EVENTS
  // -------------------------------------------------------
  bar.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]');
    var act = b && b.getAttribute('data-act');
    if (act === 'mer') { visMeny(meny.hidden); return; }
    if (b && b.classList.contains('adm__valg')) visMeny(false);
    if (act === 'forhandsvis') forhandsvis();
    if (act === 'veiledning') visVeiledning(true);
    if (act === 'historikk') visHistorikk();
    if (act === 'toggle')  setEditing(!editing);
    if (act === 'undo')    undo();
    if (act === 'logout')  loggUt();
    if (act === 'forkast') forkast();
    if (act === 'publish') publish();
  });

  // Forhaandsvisning (oppdrag 09). Avslutt redigering fjerner allerede alle
  // markeringer, saa den brukes et oeyeblikk: siden kopieres uten dem, og
  // redigeringen slaas paa igjen. Utkast, bilder i minnet og Angre staar.
  function forhandsvis() {
    if (!window.oppskalertForhandsvis) { status.textContent = 'Forhåndsvisningen kunne ikke lastes. Last siden på nytt og prøv igjen.'; return; }
    var varPaa = editing, gammelStatus = status.textContent;
    if (varPaa) { sync(); setEditing(false); }
    var kopi = document.documentElement.cloneNode(true);
    if (varPaa) setEditing(true);
    status.textContent = gammelStatus;
    [].forEach.call(kopi.querySelectorAll('.adm, .adm-modal, .adm-imgmenu, .adm-list__ctrl, .adm-list__add, .adm-gallery-add, .adm-fmt, .okf, .adm-forh, .adm-veil, .adm-ny, .adm-rediger, link[data-admin-css], script[src*="/admin/"]'), function (x) { x.remove(); });
    [].forEach.call(kopi.querySelectorAll('[contenteditable]'), function (x) { x.removeAttribute('contenteditable'); });
    [].forEach.call(kopi.querySelectorAll('[class*="adm-"]'), function (x) {
      [].slice.call(x.classList).forEach(function (c) { if (c.indexOf('adm-') === 0) x.classList.remove(c); });
    });
    var h = document.documentElement.scrollHeight - window.innerHeight;
    window.oppskalertForhandsvis.vis('<!DOCTYPE html>' + kopi.outerHTML, { rull: h > 0 ? window.scrollY / h : 0, fokus: forhBtn });
  }

  function visVeiledning(tvungen) {
    if (window.oppskalertVeiledning) window.oppskalertVeiledning.vis(tvungen);
  }

  // Mer-menyen: aapnes og lukkes med knappen, Escape og klikk utenfor.
  // Fokus gaar til foerste valg ved aapning og tilbake til Mer ved Escape.
  function visMeny(paa, fokusTilbake) {
    meny.hidden = !paa;
    merBtn.setAttribute('aria-expanded', paa ? 'true' : 'false');
    if (paa) {
      var forste = [].filter.call(meny.children, function (x) { return !x.hidden; })[0];
      if (forste) forste.focus();
    } else if (fokusTilbake) merBtn.focus();
  }
  document.addEventListener('click', function (e) {
    if (!meny.hidden && !bar.contains(e.target)) visMeny(false);
  });
  bar.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !meny.hidden) { e.stopPropagation(); visMeny(false, true); }
  });

  // Snapshot the state BEFORE a text field is edited, so "Angre" can revert it.
  document.addEventListener('focusin', function (e) {
    if (!editing || !e.target || !e.target.isContentEditable) return;
    if (skipFocusSnap) { skipFocusSnap = false; return; } // just auto-focused a new row
    pushUndo();
  });
  // Cmd/Ctrl+Z outside a text field → step back through structural changes.
  // Inside a text field, let the browser's native text undo handle it.
  document.addEventListener('keydown', function (e) {
    if (!editing) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
      var t = e.target;
      // Samme unntak som aktiveringssekvensen over: et ekte <input> eller
      // <textarea> (skjema.js sitt Nytt innlegg-overlegg) skal beholde
      // nettleserens egen tekst-angre. Uten dette river Angre bort
      // redigeringsomraadet mens klienten skriver.
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      undo();
    }
  });
  // Clicking any editable image opens a small floating menu: swap it, drag its
  // crop into place, and (inside rich content such as a gallery in a "Les mer")
  // delete it. The menu lives on <body>, never inside the editable region, so it
  // is never saved into the collected innerHTML.
  var imgMenu = document.createElement('div');
  imgMenu.className = 'adm-imgmenu';
  imgMenu.style.display = 'none';
  document.body.appendChild(imgMenu);
  var menuImg = null;
  function hideImgMenu() { imgMenu.style.display = 'none'; menuImg = null; }
  // Anchor a floating box just inside the top edge of an element, clamped to the page.
  // Inside a "Les mer" modal the target is position:fixed, so the box must be too.
  // An absolutely placed one would sit at the wrong spot once the page is scrolled.
  function placeFloating(box, el) {
    var r = el.getBoundingClientRect();
    var fixed = !!(el.closest && el.closest('.prod-modal, .dm'));
    var left = r.left + r.width / 2 - box.offsetWidth / 2;
    left = Math.max(8, Math.min(left, document.documentElement.clientWidth - box.offsetWidth - 8));
    box.style.position = fixed ? 'fixed' : 'absolute';
    box.style.left = (fixed ? left : window.scrollX + left) + 'px';
    box.style.top = (fixed ? r.top + 10 : window.scrollY + r.top + 10) + 'px';
  }
  function openImgMenu(img, opts) {
    endPosMode();
    menuImg = img;
    imgMenu.innerHTML =
      '<button type="button" data-ia="swap">↑ Bytt bilde</button>' +
      (window.oppskalertMedia ? '<button type="button" data-ia="bibliotek">Velg fra biblioteket</button>' : '') +
      (canReposition(img) ? '<button type="button" data-ia="pos">✥ Flytt utsnitt</button>' : '') +
      (opts && opts.del ? '<button type="button" data-ia="del">🗑 Slett</button>' : '');
    imgMenu.style.display = 'flex';
    placeFloating(imgMenu, img);
  }
  imgMenu.addEventListener('mousedown', function (e) { e.preventDefault(); });
  imgMenu.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !menuImg) return;
    var img = menuImg, act = b.getAttribute('data-ia');
    if (act === 'swap') { hideImgMenu(); pickImage(img); }
    else if (act === 'bibliotek') { hideImgMenu(); aapneBibliotek(img); }
    else if (act === 'pos') { hideImgMenu(); startPosMode(img); }
    else { // delete
      pushUndo();
      var gal = img.closest('.galleri');
      var wrap = img.closest('.galleri__item');
      (wrap || img).remove(); // drop the caption along with its image
      if (gal) {
        decorateGalleries(true); // re-show "+ Bilde" if we dropped below the max
        if (!gal.querySelector('img') && !gal.querySelector('.adm-gallery-add')) gal.remove();
      }
      status.textContent = '✓ Bilde slettet. Husk å Publisere.';
      hideImgMenu();
    }
  });
  // Mediebiblioteket (oppdrag 11, editor/media.js): velg et bilde som allerede
  // ligger paa nettsiden, med fokuspunkt og alt-tekst for akkurat denne
  // plassen, eller last opp et nytt. Et valgt bilde er bare en sti; en
  // beskaaret kopi gaar gjennom uploadImage som en ny fil.
  function bruksNavn(el) {
    var liste = el.closest('[data-editable-list]'), item = el.closest('[data-list-item]');
    if (liste && item && el.hasAttribute('data-list-image-field')) {
      return liste.getAttribute('data-editable-list') + ' nr. ' +
        ([].indexOf.call(liste.querySelectorAll('[data-list-item]'), item) + 1) + ', ' + el.getAttribute('data-list-image-field');
    }
    var felt = el.getAttribute('data-edit-image') ? el : el.closest('[data-edit]');
    return felt ? (felt.getAttribute('data-edit-image') || felt.getAttribute('data-edit')) : 'bilde';
  }
  function aapneBibliotek(el) {
    var stier = ventendeStier(), ventende = [];
    for (var s in stier) ventende.push({ sti: s, data: stier[s] });
    window.oppskalertMedia.aapne({
      felt: bruksNavn(el), side: pageKey,
      sti: currentImageUrl(el), visSrc: el.tagName === 'IMG' ? el.getAttribute('src') : null,
      alt: el.tagName === 'IMG' ? (el.getAttribute('alt') || '') : null,
      beskjaerer: !!cropOverflow(el),
      forhold: el.clientWidth && el.clientHeight ? el.clientWidth / el.clientHeight : null,
      pos: readPos(el), ventende: ventende, accept: fileInput.accept,
      lastOpp: function (fil, ok, feil) { uploadImage(fil, null, ok, feil); },
      ferdig: function (v) { brukValg(el, v); }
    });
  }
  function brukValg(el, v) {
    function resten() {
      if (v.pos) writePos(el, v.pos.x, v.pos.y);
      if (v.alt !== null && el.tagName === 'IMG') {
        el.setAttribute('alt', v.alt);
        // Bare data-edit-image lagrer alt som "<felt>@alt". I en liste er alt
        // postens «tittel», og i rikt innhold foelger den HTML-en.
        if (el.hasAttribute('data-edit-image')) el.setAttribute('data-alt-egen', '');
      }
      status.textContent = '✓ Bildet er valgt – husk å Publisere';
    }
    if (v.kopi) {
      uploadImage(v.kopi, null, function (url, data) { applyImage(el, data); el.setAttribute('data-img-url', url); resten(); });
      return;
    }
    pushUndo();
    if (v.sti !== currentImageUrl(el)) {
      applyImage(el, v.data || v.sti);
      if (v.data) el.setAttribute('data-img-url', v.sti); else el.removeAttribute('data-img-url');
    }
    resten();
  }

  // The positioning bar is absolutely positioned in DOCUMENT coordinates, so it
  // rides along with its image while scrolling, so only the img menu needs hiding.
  window.addEventListener('scroll', hideImgMenu, true);
  document.addEventListener('click', function (e) {
    if (!editing) return;
    if (imgMenu.contains(e.target)) return;            // the menu handles its own clicks
    if (posBar && posBar.contains(e.target)) return;   // ditto the positioning bar
    if (posEl && posEl === e.target) {                 // a click on the image being dragged
      // Et samlingskort er en lenke. Klikket som avslutter en dragning skal
      // ikke ta henne bort fra siden.
      if (samlingsBilde(posEl)) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    // Et kort i en samling lenker til innleggets egen side. Under redigering
    // skal et trykk der ikke navigere bort fra endringer som ikke er publisert.
    if (e.target.closest && e.target.closest('[data-samling-lenke]')) e.preventDefault();
    var lt = e.target.closest && lenkeTrykk(e.target, listContainers);
    if (lt) {
      e.preventDefault();
      if (lt.bilde) {
        e.stopPropagation();
        if (posEl !== lt.bilde) openImgMenu(lt.bilde, { del: false });
        return;
      }
    }
    var img = e.target;
    // The photo at the top of an open "Les mer" modal. Repositioning is the only
    // thing that makes sense on it (swapping/deleting belong to the card), so skip
    // the menu and drop straight into drag mode.
    if (img && img.tagName === 'IMG' && img.closest('.prod-modal__media')) {
      e.preventDefault();
      e.stopPropagation();
      hideImgMenu();
      if (canReposition(img)) startPosMode(img);
      else status.textContent = 'Dette bildet er ikke beskåret – ingenting å flytte på';
      return;
    }
    // Et bilde paa et samlingskort: teksten redigeres i innlegget, men utsnittet
    // kan dras paa plass her og lagres rett i innlegget (se samlingsBilde).
    if (samlingsBilde(img)) {
      e.preventDefault();
      e.stopPropagation();
      hideImgMenu();
      if (canReposition(img)) startPosMode(img);
      else status.textContent = 'Hele bildet vises her. Utsnittet på innleggets egen side velger du under Rediger der.';
      return;
    }
    if (img && img.tagName === 'IMG' &&
        !img.hasAttribute('data-edit-image') && !img.hasAttribute('data-list-image-field') &&
        img.closest('[contenteditable="true"], [data-list-detail], [data-edit]')) {
      e.preventDefault();
      e.stopPropagation();
      openImgMenu(img, { del: true });
    } else {
      hideImgMenu();
      endPosMode();
    }
  }, true);

  // -------------------------------------------------------
  //  PUBLISH
  // -------------------------------------------------------
  // Swap in a corrected PIN in place, so unsaved edits survive. Deliberately
  // does NOT re-send the save: every attempt spends one of the five the server
  // allows before a 15-minute lockout, so the retry should be a decision.
  function offerPinRetry() {
    var again = prompt('Feil PIN.\n\nSkriv inn riktig PIN for å prøve på nytt.\nEndringene dine står fortsatt på siden.');
    if (!again) return;
    sessionStorage.setItem('admin_pin', again.trim());
    status.textContent = 'PIN oppdatert. Trykk Publiser igjen.';
  }

  // Alt som publiseres fra siden, i samme form som content/<side>.json.
  // Brukes av Publiser og av utkastet, saa de alltid ser det samme.
  function samle() {
    oppdaterLenker(); // ogsaa etter Angre og gjenopprettet utkast
    var edits = {};
    textFields.forEach(function (el) {
      var html = normalizeHtml(cleanFieldHtml(el).trim(), el);
      // Normalize a browser-inserted "<br>" in an untouched field back to "",
      // so :empty keeps hiding optional fields (e.g. a blank photo credit).
      edits[el.getAttribute('data-edit')] = fieldIsEmpty(html) ? '' : html;
    });
    imageFields.forEach(function (el) {
      var url = currentImageUrl(el), key = el.getAttribute('data-edit-image'), pos = savedPos(el);
      if (url) edits[key] = url;
      if (pos) edits[key + '@pos'] = pos;
      if (el.hasAttribute('data-alt-egen')) edits[key + '@alt'] = el.getAttribute('alt') || '';
    });
    listContainers.forEach(function (c) {
      edits[c.getAttribute('data-editable-list')] = collectList(c);
    });
    return edits;
  }

  // Et svar som ikke kom, eller kom som en feilside fra Vercel (504), sier
  // ingenting om commit-en gikk gjennom. Da skal hun verken faa "publisert"
  // eller "ingenting er publisert".
  var TIDSAVBRUDD = 120000;
  var UKJENT_UTFALL = '✗ Fikk ikke svar fra serveren i tide, så vi vet ikke om publiseringen gikk gjennom. ' +
    'Vent et minutt og se på den offentlige siden før du prøver igjen. Endringene står fortsatt her.';
  function trygtVidere() {
    return ' Ingenting er publisert. Endringene står på siden' +
      (u && u.status() !== 'feil' ? ' og i utkastet i denne fanen.' : '. Ikke last siden på nytt før du har publisert.');
  }

  // Revisjonen (oppdrag 07) for innholdet denne siden ble bygget fra, lest
  // fra /admin/revisjoner.json. Et gjenopprettet utkast bygger paa sin egen.
  // Publiser sender den med, saa serveren avviser en endring som ville
  // overskrevet det noen andre har publisert etter at siden ble bygget.
  var FIL = 'content/' + pageKey + '.json', grunnRev = null, grunnFraUtkast = false;
  fetch('/admin/revisjoner.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (grunnFraUtkast || !j || !j[FIL]) return;
    grunnRev = j[FIL];
    if (u) u.settGrunn(grunnRev);
  }, function () {});
  function settRev(r) { if (!r) return; grunnRev = r; grunnFraUtkast = false; if (u) u.settGrunn(r); }
  function feltNavn(fil, k) {
    var el = null;
    try { el = document.querySelector('[data-editable-list="' + k + '"]'); } catch (e) {}
    return (el ? 'Liste: ' : 'Felt: ') + k;
  }

  function publish(utelat) {
    if (!utelat || utelat.target) utelat = null; // klikkhendelsen er ingen liste over felt
    var edits = samle();
    // Bare feltene som er endret, sendes. Et urort felt skal aldri skrive en
    // gammel verdi over noe andre har publisert siden siden ble bygget.
    var endret = {};
    for (var ek in edits) {
      if (har(edits, ek) && !(utelat && utelat[ek]) && JSON.stringify(edits[ek]) !== JSON.stringify(original[ek])) endret[ek] = edits[ek];
    }

    // Angre erstatter innerHTML i redigeringsomraadet, saa et bilde klienten har
    // angret finnes ikke lenger som data-img-url i DOM-en. Uten denne filtreringen
    // ble det likevel commitet, som en foreldreloes fil ingen peker paa, og det
    // opptok plass i koeen.
    var iBruk = {};
    var merkede = document.querySelectorAll('[data-img-url]');
    for (var bi = 0; bi < merkede.length; bi++) {
      iBruk[merkede[bi].getAttribute('data-img-url')] = 1;
    }
    var beholdt = [];
    for (var vi = 0; vi < ventendeBilder.length; vi++) {
      var vUrl = '/' + String(ventendeBilder[vi].sti).replace(/^static\//, '');
      if (iBruk[vUrl]) beholdt.push(ventendeBilder[vi]);
    }
    ventendeBilder = beholdt;

    // Det som faktisk sendes. Etter godkjent svar rydder bekreft() bare dette,
    // saa noe hun skriver mens lagringen gaar, blir staaende i utkastet.
    sync();
    var sendt = u ? u.innsendt() : null;
    // Felt en innhentet versjon skal fjerne (oppdrag 10). Publisering fletter,
    // saa de maa sendes for seg.
    var fjern = sendt && sendt.felt[FJERN] ? sendt.felt[FJERN].filter(function (k) { return !(utelat && utelat[k]); }) : [];
    var bilderSendt = ventendeBilder.length;

    status.textContent = 'Publiserer …';
    publishBtn.disabled = true;
    var ctl = window.AbortController ? new AbortController() : null, avbrutt = false;
    var vakt = setTimeout(function () { avbrutt = true; if (ctl) ctl.abort(); }, TIDSAVBRUDD);
    fetch('/api/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({
        page: pageKey,
        pin: currentPin(),
        edits: endret,
        bilder: ventendeBilder,
        revisjoner: grunnRev ? (function () { var r = {}; r[FIL] = grunnRev; return r; })() : undefined,
        fjern: fjern.length ? fjern : undefined
      })
    })
      // Leser som tekst foerst, samme grep som verifyPin. Svarer Vercel med en
      // HTML-side i stedet for JSON (en 504 paa en tung publisering er fullt
      // mulig paa Hobby), ville r.json() kastet, og klienten hadde faatt
      // "SyntaxError: Unexpected token <" i statuslinja.
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null;
          try { j = JSON.parse(t); } catch (e) {}
          var ukjent = r.status === 504 || (r.status >= 500 && (!j || typeof j !== 'object'));
          if (!j || typeof j !== 'object') {
            j = { error: 'Serveren svarte ' + r.status + ' uten et svar vi kan lese.' };
          }
          return { ok: r.ok, status: r.status, j: j, ukjent: ukjent };
        });
      })
      .then(function (res) {
        clearTimeout(vakt);
        if (res.j && res.j.revisjoner && res.j.revisjoner[FIL]) settRev(res.j.revisjoner[FIL]);
        if (res.ok && res.j.ok) {
          ventendeBilder = [];
          // Det publiserte er nytt grunnlag. Endret hun noe mens lagringen
          // gikk, er det fortsatt en endring, og blir i utkastet.
          original = edits;
          origSnap = captureState();
          if (u) u.bekreft(sendt);
          sync();
          showPublishModal(Math.round((res.j.rebuildMs || 50000) / 1000), res.j.revisjoner);
          return;
        }
        // 409: noen andre har publisert det samme feltet etter at denne siden
        // ble bygget. Ingenting er lagret. Kunden velger felt for felt, og
        // valget sendes paa nytt med den nye revisjonen.
        if (res.status === 409 && res.j.konflikter && window.oppskalertKonflikt) {
          var mine = {}; mine[FIL] = endret;
          fjern.forEach(function (k) { endret[k] = null; });
          status.textContent = 'Noen andre har publisert i mellomtiden. Velg hva som skal stå.';
          window.oppskalertKonflikt.vis({ konflikter: res.j.konflikter, mine: mine, navn: feltNavn }).then(function (valg) {
            if (!valg) {
              publishBtn.disabled = false;
              status.textContent = '✗ Ingenting er publisert.' + trygtVidere();
              return;
            }
            var deres = {}, antall = 0;
            res.j.konflikter.forEach(function (k) {
              k.nokler.forEach(function (n) { if ((valg[k.fil] || {})[n] === 'deres') { deres[n] = 1; antall++; } });
            });
            for (var n in utelat || {}) deres[n] = 1;
            var igjen = 0;
            for (var n2 in endret) if (!deres[n2]) igjen++;
            if (!igjen && !ventendeBilder.length) {
              // Alt kunden endret, ble erstattet av det publiserte. Siden
              // lastes paa nytt, saa den viser det som faktisk er ute.
              if (u) for (var n3 in deres) u.fjernFelt(n3);
              if (u && fjern.length) u.fjernFelt(FJERN);
              forlater = true;
              status.textContent = 'Du beholdt versjonen som allerede er ute. Laster siden på nytt …';
              location.reload();
              return;
            }
            publish(deres);
          });
          return;
        }
        publishBtn.disabled = false;
        if (res.ukjent) { status.textContent = UKJENT_UTFALL; return; }
        // Serveren har avvist en bildepost. Den blir aldri godtatt senere heller,
        // saa koeen maa toemmes: ellers sender hver ny Publiser den samme posten,
        // og eneste vei ut er en omlasting som kaster alle tekstendringene.
        if (res.status === 400 && bilderSendt) {
          // Bare elementene i den avviste bunken skal ryddes. data-img-url er
          // ikke et koeflagg: for et bilde som allerede ER publisert, er det
          // feltets kilde til den ekte filstien. Ryddes det bort der, faller
          // currentImageUrl tilbake paa base64-strengen i src, og neste
          // Publiser skriver den inn i innholdet i stedet for stien.
          var avviste = {};
          for (var ai = 0; ai < ventendeBilder.length; ai++) {
            avviste['/' + String(ventendeBilder[ai].sti).replace(/^static\//, '')] = 1;
          }
          ventendeBilder = [];
          var merkede = document.querySelectorAll('[data-img-url]');
          for (var mi = 0; mi < merkede.length; mi++) {
            if (avviste[merkede[mi].getAttribute('data-img-url')]) {
              merkede[mi].removeAttribute('data-img-url');
            }
          }
          status.textContent = '✗ ' + (res.j.error || 'Bildet ble avvist') + ' Bildet er fjernet fra køen, teksten din står fortsatt på siden. Ingenting er publisert.';
          return;
        }
        // Wrong PIN: let it be corrected right here. "Logg ut" reloads the page,
        // which would discard everything edited so far, so that must not be the
        // only way out. 429 (locked out) is deliberately excluded: re-asking
        // there just invites more attempts against a lock that has to time out.
        if (res.status === 401) {
          status.textContent = '✗ Feil PIN, eller innloggingen har gått ut.' + trygtVidere();
          offerPinRetry();
          return;
        }
        // 413 (for stor), 429 (for mange forsoek) og 500: serverens egen
        // forklaring, og hva som skjedde med arbeidet hennes.
        status.textContent = '✗ ' + (res.j.error || 'Serveren svarte ' + res.status + '.') + trygtVidere();
      })
      // Frakoblet: fetch kaster TypeError ("Failed to fetch", "Load failed").
      // Den teksten sier ingenting til en kunde.
      .catch(function () {
        clearTimeout(vakt);
        publishBtn.disabled = false;
        status.textContent = avbrutt ? UKJENT_UTFALL
          : '✗ Fikk ikke kontakt med serveren. Sjekk nettforbindelsen og trykk Publiser igjen.' + trygtVidere();
      });
  }

  // -------------------------------------------------------
  //  PUBLISH MODAL
  // -------------------------------------------------------
  function showPublishModal(secs, revisjoner) {
    var overlay = document.createElement('div');
    overlay.className = 'adm-modal';
    overlay.innerHTML =
      '<div class="adm-modal__box">' +
        '<div class="adm-modal__icon">✓</div>' +
        '<div class="adm-modal__title">Sendt til publisering</div>' +
        '<div class="adm-modal__desc">Siden bygges om nå. Vi sier fra når den nye versjonen er ute.</div>' +
        '<div class="adm-modal__timer">Laster inn på nytt om <strong class="adm-modal__count">' + secs + '</strong> sek …</div>' +
        '<div class="adm-modal__bar"><div class="adm-modal__fill"></div></div>' +
        '<div class="adm-modal__btns">' +
          '<button class="adm__btn adm__btn--primary adm-modal__now">Sjekk nå</button>' +
          '<button class="adm__btn adm__btn--ghost adm-modal__cancel">Avbryt</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    var countEl = overlay.querySelector('.adm-modal__count');
    var fill    = overlay.querySelector('.adm-modal__fill');
    var remaining = secs;

    requestAnimationFrame(function () {
      fill.style.transition = 'width ' + secs + 's linear';
      fill.style.width = '100%';
    });

    var ticker = setInterval(function () {
      remaining--;
      countEl.textContent = remaining;
      if (remaining <= 0) { clearInterval(ticker); location.reload(); }
    }, 1000);

    // «Publisert» foerst naar den bygde siden har den nye revisjonen.
    if (revisjoner && window.oppskalertKonflikt) {
      window.oppskalertKonflikt.ventPaaLevering(revisjoner, { maks: Math.max(60000, secs * 3000), hvert: Math.min(5000, Math.max(300, secs * 100)) }).then(function (ok) {
        if (!ok || !overlay.isConnected) return;
        clearInterval(ticker);
        overlay.querySelector('.adm-modal__title').textContent = 'Publisert';
        overlay.querySelector('.adm-modal__desc').textContent = 'Den nye versjonen er ute på siden.';
        overlay.querySelector('.adm-modal__timer').textContent = 'Laster inn på nytt …';
        setTimeout(function () { location.reload(); }, 800);
      });
    }

    overlay.querySelector('.adm-modal__now').addEventListener('click', function () {
      clearInterval(ticker); location.reload();
    });
    overlay.querySelector('.adm-modal__cancel').addEventListener('click', function () {
      clearInterval(ticker);
      overlay.remove();
      publishBtn.disabled = false;
      status.textContent = 'Sendt til publisering. Last inn siden om litt for å se endringene.';
    });
  }

  // -------------------------------------------------------
  //  UTKAST I FANEN (editor/utkast.js, KONTRAKT.md «Utkast»)
  // -------------------------------------------------------
  // Utkastet holder bare feltene som er ulike det publiserte, i samme form som
  // Publiser sender. Aldri et DOM-utdrag, aldri bildefiler. Alt som endrer et
  // felt, en liste, et bilde eller et utsnitt gaar gjennom DOM-en, saa en
  // MutationObserver fanger tekst under skriving, Angre, listeknappene og
  // utsnitt uten at hver av dem maa huske aa melde fra.
  var U = window.oppskalertUtkast, u = null, klar = false, forlater = false;
  var original = samle(), origSnap = captureState(), antallEndret = 0, listMaler = {};
  var tillatte = {};
  Object.keys(original).forEach(function (k) { tillatte[k] = 1; });
  imageFields.forEach(function (el) { tillatte[el.getAttribute('data-edit-image') + '@pos'] = 1; tillatte[el.getAttribute('data-edit-image') + '@alt'] = 1; });
  // Historikk (oppdrag 10): felt en innhentet versjon skal fjerne ved publisering.
  var FJERN = '@fjern', fjernVed = 0;
  tillatte[FJERN] = 1;
  // Hver post gjenskapes fra sin egen mal etter indeks, som i build/bake.mjs.
  listContainers.forEach(function (c) {
    listMaler[c.getAttribute('data-editable-list')] = [].slice.call(c.querySelectorAll('[data-list-item]'))
      .map(function (el) { return el.cloneNode(true); });
  });

  function har(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function lik(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // Stier til bilder som bare finnes i minnet (ikke publisert ennaa).
  function ventendeStier() {
    var ut = {};
    for (var i = 0; i < ventendeBilder.length; i++) ut['/' + String(ventendeBilder[i].sti).replace(/^static\//, '')] = ventendeBilder[i].data;
    return ut;
  }
  function bilderIMinnet() {
    var stier = ventendeStier(), merkede = document.querySelectorAll('[data-img-url]');
    for (var i = 0; i < merkede.length; i++) if (stier[merkede[i].getAttribute('data-img-url')]) return true;
    return false;
  }
  // Verdien slik den skal ligge i utkastet. En sti til et bilde som ikke er
  // publisert, ville pekt paa en fil som ikke finnes etter omlasting. I et
  // tekstfelt eller et bildefelt byttes den mot bildedataene, og da holder
  // utkast.js feltet i minnet og spoer foer siden forlates. I en liste tas
  // bare bildet ut, saa teksten i lista overlever og kortet faar bildet det
  // hadde (malen) i stedet for en brutt sti.
  function utkastVerdi(v) {
    var stier = ventendeStier(), s;
    function bytt(t) { for (s in stier) t = t.split(s).join(stier[s]); return t; }
    function ventende(t) { if (/^data:/.test(t)) return true; for (s in stier) if (t.indexOf(s) !== -1) return true; return false; }
    if (typeof v === 'string') return bytt(v);
    if (Object.prototype.toString.call(v) !== '[object Array]') return v;
    return v.map(function (post) {
      var ut = {};
      for (var k in post) if (har(post, k) && !(typeof post[k] === 'string' && ventende(post[k]))) ut[k] = post[k];
      return ut;
    });
  }

  function sync() {
    if (!klar) return;
    var naa = samle(), gjeldende = u ? u.felt() : {}, n = 0, k;
    for (k in naa) {
      if (lik(naa[k], original[k])) { if (u && har(gjeldende, k)) u.fjernFelt(k); continue; }
      n++;
      var v = utkastVerdi(naa[k]);
      if (u && !lik(v, gjeldende[k])) u.endre(k, v);
    }
    // Et utsnitt som er angret bort, eller et felt som ikke finnes paa siden.
    if (u) for (k in gjeldende) if (!har(naa, k) && !har(original, k) && k !== FJERN) u.fjernFelt(k);
    if (u && har(u.felt(), FJERN)) n++;
    antallEndret = n;
    oppdaterKnapper();
  }

  function oppdaterKnapper() {
    var endret = antallEndret > 0 || bilderIMinnet();
    publishBtn.hidden = !(editing || endret);
    forkastBtn.hidden = !endret;
  }

  function utkastStatus(s, info) {
    utkastEl.textContent =
      s === 'ulagret' ? 'Ulagrede endringer'
      : s === 'lokal' ? 'Utkast lagret i denne fanen'
      : s === 'feil' ? 'Utkastet kan ikke lagres i denne fanen. Publiser før du laster siden på nytt.'
      : '';
    utkastEl.title = s === 'lokal' ? 'Ligger bare i denne fanen. Lukker du fanen eller bytter enhet, er utkastet borte.' : '';
  }

  // Innhold fra fanen rendres som HTML igjen. Det er vaar egen lagring, men
  // sessionStorage kan endres fra konsollen, saa skript og hendelser renses bort.
  function rens(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html);
    [].slice.call(t.content.querySelectorAll('*')).forEach(function (el) {
      if (/^(SCRIPT|BASE|META|LINK|OBJECT)$/.test(el.tagName)) { el.remove(); return; }
      [].slice.call(el.attributes).forEach(function (a) {
        if (/^on/i.test(a.name) || a.name === 'srcdoc' ||
            (/^(href|src|xlink:href|action|formaction)$/i.test(a.name) && /^\s*(javascript|vbscript):/i.test(a.value))) {
          el.removeAttribute(a.name);
        }
      });
    });
    return t.innerHTML;
  }
  var POS_GYLDIG = /^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/;
  function trygUrl(v) {
    return typeof v === 'string' && /^(https?:\/\/|(?![a-z][a-z0-9+.-]*:))[^"'()\s<>]+$/i.test(v);
  }
  function settPos(el, pos) {
    if (!POS_GYLDIG.test(pos)) return;
    if (el.tagName === 'IMG') el.style.objectPosition = pos; else el.style.backgroundPosition = pos;
  }

  // Lista bygges paa nytt fra utkastet, aldri lagt til: det som stod der,
  // fjernes foerst, saa et gjenaapnet utkast ikke dupliserer kortene.
  function settListe(c, poster) {
    var maler = listMaler[c.getAttribute('data-editable-list')];
    if (!maler || !maler.length) return;
    [].slice.call(c.querySelectorAll('[data-list-item]')).forEach(function (el) { el.remove(); });
    poster.forEach(function (post, i) {
      if (!post || typeof post !== 'object') return;
      var el = maler[Math.min(i, maler.length - 1)].cloneNode(true);
      el.classList.toggle('is-hidden-item', !!post._skjult);
      [].slice.call(el.querySelectorAll('[data-list-field]')).forEach(function (f) {
        var v = post[f.getAttribute('data-list-field')];
        if (typeof v === 'string') f.innerHTML = rens(v);
      });
      [].slice.call(el.querySelectorAll('[data-list-image-field]')).forEach(function (f) {
        var k = f.getAttribute('data-list-image-field');
        if (trygUrl(post[k])) { applyImage(f, post[k]); f.removeAttribute('hidden'); }
        f.removeAttribute('data-img-url');
        if (post[k + '@pos']) settPos(f, post[k + '@pos']);
        if (POS_GYLDIG.test(post[k + '@pos-modal'] || '')) f.setAttribute('data-pos-modal', post[k + '@pos-modal']);
      });
      c.appendChild(el);
    });
  }

  function gjenopprett(felt) {
    Object.keys(felt).forEach(function (k) {
      var v = felt[k];
      textFields.forEach(function (el) { if (el.getAttribute('data-edit') === k && typeof v === 'string') el.innerHTML = rens(v); });
      imageFields.forEach(function (el) {
        var key = el.getAttribute('data-edit-image');
        if (key === k && trygUrl(v)) { applyImage(el, v); el.removeAttribute('data-img-url'); }
        if (key + '@pos' === k) settPos(el, v);
        if (key + '@alt' === k && typeof v === 'string' && el.tagName === 'IMG') { el.setAttribute('alt', v); el.setAttribute('data-alt-egen', ''); }
      });
      listContainers.forEach(function (c) {
        if (c.getAttribute('data-editable-list') === k && Object.prototype.toString.call(v) === '[object Array]') settListe(c, v);
      });
    });
    refreshFields();
  }

  function naarTekst(tid) {
    var d = new Date(tid), idag = new Date();
    var kl = 'kl. ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    return (d.toDateString() === idag.toDateString() ? 'i dag ' : d.getDate() + '.' + (d.getMonth() + 1) + '. ') + kl;
  }

  // Etter innlogging med et utkast i fanen: hun velger selv. Fortsett legger
  // innholdet inn én gang, og Angre gaar tilbake til det publiserte.
  function tilbyUtkast(lest) {
    var o = document.createElement('div');
    o.className = 'adm-modal adm-utkast';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    o.setAttribute('aria-labelledby', 'adm-utkast-tittel');
    o.innerHTML =
      '<div class="adm-modal__box">' +
        '<div class="adm-modal__title" id="adm-utkast-tittel">Du har endringer som ikke er publisert</div>' +
        '<p class="adm-modal__desc"></p>' +
        '<div class="adm-modal__btns">' +
          '<button type="button" class="adm__btn adm__btn--primary" data-u="fortsett">Fortsett</button>' +
          '<button type="button" class="adm__btn" data-u="forkast">Forkast</button>' +
        '</div>' +
      '</div>';
    o.querySelector('.adm-modal__desc').textContent = 'Lagret i denne fanen ' + naarTekst(lest.tid) +
      ', på siden «' + (document.title || pageKey) + '» (' + location.pathname + '). Vil du fortsette der du slapp?';
    document.body.appendChild(o);
    o.querySelector('[data-u="fortsett"]').focus();
    o.addEventListener('click', function (e) {
      var b = e.target.closest('[data-u]');
      if (!b) return;
      if (b.getAttribute('data-u') === 'forkast') {
        if (!window.confirm('Slette utkastet? Endringene kan ikke hentes tilbake.')) return;
        o.remove();
        u.forkast();
        klar = true;
        status.textContent = 'Utkastet er slettet. Siden er som den er publisert.';
        return;
      }
      o.remove();
      pushUndo();
      gjenopprett(lest.felt);
      u.gjenoppta(lest);
      // Utkastet bygger paa revisjonen siden hadde da det ble skrevet.
      if (lest.grunn) { grunnRev = lest.grunn; grunnFraUtkast = true; }
      klar = true;
      setEditing(true);
      document.dispatchEvent(new Event('adm:restored')); // listene er bygd paa nytt, som etter Angre
      status.textContent = '✓ Endringene er hentet tilbake. Angre går tilbake til det publiserte.';
    });
  }

  // Historikk (oppdrag 10): en eldre versjon hentes inn som et vanlig utkast,
  // og kunden publiserer den selv med Publiser endringer.
  function visHistorikk() {
    if (!window.oppskalertHistorikk) { status.textContent = 'Historikken kunne ikke lastes. Last siden på nytt og prøv igjen.'; return; }
    sync();
    window.oppskalertHistorikk.vis({
      side: pageKey, pin: currentPin, fokus: merBtn,
      redigerbar: function (k) { return k !== FJERN && !!tillatte[k]; },
      ulagret: function () { sync(); return antallEndret > 0 || bilderIMinnet(); },
      hentInn: function (felt, fjern, tekst) {
        if (!u) return false;
        pushUndo();
        fjernVed = undoStack.length;
        gjenopprett(felt);
        if (fjern.length) u.endre(FJERN, fjern);
        if (!editing) setEditing(true);
        sync();
        document.dispatchEvent(new Event('adm:restored'));
        status.textContent = tekst;
        return true;
      }
    });
  }

  // Forkast: tilbake til slik siden er publisert, og utkastet slettes.
  function forkast() {
    if (!window.confirm('Forkaste alle endringer som ikke er publisert? Siden går tilbake til slik den er publisert. Dette kan ikke angres.')) return;
    endPosMode();
    hideImgMenu();
    editRegion().innerHTML = origSnap;
    refreshFields();
    undoStack = [];
    ventendeBilder = [];
    if (u) u.forkast();
    applyEditingState();
    document.dispatchEvent(new Event('adm:restored'));
    status.textContent = 'Endringene er forkastet. Siden er som den er publisert.';
  }

  // Begge utloggingene (verktoeylinja og bunnlenken). Ulagret arbeid gir et
  // spoersmaal foerst, og bekreftet utlogging sletter utkastene i fanen.
  function loggUt() {
    sync();
    if (U ? !U.loggUt() : (antallEndret && !window.confirm('Du har endringer som ikke er publisert. Logger du ut, forsvinner de. Logge ut likevel?'))) {
      status.textContent = 'Du er fortsatt logget inn. Endringene står.';
      return;
    }
    forlater = true;
    sessionStorage.removeItem('admin_pin');
    location.href = location.pathname;
  }

  // utkast.js spoer bare for felt den holder i minnet. Et nytt bilde i en
  // liste er tatt ut av utkastet (se utkastVerdi), saa det vernes her.
  window.addEventListener('beforeunload', function (e) {
    if (forlater || !bilderIMinnet()) return;
    e.preventDefault();
    e.returnValue = '';
    return '';
  });

  if (U) {
    u = U.lag({ side: pageKey, modul: 'direkte', skjema: 1, felt: function (n) { return !!tillatte[n]; }, onStatus: utkastStatus });
    var lest = u.les();
    if (lest && lest.felt && Object.keys(lest.felt).length) tilbyUtkast(lest);
    else {
      klar = true;
      if (lest && lest.forkastet) status.textContent = lest.forkastet === 'utloept'
        ? 'Et utkast eldre enn 8 timer er slettet.' : 'Et gammelt utkast kunne ikke leses og er slettet.';
    }
  } else {
    klar = true;
    utkastStatus('feil');
  }
  if (window.MutationObserver) {
    new MutationObserver(function (lista) {
      for (var i = 0; i < lista.length; i++) {
        var t = lista[i].target;
        if (t.nodeType !== 1) t = t.parentNode;
        if (t === editRegion() || (t && t.closest && t.closest('[data-edit], [data-edit-image], [data-editable-list]'))) { sync(); return; }
      }
    }).observe(editRegion(), { subtree: true, childList: true, characterData: true, attributes: true });
  }

  // -------------------------------------------------------
  //  DELT MED DE VALGFRIE EDITOR-FILENE
  // -------------------------------------------------------
  // editor/skjema.js er en egen fil med sin egen IIFE, saa den naar ikke inn
  // hit. Uten denne broen maatte den hatt sin egen kopi av prepImage, og to
  // krympe-implementasjoner ville drevet fra hverandre. Bare hjelpere deles,
  // ingen tilstand: PIN og sidenoekkel leser den selv fra DOM/sessionStorage.
  // Objektet settes foerst her, etter at PIN-en er verifisert og baren staar,
  // saa en besoekende uten admin ser ingenting av det.
  window.oppskalertAdmin = { prepImage: prepImage, bar: bar, status: status };
  document.dispatchEvent(new Event('adm:klar'));
  if (sessionStorage.getItem('adm_rett_i_redigering')) {
    sessionStorage.removeItem('adm_rett_i_redigering');
    setEditing(true);
  }
  } // end initEditor
})();
