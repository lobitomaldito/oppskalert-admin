/* Kort foerstegangsveiledning (oppdrag 09).
 *
 *   oppskalertVeiledning.vis(tvungen)
 *
 * Vises av seg selv foerste gang redigering slaas paa i denne nettleseren, og
 * fra Mer -> Vis veiledningen naar hun vil. Kan hoppes over. Det eneste som
 * lagres er at den er sett (localStorage, ingen innhold og ingen PIN).
 */
(function () {
  'use strict';

  var NOKKEL = 'oppskalert-veiledning-sett';
  var STEG = [
    ['Skriv rett på siden', 'Trykk på en tekst med stiplet ramme og skriv. Endringene lagres i denne fanen mens du jobber.'],
    ['Bytt bilder', 'Trykk på et bilde for å velge et nytt eller flytte utsnittet.'],
    ['Se før du publiserer', 'Forhåndsvis viser siden slik besøkende ser den, på mobil og PC. Ingenting publiseres.'],
    ['Publiser', 'Publiser legger endringene ut på nettsiden. Det tar omtrent et minutt. Angre og Logg ut ligger i baren og under Mer.']
  ];

  function sett() { try { return localStorage.getItem(NOKKEL) === '1'; } catch (e) { return true; } }
  function merk() { try { localStorage.setItem(NOKKEL, '1'); } catch (e) {} }

  var kort = null;

  function vis(tvungen) {
    if (kort || (!tvungen && sett())) return;
    var i = 0, forrigeFokus = document.activeElement;
    kort = document.createElement('section');
    kort.className = 'adm-veil';
    kort.setAttribute('role', 'dialog');
    kort.setAttribute('aria-labelledby', 'adm-veil-tittel');
    kort.innerHTML =
      '<p class="adm-veil__steg" aria-live="polite"></p>' +
      '<h2 class="adm-veil__tittel" id="adm-veil-tittel"></h2>' +
      '<p class="adm-veil__tekst"></p>' +
      '<div class="adm-veil__knapper">' +
        '<button type="button" class="adm__btn adm__btn--ghost" data-veil="hopp">Hopp over</button>' +
        '<button type="button" class="adm__btn adm__btn--primary" data-veil="neste"></button>' +
      '</div>';
    function tegn() {
      kort.querySelector('.adm-veil__steg').textContent = 'Steg ' + (i + 1) + ' av ' + STEG.length;
      kort.querySelector('.adm-veil__tittel').textContent = STEG[i][0];
      kort.querySelector('.adm-veil__tekst').textContent = STEG[i][1];
      kort.querySelector('[data-veil="neste"]').textContent = i === STEG.length - 1 ? 'Ferdig' : 'Neste';
    }
    function lukk() {
      merk();
      document.removeEventListener('keydown', tast, true);
      kort.remove(); kort = null;
      if (forrigeFokus && forrigeFokus.focus) forrigeFokus.focus();
    }
    function tast(e) { if (e.key === 'Escape' && kort) { e.preventDefault(); lukk(); } }
    kort.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-veil]');
      if (!b) return;
      if (b.getAttribute('data-veil') === 'hopp' || i === STEG.length - 1) return lukk();
      i++; tegn();
      kort.querySelector('[data-veil="neste"]').focus();
    });
    document.addEventListener('keydown', tast, true);
    tegn();
    document.body.appendChild(kort);
    kort.querySelector('[data-veil="neste"]').focus();
  }

  window.oppskalertVeiledning = { vis: vis, sett: sett };
})();
