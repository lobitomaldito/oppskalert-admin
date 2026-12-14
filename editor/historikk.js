/* oppskalert-admin: historikk og gjenoppretting (Admin 2.0, oppdrag 10).
 *
 * Viser de siste publiseringene av siden (POST /api/historikk), sammenligner
 * en valgt versjon med det som er ute nå, og henter den inn som et vanlig
 * utkast i fanen. Ingenting publiseres herfra: kunden ser over siden og
 * trykker «Publiser endringer», med samme revisjonskontroll som ellers.
 * Publiseringen blir en ny commit; historikken skrives aldri om.
 *
 *   oppskalertHistorikk.vis({
 *     side: 'index', pin: function () {}, fokus: merKnapp,
 *     redigerbar: function (nokkel) {},   // feltet kan redigeres rett på denne siden
 *     ulagret: function () {},            // true: noe er ikke publisert, ingen gjenoppretting
 *     hentInn: function (felt, fjern, tekst) {}  // legger versjonen inn som utkast
 *   });
 *
 * Felt i den gamle versjonen som ikke finnes i dagens mal, og bilder som er
 * borte, forklares før noe hentes inn. Felt som ingen mal bruker lenger
 * (/admin/felt.json) og som ikke fantes i versjonen, fjernes ved publisering.
 *
 * Lastes bare for innlogget admin (edit.js, etter PIN). ES5, ingen avhengigheter.
 */
