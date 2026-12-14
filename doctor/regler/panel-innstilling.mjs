// data-panel-innstilling (oppdrag 12) kjenner bare fire verdier. En skrivefeil
// gir ingen fane, og kunden finner ikke feltet i Innstillinger.
import { malFiler } from '../_hjelpere.mjs';
import { INNSTILLINGER } from '../../build/panel.mjs';

const MERKE = /data-panel-innstilling\s*=\s*["']([^"']*)["']/g;

export default {
  navn: 'panel-innstilling',
  alvor: 'varsel',
  sjekk: (p) => {
    const funn = [];
    for (const fil of malFiler(p)) {
      for (const m of fil.tekst.matchAll(MERKE)) {
        if (INNSTILLINGER[m[1]]) continue;
        funn.push({
          fil: fil.sti,
          linje: fil.tekst.slice(0, m.index).split('\n').length,
          melding: `Ukjent data-panel-innstilling="${m[1]}". Bruk ${Object.keys(INNSTILLINGER).join(', ')}.`
        });
      }
    }
    return funn;
  }
};
