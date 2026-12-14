// Historikk for dev-serveren (oppdrag 10). Produksjon leser Git
// (api/historikk.js). Lokalt huskes hver versjon av content/<side>.json i
// minnet fra serveren startet, med samme svarform og samme kontroller.
import { createHash } from 'node:crypto';
import { blobSha } from '../api/_git.mjs';
import { ANTALL, sjekkForesporsel, siderFraMelding } from '../api/historikk.js';

// Oeyeblikksbildet ved oppstart er ingen endring, og telles ikke i alle().
export const OPPSTART = 'Slik siden var da dev-serveren startet';

export function devHistorikk() {
  const filer = new Map(); // sti -> [{ versjon, dato, melding, tekst }], nyeste foerst
  let n = 0;
  return {
    noter(sti, tekst, melding) {
      const liste = filer.get(sti) || [];
      if (liste[0] && liste[0].tekst === tekst) return;
      liste.unshift({ versjon: createHash('sha1').update(`${++n}\0${tekst}`).digest('hex'), dato: new Date().toISOString(), melding, tekst });
      filer.set(sti, liste);
    },
    alle() {
      const ut = [];
      for (const liste of filer.values()) liste.filter((v) => v.melding !== OPPSTART).forEach((v) => ut.push({ dato: v.dato, sider: siderFraMelding(v.melding), melding: v.melding }));
      ut.sort((a, b) => b.dato.localeCompare(a.dato));
      return { status: 200, kropp: { ok: true, endringer: ut.slice(0, ANTALL) } };
    },
    svar(side, versjon) {
      const feil = sjekkForesporsel(side, versjon);
      if (feil) return { status: 400, kropp: { ok: false, error: feil } };
      const liste = (filer.get(`content/${side}.json`) || []).slice(0, ANTALL);
      if (versjon === undefined) return { status: 200, kropp: { ok: true, versjoner: liste.map((v) => ({ versjon: v.versjon, dato: v.dato, melding: v.melding })) } };
      const v = liste.find((x) => x.versjon === versjon);
      if (!v) return { status: 404, kropp: { ok: false, error: 'Fant ikke den versjonen av siden.' } };
      let innhold = {};
      try { innhold = JSON.parse(v.tekst); } catch { /* oedelagt fil: vises som tom, som i bygget */ }
      return { status: 200, kropp: { ok: true, versjon, innhold, revisjon: blobSha(v.tekst) } };
    }
  };
}
