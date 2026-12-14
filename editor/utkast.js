/* oppskalert-admin: utkast i denne fanen (sessionStorage).
 *
 * Felles vern mot tap av arbeid for direkteredigering, kontrollpanelet og
 * samlinger. Lastes bare for en innlogget admin: edit.js henter den etter at
 * PIN-en er verifisert, og panel.html og samling.html er bare for admin.
 * En vanlig besoekende laster den aldri.
 *
 * Hva den dekker: omlasting og navigering i samme fane. Hva den IKKE dekker:
 * lukket fane, annen enhet, privat modus som toemmes, full lagringsplass.
 * Det skal flaten si til kunden foer arbeidet forlates (se KONTRAKT.md).
 *
 *   var u = oppskalertUtkast.lag({
 *     side: 'index', modul: 'side',          // nettsted og spraak leses fra siden
 *     liste: 'show', element: 'slug',        // valgfritt, for lister og innlegg
 *     skjema: 1,                             // flatens egen skjemaversjon
 *     grunn: 'revisjon',                     // grunnrevisjon innholdet bygger paa
 *     felt: ['tittel', 'ingress'],           // tillatte felt, eller function (navn)
 *     onStatus: function (status, info) {}   // 'ulagret' | 'lokal' | 'feil' | 'tom'
 *   });
 *   var gammelt = u.les();       // { felt, tid, grunn, endring } eller null
 *   u.endre('tittel', '...');    // i minnet straks, i fanen innen 500 ms
 *   var sendt = u.innsendt();    // det som sendes til /api/save
 *   u.bekreft(sendt);            // etter godkjent lagring: rydder bare det som ble sendt
 *   u.forkast();
 *
 *   oppskalertUtkast.loggUt()    // spoer hvis noe er ulagret, rydder alle utkast ved ja
 *
 * Aldri lagret: PIN, passord, token, bildedata (data:-adresser), felt som ikke
 * er tillatt. Utkast eldre enn maksAlder (standard 8 timer), med annen
 * skjemaversjon eller oedelagt JSON forkastes ved lesing.
 */
