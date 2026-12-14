/* Mediebiblioteket (oppdrag 11).
 *
 *   oppskalertMedia.aapne({
 *     felt, side,           // hvor bildet skal brukes (vises i dialogen)
 *     sti, visSrc,          // bildet som staar her naa (sti og det som vises)
 *     alt,                  // naavaerende alt-tekst, eller null (bakgrunnsbilde)
 *     beskjaerer,           // true naar feltet beskjaerer (object-fit: cover)
 *     forhold,              // feltets bredde / hoeyde, eller null
 *     pos,                  // { x, y } naavaerende fokuspunkt i prosent
 *     ventende,             // [{ sti, data }] bilder lastet opp i denne fanen
 *     accept,               // samme filtyper som opplastingen i edit.js
 *     lastOpp(fil, ok(sti, data), feil(melding)),
 *     ferdig(valg)          // { sti, data|null, pos|null, alt|null, kopi: File|null }
 *   })
 *   oppskalertMedia.utsnitt(b, h, forhold, x, y) -> { x, y, b, h }
 *
 * Lastes av edit.js etter verifisert PIN, aldri for besoekende. Leser
 * /admin/media.json (build/media.mjs). Ingenting slettes eller overskrives:
 * et valgt bilde er bare en sti, og et beskaaret bilde blir en ny fil.
 * ES5 med vilje, som resten av editoren.
 */
