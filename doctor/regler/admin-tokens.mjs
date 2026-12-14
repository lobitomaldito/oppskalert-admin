// doctor/regler/admin-tokens.mjs
const KREVDE = ['--adm-aksent', '--adm-flate', '--adm-tekst', '--adm-fare', '--adm-ok'];

export default {
  navn: 'admin-tokens',
  alvor: 'feil',
  sjekk: (p) => {
    // Uten en eneste mal er prosjektet ingen nettside, og da har regelen
    // ingenting aa uttale seg om. Pakkens eget repo er et slikt prosjekt:
    // det er verktoyet, ikke en kundeside.
    const htmlFiler = p.filer.filter((f) => f.sti.endsWith('.html'));
    if (htmlFiler.length === 0) return [];

    // editor/edit.css definerer de fem variablene som fallback, saa en side som
    // glemmer aa sette dem faar en brukbar bar i stedet for en usynlig. Den er
    // motorens egen fil og aldri en sides token-fil, saa den skal ikke telle
    // som kandidat: ellers melder regelen at motorens fallback ikke er lenket.
    const cssFiler = p.filer.filter((f) => f.sti.endsWith('.css') && !f.sti.startsWith('editor/'));
    const definerer = cssFiler.filter((f) => KREVDE.every((v) => f.tekst.includes(v)));

    if (definerer.length === 0) {
      const alt = cssFiler.map((f) => f.tekst).join('\n');
      const mangler = KREVDE.filter((v) => !alt.includes(v));
      return [{
        fil: 'static/css/', linje: 0,
        melding: `Admin-baren mangler farger: ${mangler.join(', ')}. Sett dem i sidens :root.`
      }];
    }

    // Aa definere dem holder ikke. Er fila ikke lenket fra noen mal, laster
    // nettleseren den aldri, og admin-baren kjorer paa fallbackene i edit.css.
    // Regelen meldte OK paa noeyaktig det tilfellet den finnes for.
    const html = htmlFiler.map((f) => f.tekst).join('\n');
    const lenket = definerer.some((f) => {
      const navn = f.sti.split('/').pop();
      return html.includes(navn);
    });
    if (!lenket) {
      return [{
        fil: definerer[0].sti, linje: 0,
        melding: `${definerer[0].sti} definerer admin-fargene, men ingen mal lenker til den. Legg inn en <link> i <head>.`
      }];
    }

    // Publiser-knappen er tekst i --adm-flate paa --adm-aksent. Like (eller
    // nesten like) farger gir en usynlig knapp. Vertical Decisions 2026-12-14
    // hadde begge satt til samme marineblaa. Bare hex-verdier sjekkes.
    // Sidens egne filer under static/ gjelder. Kopier under research/ o.l.
    // definerer ofte de samme variablene med gamle verdier.
    const fil = definerer.find((f) => f.sti.startsWith('static/')) || definerer[0];
    const aksent = hex(verdi(fil.tekst, '--adm-aksent'));
    const flate = hex(verdi(fil.tekst, '--adm-flate'));
    if (aksent && flate && kontrast(aksent, flate) < 2) {
      return [{
        fil: fil.sti, linje: fil.tekst.slice(0, fil.tekst.indexOf('--adm-aksent')).split('\n').length,
        melding: `--adm-aksent og --adm-flate er for like (kontrast ${kontrast(aksent, flate).toFixed(1)}:1), saa Publiser-knappen i admin blir usynlig. Bruk sidens aksentfarge, med minst 2:1 mot --adm-flate.`
      }];
    }
    return [];
  }
};

function verdi(css, navn) {
  const m = css.match(new RegExp(navn + '\\s*:\\s*([^;}]+)'));
  return m ? m[1].trim() : null;
}

function hex(v) {
  const m = v && v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// WCAG-kontrast mellom to rgb-trippel.
function kontrast(a, b) {
  const lys = (rgb) => {
    const [r, g, bl] = rgb.map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [l1, l2] = [lys(a), lys(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
