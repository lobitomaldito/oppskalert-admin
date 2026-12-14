// Konfliktsjekk ved publisering (Admin 2.0, oppdrag 07).
// Klienten sender revisjonen (blob-sha) for hver innholdsfil den bygde paa.
// Er fila endret siden, sammenlignes grunnlaget med det som ligger naa:
// bare felt (eller innlegg) som BAADE er endret av andre OG av klienten, er
// en konflikt. Endringer i andre felt flettes som foer. Et felt som allerede
// har klientens verdi (et nytt forsoek etter et tapt svar), er ingen konflikt.
// Delt av api/save.js og dev-serveren i bin/, saa de aldri gaar i utakt.

// Sammenligning uten hensyn til rekkefoelgen paa noklene.
function stabil(v) {
  if (Array.isArray(v)) return '[' + v.map(stabil).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stabil(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
export const lik = (a, b) => stabil(a) === stabil(b);

// Revisjonene klienten sendte: { 'content/index.json': '<sha>' | 'mangler' }.
// Mangler de (eldre klient), gir den {}: ingen konfliktsjekk, som foer.
// Ugyldig form gir null, og kalleren avviser kallet med 400.
export function gyldigeRevisjoner(r) {
  if (r === undefined || r === null) return {};
  if (typeof r !== 'object' || Array.isArray(r)) return null;
  for (const [k, v] of Object.entries(r)) {
    if (!/^content\/[a-z0-9/_-]+\.json$/i.test(k) || typeof v !== 'string' || !/^([0-9a-f]{40}|mangler)$/.test(v)) return null;
  }
  return r;
}

// En side: endringer er { felt: verdi }. Svarer feltene i konflikt.
export function konfliktSide(grunn, naa, endringer) {
  const g = grunn || {};
  const n = naa || {};
  return Object.keys(endringer || {}).filter((k) => !lik(g[k], n[k]) && !lik(n[k], endringer[k]));
}

const finn = (liste, slug) => (Array.isArray(liste) ? liste : []).find((i) => i && i.slug === slug);
const utenSlug = (p) => { const { slug, ...rest } = p || {}; return rest; };

// En samling: svarer { nokler, allerede }. nokler er slugene i konflikt.
// allerede er slugen naar akkurat denne endringen allerede ligger der (nytt
// forsoek etter et svar som ble borte), saa den ikke skrives en gang til.
export function konfliktSamling(grunn, naa, samling) {
  const handling = samling.handling || 'ny';
  if (handling === 'ny') {
    const s = samling.innlegg && samling.innlegg.slug;
    const ny = (Array.isArray(naa) ? naa : []).find((p) => p && !finn(grunn, p.slug)
      && (p.slug === s || new RegExp('^' + s + '-\\d+$').test(p.slug))
      && lik(utenSlug(p), utenSlug(samling.innlegg)));
    return { nokler: [], allerede: ny ? ny.slug : null };
  }
  const slug = handling === 'oppdater' ? samling.innlegg && samling.innlegg.slug : samling.slug;
  const g = finn(grunn, slug);
  const n = finn(naa, slug);
  let ferdig = false;
  if (handling === 'oppdater') ferdig = lik(n, samling.innlegg);
  if (handling === 'slett') ferdig = !n;
  if (handling === 'utsnitt') ferdig = !!n && lik(n[`${samling.felt}@pos`], samling.pos);
  if (ferdig) return { nokler: [], allerede: slug };
  return { nokler: lik(g, n) ? [] : [slug], allerede: null };
}

// Felt som skal ut av fila (gjenoppretting, oppdrag 10). Publisering fletter
// det nye inn i det som ligger der, saa et felt kan ellers aldri fjernes.
// Mangler lista (alle eldre klienter), gir den []. Ugyldig form gir null.
export function gyldigFjern(f) {
  if (f === undefined || f === null) return [];
  if (!Array.isArray(f) || f.length > 100 || f.some((k) => typeof k !== 'string' || !k || k.length > 100)) return null;
  return f;
}

// Det som skrives: dagens innhold, klientens endringer oppaa, og feltene i
// fjern tatt ut. Et felt som baade endres og fjernes, beholder endringen.
export function flett(naa, endringer, fjern = []) {
  const ut = { ...(naa || {}), ...endringer };
  for (const k of fjern) if (!Object.prototype.hasOwnProperty.call(endringer, k)) delete ut[k];
  return ut;
}

// Til konfliktsjekken: et felt som fjernes, er en endring til «ingen verdi».
export function medFjern(endringer, fjern = []) {
  const ut = {};
  for (const k of fjern) ut[k] = null;
  return { ...ut, ...endringer };
}
