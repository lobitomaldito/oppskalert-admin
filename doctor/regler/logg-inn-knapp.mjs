// En redigerbar side skal alltid ha en synlig «Logg inn» (data-admin-login).
// Uten den aapnes admin bare ved aa skrive «admin» paa tastaturet eller trykke
// fem ganger paa kredittlinja, og det vet verken kunden eller Aleksander i
// farten. Kom fra Vertical Decisions 2026-12-14: knappen hadde aldri vaert der.
//
// Redigerbar betyr data-page-key, data-edit* eller /admin/edit.js. Egen
// filliste i stedet for malFiler: kunden kan lande paa 404 og paa
// innleggssidene (_*.html) og skal kunne logge inn der ogsaa. psykologengan.no
// ble lansert 2026-12-18 uten knapp, og innloggingsmailen viste til ?edit.
import { EDIT_SKRIPT } from './edit-skript.mjs';

const REDIGERBAR = /\bdata-(?:page-key|edit)\b/;
const LOGG_INN = /\bdata-admin-login\b/;
const KOMMENTAR = /<!--[\s\S]*?-->/g;

export default {
  navn: 'logg-inn-knapp',
  alvor: 'feil',
  sjekk: (p) => {
    const funn = [];
    for (const fil of p.filer) {
      if (!fil.sti.startsWith('templates/') || !fil.sti.endsWith('.html')) continue;
      const kode = fil.tekst.replace(KOMMENTAR, '');
      if (!(REDIGERBAR.test(kode) || EDIT_SKRIPT.test(kode)) || LOGG_INN.test(kode)) continue;
      const i = fil.tekst.search(/<\/footer>/i);
      funn.push({
        fil: fil.sti,
        linje: i < 0 ? 0 : fil.tekst.slice(0, i).split('\n').length,
        melding: 'Siden mangler synlig «Logg inn». Legg <button type="button" class="footer__admin-link" data-admin-login>Logg inn</button> nederst i bunnteksten. Klassen gjoer den til «Logg ut» naar kunden er innlogget.'
      });
    }
    return funn;
  }
};