(function (rot) {
  'use strict';

  var PREFIKS = 'oppskalert-utkast:v1:';
  var FORMAT = 1;
  var VENT = 500;
  var MAKS_ALDER = 8 * 60 * 60 * 1000;
  var MAKS_STORRELSE = 200 * 1024;
  var FORBUDT = /^(pin|passord|password|token|secret|hemmelig)$/i;

  var instanser = [];

  function lager() {
    try { return rot.sessionStorage || null; } catch (e) { return null; }
  }

  function kopi(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function lik(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // Gyldig verdi: tekst, tall, sann/usann, null, eller lister og objekter av
  // det samme, maks fire nivaaer. Ingen funksjoner, ingen DOM-noder.
  function gyldig(v, dybde) {
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return true;
    if (dybde > 4 || typeof v !== 'object') return false;
    if (Object.prototype.toString.call(v) === '[object Array]') {
      for (var i = 0; i < v.length; i++) if (!gyldig(v[i], dybde + 1)) return false;
      return true;
    }
    // Bare rene objekter. Sjekket paa formen, ikke mot Object.prototype, saa et
    // objekt fra en annen ramme (iframe, testkontekst) ogsaa godtas.
    var proto = Object.getPrototypeOf(v);
    if (Object.prototype.toString.call(v) !== '[object Object]' || (proto !== null && Object.getPrototypeOf(proto) !== null)) return false;
    for (var k in v) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      if (FORBUDT.test(k) || !gyldig(v[k], dybde + 1)) return false;
    }
    return true;
  }

  // Bildedata hoerer ikke hjemme i sessionStorage: for stort, og en ny fil maa
  // velges paa nytt etter omlasting (KONTRAKT.md). Teller dem saa flaten kan si fra.
  // Bare ekte data-adresser (data:image/png;base64,...). Vanlig tekst som
  // «Nøkkeldata: 12» skal lagres som annen tekst.
  var DATAADRESSE = /data:[a-z]+\/[\w.+-]+;base64,/i;
  function harBildedata(v) { return DATAADRESSE.test(JSON.stringify(v)); }

  function nokkel(o) {
    var deler = [o.nettsted, o.sprak, o.side, o.modul, o.liste || '', o.element || ''];
    for (var i = 0; i < deler.length; i++) deler[i] = encodeURIComponent(String(deler[i]));
    return PREFIKS + deler.join('|');
  }

  // Leser og validerer ett lagret utkast. Ugyldig, utloept eller fra en annen
  // skjemaversjon fjernes, saa det aldri dukker opp igjen.
  function lesRaa(ls, k, skjema, naa, maksAlder) {
    var raa;
    try { raa = ls.getItem(k); } catch (e) { return { grunn: 'utilgjengelig' }; }
    if (raa == null) return null;
    var d;
    try { d = JSON.parse(raa); } catch (e) { d = null; }
    var feil = !d || typeof d !== 'object' || d.v !== FORMAT || typeof d.tid !== 'number' || !d.felt || typeof d.felt !== 'object' ? 'oedelagt'
      : d.skjema !== skjema ? 'skjema'
      : naa - d.tid > maksAlder || d.tid > naa + 60000 ? 'utloept'
      : null;
    if (feil) {
      try { ls.removeItem(k); } catch (e) {}
      return { grunn: feil };
    }
    return { data: d };
  }

  function lag(o) {
    o = o || {};
    var dok = rot.document;
    var opt = {
      nettsted: o.nettsted != null ? o.nettsted : (rot.location ? rot.location.host : ''),
      sprak: o.sprak != null ? o.sprak : (dok && dok.documentElement ? dok.documentElement.lang || '' : ''),
      side: o.side || '', modul: o.modul || 'side', liste: o.liste, element: o.element
    };
    var k = nokkel(opt);
    var ls = o.lager !== undefined ? o.lager : lager();
    var naa = o.naa || function () { return Date.now(); };
    var timer = o.timer || { sett: function (f, ms) { return setTimeout(f, ms); }, fjern: function (t) { clearTimeout(t); } };
    var skjema = o.skjema == null ? 1 : o.skjema;
    var maksAlder = o.maksAlder || MAKS_ALDER;
    var tillatt = typeof o.felt === 'function' ? o.felt
      : o.felt ? function (n) { return o.felt.indexOf(n) !== -1; }
      : function () { return true; };
    var onStatus = o.onStatus || function () {};

    var felt = {};          // gjeldende endringer, i minnet
    var bildeFelt = {};     // felt som har bildedata og bare finnes i minnet
    var endret = {};        // felt endret siden siste skriving til fanen
    var endring = 0;        // lokalt endringsnummer, stiger for hver endring
    var grunn = o.grunn;
    var ventende = null;
    var status = 'tom';

    function settStatus(s, info) { status = s; onStatus(s, info || {}); }

    function skriv() {
      if (ventende) { timer.fjern(ventende); ventende = null; }
      if (!ls) { settStatus('feil', { grunn: 'utilgjengelig' }); return false; }
      var navn = Object.keys(felt);
      if (!navn.length) {
        try { ls.removeItem(k); } catch (e) {}
        endret = {};
        settStatus('tom');
        return true;
      }
      // En annen instans med samme noekkel (samme fane, en annen flate eller
      // side) kan ha skrevet siden sist. Feltene den har, og som ikke er
      // endret her, beholdes, saa ingen av dem overskriver den andre stille.
      var eksisterende = lesRaa(ls, k, skjema, naa(), maksAlder);
      var lagret = {};
      if (eksisterende && eksisterende.data && eksisterende.data.endring > endring) {
        var deres = eksisterende.data.felt;
        for (var dn in deres) if (!endret[dn] && tillatt(dn)) { felt[dn] = deres[dn]; }
        endring = eksisterende.data.endring;
      }
      var bilder = 0;
      for (var n in felt) {
        if (harBildedata(felt[n])) { bilder++; continue; }
        lagret[n] = felt[n];
      }
      endring++;
      var kropp = JSON.stringify({ v: FORMAT, skjema: skjema, tid: naa(), grunn: grunn, endring: endring, side: opt.side, felt: lagret });
      if (kropp.length > MAKS_STORRELSE) { settStatus('feil', { grunn: 'for-stort' }); return false; }
      try { ls.setItem(k, kropp); } catch (e) {
        settStatus('feil', { grunn: 'full', melding: String(e && e.name) });
        return false;
      }
      endret = {};
      settStatus('lokal', { bilderIkkeLagret: bilder, tid: naa() });
      return true;
    }

    var api = {
      nokkel: k,

      // Det som ligger i fanen fra foer, eller null. { grunn } forteller
      // hvorfor et utkast ble forkastet ('utloept', 'skjema', 'oedelagt').
      les: function () {
        if (!ls) return null;
        var r = lesRaa(ls, k, skjema, naa(), maksAlder);
        if (!r) return null;
        if (!r.data) return { forkastet: r.grunn };
        var ut = {};
        for (var n in r.data.felt) if (tillatt(n) && !FORBUDT.test(n) && gyldig(r.data.felt[n], 0)) ut[n] = r.data.felt[n];
        return { felt: ut, tid: r.data.tid, grunn: r.data.grunn, endring: r.data.endring, side: r.data.side };
      },

      // Tar et lagret utkast inn som gjeldende arbeid (kunden valgte Fortsett).
      gjenoppta: function (lest) {
        if (!lest || !lest.felt) return false;
        felt = kopi(lest.felt);
        endring = lest.endring || 0;
        if (lest.grunn !== undefined) grunn = lest.grunn;
        settStatus('lokal', { tid: lest.tid });
        return true;
      },

      endre: function (navn, verdi) {
        if (!tillatt(navn) || FORBUDT.test(navn)) return false;
        if (!gyldig(verdi, 0)) return false;
        felt[navn] = kopi(verdi);
        endret[navn] = true;
        if (harBildedata(verdi)) bildeFelt[navn] = true; else delete bildeFelt[navn];
        settStatus('ulagret');
        if (ventende) timer.fjern(ventende);
        ventende = timer.sett(skriv, VENT);
        return true;
      },

      endreMange: function (obj) {
        var ok = true;
        for (var n in obj) if (Object.prototype.hasOwnProperty.call(obj, n)) ok = api.endre(n, obj[n]) && ok;
        return ok;
      },

      fjernFelt: function (navn) {
        delete felt[navn];
        delete bildeFelt[navn];
        endret[navn] = true;
        return skriv();
      },

      // Skriver ventende endringer med en gang. Kalles foer navigasjon.
      lagreNaa: function () { return ventende || status === 'ulagret' ? skriv() : status !== 'feil'; },

      forkast: function () {
        if (ventende) { timer.fjern(ventende); ventende = null; }
        felt = {}; bildeFelt = {}; endret = {};
        if (ls) { try { ls.removeItem(k); } catch (e) {} }
        settStatus('tom');
      },

      // Et oeyeblikksbilde av det som sendes til publisering.
      innsendt: function () { return { felt: kopi(felt), endring: endring }; },

      // Godkjent lagring: fjerner bare felt som fortsatt har den innsendte
      // verdien. Endret kunden noe mens lagringen gikk, blir det staaende.
      bekreft: function (sendt) {
        if (!sendt || !sendt.felt) return;
        for (var n in sendt.felt) {
          if (Object.prototype.hasOwnProperty.call(felt, n) && lik(felt[n], sendt.felt[n])) {
            delete felt[n]; delete bildeFelt[n]; endret[n] = true;
          }
        }
        skriv();
      },

      settGrunn: function (g) { grunn = g; },
      harUlagret: function () { return Object.keys(felt).length > 0; },
      harBilderIMinnet: function () { return Object.keys(bildeFelt).length > 0; },
      // Arbeid som ikke overlever en omlasting: fanen avviste skrivingen,
      // eller et nytt bilde finnes bare i minnet.
      utrygt: function () { return status === 'feil' || Object.keys(bildeFelt).length > 0; },
      felt: function () { return kopi(felt); },
      status: function () { return status; },
      avslutt: function () {
        api.lagreNaa();
        for (var i = 0; i < instanser.length; i++) if (instanser[i] === api) instanser.splice(i, 1);
      }
    };
    instanser.push(api);
    return api;
  }

  function lagreAlle() { for (var i = 0; i < instanser.length; i++) instanser[i].lagreNaa(); }
  function noeUlagret() {
    for (var i = 0; i < instanser.length; i++) if (instanser[i].harUlagret()) return true;
    return false;
  }
  function noeUtrygt() {
    for (var i = 0; i < instanser.length; i++) if (instanser[i].utrygt()) return true;
    return false;
  }

  // Alle utkast i fanen, ogsaa fra andre sider. Brukes ved utlogging.
  function alleNokler(ls) {
    var ut = [];
    if (!ls) return ut;
    try { for (var i = 0; i < ls.length; i++) { var n = ls.key(i); if (n && n.indexOf(PREFIKS) === 0) ut.push(n); } } catch (e) {}
    return ut;
  }

  // Bekreftet utlogging rydder alle lokale utkast. Med ulagret arbeid spoer
  // den foerst. Returnerer true naar utloggingen kan fortsette.
  function loggUt(o) {
    o = o || {};
    var ls = o.lager !== undefined ? o.lager : lager();
    var spor = o.spor || function (t) { return rot.confirm(t); };
    var nokler = alleNokler(ls);
    if ((noeUlagret() || nokler.length) && !spor(o.tekst || 'Du har endringer som ikke er publisert. Logger du ut, slettes de fra denne fanen. Logge ut likevel?')) return false;
    for (var i = 0; i < nokler.length; i++) { try { ls.removeItem(nokler[i]); } catch (e) {} }
    for (var j = 0; j < instanser.length; j++) instanser[j].forkast();
    return true;
  }

  // Fjerner utloepte og oedelagte utkast fra fanen.
  function rydd(o) {
    o = o || {};
    var ls = o.lager !== undefined ? o.lager : lager();
    var naa = (o.naa || function () { return Date.now(); })();
    var maks = o.maksAlder || MAKS_ALDER;
    var nokler = alleNokler(ls);
    for (var i = 0; i < nokler.length; i++) {
      var d = null;
      try { d = JSON.parse(ls.getItem(nokler[i])); } catch (e) {}
      if (!d || typeof d.tid !== 'number' || naa - d.tid > maks) { try { ls.removeItem(nokler[i]); } catch (e) {} }
    }
  }

  // Navigasjonsvakt: skriver ventende endringer naar fanen skjules eller
  // forlates. Nettleseren spoer bare naar arbeid faktisk gaar tapt ved
  // omlasting (avvist skriving, bilde i minnet). Et utkast som ligger trygt i
  // fanen, tilbys igjen etter omlasting, saa der er spoersmaalet bare stoey.
  if (rot.addEventListener) {
    rot.addEventListener('pagehide', lagreAlle);
    if (rot.document) {
      rot.document.addEventListener('visibilitychange', function () {
        if (rot.document.visibilityState === 'hidden') lagreAlle();
      });
    }
    rot.addEventListener('beforeunload', function (e) {
      lagreAlle();
      if (!noeUtrygt()) return;
      e.preventDefault();
      e.returnValue = '';
      return '';
    });
  }

  rot.oppskalertUtkast = {
    lag: lag, loggUt: loggUt, rydd: rydd, lagreAlle: lagreAlle, noeUlagret: noeUlagret, noeUtrygt: noeUtrygt,
    PREFIKS: PREFIKS, MAKS_ALDER: MAKS_ALDER
  };
})(typeof window !== 'undefined' ? window : this);
