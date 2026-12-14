// En redigerbar side skal alltid ha en synlig «Logg inn» (data-admin-login).
// Uten den aapnes admin bare ved aa skrive «admin» paa tastaturet eller trykke
// fem ganger paa kredittlinja, og det vet verken kunden eller Aleksander i
// farten. Kom fra Vertical Decisions 2026-12-14: knappen hadde aldri vaert der.
import { malFiler } from '../_hjelpere.mjs';

const SIDENOKKEL = /\bdata-page-key\s*=/;
const LOGG_INN = /\bdata-admin-login\b/;
const KOMMENTAR = /<!--[\s\S]*?-->/g;

export default {
  navn: 'logg-inn-knapp',
  alvor: 'feil',
  sjekk: (p) => {
    const funn = [];
    for (const fil of malFiler(p)) {
      const kode = fil.tekst.replace(KOMMENTAR, '');
      if (!SIDENOKKEL.test(kode) || LOGG_INN.test(kode)) continue;
      const i = fil.tekst.search(/<\/footer>/i);
      funn.push({
        fil: fil.sti,
        linje: i < 0 ? 0 : fil.tekst.slice(0, i).split('\n').length,
        melding: 'Siden mangler synlig «Logg inn». Legg <button type="button" data-admin-login>Logg inn</button> i bunnteksten.'
      });
    }
    return funn;
  }
};
