// Simulert GitHub med ekte tilstand for revisjonstestene (oppdrag 07):
// commits, trær, blobber og en gren som bare flyttes ved fast-forward.
// Ikke en *.test.mjs, saa npm test kjoerer den ikke alene.
import { createHash } from 'node:crypto';
import { blobSha } from '../api/_git.mjs';

export function falskGit(start = {}) {
  let teller = 0;
  const id = (p) => `${p}${++teller}`;
  // Commit-id-er ser ut som ekte sha-er (historikk-API-et sjekker formen).
  // Hver commit faar et tidspunkt en time etter forrige og en melding.
  const cid = () => createHash('sha1').update(`c${++teller}`).digest('hex');
  let klokke = Date.UTC(2026, 11, 1, 9, 0, 0);
  const tid = () => new Date(klokke += 3600e3).toISOString();
  const blobber = new Map();   // sha -> tekst
  const traer = new Map();     // id -> { sti: blobsha }
  const commits = new Map();   // id -> { tre, forelder }
  const lagre = (tekst) => { const s = blobSha(tekst); blobber.set(s, tekst); return s; };

  const tre0 = id('t');
  traer.set(tre0, Object.fromEntries(Object.entries(start).map(([sti, v]) => [sti, lagre(typeof v === 'string' ? v : JSON.stringify(v, null, 2))])));
  let hode = cid();
  commits.set(hode, { tre: tre0, forelder: null, dato: tid(), melding: 'Foerste versjon' });

  const g = {
    kall: [],
    // Kalles rett foer grenen flyttes: lar en test publisere "imellom".
    foerPatch: null,
    get hode() { return hode; },
    fil(sti, ref = hode) {
      const s = traer.get(commits.get(ref).tre)[sti];
      return s ? JSON.parse(blobber.get(s)) : null;
    },
    revisjon(sti, ref = hode) { return traer.get(commits.get(ref).tre)[sti] || 'mangler'; },
    antallCommits: () => commits.size - 1,
    // En annen klient publiserer direkte.
    skriv(endringer, melding = 'Endret direkte') {
      const tre = { ...traer.get(commits.get(hode).tre) };
      for (const [sti, v] of Object.entries(endringer)) tre[sti] = lagre(JSON.stringify(v, null, 2));
      const t = id('t'); traer.set(t, tre);
      const c = cid(); commits.set(c, { tre: t, forelder: hode, dato: tid(), melding });
      hode = c;
    },
    async hent(url, init = {}) {
      const u = new URL(url);
      const metode = init.method || 'GET';
      const kropp = init.body ? JSON.parse(init.body) : null;
      g.kall.push({ metode, sti: u.pathname });
      const svar = (status, v) => ({ ok: status < 300, status, text: async () => JSON.stringify(v) });
      const m = u.pathname.match(/^\/repos\/[^/]+\/[^/]+\/(.*)$/)[1];
      if (metode === 'GET' && m.startsWith('git/ref/heads/')) return svar(200, { object: { sha: hode } });
      if (metode === 'GET' && m.startsWith('contents/')) {
        const sti = decodeURIComponent(m.slice('contents/'.length));
        const ref = u.searchParams.get('ref');
        const c = commits.get(commits.has(ref) ? ref : hode);
        const s = traer.get(c.tre)[sti];
        if (!s) return svar(404, { message: 'Not Found' });
        return svar(200, { sha: s, content: Buffer.from(blobber.get(s)).toString('base64') });
      }
      if (metode === 'GET' && m.startsWith('git/blobs/')) {
        const s = m.slice('git/blobs/'.length);
        if (!blobber.has(s)) return svar(404, { message: 'Not Found' });
        return svar(200, { content: Buffer.from(blobber.get(s)).toString('base64') });
      }
      // Som GitHub: commitene paa grenen der fila er ulik forelderen, nyeste foerst.
      if (metode === 'GET' && m === 'commits') {
        const sti = u.searchParams.get('path');
        const maks = Number(u.searchParams.get('per_page')) || 30;
        const ut = [];
        for (let c = hode; c && ut.length < maks; c = commits.get(c).forelder) {
          const k = commits.get(c);
          // path kan vaere en mappe, som hos GitHub: da teller alle filer under den.
          const under = (tre) => JSON.stringify(Object.keys(tre).filter((f) => f === sti || f.startsWith(sti + '/')).sort().map((f) => [f, tre[f]]));
          const forrige = k.forelder ? under(traer.get(commits.get(k.forelder).tre)) : '[]';
          if (under(traer.get(k.tre)) !== forrige) ut.push({ sha: c, commit: { message: k.melding, committer: { date: k.dato } } });
        }
        return svar(200, ut);
      }
      if (metode === 'GET' && m.startsWith('git/commits/')) return svar(200, { tree: { sha: commits.get(m.slice('git/commits/'.length)).tre } });
      if (metode === 'POST' && m === 'git/blobs') return svar(201, { sha: lagre(Buffer.from(kropp.content, 'base64').toString('latin1')) });
      if (metode === 'POST' && m === 'git/trees') {
        const tre = { ...traer.get(kropp.base_tree) };
        for (const e of kropp.tree) tre[e.path] = e.sha || lagre(e.content);
        const t = id('t'); traer.set(t, tre);
        return svar(201, { sha: t });
      }
      if (metode === 'POST' && m === 'git/commits') {
        const c = cid(); commits.set(c, { tre: kropp.tree, forelder: kropp.parents[0], dato: tid(), melding: kropp.message });
        return svar(201, { sha: c });
      }
      if (metode === 'PATCH' && m.startsWith('git/refs/heads/')) {
        if (g.foerPatch) { const f = g.foerPatch; g.foerPatch = null; f(g); }
        if (!kropp.force && commits.get(kropp.sha).forelder !== hode) return svar(422, { message: 'Update is not a fast forward' });
        hode = kropp.sha;
        return svar(200, { object: { sha: hode } });
      }
      return svar(500, { message: `ukjent kall ${metode} ${m}` });
    }
  };
  return g;
}
