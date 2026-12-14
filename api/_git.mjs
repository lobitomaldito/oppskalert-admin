// Skriver flere filer i ETT commit via GitHub Git Trees API.
// Contents API tar én fil per kall, saa ett bildebytte pluss én tekstendring
// ble to commits og to Vercel-bygg.
import { createHash } from 'node:crypto';

const API = 'https://api.github.com';

// Revisjon for en innholdsfil som ikke finnes (enda). Entydig, og aldri lik
// en ekte blob-sha.
export const MANGLER = 'mangler';

// Gits egen blob-sha for en tekst. Samme verdi som GitHub gir fila, saa en
// revisjon kan regnes ut uten et ekstra kall (etter commit, og i bygget).
export function blobSha(tekst) {
  const b = Buffer.from(String(tekst), 'utf8');
  return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
}

function hoder(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'oppskalert-admin',
    'Content-Type': 'application/json'
  };
}

async function kall(url, token, init, hent) {
  const r = await hent(url, { ...init, headers: hoder(token) });
  const tekst = await r.text();
  if (!r.ok) {
    const e = new Error(`GitHub ${r.status}: ${tekst.slice(0, 140)}`);
    e.status = r.status;
    throw e;
  }
  return tekst ? JSON.parse(tekst) : {};
}

// Grenhodet alt i en publisering leses fra. Leses det paa nytt underveis, kan
// grunnlaget flytte seg mellom lesing og commit.
export async function lesHode({ repo, branch, token, hent = fetch }) {
  const ref = await kall(`${API}/repos/${repo}/git/ref/heads/${branch}`, token, {}, hent);
  return ref.object.sha;
}

// 404 betyr at fila ikke finnes enda, og da er null riktig svar: kalleren
// starter fra et tomt objekt. Alt annet (403, 500, 401, oedelagt JSON) er en
// forbigaaende feil, og da MAA vi kaste. Behandlet som "tom fil" ville en 500
// gjort delta-en til hele innholdet, og publiseringen ville slettet alt
// klienten ikke rorte i denne runden.
export async function lesFil({ repo, branch, token, sti, hent = fetch }) {
  return (await lesFilMedRevisjon({ repo, ref: branch, token, sti, hent })).innhold;
}

// Som lesFil, men fra en bestemt ref (helst en commit-sha fra lesHode) og med
// revisjonen: blob-sha-en, eller MANGLER naar fila ikke finnes.
export async function lesFilMedRevisjon({ repo, ref, token, sti, hent = fetch }) {
  const r = await hent(`${API}/repos/${repo}/contents/${sti}?ref=${ref}`, { headers: hoder(token) });
  if (r.status === 404) return { innhold: null, revisjon: MANGLER };
  const tekst = await r.text();
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${tekst.slice(0, 140)}`);
  try {
    const j = JSON.parse(tekst);
    return { innhold: JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')), revisjon: j.sha || null };
  } catch {
    throw new Error('Innholdsfila i repoet lar seg ikke lese. Publisering avbrutt for aa ikke overskrive den.');
  }
}

// Innholdet slik det var i en tidligere revisjon (grunnlaget klienten saa).
// null naar revisjonen er MANGLER. Kaster hvis blobben ikke finnes.
export async function lesRevisjon({ repo, token, revisjon, hent = fetch }) {
  if (revisjon === MANGLER) return null;
  const b = await kall(`${API}/repos/${repo}/git/blobs/${revisjon}`, token, {}, hent);
  return JSON.parse(Buffer.from(b.content, 'base64').toString('utf8'));
}

// De siste commitene paa grenen som endret én fil, nyeste foerst (oppdrag 10).
// Bare lesing: historikken skrives aldri om, en gjenoppretting er en ny commit.
export async function lesHistorikk({ repo, branch, token, sti, antall = 20, hent = fetch }) {
  const liste = await kall(`${API}/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(sti)}&per_page=${antall}`, token, {}, hent);
  return (Array.isArray(liste) ? liste : []).map((c) => ({
    versjon: c.sha,
    dato: (c.commit && ((c.commit.committer && c.commit.committer.date) || (c.commit.author && c.commit.author.date))) || null,
    melding: String((c.commit && c.commit.message) || '').split('\n')[0].slice(0, 120)
  }));
}

// forelder: grenhodet innholdet ble lest fra. Da bygges commiten paa det, og
// refen flyttes bare hvis grenen fortsatt staar der (ikke tvunget). Har noen
// andre committet imellom, kastes en feil med kode 'ikke-ff' og ingenting er
// skrevet. Uten forelder leses hodet her, som foer.
export async function commitFiler({ repo, branch, token, melding, filer, forelder, hent = fetch }) {
  const hode = forelder || await lesHode({ repo, branch, token, hent });
  const grunnCommit = await kall(`${API}/repos/${repo}/git/commits/${hode}`, token, {}, hent);

  const tre = [];
  for (const f of filer) {
    if (f.base64) {
      // Binaert innhold maa gjennom blob-endepunktet. Tre-endepunktet tar bare
      // UTF-8 i `content`, og et JPEG overlever ikke den veien.
      const blob = await kall(`${API}/repos/${repo}/git/blobs`, token, {
        method: 'POST',
        body: JSON.stringify({ content: f.innhold, encoding: 'base64' })
      }, hent);
      tre.push({ path: f.sti, mode: '100644', type: 'blob', sha: blob.sha });
    } else {
      tre.push({ path: f.sti, mode: '100644', type: 'blob', content: f.innhold });
    }
  }

  const nyttTre = await kall(`${API}/repos/${repo}/git/trees`, token, {
    method: 'POST',
    body: JSON.stringify({ base_tree: grunnCommit.tree.sha, tree: tre })
  }, hent);

  const commit = await kall(`${API}/repos/${repo}/git/commits`, token, {
    method: 'POST',
    body: JSON.stringify({ message: melding, tree: nyttTre.sha, parents: [hode] })
  }, hent);

  // Refen flyttes helt til slutt. Feiler noe foer dette, ligger blobbene igjen
  // som ureferert soppel som GitHub rydder selv, og branchen er uroert.
  try {
    await kall(`${API}/repos/${repo}/git/refs/heads/${branch}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha, force: false })
    }, hent);
  } catch (e) {
    // 422 er GitHubs svar naar oppdateringen ikke er en fast-forward.
    if (e.status === 422) e.kode = 'ikke-ff';
    throw e;
  }

  return { sha: commit.sha, antall: filer.length };
}
