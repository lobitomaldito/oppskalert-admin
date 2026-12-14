/* Forhaandsvisning (oppdrag 09).
 *
 *   oppskalertForhandsvis.vis(html, { rull, lukket })
 *
 * Viser en ren kopi av siden slik den staar naa, uten adminmarkeringer, i en
 * ramme over siden. Ingenting under endres, saa posisjon, bilder i minnet og
 * Angre er der naar hun gaar tilbake. Kopien kjoerer i en sandkasse uten
 * skjema, popup, toppnavigasjon og eget opphav, og et vaktskript stopper alt
 * som sender noe (fetch og XHR utenom GET, sendBeacon, skjema, lenker).
 */
(function () {
  'use strict';

  // Kjoerer foerst i kopien, foer sidens egne skript.
  var VAKT = '<script>(function(){' +
    'var nei=function(){return Promise.reject(new Error("forhandsvisning"))};' +
    'var f=window.fetch;window.fetch=function(u,o){var m=((o&&o.method)||(u&&u.method)||"GET").toUpperCase();return m==="GET"||m==="HEAD"?f.apply(this,arguments):nei()};' +
    'var s=XMLHttpRequest.prototype.send,op=XMLHttpRequest.prototype.open;' +
    'XMLHttpRequest.prototype.open=function(m){this.__m=String(m).toUpperCase();return op.apply(this,arguments)};' +
    'XMLHttpRequest.prototype.send=function(){if(this.__m!=="GET"&&this.__m!=="HEAD")return;return s.apply(this,arguments)};' +
    'if(navigator.sendBeacon)navigator.sendBeacon=function(){return false};' +
    'document.addEventListener("submit",function(e){e.preventDefault();e.stopImmediatePropagation()},true);' +
    'document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");if(h.charAt(0)==="#")return;e.preventDefault()},true);' +
    '})();<\/script>';

  function rull(andel) {
    return '<script>addEventListener("load",function(){var h=document.documentElement.scrollHeight-innerHeight;scrollTo(0,Math.max(0,h*' + (+andel || 0) + '))})<\/script>';
  }

  var aapen = null;

  function vis(html, o) {
    o = o || {};
    if (aapen) return;
    var stor = window.innerWidth >= 900;
    var lagret = window.scrollY;
    var forrigeFokus = o.fokus || document.activeElement;

    var lag = document.createElement('div');
    lag.className = 'adm-forh';
    lag.setAttribute('role', 'dialog');
    lag.setAttribute('aria-modal', 'true');
    lag.setAttribute('aria-label', 'Forhåndsvisning');
    lag.innerHTML =
      '<div class="adm-forh__topp">' +
        '<button type="button" class="adm__btn adm__btn--primary" data-forh="lukk">← Tilbake til redigering</button>' +
        '<p class="adm-forh__tekst">Slik ser siden ut med endringene dine. Ingenting er publisert.</p>' +
        (stor ? '<div class="adm-forh__valg" role="group" aria-label="Bredde">' +
          '<button type="button" class="adm__btn" data-forh="mobil" aria-pressed="false">Mobil</button>' +
          '<button type="button" class="adm__btn" data-forh="pc" aria-pressed="true">PC</button>' +
        '</div>' : '') +
      '</div>' +
      '<div class="adm-forh__flate"><iframe class="adm-forh__ramme" title="Forhåndsvisning av siden" sandbox="allow-scripts"></iframe></div>';

    var ramme = lag.querySelector('iframe');
    var kilde = html.replace(/<head([^>]*)>/i, function (m) { return m + VAKT; })
      .replace(/<\/body>/i, rull(o.rull) + '</body>');
    ramme.srcdoc = kilde;

    function bredde(mobil) {
      lag.classList.toggle('adm-forh--mobil', mobil);
      [].forEach.call(lag.querySelectorAll('[data-forh="mobil"],[data-forh="pc"]'), function (b) {
        b.setAttribute('aria-pressed', String((b.getAttribute('data-forh') === 'mobil') === mobil));
      });
    }
    bredde(!stor);

    function lukk() {
      document.removeEventListener('keydown', tast, true);
      lag.remove();
      document.documentElement.classList.remove('adm-forh-aapen');
      window.scrollTo(0, lagret);
      aapen = null;
      if (forrigeFokus && forrigeFokus.focus) forrigeFokus.focus();
      if (o.lukket) o.lukket();
    }
    function tast(e) {
      if (e.key === 'Escape') { e.preventDefault(); lukk(); }
      // Fokus blir i dialogen: Tab fra siste knapp gaar til foerste.
      if (e.key === 'Tab') {
        var k = [].slice.call(lag.querySelectorAll('button, iframe'));
        var i = k.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); k[k.length - 1].focus(); }
        else if (!e.shiftKey && i === k.length - 1) { e.preventDefault(); k[0].focus(); }
      }
    }
    lag.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-forh]');
      if (!b) return;
      var h = b.getAttribute('data-forh');
      if (h === 'lukk') lukk();
      else bredde(h === 'mobil');
    });
    document.addEventListener('keydown', tast, true);
    document.documentElement.classList.add('adm-forh-aapen');
    document.body.appendChild(lag);
    lag.querySelector('[data-forh="lukk"]').focus();
    aapen = { lukk: lukk, ramme: ramme };
  }

  window.oppskalertForhandsvis = { vis: vis, lukk: function () { if (aapen) aapen.lukk(); } };
})();
