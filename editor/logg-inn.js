/* Felles innlogging for admin (oppdrag 08).
 *
 * /admin/logg-inn?til=/om  -> PIN, saa rett tilbake til /om i redigering.
 * /admin                    -> PIN, saa en oversikt over alt som kan redigeres.
 *
 * Erstatter prompt() fra edit.js, som var liten, uten etikett og uten
 * passordfelt paa mobil. Kontrollpanelet og samlingene beholder sine egne
 * skjemaer for ny innlogging midt i arbeidet, slik at arbeidet ikke forlates.
 */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var params = new URLSearchParams(location.search);
  var til = trygg(params.get('til'));

  // Bare en sti paa samme nettsted. «//x» og «/\x» er adresser til andre
  // nettsteder i nettleseren, og innloggingssiden selv gir en sloeyfe.
  function trygg(s) {
    if (!s || s.charAt(0) !== '/' || /^\/[\/\\]/.test(s) || /[\u0000-\u001f\u007f]/.test(s)) return null;
    // Nettleseren fjerner tab og linjeskift, saa vi sjekker ogsaa ferdig tolket adresse.
    try { var u = new URL(s, location.href); if (u.origin !== location.origin) return null; s = u.pathname + u.search + u.hash; } catch (e) { return null; }
    if (/^\/admin\/?(logg-inn(\.html)?)?(\?|#|$)/.test(s)) return null;
    return s;
  }

  function lesPin() { try { return sessionStorage.getItem('admin_pin') || ''; } catch (e) { return ''; } }
  function settPin(p) { try { if (p) sessionStorage.setItem('admin_pin', p); else sessionStorage.removeItem('admin_pin'); } catch (e) {} }

  function el(tag, attr, barn) {
    var e = document.createElement(tag);
    for (var k in attr || {}) {
      if (k === 'tekst') e.textContent = attr[k];
      else if (k === 'paa') for (var h in attr[k]) e.addEventListener(h, attr[k][h]);
      else e.setAttribute(k, attr[k]);
    }
    (barn || []).forEach(function (b) { if (b) e.appendChild(typeof b === 'string' ? document.createTextNode(b) : b); });
    return e;
  }

  function verifiser(pin) {
    return fetch('/api/verify-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: pin }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .catch(function () { return { ok: false, error: 'Fikk ikke kontakt med serveren. Sjekk nettet og prøv igjen.' }; });
  }

  // Til en side paa nettstedet: edit.js gaar rett i redigering etter
  // innlogging (samme flagg som foer, se promptPin i edit.js).
  function gaaTil(sti) {
    if (!/^\/admin\//.test(sti)) { try { sessionStorage.setItem('adm_rett_i_redigering', '1'); } catch (e) {} }
    location.replace(sti);
  }

  function visSkjema(feil) {
    document.title = 'Logg inn | Admin';
    var inn = el('input', { type: 'password', inputmode: 'numeric', autocomplete: 'current-password', id: 'pin', 'aria-describedby': 'pin-melding' });
    var knapp = el('button', { class: 'stor', type: 'submit', tekst: 'Logg inn' });
    var m = el('p', { class: 'melding' + (feil ? ' melding--feil' : ''), id: 'pin-melding', role: 'status', tekst: feil || '' });
    var skjema = el('form', { paa: { submit: function (e) {
      e.preventDefault();
      var p = inn.value.trim();
      if (!p) { m.className = 'melding melding--feil'; m.textContent = 'Skriv inn PIN-koden.'; inn.focus(); return; }
      knapp.disabled = true;
      m.className = 'melding'; m.textContent = 'Sjekker …';
      verifiser(p).then(function (res) {
        knapp.disabled = false;
        if (!res.ok) { m.className = 'melding melding--feil'; m.textContent = res.error || 'Feil PIN.'; inn.select(); return; }
        settPin(p);
        if (til) gaaTil(til); else visOversikt();
      });
    } } }, [el('label', { class: 'felt', for: 'pin' }, [el('span', { tekst: 'PIN-kode' }), inn]), knapp, m]);
    app.replaceChildren(
      el('a', { class: 'tilbake', href: til || '/', tekst: '← Tilbake til nettsiden' }),
      el('h1', { tekst: 'Logg inn' }),
      skjema
    );
    inn.focus();
  }

  function valg(href, tittel, under, hoved) {
    return el('li', {}, [el('a', { href: href, class: hoved ? 'hoved' : '' }, [
      el('span', {}, [tittel, under ? el('small', { tekst: under }) : null]),
      el('span', { 'aria-hidden': 'true', tekst: '→' })
    ])]);
  }

  // Oversikten er ogsaa mobilmenyen: alt som kan redigeres, i én liste.
  // Startsiden (oppdrag 08 og 12): Rediger nettsiden, snarveier bygd fra
  // merkene siden faktisk har (panel.json, samlinger.json), siste endringer
  // fra historikken og besøkstall bare der /api/statistikk er koblet til.
  // Hver del henter for seg, saa én feil aldri stopper resten.
  function visOversikt() {
    document.title = 'Admin';
    var liste = el('ul', { class: 'valgliste' }, [valg(til || '/', 'Rediger nettsiden', 'Trykk på tekst og bilder for å endre dem', true)]);
    liste.firstChild.firstChild.addEventListener('click', function (e) { e.preventDefault(); gaaTil(til || '/'); });
    var besok = el('div', { class: 'besok', hidden: '' });
    var endringer = el('section', { class: 'endringer', 'aria-labelledby': 'endringer-tittel' });
    var utlogg = el('button', { class: 'knapp knapp--stille utlogg', type: 'button', tekst: 'Logg ut', paa: { click: function () {
      if (window.oppskalertUtkast && !window.oppskalertUtkast.loggUt()) return;
      settPin(''); visSkjema();
    } } });
    app.replaceChildren(el('h1', { tekst: 'Hva vil du gjøre?' }), liste, besok, endringer, utlogg);
    var hent = function (sti) { return fetch(sti, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    Promise.all([hent('/admin/panel.json'), hent('/admin/samlinger.json')]).then(function (svar) {
      var panel = svar[0], samlinger = svar[1] || {};
      if (panel) {
        liste.appendChild(valg('/admin/panel', 'Kontrollpanel', panelUnder(panel)));
        if ((panel.faner || []).some(function (f) { return f.navn === 'Innstillinger'; })) {
          liste.appendChild(valg('/admin/panel#Innstillinger', 'Innstillinger', innstillingerUnder(panel)));
        }
      }
      Object.keys(samlinger).forEach(function (navn) {
        var s = samlinger[navn];
        liste.appendChild(valg('/admin/samling?navn=' + encodeURIComponent(navn), s.tittel || navn, s.ny || 'Legg ut og endre innlegg'));
      });
    });
    visBesok(besok);
    visEndringer(endringer, hent);
  }

  function innstillingerUnder(p) {
    var f = (p.faner || []).filter(function (x) { return x.navn === 'Innstillinger'; })[0];
    var navn = f ? f.tekster.map(function (t) { return t.etikett; }).concat(f.lister.map(function (l) { return l.etikett; })) : [];
    return navn.filter(Boolean).join(', ') || 'Kontakt og åpningstider';
  }

  function post(sti, kropp) {
    return fetch(sti, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(kropp) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); })
      .catch(function () { return { status: 0 }; });
  }

  // Bare ekte tall. Ikke koblet (404, 405, ikke-koblet): ingenting vises.
  function visBesok(boks) {
    post('/api/statistikk', { pin: lesPin(), dager: 30 }).then(function (r) {
      if (r.status === 404 || r.status === 405 || r.kode === 'ikke-koblet') return;
      boks.hidden = false;
      if (!r.ok || typeof r.besokende !== 'number') {
        boks.replaceChildren(el('p', { class: 'melding melding--feil', tekst: 'Fikk ikke hentet besøkstallene akkurat nå.' }));
        return;
      }
      boks.replaceChildren(el('a', { href: '/admin/panel#Bes%C3%B8k', class: 'besok__lenke' }, [
        el('b', { tekst: r.besokende.toLocaleString('nb-NO') }),
        el('span', { tekst: ' besøkende siste 30 dager' + (r.eksempel ? ' (eksempeltall fra testserveren)' : '') })
      ]));
    });
  }

  var MAKS_SIDER = 6;
  function sideNavn(s) { return s === 'index' ? 'Forsiden' : '/' + s; }
  function datoTekst(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return 'Ukjent tidspunkt';
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() + ' kl. ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  // Siste endringer: historikken for hver side bygget kjenner (felt.json).
  function visEndringer(boks, hent) {
    var tittel = el('h2', { id: 'endringer-tittel', tekst: 'Siste endringer' });
    var sett = function () { boks.replaceChildren.apply(boks, [].slice.call(arguments).filter(Boolean)); };
    var tilstand = function (tekst, feil, igjen) {
      sett(tittel, el('p', { class: 'melding' + (feil ? ' melding--feil' : ''), role: 'status', tekst: tekst }),
        igjen ? el('button', { type: 'button', class: 'knapp knapp--stille', tekst: 'Prøv igjen', paa: { click: igjen } }) : null);
    };
    var last = function () {
      tilstand('Henter siste endringer …');
      hent('/admin/felt.json').then(function (felt) {
        var sider = Object.keys(felt || {}).map(function (f) { var m = /^content\/([a-z0-9_-]+)\.json$/i.exec(f); return m && m[1]; }).filter(Boolean).slice(0, MAKS_SIDER);
        if (!sider.length) return tilstand('Ingen sider med innhold som kan endres.');
        return Promise.all(sider.map(function (side) { return post('/api/historikk', { pin: lesPin(), side: side }).then(function (r) { r.side = side; return r; }); }))
          .then(function (svar) {
            var ok = svar.filter(function (r) { return r.ok; });
            if (!ok.length) {
              var ikkeKoblet = svar.every(function (r) { return r.status === 404 || r.status === 405 || (r.status === 500 && /GITHUB/.test(r.error || '')); });
              return ikkeKoblet ? tilstand('Historikken er ikke koblet til på denne nettsiden ennå.') : tilstand('Fikk ikke hentet siste endringer.', true, last);
            }
            var rader = [];
            ok.forEach(function (r) { (r.versjoner || []).forEach(function (v) { rader.push({ side: r.side, dato: v.dato }); }); });
            rader.sort(function (a, b) { return String(b.dato).localeCompare(String(a.dato)); });
            if (!rader.length) return tilstand('Ingen endringer er publisert ennå.');
            sett(tittel, el('ul', { class: 'endringsliste' }, rader.slice(0, 5).map(function (r) {
              return el('li', {}, [el('a', { href: r.side === 'index' ? '/' : '/' + r.side, tekst: sideNavn(r.side) }), el('span', { tekst: datoTekst(r.dato) })]);
            })), ok.length < svar.length ? el('p', { class: 'melding', tekst: 'Noen sider kunne ikke hentes. Listen kan være ufullstendig.' }) : null);
          });
      });
    };
    last();
  }

  function panelUnder(p) {
    var deler = (p.faner || []).map(function (f) { return f.navn || f.tittel; }).filter(Boolean);
    if (p.omtaler && p.omtaler.length) deler.unshift('Omtaler');
    return deler.length ? deler.slice(0, 4).join(', ') + (deler.length > 4 ? ' og mer' : '') : 'Innstillinger for nettsiden';
  }

  var pin = lesPin();
  if (!pin) return visSkjema();
  app.replaceChildren(el('p', { class: 'melding', tekst: 'Sjekker innloggingen …' }));
  verifiser(pin).then(function (res) {
    if (!res.ok) { settPin(''); return visSkjema(); }
    if (til) gaaTil(til); else visOversikt();
  });
})();
