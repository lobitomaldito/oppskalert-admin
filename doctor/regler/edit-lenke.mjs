// data-edit-lenke="tel:telefon" lar en lenke faa href fra et felt (bake.mjs).
// Feil: merket har feil form, og lenken ville staatt med gammelt nummer.
// Varsel: en tel:- eller mailto:-lenke med redigerbar tekst uten merket. Endrer
// kunden teksten, ringer knappen fortsatt det gamle nummeret.
import { malFiler } from '../_hjelpere.mjs';
import { LENKE } from '../../build/bake.mjs';

const MERKE = /data-edit-lenke\s*=\s*["']([^"']*)["']/g;
const LENKER = /<a\b([^>]*\bhref\s*=\s*["'](?:tel|mailto):[^>]*)>([\s\S]*?)<\/a>/gi;
const linje = (tekst, i) => tekst.slice(0, i).split('\n').length;

export default {
  navn: 'edit-lenke',
  alvor: 'varsel',
  sjekk: (p) => {
    const funn = [];
    for (const fil of malFiler(p)) {
      for (const m of fil.tekst.matchAll(MERKE)) {
        if (LENKE.test(m[1])) continue;
        funn.push({ alvor: 'feil', fil: fil.sti, linje: linje(fil.tekst, m.index),
          melding: `Ugyldig data-edit-lenke="${m[1]}". Bruk "tel:<felt>" eller "mailto:<felt>", for eksempel "tel:telefon".` });
      }
      for (const m of fil.tekst.matchAll(LENKER)) {
        const redigerbar = /\bdata-edit\s*=/.test(m[1]) || /\bdata-edit\s*=/.test(m[2]);
        if (!redigerbar || /\bdata-edit-lenke\s*=/.test(m[1])) continue;
        funn.push({ fil: fil.sti, linje: linje(fil.tekst, m.index),
          melding: 'Lenken har redigerbar tekst, men href følger ikke med. Legg til data-edit-lenke="tel:<felt>" eller "mailto:<felt>" på <a>.' });
      }
    }
    return funn;
  }
};
