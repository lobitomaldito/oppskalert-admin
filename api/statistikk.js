// Besøkstall fra Vercel Web Analytics til kontrollpanelet (editor/panel.js).
// Vises i fanen som har data-panel-statistikk, ellers i en egen fane «Besøk».
//
// POST { pin, dager: 7 | 30 | 90 } gir:
//   { ok, dager, besokende, forrige, visninger, perDag: [{ dato, besokende }],
//     sider: [{ sti, visninger }], kilder: [{ kilde, visninger }], enheter: [{ enhet, visninger }] }
// Uten token svarer den { ok: false, kode: 'ikke-koblet' }, og panelet viser ingenting.
//
// Miljøvariabler:
//   ADMIN_PIN
//   VERCEL_STATISTIKK_TOKEN   Vercel-token med tilgang til teamet prosjektet ligger i
//   VERCEL_PROJECT_ID         settes av Vercel selv
//   STATISTIKK_DOMENE         valgfri, f.eks. «kunde.no». Ellers VERCEL_PROJECT_PRODUCTION_URL.
//                             Bare besøk på dette domenet (og www.) telles, ikke demo-adressene.
import { checkPin } from './_rateLimit.mjs';

const API = 'https://api.vercel.com';
const METRIKK = 'vercel.analytics_pageview.count';
const DAGER = [7, 30, 90];
const DOMENE = /^[a-z0-9.-]+$/;
const MINUTT = 60 * 1000;

// ponytail: mellomlager i minnet per funksjonsinstans, 10 minutter. Nok til at
// fanebytter og omlastinger ikke spør Vercel hver gang.
const lager = new Map();
let eier = null;
export function nullstill() { lager.clear(); eier = null; }

function domene() {
  const d = String(process.env.STATISTIKK_DOMENE || process.env.VERCEL_PROJECT_PRODUCTION_URL || '')
    .toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
  return DOMENE.test(d) ? d : '';
}

async function vercel(sti, token, kropp) {
  const r = await fetch(API + sti, {
    method: kropp ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(kropp ? { 'Content-Type': 'application/json' } : {}) },
    body: kropp ? JSON.stringify(kropp) : undefined
  });
  if (!r.ok) throw new Error(`Vercel ${r.status} på ${sti}`);
  return r.json();
}

// Verdien heter f.eks. vercel_analytics_pageview_count_sum eller ..._unique_visitor_id.
const tall = (rad) => {
  for (const k in rad) if (k.startsWith('vercel_')) return Number(rad[k]) || 0;
  return 0;
};

export async function hentStatistikk(dager, na = new Date()) {
  const token = process.env.VERCEL_STATISTIKK_TOKEN;
  const prosjekt = process.env.VERCEL_PROJECT_ID;
  const dom = domene();
  if (!token || !prosjekt || !dom) return null;

  if (!eier) eier = (await vercel(`/v9/projects/${encodeURIComponent(prosjekt)}`, token)).accountId;
  const scope = { type: 'project', ownerId: eier, projectIds: [prosjekt] };
  const filter = `request_hostname eq '${dom}' or request_hostname eq 'www.${dom}'`;
  const slutt = na.getTime();
  const start = slutt - dager * 24 * 60 * MINUTT;
  const sporr = (ekstra, fra = start, til = slutt) => vercel(`/v2/observability/query?teamId=${encodeURIComponent(eier)}`, token, {
    scope, metric: METRIKK, aggregation: 'sum', filter, limit: 6, bucketTimezone: 'Europe/Oslo',
    startTime: new Date(fra).toISOString(), endTime: new Date(til).toISOString(), granularity: { days: 1 }, ...ekstra
  });

  const [besok, forrige, visninger, sider, kilder, enheter] = await Promise.all([
    sporr({ aggregation: 'unique/visitor_id' }),
    sporr({ aggregation: 'unique/visitor_id', summaryOnly: true }, start - (slutt - start), start),
    sporr({ summaryOnly: true }),
    sporr({ groupBy: ['request_path'], summaryOnly: true }),
    sporr({ groupBy: ['referrer_hostname'], summaryOnly: true }),
    sporr({ groupBy: ['device_type'], summaryOnly: true })
  ]);
  const sum = (svar) => (svar.summary || []).reduce((s, r) => s + tall(r), 0);
  const dato = (ts) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(new Date(ts));
  return {
    dager,
    besokende: sum(besok),
    forrige: sum(forrige),
    visninger: sum(visninger),
    perDag: (besok.data || []).map((r) => ({ dato: dato(r.timestamp), besokende: tall(r) })),
    sider: (sider.summary || []).map((r) => ({ sti: r.request_path || '/', visninger: tall(r) })),
    kilder: (kilder.summary || []).map((r) => ({ kilde: r.referrer_hostname || '', visninger: tall(r) })),
    enheter: (enheter.summary || []).map((r) => ({ enhet: r.device_type || '', visninger: tall(r) }))
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, feil: 'Kun POST' });
  const kropp = req.body && typeof req.body === 'object' ? req.body : {};
  const sjekk = checkPin(req, kropp.pin, process.env.ADMIN_PIN);
  if (!sjekk.ok) return res.status(sjekk.status).json({ ok: false, feil: sjekk.error });

  const dager = DAGER.includes(Number(kropp.dager)) ? Number(kropp.dager) : 30;
  const lagret = lager.get(dager);
  if (lagret && lagret.tid + 10 * MINUTT > Date.now()) return res.status(200).json({ ok: true, ...lagret.data });
  try {
    const data = await hentStatistikk(dager);
    if (!data) return res.status(200).json({ ok: false, kode: 'ikke-koblet', feil: 'Besøkstallene er ikke koblet til ennå.' });
    lager.set(dager, { tid: Date.now(), data });
    return res.status(200).json({ ok: true, ...data });
  } catch (e) {
    console.error('statistikk:', e.message);
    return res.status(502).json({ ok: false, feil: 'Fikk ikke hentet besøkstallene fra Vercel. Prøv igjen om litt.' });
  }
}