(function (rot) {
  'use strict';

  // Rektangelet en beskjaering til `forhold` (b / h) tar ut av et bilde paa
  // b x h, med fokuspunktet x %, y % slik object-position regner det.
  function utsnitt(b, h, forhold, x, y) {
    var ub = b, uh = h;
    if (b / h > forhold) ub = Math.round(h * forhold); else uh = Math.round(b / forhold);
    ub = Math.max(1, Math.min(b, ub)); uh = Math.max(1, Math.min(h, uh));
    return { x: Math.round((b - ub) * x / 100), y: Math.round((h - uh) * y / 100), b: ub, h: uh };
  }

  if (typeof document === 'undefined') { rot.oppskalertMedia = { utsnitt: utsnitt }; return; }

  if (!document.querySelector('link[data-admin-media-css]')) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/admin/media.css';
    css.setAttribute('data-admin-media-css', '');
    document.head.appendChild(css);
  }

  function e(tag, cls, tekst) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (tekst != null) el.textContent = tekst;
    return el;
  }
  function knapp(tekst, cls) {
    var b = e('button', 'adm__btn' + (cls ? ' ' + cls : ''), tekst);
    b.type = 'button';
    return b;
  }
  function filnavn(sti) { return String(sti).split('/').pop(); }
  function sideNavn(s) { return s === 'index' ? 'Forsiden' : s; }
  function brukTekst(b) { return sideNavn(b.side) + ' · ' + b.felt; }
  function rund(v) { return Math.round(Math.max(0, Math.min(100, v)) * 10) / 10; }

  var id = 0;

  function aapne(o) {
    if (document.querySelector('.adm-media')) return;
    var n = ++id, indeks = null, indeksFeil = false, valgt = null;
    var forrigeFokus = document.activeElement;

    var lag = e('div', 'adm-media');
    lag.setAttribute('role', 'dialog');
    lag.setAttribute('aria-modal', 'true');
    lag.setAttribute('aria-labelledby', 'adm-media-tittel-' + n);
    var boks = e('div', 'adm-media__boks');
    var topp = e('div', 'adm-media__topp');
    var tilbake = knapp('← Tilbake');
    tilbake.setAttribute('aria-label', 'Tilbake til bildene');
    tilbake.hidden = true;
    var tittel = e('h2', 'adm-media__tittel', 'Velg bilde');
    tittel.id = 'adm-media-tittel-' + n;
    var lukk = knapp('Lukk');
    topp.appendChild(tilbake); topp.appendChild(tittel); topp.appendChild(lukk);
    var innhold = e('div', 'adm-media__innhold');
    boks.appendChild(topp); boks.appendChild(innhold);
    lag.appendChild(boks);
    document.body.appendChild(lag);

    function steng() {
      lag.remove();
      document.removeEventListener('keydown', taster, true);
      if (forrigeFokus && forrigeFokus.focus) try { forrigeFokus.focus(); } catch (x) {}
    }
    lukk.addEventListener('click', steng);
    tilbake.addEventListener('click', visListe);

    // Escape lukker, Tab holdes inne i dialogen.
    function taster(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); steng(); return; }
      if (ev.key !== 'Tab') return;
      var f = [].filter.call(lag.querySelectorAll('button, input, [tabindex="0"]'), function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!f.length) return;
      if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
    }
    document.addEventListener('keydown', taster, true);

    // Alle bildene dialogen kan vise: det som staar her, det som er lastet
    // opp i fanen, og indeksen fra bygget. Samme sti vises bare en gang.
    function alle() {
      var ut = [], sett = {};
      function legg(b) { if (!b.sti || sett[b.sti]) return; sett[b.sti] = 1; ut.push(b); }
      (o.ventende || []).forEach(function (v) { legg({ sti: v.sti, data: v.data, bruk: [], ny: true }); });
      if (indeks) indeks.bilder.forEach(legg);
      if (o.sti && !sett[o.sti]) ut.unshift({ sti: o.sti, data: /^data:/.test(o.visSrc || '') ? o.visSrc : null, bruk: [] });
      return ut;
    }

    // ---------- Visning 1: velg et bilde ----------
    var sok = '', listeEl = null, statusEl = null;
    function visListe() {
      valgt = null;
      tittel.textContent = 'Velg bilde';
      tilbake.hidden = true;
      innhold.innerHTML = '';

      var hjelp = e('p', 'adm-media__hjelp', 'Bildet skal stå i «' + o.felt + '» ' + (o.side === 'index' ? 'på forsiden' : 'på siden «' + o.side + '»') + '. Velg et bilde som ligger på nettsiden, eller last opp et nytt.');
      innhold.appendChild(hjelp);

      var sokLabel = e('label', 'adm-media__etikett', 'Søk etter filnavn, side eller felt');
      sokLabel.setAttribute('for', 'adm-media-sok-' + n);
      var sokFelt = e('input', 'adm-media__felt');
      sokFelt.type = 'search';
      sokFelt.id = 'adm-media-sok-' + n;
      sokFelt.value = sok;
      sokFelt.addEventListener('input', function () { sok = sokFelt.value; tegnListe(); });
      innhold.appendChild(sokLabel);
      innhold.appendChild(sokFelt);

      statusEl = e('p', 'adm-media__antall');
      statusEl.setAttribute('aria-live', 'polite');
      innhold.appendChild(statusEl);
      listeEl = e('ul', 'adm-media__rutenett');
      innhold.appendChild(listeEl);

      var bunn = e('div', 'adm-media__bunn');
      var feil = e('p', 'adm-media__feil');
      feil.setAttribute('role', 'alert');
      feil.hidden = true;
      var fil = e('input');
      fil.type = 'file';
      fil.accept = o.accept || 'image/*';
      fil.className = 'adm-media__fil';
      fil.setAttribute('aria-hidden', 'true');
      fil.tabIndex = -1;
      var opp = knapp('Last opp nytt bilde');
      opp.addEventListener('click', function () { fil.click(); });
      fil.addEventListener('change', function () {
        var f = fil.files && fil.files[0];
        fil.value = '';
        if (!f) return;
        feil.hidden = true;
        opp.disabled = true;
        opp.textContent = 'Behandler bildet …';
        o.lastOpp(f, function (sti, data) {
          o.ventende = (o.ventende || []).concat([{ sti: sti, data: data }]);
          visDetalj({ sti: sti, data: data, bruk: [], ny: true });
        }, function (melding) {
          opp.disabled = false;
          opp.textContent = 'Last opp nytt bilde';
          feil.textContent = String(melding).replace(/^✗\s*/, '') + ' Velg en annen fil. Endringene dine på siden står.';
          feil.hidden = false;
          opp.focus();
        });
      });
      bunn.appendChild(feil);
      bunn.appendChild(fil);
      bunn.appendChild(opp);
      innhold.appendChild(bunn);

      tegnListe();
      sokFelt.focus();
    }

    function tegnListe() {
      if (!listeEl) return;
      listeEl.innerHTML = '';
      var q = sok.trim().toLowerCase();
      var treff = alle().filter(function (b) {
        if (!q) return true;
        var tekst = b.sti + ' ' + (b.bruk || []).map(function (x) { return brukTekst(x) + ' ' + (x.alt || ''); }).join(' ');
        return tekst.toLowerCase().indexOf(q) !== -1;
      });
      statusEl.textContent = indeks === null && !indeksFeil ? 'Henter bildene …'
        : indeksFeil ? 'Bildene på nettsiden kunne ikke hentes nå. Du kan fortsatt laste opp et nytt.'
        : treff.length === 1 ? '1 bilde' : treff.length + ' bilder';
      if (!treff.length && indeks) statusEl.textContent = q ? 'Ingen bilder passer søket.' : 'Fant ingen bilder. Last opp et nytt.';
      treff.forEach(function (b) {
        var li = e('li');
        var k = e('button', 'adm-media__kort');
        k.type = 'button';
        k.setAttribute('data-sti', b.sti);
        if (b.sti === o.sti) k.setAttribute('aria-current', 'true');
        var img = e('img');
        img.src = b.data || b.sti;
        img.alt = '';
        img.loading = 'lazy';
        k.appendChild(img);
        k.appendChild(e('span', 'adm-media__navn', filnavn(b.sti)));
        var bruk = b.bruk || [];
        k.appendChild(e('span', 'adm-media__merke',
          b.sti === o.sti ? 'Står her nå'
          : b.ny ? 'Lastet opp nå, ikke publisert'
          : bruk.length ? 'Brukes ' + (bruk.length === 1 ? 'ett sted' : bruk.length + ' steder')
          : 'Ikke i bruk'));
        if (bruk.some(function (x) { return x.alt === ''; })) k.appendChild(e('span', 'adm-media__merke adm-media__merke--mangler', 'Mangler alt-tekst'));
        k.addEventListener('click', function () { visDetalj(b); });
        li.appendChild(k);
        listeEl.appendChild(li);
      });
    }

    // ---------- Visning 2: bruk bildet her ----------
    function visDetalj(b) {
      valgt = b;
      var her = b.sti === o.sti;
      tittel.textContent = 'Bruk bildet';
      tilbake.hidden = false;
      innhold.innerHTML = '';
      var pos = her && o.pos ? { x: o.pos.x, y: o.pos.y } : { x: 50, y: 50 };
      var maal = { b: b.b || 0, h: b.h || 0 };

      var detalj = e('div', 'adm-media__detalj');
      var venstre = e('div', 'adm-media__venstre');
      var hoyre = e('div', 'adm-media__hoyre');
      detalj.appendChild(venstre); detalj.appendChild(hoyre);
      innhold.appendChild(detalj);

      // Fokuspunkt: trykk i bildet eller bruk piltastene.
      var fokus = e('div', 'adm-media__fokus');
      fokus.tabIndex = 0;
      fokus.setAttribute('role', 'group');
      var stor = e('img');
      stor.src = b.data || b.sti;
      stor.alt = '';
      stor.draggable = false;
      var punkt = e('span', 'adm-media__punkt');
      fokus.appendChild(stor); fokus.appendChild(punkt);
      var fokusTekst = e('p', 'adm-media__hjelp');
      fokusTekst.setAttribute('aria-live', 'polite');
      var proeve = e('div', 'adm-media__proeve');
      var proeveImg = e('img');
      proeveImg.src = b.data || b.sti;
      proeveImg.alt = '';
      proeve.appendChild(proeveImg);
      var proeveTekst = e('p', 'adm-media__etikett', 'Slik blir utsnittet her');

      var fokusDel = e('div', 'adm-media__fokusdel');
      fokusDel.appendChild(e('p', 'adm-media__etikett', 'Fokuspunkt'));
      fokusDel.appendChild(fokus);
      fokusDel.appendChild(fokusTekst);
      fokusDel.appendChild(proeveTekst);
      fokusDel.appendChild(proeve);
      var hele = e('img', 'adm-media__hele');
      hele.src = b.data || b.sti;
      hele.alt = '';
      venstre.appendChild(fokusDel);
      venstre.appendChild(hele);

      function tegnPunkt() {
        punkt.style.left = pos.x + '%';
        punkt.style.top = pos.y + '%';
        proeveImg.style.objectPosition = pos.x + '% ' + pos.y + '%';
        var t = 'Fokuspunkt ' + Math.round(pos.x) + ' % fra venstre og ' + Math.round(pos.y) + ' % fra toppen.';
        fokusTekst.textContent = t + ' Trykk i bildet eller bruk piltastene.';
        fokus.setAttribute('aria-label', t + ' Bruk piltastene for å flytte det.');
      }
      function fra(ev) {
        var r = stor.getBoundingClientRect();
        if (!r.width || !r.height) return;
        pos = { x: rund((ev.clientX - r.left) / r.width * 100), y: rund((ev.clientY - r.top) / r.height * 100) };
        tegnPunkt();
      }
      var drar = false;
      fokus.addEventListener('pointerdown', function (ev) { drar = true; ev.preventDefault(); try { fokus.setPointerCapture(ev.pointerId); } catch (x) {} fra(ev); });
      fokus.addEventListener('pointermove', function (ev) { if (drar) fra(ev); });
      fokus.addEventListener('pointerup', function () { drar = false; });
      fokus.addEventListener('pointercancel', function () { drar = false; });
      fokus.addEventListener('keydown', function (ev) {
        var s = ev.shiftKey ? 10 : 2;
        if (ev.key === 'ArrowLeft') pos.x = rund(pos.x - s);
        else if (ev.key === 'ArrowRight') pos.x = rund(pos.x + s);
        else if (ev.key === 'ArrowUp') pos.y = rund(pos.y - s);
        else if (ev.key === 'ArrowDown') pos.y = rund(pos.y + s);
        else return;
        ev.preventDefault();
        tegnPunkt();
      });

      // Hvor bildet ellers brukes, med alt-teksten hver plass har.
      var andre = (b.bruk || []).filter(function (x) { return !(x.side === o.side && x.felt === o.felt); });
      hoyre.appendChild(e('p', 'adm-media__navn', filnavn(b.sti) + (maal.b ? '  ·  ' + maal.b + ' × ' + maal.h + ' px' : '')));
      var brukTittel = e('p', 'adm-media__etikett', andre.length ? 'Brukes også her' : (b.ny ? 'Nytt bilde, publiseres sammen med siden' : 'Brukes ikke andre steder'));
      hoyre.appendChild(brukTittel);
      if (andre.length) {
        var ul = e('ul', 'adm-media__bruk');
        andre.forEach(function (x) {
          var li = e('li', null, brukTekst(x));
          li.appendChild(e('span', 'adm-media__alt', x.alt === null ? '' : x.alt ? 'Alt-tekst: «' + x.alt + '»' : 'Mangler alt-tekst'));
          ul.appendChild(li);
        });
        hoyre.appendChild(ul);
      }

      // Beskjaert kopi: bare naar feltet viser hele bildet og formen er en annen.
      var kopiBoks = null, kopiValg = null;
      var kopiHjelp = e('p', 'adm-media__hjelp', 'Lager en ny fil med utsnittet. Originalen blir som den er.');
      function oppdaterForm() {
        var vis = o.beskjaerer || (kopiValg && kopiValg.checked);
        fokusDel.hidden = !vis;
        hele.hidden = vis;
        if (o.forhold) proeve.style.aspectRatio = String(o.forhold);
      }
      function vurderKopi() {
        if (o.beskjaerer || !o.forhold || !maal.b || !maal.h || kopiBoks) return;
        if (Math.abs(maal.b / maal.h - o.forhold) / o.forhold < 0.03) return;
        kopiBoks = e('label', 'adm-media__valg');
        kopiValg = e('input');
        kopiValg.type = 'checkbox';
        kopiValg.addEventListener('change', oppdaterForm);
        kopiBoks.appendChild(kopiValg);
        kopiBoks.appendChild(document.createTextNode(' Beskjær bildet til formen på denne plassen'));
        hoyre.insertBefore(kopiHjelp, altDel || brukKnapp.parentNode);
        hoyre.insertBefore(kopiBoks, kopiHjelp);
      }
      stor.addEventListener('load', function () {
        if (!maal.b && stor.naturalWidth) { maal.b = stor.naturalWidth; maal.h = stor.naturalHeight; }
        vurderKopi();
      });

      if (o.beskjaerer) hoyre.appendChild(e('p', 'adm-media__hjelp', 'Plassen viser et utsnitt. Velg hva som alltid skal synes. Utsnittet gjelder bare her, og bildefila endres ikke.'));

      // Alternativ tekst, bare for <img>. Den gjelder denne plassen.
      var altDel = null, altFelt = null, pynt = null, altFeil = null;
      if (o.alt !== null && o.alt !== undefined) {
        altDel = e('div', 'adm-media__altdel');
        var altLabel = e('label', 'adm-media__etikett', 'Alternativ tekst her');
        altLabel.setAttribute('for', 'adm-media-alt-' + n);
        altFelt = e('input', 'adm-media__felt');
        altFelt.type = 'text';
        altFelt.id = 'adm-media-alt-' + n;
        altFelt.maxLength = 250;
        altFelt.value = her ? o.alt : '';
        altFelt.setAttribute('aria-describedby', 'adm-media-althjelp-' + n + ' adm-media-altfeil-' + n);
        var altHjelp = e('p', 'adm-media__hjelp', 'Skriv kort hva bildet viser. Skjermlesere leser teksten, og den gjelder bare denne plassen.');
        altHjelp.id = 'adm-media-althjelp-' + n;
        altFeil = e('p', 'adm-media__feil');
        altFeil.id = 'adm-media-altfeil-' + n;
        altFeil.setAttribute('role', 'alert');
        altFeil.hidden = true;
        var pyntLabel = e('label', 'adm-media__valg');
        pynt = e('input');
        pynt.type = 'checkbox';
        pyntLabel.appendChild(pynt);
        pyntLabel.appendChild(document.createTextNode(' Bildet er bare pynt og trenger ingen tekst'));
        pynt.addEventListener('change', function () { altFelt.disabled = pynt.checked; if (pynt.checked) altFeil.hidden = true; });
        altFelt.addEventListener('input', function () { if (altFelt.value.trim()) altFeil.hidden = true; });
        altDel.appendChild(altLabel); altDel.appendChild(altHjelp); altDel.appendChild(altFelt);
        altDel.appendChild(altFeil); altDel.appendChild(pyntLabel);
        hoyre.appendChild(altDel);
      }

      var knapper = e('div', 'adm-media__bunn');
      var brukKnapp = knapp('Bruk bildet', 'adm__btn--primary');
      var brukFeil = e('p', 'adm-media__feil');
      brukFeil.setAttribute('role', 'alert');
      brukFeil.hidden = true;
      knapper.appendChild(brukFeil);
      knapper.appendChild(brukKnapp);
      hoyre.appendChild(knapper);
      if (maal.b) vurderKopi();
      oppdaterForm();
      tegnPunkt();

      brukKnapp.addEventListener('click', function () {
        var alt = null;
        if (altFelt) {
          alt = pynt.checked ? '' : altFelt.value.trim();
          if (!pynt.checked && !alt) {
            altFeil.textContent = 'Skriv hva bildet viser, eller kryss av for at bildet bare er pynt.';
            altFeil.hidden = false;
            altFelt.focus();
            return;
          }
        }
        var valg = { sti: b.sti, data: b.data || null, pos: o.beskjaerer ? { x: pos.x, y: pos.y } : null, alt: alt, kopi: null };
        if (!(kopiValg && kopiValg.checked)) { steng(); o.ferdig(valg); return; }
        brukKnapp.disabled = true;
        brukKnapp.textContent = 'Lager utsnittet …';
        lagKopi(b, o.forhold, pos, function (fil) {
          if (!fil) {
            brukKnapp.disabled = false;
            brukKnapp.textContent = 'Bruk bildet';
            brukFeil.textContent = 'Utsnittet kunne ikke lages av denne fila. Fjern krysset for å bruke hele bildet.';
            brukFeil.hidden = false;
            return;
          }
          valg.kopi = fil;
          steng();
          o.ferdig(valg);
        });
      });
      fokus.focus();
      if (!o.beskjaerer) brukKnapp.focus();
    }

    // Ny jpg med utsnittet. Navnet faar -utsnitt, og edit.js setter tidsstempel
    // foran, saa ingen eksisterende fil kan overskrives.
    function lagKopi(b, forhold, pos, ferdig) {
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        if (!w || !h) return ferdig(null);
        var r = utsnitt(w, h, forhold, pos.x, pos.y);
        var s = Math.min(1, 1800 / Math.max(r.b, r.h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(r.b * s)); c.height = Math.max(1, Math.round(r.h * s));
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        try { ctx.drawImage(img, r.x, r.y, r.b, r.h, 0, 0, c.width, c.height); } catch (x) { return ferdig(null); }
        var navn = filnavn(b.sti).replace(/^\d{10,}-/, '').replace(/\.[^.]+$/, '') + '-utsnitt.jpg';
        try {
          c.toBlob(function (blob) {
            if (!blob) return ferdig(null);
            ferdig(new File([blob], navn, { type: 'image/jpeg' }));
          }, 'image/jpeg', 0.86);
        } catch (x) { ferdig(null); }
      };
      img.onerror = function () { ferdig(null); };
      img.src = b.data || b.sti;
    }

    visListe();
    fetch('/admin/media.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      indeks = j && j.bilder ? j : { bilder: [] };
      indeksFeil = !j;
      if (!valgt) tegnListe();
    }, function () {
      indeks = { bilder: [] };
      indeksFeil = true;
      if (!valgt) tegnListe();
    });
  }

  rot.oppskalertMedia = { aapne: aapne, utsnitt: utsnitt };
})(typeof window !== 'undefined' ? window : this);