(function (rot) {
  'use strict';
  if (rot.oppskalertHistorikk) return;
  var doc = rot.document;

  var CSS =
    '.ohk{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(20,20,20,.55);padding:16px;font:16px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#1b1b1b}' +
    '.ohk__boks{background:#fff;border-radius:12px;max-width:680px;width:100%;max-height:90vh;overflow:auto;padding:24px;box-shadow:0 12px 40px rgba(0,0,0,.25)}' +
    '.ohk h2{font-size:20px;margin:0 0 8px}.ohk p{margin:0 0 16px}' +
    '.ohk__liste{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:8px}' +
    '.ohk__versjon{display:block;width:100%;text-align:left;min-height:44px;padding:10px 14px;border:1px solid #d6d6d6;border-radius:8px;background:#fff;color:#1b1b1b;font:inherit;cursor:pointer}' +
    '.ohk__versjon small{display:block;color:#555;font-size:14px}' +
    '.ohk__rad{border:1px solid #d6d6d6;border-radius:8px;margin:0 0 10px;padding:12px}' +
    '.ohk__rad h3{font-size:16px;margin:0 0 4px}.ohk__rad p{margin:4px 0 0;font-size:15px}' +
    '.ohk__verdi{display:block;color:#444;white-space:pre-wrap;word-break:break-word}' +
    '.ohk__merk{display:inline-block;font-size:13px;font-weight:600;padding:2px 8px;border-radius:999px;background:#eee;margin-left:6px}' +
    '.ohk__varsel{background:#fff6e0;border:1px solid #e0b84a;border-radius:8px;padding:10px 12px}' +
    // Knappene staar fast nederst i boksen, saa hovedhandlingen synes ogsaa i en lang sammenligning.
    '.ohk__knapper{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;position:sticky;bottom:-24px;margin:16px -24px -24px;padding:12px 24px 24px;background:#fff;border-top:1px solid #e4e4e4}' +
    '.ohk__knapper button{min-height:44px;min-width:44px;padding:10px 18px;border-radius:8px;font:inherit;cursor:pointer;border:1px solid #1b1b1b;background:#fff;color:#1b1b1b}' +
    '.ohk__knapper button.ohk__hoved{background:#1b1b1b;color:#fff}' +
    '.ohk__knapper button:disabled{opacity:.45;cursor:not-allowed}' +
    '.ohk button:focus-visible,.ohk h2:focus-visible{outline:3px solid #2563eb;outline-offset:2px}';

  function har(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function erListe(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  // Sammenligning uten hensyn til rekkefølgen på nøklene (som api/_revisjon.mjs).
  function stabil(v) {
    if (erListe(v)) return '[' + v.map(stabil).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stabil(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function lik(a, b) { return stabil(a) === stabil(b); }
  function kopi(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

  // Bare stier på samme nettsted sjekkes. Et bilde på en annen adresse kan
  // ikke sjekkes uten et kall til tredjepart, og regnes som til stede.
  function egenSti(v) { return typeof v === 'string' && /^\/(?!\/)[^\s"'<>]*$/.test(v); }

  // Bildeadressene i en gammel versjon som må finnes for å kunne hentes inn.
  //   o.redigerbar(k), o.bildefelt(k), o.listebilder(k) -> ['bilde', ...]
  function bildeAdresser(gammel, o) {
    var ut = {}, k, i, j;
    for (k in gammel) {
      if (!har(gammel, k) || !o.redigerbar(k)) continue;
      if (o.bildefelt(k) && egenSti(gammel[k])) ut[gammel[k]] = 1;
      var felt = o.listebilder(k);
      if (felt.length && erListe(gammel[k])) {
        for (i = 0; i < gammel[k].length; i++) {
          for (j = 0; j < felt.length; j++) if (gammel[k][i] && egenSti(gammel[k][i][felt[j]])) ut[gammel[k][i][felt[j]]] = 1;
        }
      }
    }
    return Object.keys(ut);
  }

  // Hva som skjer med hvert felt hvis den gamle versjonen hentes inn.
  //   o.kjent(k): feltet brukes av en mal i dag (null: vet ikke, da fjernes ingenting)
  //   o.mangler: { '/sti.jpg': true } for bilder som ikke finnes lenger
  // Svarer { rader, felt, fjern, like }: felt hentes inn, fjern tas ut av fila.
  function sammenlign(gammel, naa, o) {
    gammel = gammel || {}; naa = naa || {}; o = o || {};
    var mangler = o.mangler || {}, rader = [], felt = {}, fjern = [], like = 0, sett = {}, nokler = [], k, i;
    for (k in gammel) if (har(gammel, k)) { sett[k] = 1; nokler.push(k); }
    for (k in naa) if (har(naa, k) && !sett[k]) nokler.push(k);
    for (i = 0; i < nokler.length; i++) {
      k = nokler[i];
      var iGammel = har(gammel, k), iNaa = har(naa, k), da = gammel[k];
      if (iGammel && iNaa && lik(da, naa[k])) { like++; continue; }
      var rad = { nokkel: k, da: da, naa: naa[k], iGammel: iGammel, iNaa: iNaa };
      var base = /@(pos|alt)$/.test(k) ? k.slice(0, -4) : k;
      if (o.redigerbar(k)) {
        if (!iGammel) rad.type = 'nytt';
        else if (o.bildefelt(base) && egenSti(gammel[base]) && mangler[gammel[base]]) rad.type = 'bilde-mangler';
        else if (erListe(da) && o.listebilder(k).length) {
          var poster = kopi(da), borte = 0, bf = o.listebilder(k);
          for (var p = 0; p < poster.length; p++) {
            for (var q = 0; q < bf.length; q++) {
              if (poster[p] && egenSti(poster[p][bf[q]]) && mangler[poster[p][bf[q]]]) { delete poster[p][bf[q]]; borte++; }
            }
          }
          rad.type = 'endret';
          rad.borteBilder = borte;
          felt[k] = poster;
        } else { rad.type = 'endret'; felt[k] = kopi(da); }
      } else if (o.kjent && !o.kjent(k)) {
        if (iGammel) rad.type = 'ikke-i-mal';
        else { rad.type = 'fjernes'; fjern.push(k); }
      } else rad.type = 'utenfor';
      rader.push(rad);
    }
    return { rader: rader, felt: felt, fjern: fjern, like: like };
  }

  // -------------------------------------------------------------------
  //  Visningen
  // -------------------------------------------------------------------
  function stil() {
    if (doc.getElementById('ohk-stil')) return;
    var s = doc.createElement('style');
    s.id = 'ohk-stil';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }
  function el(tag, attr, barn) {
    var e = doc.createElement(tag);
    for (var a in attr || {}) {
      if (!har(attr, a)) continue;
      if (a === 'tekst') e.textContent = attr[a];
      else if (a === 'klasse') e.className = attr[a];
      else if (a === 'ved') e.addEventListener('click', attr[a]);
      else e.setAttribute(a, attr[a]);
    }
    (barn || []).forEach(function (b) { if (b) e.appendChild(b); });
    return e;
  }
  function knapp(tekst, ved, hoved) {
    return el('button', { type: 'button', klasse: hoved ? 'ohk__hoved' : '', tekst: tekst, ved: ved });
  }
  function tekst(v) {
    if (v === undefined || v === null) return '(tomt, malens innhold)';
    return rot.oppskalertKonflikt && rot.oppskalertKonflikt.tekst ? rot.oppskalertKonflikt.tekst(v) : String(v);
  }
  function dato(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return 'Ukjent tidspunkt';
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() + ' kl. ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function feltNavn(k) {
    var base = /@(pos|alt)$/.test(k) ? k.slice(0, -4) : k;
    var sok = function (s) { try { return doc.querySelector(s); } catch (e) { return null; } };
    if (sok('[data-editable-list="' + k + '"]')) return 'Liste: ' + k;
    if (sok('[data-edit-image="' + base + '"]')) return (base === k ? 'Bilde: ' : k.slice(-4) === '@alt' ? 'Alt-tekst: ' : 'Utsnitt: ') + base;
    return 'Felt: ' + k;
  }

  var FORKLARING = {
    'endret': 'Hentes tilbake.',
    'nytt': 'Kom til etter denne versjonen. Beholdes som i dag.',
    'bilde-mangler': 'Bildet fra den gang finnes ikke lenger. Dagens bilde beholdes.',
    'ikke-i-mal': 'Finnes ikke i dagens mal, så det kan ikke hentes tilbake.',
    'fjernes': 'Brukes ikke av dagens mal og fantes ikke i denne versjonen. Fjernes fra innholdet når du publiserer.',
    'utenfor': 'Redigeres et annet sted (kontrollpanelet eller en annen side). Røres ikke her.'
  };

  function post(url, kropp) {
    return rot.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(kropp) })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null;
          try { j = JSON.parse(t); } catch (e) {}
          return { ok: r.ok && j && j.ok, status: r.status, j: j || {} };
        });
      }, function () { return { ok: false, status: 0, j: {} }; });
  }
  function feilTekst(r) {
    if (r.status === 404 && !r.j.error) return 'Historikken er ikke slått på for denne nettsiden ennå.';
    if (r.status === 401) return 'Innloggingen har gått ut. Logg ut og inn igjen, og prøv på nytt.';
    if (r.status === 0) return 'Fikk ikke kontakt med serveren. Sjekk nettforbindelsen og prøv igjen.';
    return r.j.error || 'Serveren svarte ' + r.status + '.';
  }
  function finnes(url) {
    return rot.fetch(url, { method: 'HEAD', cache: 'no-store' }).then(function (r) { return r.ok; }, function () { return false; });
  }

  function vis(bro) {
    stil();
    var lag = el('div', { klasse: 'ohk' });
    var boks = el('div', { klasse: 'ohk__boks', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ohk-tittel' });
    lag.appendChild(boks);
    doc.body.appendChild(lag);
    var kjentFelt = null, malStandard = {};
    rot.fetch('/admin/felt.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j['content/' + bro.side + '.json']) kjentFelt = j['content/' + bro.side + '.json']; }, function () {});
    // Malens tekst per felt. Mangler et felt i en eldre versjon, viste siden
    // malens tekst den gang, og da er det den som hentes tilbake.
    rot.fetch('/admin/standard.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j['content/' + bro.side + '.json']) malStandard = j['content/' + bro.side + '.json']; }, function () {});

    function lukk() {
      lag.remove();
      doc.removeEventListener('keydown', tast, true);
      if (bro.fokus) bro.fokus.focus();
    }
    function tast(e) { if (e.key === 'Escape') { e.stopPropagation(); lukk(); } }
    doc.addEventListener('keydown', tast, true);

    function visning(tittel, innhold, knapper) {
      boks.innerHTML = '';
      var h = el('h2', { id: 'ohk-tittel', tabindex: '-1', tekst: tittel });
      boks.appendChild(h);
      innhold.forEach(function (x) { if (x) boks.appendChild(x); });
      boks.appendChild(el('div', { klasse: 'ohk__knapper' }, knapper));
      h.focus();
    }

    function liste() {
      visning('Historikk for denne siden', [el('p', { tekst: 'Henter de siste publiseringene …' })], [knapp('Lukk', lukk)]);
      post('/api/historikk', { pin: bro.pin(), side: bro.side }).then(function (r) {
        if (!r.ok) { visning('Historikk for denne siden', [el('p', { klasse: 'ohk__varsel', role: 'alert', tekst: feilTekst(r) })], [knapp('Lukk', lukk)]); return; }
        var v = r.j.versjoner || [];
        if (!v.length) { visning('Historikk for denne siden', [el('p', { tekst: 'Siden har ingen tidligere publiseringer ennå.' })], [knapp('Lukk', lukk)]); return; }
        var ul = el('ul', { klasse: 'ohk__liste' });
        v.forEach(function (x, i) {
          var b = el('button', { type: 'button', klasse: 'ohk__versjon', ved: function () { velg(x); } }, [
            el('span', { tekst: dato(x.dato) }),
            i === 0 ? el('span', { klasse: 'ohk__merk', tekst: 'Ute nå' }) : null,
            x.melding ? el('small', { tekst: x.melding }) : null
          ]);
          ul.appendChild(el('li', {}, [b]));
        });
        visning('Historikk for denne siden', [
          el('p', { tekst: 'De siste publiseringene, nyeste først. Velg en versjon for å se hva som er ulikt siden som er ute nå.' }), ul
        ], [knapp('Lukk', lukk)]);
      });
    }

    function velg(x) {
      visning('Versjonen fra ' + dato(x.dato), [el('p', { tekst: 'Henter versjonen …' })], [knapp('Tilbake til listen', liste)]);
      Promise.all([
        post('/api/historikk', { pin: bro.pin(), side: bro.side, versjon: x.versjon }),
        post('/api/save', { pin: bro.pin(), les: bro.side })
      ]).then(function (svar) {
        var feil = !svar[0].ok ? svar[0] : !svar[1].ok ? svar[1] : null;
        if (feil) { visning('Versjonen fra ' + dato(x.dato), [el('p', { klasse: 'ohk__varsel', role: 'alert', tekst: feilTekst(feil) })], [knapp('Tilbake til listen', liste)]); return; }
        var gammel = svar[0].j.innhold || {}, naa = svar[1].j.innhold || {};
        for (var sk in malStandard) {
          if (Object.prototype.hasOwnProperty.call(malStandard, sk) && !Object.prototype.hasOwnProperty.call(gammel, sk) &&
              Object.prototype.hasOwnProperty.call(naa, sk)) gammel[sk] = malStandard[sk];
        }
        var o = {
          redigerbar: bro.redigerbar,
          kjent: kjentFelt ? function (k) { return kjentFelt.indexOf(k) !== -1; } : null,
          bildefelt: function (k) { try { return !!doc.querySelector('[data-edit-image="' + k + '"]'); } catch (e) { return false; } },
          listebilder: function (k) {
            var c = null;
            try { c = doc.querySelector('[data-editable-list="' + k + '"]'); } catch (e) {}
            if (!c) return [];
            var ut = [];
            [].forEach.call(c.querySelectorAll('[data-list-image-field]'), function (f) {
              var n = f.getAttribute('data-list-image-field');
              if (ut.indexOf(n) === -1) ut.push(n);
            });
            return ut;
          }
        };
        var adresser = bildeAdresser(gammel, o), mangler = {};
        Promise.all(adresser.map(function (a) { return finnes(a).then(function (ok) { if (!ok) mangler[a] = true; }); })).then(function () {
          o.mangler = mangler;
          sammenligning(x, sammenlign(gammel, naa, o));
        });
      });
    }

    function sammenligning(x, s) {
      var tittel = 'Versjonen fra ' + dato(x.dato);
      var rader = s.rader.map(function (r) {
        var deler = [el('h3', { tekst: feltNavn(r.nokkel) })];
        if (r.type === 'endret' || r.type === 'bilde-mangler' || r.type === 'ikke-i-mal') {
          deler.push(el('p', {}, [el('strong', { tekst: 'Den gang: ' }), el('span', { klasse: 'ohk__verdi', tekst: tekst(r.da) })]));
        }
        if (r.iNaa || r.type === 'endret') deler.push(el('p', {}, [el('strong', { tekst: 'Nå: ' }), el('span', { klasse: 'ohk__verdi', tekst: tekst(r.naa) })]));
        deler.push(el('p', { tekst: FORKLARING[r.type] }));
        if (r.borteBilder) deler.push(el('p', { klasse: 'ohk__varsel', tekst: r.borteBilder + (r.borteBilder === 1 ? ' bilde' : ' bilder') + ' i lista finnes ikke lenger. Kortene får malens bilde i stedet.' }));
        return el('div', { klasse: 'ohk__rad', 'data-type': r.type }, deler);
      });
      var noe = Object.keys(s.felt).length + s.fjern.length > 0;
      var ulagret = bro.ulagret();
      var intro = s.rader.length
        ? 'Slik er den ulik siden som er ute nå.' + (s.like ? ' ' + s.like + (s.like === 1 ? ' felt er likt.' : ' felt er like.') : '')
        : 'Denne versjonen er lik siden som er ute nå.';
      var hindring = !noe && s.rader.length ? el('p', { klasse: 'ohk__varsel', tekst: 'Ingenting fra denne versjonen kan hentes tilbake. Se forklaringene over.' })
        : ulagret && noe ? el('p', { klasse: 'ohk__varsel', role: 'alert', tekst: 'Du har endringer som ikke er publisert. Publiser eller forkast dem før du henter inn en eldre versjon.' })
        : null;
      var hoved = knapp('Gjenopprett denne versjonen', function () { bekreft(x, s); }, true);
      hoved.disabled = !noe || ulagret;
      visning(tittel, [el('p', { tekst: intro })].concat(rader, [hindring]), [knapp('Tilbake til listen', liste), noe ? hoved : null]);
    }

    function bekreft(x, s) {
      var tittel = 'Hente inn versjonen fra ' + dato(x.dato) + '?';
      var n = Object.keys(s.felt).length;
      visning(tittel, [
        el('p', { tekst: 'Siden fylles med innholdet fra den gang' + (n ? ' (' + n + ' felt)' : '') +
          ', som et utkast i denne fanen. Ingenting publiseres før du trykker «Publiser endringer». Historikken beholdes: publiseringen blir en ny versjon.' }),
        s.fjern.length ? el('p', { tekst: 'Fjernes ved publisering: ' + s.fjern.join(', ') + '.' }) : null
      ], [
        knapp('Avbryt', function () { sammenligning(x, s); }),
        knapp('Hent inn som utkast', function () {
          var ok = bro.hentInn(s.felt, s.fjern, '✓ Versjonen fra ' + dato(x.dato) + ' er hentet inn som utkast. Se over siden og trykk «Publiser endringer». Angre går tilbake.');
          if (ok === false) { visning(tittel, [el('p', { klasse: 'ohk__varsel', role: 'alert', tekst: 'Utkastet kan ikke lagres i denne fanen. Last siden på nytt og prøv igjen.' })], [knapp('Lukk', lukk)]); return; }
          lukk();
        }, true)
      ]);
    }

    liste();
  }

  rot.oppskalertHistorikk = { vis: vis, sammenlign: sammenlign, bildeAdresser: bildeAdresser };
})(typeof window !== 'undefined' ? window : this);
