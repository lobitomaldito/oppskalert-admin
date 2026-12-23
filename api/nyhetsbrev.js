// Påmeldinger til nyhetsbrevet. Lagres i Supabase-tabellen nyhetsbrev og
// vises i fanen «Nyhetsbrev» i kontrollpanelet (editor/panel.js), der kunden
// kan laste dem ned og legge dem inn i tjenesten hun sender fra.
//
// To slags kall, begge POST med JSON:
//   uten pin   skjemaet på siden: epost påkrevd, sprak valgfritt («no»/«en»).
//              nettside og _t stopper roboter som i henvendelse.js.
//   med pin    kontrollpanelet. handling «liste» gir alle påmeldingene,
//              «fjern» sletter id (når noen vil av lista).
//
// Miljøvariabler: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GITHUB_REPO, ADMIN_PIN.
import { checkPin, klientIp } from './_rateLimit.mjs';
import { supabase } from './_supabase.mjs';

const MIN_UTFYLLING_MS = 1500;
const GRENSE = 5;
const VINDU_MS = 10 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Ingen formeltegn først og ingen anførselstegn, så lista er trygg å åpne i et regneark.
const EPOST = /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const FORMEL = /^[=+\-@]/;

// ponytail: telleren ligger i minnet per funksjonsinstans, som i henvendelse.js.
const teller = new Map();
export function nullstill() { teller.clear(); }
function forMange(ip) {
  const na = Date.now();
  const rad = teller.get(ip);
  if (!rad || rad.fra + VINDU_MS < na) { teller.set(ip, { fra: na, antall: 1 }); return false; }
  rad.antall++;
  return rad.antall > GRENSE;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, feil: 'Kun POST' });
  const kropp = req.body && typeof req.body === 'object' ? req.body : {};
  const side = process.env.GITHUB_REPO;
  if (!side) return res.status(500).json({ ok: false, feil: 'Mangler GITHUB_REPO på serveren.' });

  // ---------- Kontrollpanelet
  if (kropp.pin !== undefined) {
    const sjekk = checkPin(req, kropp.pin, process.env.ADMIN_PIN);
    if (!sjekk.ok) return res.status(sjekk.status).json({ ok: false, feil: sjekk.error });
    try {
      if (kropp.handling === 'liste') {
        const rader = await supabase(`nyhetsbrev?side=eq.${encodeURIComponent(side)}&order=opprettet.desc&select=id,epost,sprak,opprettet`);
        return res.status(200).json({ ok: true, pameldte: rader || [] });
      }
      if (kropp.handling === 'fjern') {
        if (!UUID.test(String(kropp.id))) return res.status(400).json({ ok: false, feil: 'Ugyldig id.' });
        await supabase(`nyhetsbrev?id=eq.${kropp.id}&side=eq.${encodeURIComponent(side)}`, { method: 'DELETE' });
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ ok: false, feil: 'Ukjent handling.' });
    } catch (e) {
      console.error('nyhetsbrev (panel):', e.message);
      return res.status(502).json({ ok: false, feil: 'Fikk ikke kontakt med lageret. Prøv igjen om litt.' });
    }
  }

  // ---------- Skjemaet på siden
  if (forMange(klientIp(req))) return res.status(429).json({ ok: false, feil: 'For mange forsøk. Prøv igjen om litt.' });
  if (kropp.nettside) return res.status(200).json({ ok: true });
  const brukt = Number(kropp._t);
  // Uten _t er skjemaet postet utenom scriptet på siden, som i henvendelse.js.
  if (!Number.isFinite(brukt)) return res.status(400).json({ ok: false, feil: 'Påmeldingen ble ikke lagret. Last siden på nytt og prøv igjen.' });
  if (brukt >= 0 && brukt < MIN_UTFYLLING_MS) return res.status(200).json({ ok: true });

  const epost = String(kropp.epost ?? '').trim().toLowerCase().slice(0, 200);
  if (!EPOST.test(epost) || FORMEL.test(epost)) return res.status(400).json({ ok: false, feil: 'Skriv inn en gyldig e-postadresse.' });
  const sprak = kropp.sprak === 'en' ? 'en' : 'no';

  try {
    // Står adressen der fra før, er det greit: svaret er det samme.
    await supabase('nyhetsbrev?on_conflict=side,epost', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({ side, epost, sprak })
    });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('nyhetsbrev:', e.message);
    return res.status(502).json({ ok: false, feil: 'Påmeldingen ble ikke lagret. Prøv igjen om litt.' });
  }
}
