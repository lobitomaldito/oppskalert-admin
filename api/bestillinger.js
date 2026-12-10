// Bestillinger fra nettbutikken på kundesiden, til fanen «Bestillinger» i
// kontrollpanelet (editor/panel.js). Selve kjøpet og betalingen ligger i
// sidens eget endepunkt, som skriver radene i Supabase-tabellen bestillinger
// (status venter -> betalt). Her leses de bare, og merkes som sendt.
//
// POST med JSON og pin:
//   handling «liste»  alle betalte og sendte bestillinger, nyeste først
//   handling «sendt»  merker id som sendt
//
// Miljøvariabler: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GITHUB_REPO, ADMIN_PIN.
import { checkPin } from './_rateLimit.mjs';
import { supabase } from './_supabase.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FELT = 'id,ordre,status,vare,antall,belop_ore,navn,adresse,postnr,sted,epost,telefon,melding,sprak,opprettet,betalt,sendt';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, feil: 'Kun POST' });
  const kropp = req.body && typeof req.body === 'object' ? req.body : {};
  const side = process.env.GITHUB_REPO;
  if (!side) return res.status(500).json({ ok: false, feil: 'Mangler GITHUB_REPO på serveren.' });
  const sjekk = checkPin(req, kropp.pin, process.env.ADMIN_PIN);
  if (!sjekk.ok) return res.status(sjekk.status).json({ ok: false, feil: sjekk.error });

  const s = encodeURIComponent(side);
  try {
    if (kropp.handling === 'liste') {
      const rader = await supabase(`bestillinger?side=eq.${s}&status=in.(betalt,sendt)&order=betalt.desc&select=${FELT}`);
      return res.status(200).json({ ok: true, bestillinger: rader || [] });
    }
    if (kropp.handling === 'sendt') {
      if (!UUID.test(String(kropp.id))) return res.status(400).json({ ok: false, feil: 'Ugyldig id.' });
      await supabase(`bestillinger?id=eq.${kropp.id}&side=eq.${s}&status=eq.betalt`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'sendt', sendt: new Date().toISOString() })
      });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ ok: false, feil: 'Ukjent handling.' });
  } catch (e) {
    console.error('bestillinger:', e.message);
    return res.status(502).json({ ok: false, feil: 'Fikk ikke kontakt med lageret. Prøv igjen om litt.' });
  }
}
