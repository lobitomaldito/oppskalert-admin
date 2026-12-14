// Historikk for en vanlig side (Admin 2.0, oppdrag 10): de siste versjonene av
// content/<side>.json paa den konfigurerte grenen, og innholdet i én av dem.
//   { pin, side: 'index' }                  -> { versjoner: [{ versjon, dato, melding }] }
//   { pin, side: 'index', versjon: '<sha>' } -> { innhold, revisjon }
//   { pin, alle: true }                     -> { endringer: [{ dato, sider, melding }] }
//     Siste endringer under content/ for hele nettstedet, i ett kall mot GitHub
//     (startsiden, oppdrag 12). sider leses fra admin-meldingen «Innhold: a, b
//     (admin)», ellers null.
// Bare lesing. Gjenopprettingen lages som et utkast i nettleseren og
// publiseres med /api/save og vanlig revisjonskontroll, som en ny commit.
// Git-historikken skrives aldri om.
import { checkPin } from './_rateLimit.mjs';
import { lesHistorikk, lesFilMedRevisjon } from './_git.mjs';
import { trygSidenavn } from './_stier.mjs';

export const ANTALL = 20;

const ADMIN = /^Innhold: (.+?)(?: og \d+ bilde\(r\))? \(admin\)$/;
export function siderFraMelding(melding) {
  const m = ADMIN.exec(String(melding || ''));
  return m ? m[1].split(', ').filter((s) => trygSidenavn(s) === s) : null;
}

// Bare content/<side>.json for en vanlig side. Samlinger (content/samlinger/)
// og andre filer kan ikke naas: navnet maa vaere et rent sidenavn.
export function sjekkForesporsel(side, versjon) {
  if (typeof side !== 'string' || trygSidenavn(side) !== side) return 'Ugyldig sidenavn.';
  if (versjon !== undefined && (typeof versjon !== 'string' || !/^[0-9a-f]{7,40}$/.test(versjon))) return 'Ugyldig versjon.';
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Metoden er ikke tillatt' });
  const { pin, side, versjon } = req.body || {};

  const sjekk = checkPin(req, pin, process.env.ADMIN_PIN);
  if (!sjekk.ok) return res.status(sjekk.status).json({ ok: false, error: sjekk.error });

  const alle = req.body && req.body.alle === true && side === undefined && versjon === undefined;
  const feil = alle ? null : sjekkForesporsel(side, versjon);
  if (feil) return res.status(400).json({ ok: false, error: feil });

  const { GITHUB_REPO: repo, GITHUB_TOKEN: token, GITHUB_BRANCH: branch = 'main' } = process.env;
  if (!repo || !token) return res.status(500).json({ ok: false, error: 'Mangler GITHUB_REPO eller GITHUB_TOKEN på serveren.' });

  if (alle) {
    try {
      const liste = await lesHistorikk({ repo, branch, token, sti: 'content', antall: ANTALL });
      return res.status(200).json({ ok: true, endringer: liste.map((v) => ({ dato: v.dato, sider: siderFraMelding(v.melding), melding: v.melding })) });
    } catch (e) {
      return res.status(502).json({ ok: false, error: `Fikk ikke hentet historikken fra GitHub. Prøv igjen om litt. Teknisk: ${String(e.message || e).slice(0, 120)}` });
    }
  }

  const sti = `content/${side}.json`;
  try {
    const versjoner = await lesHistorikk({ repo, branch, token, sti, antall: ANTALL });
    if (versjon === undefined) return res.status(200).json({ ok: true, versjoner });
    // Bare versjoner fra grenens egen historikk for denne fila, aldri en
    // vilkaarlig commit (en annen gren, en annen fil).
    if (!versjoner.some((v) => v.versjon === versjon)) return res.status(404).json({ ok: false, error: 'Fant ikke den versjonen av siden.' });
    const { innhold, revisjon } = await lesFilMedRevisjon({ repo, ref: versjon, token, sti });
    return res.status(200).json({ ok: true, versjon, innhold: innhold || {}, revisjon });
  } catch (e) {
    return res.status(502).json({ ok: false, error: `Fikk ikke hentet historikken fra GitHub. Prøv igjen om litt. Teknisk: ${String(e.message || e).slice(0, 120)}` });
  }
}
