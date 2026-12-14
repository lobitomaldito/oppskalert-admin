/* oppskalert-admin: konfliktvalg ved publisering (Admin 2.0, oppdrag 07).
 *
 * Svarer /api/save 409 med { konflikter: [{ fil, nokler, naa }] }, har noen
 * andre publisert det samme feltet etter at denne fanen hentet grunnlaget.
 * Ingenting er lagret. Denne dialogen viser begge versjonene felt for felt og
 * lar kunden velge, foer flaten sender paa nytt med de nye revisjonene.
 *
 *   oppskalertKonflikt.vis({
 *     konflikter: svar.konflikter,
 *     mine: { 'content/index.json': edits },   // det denne fanen sendte, per fil
 *     navn: function (fil, nokkel) { return 'Overskrift'; }  // valgfritt
 *   }).then(function (valg) {
 *     if (!valg) return;                       // Avbryt: utkastet staar urort
 *     // valg[fil][nokkel] er 'mine' eller 'deres'
 *     edits = oppskalertKonflikt.anvend(edits, 'content/index.json', valg);
 *   });
 *
 * Lastes bare for innlogget admin, som utkast.js. ES5, ingen avhengigheter.
 */
(function (rot) {
  'use strict';
  if (rot.oppskalertKonflikt) return;
  var doc = rot.document;

  var CSS =
    '.okf{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(20,20,20,.55);padding:16px;font:16px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#1b1b1b}' +
    '.okf__boks{background:#fff;border-radius:12px;max-width:640px;width:100%;max-height:90vh;overflow:auto;padding:24px;box-shadow:0 12px 40px rgba(0,0,0,.25)}' +
    '.okf h2{font-size:20px;margin:0 0 8px}.okf p{margin:0 0 16px}' +
    '.okf fieldset{border:1px solid #d6d6d6;border-radius:8px;margin:0 0 12px;padding:12px}' +
    '.okf legend{font-weight:600;padding:0 4px}' +
    '.okf label{display:flex;gap:10px;align-items:flex-start;min-height:44px;padding:8px 4px;cursor:pointer}' +
    '.okf input{margin-top:4px;width:20px;height:20px;flex:none}' +
    '.okf__verdi{display:block;color:#444;white-space:pre-wrap;word-break:break-word}' +
    '.okf__knapper{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px}' +
    '.okf button{min-height:44px;padding:10px 18px;border-radius:8px;font:inherit;cursor:pointer;border:1px solid #1b1b1b;background:#fff;color:#1b1b1b}' +
    '.okf button.okf__hoved{background:#1b1b1b;color:#fff}' +
    '.okf button:focus-visible,.okf input:focus-visible{outline:3px solid #2563eb;outline-offset:2px}';

  function stil() {
    if (doc.getElementById('okf-stil')) return;
    var s = doc.createElement('style');
    s.id = 'okf-stil';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  // Kort, lesbar tekst for en verdi: tekst uten HTML, en liste som antall og
  // de foerste navnene, et innlegg som tittelen.
  function vis(v) {
    if (v === null || v === undefined || v === '') return '(tomt)';
    if (typeof v === 'string') {
      // DOMParser gir et inert dokument: ingen skript og ingen onerror kjoeres.
      var d = new rot.DOMParser().parseFromString(v, 'text/html').body;
      var t = (d.textContent || '').replace(/\s+/g, ' ').trim();
      return t.length > 280 ? t.slice(0, 280) + ' …' : (t || '(tomt)');
    }
    if (Object.prototype.toString.call(v) === '[object Array]') {
      return v.length + (v.length === 1 ? ' element' : ' elementer') + (v.length ? ': ' + v.slice(0, 3).map(post).join('; ') + (v.length > 3 ? ' …' : '') : '');
    }
    if (typeof v === 'object') return vis(v.tittel || v.navn || v.slug || JSON.stringify(v));
    return String(v);
  }

  // Et listeelement som tekst: feltene etter hverandre, uten HTML.
  function post(p) {
    if (!p || typeof p !== 'object') return vis(p);
    var deler = [];
    for (var k in p) {
      if (Object.prototype.hasOwnProperty.call(p, k) && k.indexOf('@') === -1 && typeof p[k] === 'string' && p[k] && !/^\/?[\w\/.-]+\.(png|jpe?g|webp|gif|svg)$/i.test(p[k])) deler.push(vis(p[k]));
    }
    var t = deler.join(' · ');
    return t.length > 160 ? t.slice(0, 160) + ' …' : (t || '(tomt)');
  }

  // For to lister: elementene i a som ikke finnes likt i b. Det er de kunden
  // maa se for aa velge; resten er likt i begge versjonene.
  function ulike(a, b) {
    var i, finnes = {}, ut = [];
    for (i = 0; i < b.length; i++) finnes[JSON.stringify(b[i])] = 1;
    for (i = 0; i < a.length; i++) if (!finnes[JSON.stringify(a[i])]) ut.push(post(a[i]));
    return ut;
  }
  function beskriv(v, annen) {
    if (Object.prototype.toString.call(v) === '[object Array]' && Object.prototype.toString.call(annen) === '[object Array]') {
      var u = ulike(v, annen);
      return v.length + (v.length === 1 ? ' element' : ' elementer') + (u.length ? '. Bare her: ' + u.slice(0, 3).join('; ') + (u.length > 3 ? ' …' : '') : '. Samme elementer, annen rekkefølge.');
    }
    return vis(v);
  }

  function knapp(tekst, hoved) {
    var b = doc.createElement('button');
    b.type = 'button';
    b.textContent = tekst;
    if (hoved) b.className = 'okf__hoved';
    return b;
  }

  function apne(o) {
    stil();
    var konflikter = o.konflikter || [];
    var mine = o.mine || {};
    var navnFor = o.navn || function (fil, n) { return n; };
    var forrigeFokus = doc.activeElement;

    return new Promise(function (ferdig) {
      var lag = doc.createElement('div');
      lag.className = 'okf';
      var boks = doc.createElement('div');
      boks.className = 'okf__boks';
      boks.setAttribute('role', 'dialog');
      boks.setAttribute('aria-modal', 'true');
      boks.setAttribute('aria-labelledby', 'okf-tittel');
      var h = doc.createElement('h2');
      h.id = 'okf-tittel';
      h.textContent = 'Noen andre har publisert i mellomtiden';
      var p = doc.createElement('p');
      p.textContent = 'Ingenting er lagret ennå, og endringene dine ligger fortsatt i denne fanen. Velg hva som skal stå, så publiserer vi valget ditt.';
      boks.appendChild(h);
      boks.appendChild(p);

      var nr = 0;
      for (var i = 0; i < konflikter.length; i++) {
        var k = konflikter[i];
        for (var j = 0; j < k.nokler.length; j++) {
          var n = k.nokler[j];
          var fs = doc.createElement('fieldset');
          var lg = doc.createElement('legend');
          lg.textContent = navnFor(k.fil, n);
          fs.appendChild(lg);
          var navn = 'okf-' + (nr++);
          var minV = (mine[k.fil] || {})[n], deresV = (k.naa || {})[n];
          var par = [['mine', 'Min versjon', beskriv(minV, deresV)], ['deres', 'Publisert nå', beskriv(deresV, minV)]];
          for (var q = 0; q < par.length; q++) {
            var l = doc.createElement('label');
            var r = doc.createElement('input');
            r.type = 'radio';
            r.name = navn;
            r.value = par[q][0];
            r.setAttribute('data-fil', k.fil);
            r.setAttribute('data-nokkel', n);
            if (q === 0) r.checked = true;
            var tx = doc.createElement('span');
            var b = doc.createElement('strong');
            b.textContent = par[q][1];
            var vv = doc.createElement('span');
            vv.className = 'okf__verdi';
            vv.textContent = par[q][2];
            tx.appendChild(b);
            tx.appendChild(vv);
            l.appendChild(r);
            l.appendChild(tx);
            fs.appendChild(l);
          }
          boks.appendChild(fs);
        }
      }
      if (!nr) {
        var p2 = doc.createElement('p');
        p2.textContent = 'Siden ble endret flere ganger mens vi publiserte. Prøv igjen.';
        boks.appendChild(p2);
      }

      var rad = doc.createElement('div');
      rad.className = 'okf__knapper';
      var avbryt = knapp('Avbryt', false);
      var ok = knapp(nr ? 'Publiser valget' : 'Prøv igjen', true);
      rad.appendChild(avbryt);
      rad.appendChild(ok);
      boks.appendChild(rad);
      lag.appendChild(boks);
      doc.body.appendChild(lag);

      function lukk(svar) {
        doc.removeEventListener('keydown', tast, true);
        if (lag.parentNode) lag.parentNode.removeChild(lag);
        if (forrigeFokus && forrigeFokus.focus) { try { forrigeFokus.focus(); } catch (e) {} }
        ferdig(svar);
      }
      function tast(e) {
        if (e.key === 'Escape') { e.preventDefault(); lukk(null); }
        if (e.key === 'Tab') {
          var f = boks.querySelectorAll('input:checked,button');
          var forste = f[0], siste = f[f.length - 1];
          if (e.shiftKey && doc.activeElement === forste) { e.preventDefault(); siste.focus(); }
          else if (!e.shiftKey && doc.activeElement === siste) { e.preventDefault(); forste.focus(); }
        }
      }
      doc.addEventListener('keydown', tast, true);
      avbryt.addEventListener('click', function () { lukk(null); });
      ok.addEventListener('click', function () {
        var valg = {};
        var valgte = boks.querySelectorAll('input:checked');
        for (var i = 0; i < valgte.length; i++) {
          var f = valgte[i].getAttribute('data-fil');
          (valg[f] = valg[f] || {})[valgte[i].getAttribute('data-nokkel')] = valgte[i].value;
        }
        lukk(valg);
      });
      var forste = boks.querySelector('input');
      (forste || ok).focus();
    });
  }

  // Fjerner felt der kunden valgte den publiserte versjonen: de skal ikke
  // sendes, og det som ligger publisert blir staaende.
  function anvend(edits, fil, valg) {
    var ut = {};
    var v = (valg && valg[fil]) || {};
    for (var k in edits) {
      if (Object.prototype.hasOwnProperty.call(edits, k) && v[k] !== 'deres') ut[k] = edits[k];
    }
    return ut;
  }

  // Publisert foerst naar den bygde siden viser riktig versjon: bygget skriver
  // /admin/revisjoner.json, og den skal ha revisjonene publiseringen ga. Svarer
  // true naar det stemmer, false naar tiden gaar ut eller ingen av filene
  // finnes i bygget (da kan flaten bare vise et anslag).
  function ventPaaLevering(revisjoner, o) {
    o = o || {};
    var slutt = Date.now() + (o.maks || 180000);
    var hvert = o.hvert || 5000;
    return new Promise(function (ferdig) {
      function igjen() { if (Date.now() > slutt) ferdig(false); else setTimeout(sjekk, hvert); }
      function sjekk() {
        rot.fetch('/admin/revisjoner.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          var kjente = 0, like = 0;
          for (var f in revisjoner || {}) {
            if (j && Object.prototype.hasOwnProperty.call(j, f)) { kjente++; if (j[f] === revisjoner[f]) like++; }
          }
          if (!kjente) return ferdig(false);
          if (like === kjente) return ferdig(true);
          igjen();
        }, igjen);
      }
      sjekk();
    });
  }

  rot.oppskalertKonflikt = { vis: apne, anvend: anvend, tekst: vis, ventPaaLevering: ventPaaLevering };
})(typeof window !== 'undefined' ? window : this);
