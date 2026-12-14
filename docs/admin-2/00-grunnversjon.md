# 00 · Grunnversjon og testmiljø (overlevering)

| Punkt | Innhold |
|---|---|
| Grunnlag | Gren `bestillinger`, commit `ed2ef9c` = tag `v1.13.0` (11.12.2026). Arbeid på `codex/admin-2-milepael-a`, startet 14.12.2026. Node v26.5.0, npm 11.17.0, macOS. |
| Repo | `lobitomaldito/oppskalert-admin` (egen konto). `origin/HEAD` er `main` (v1.8.0), men `bestillinger` inneholder alle andre grener: `main`, `kobler-ferdig-utfylt-token`, `nyhetsbrev-stjerner`, `panel-utseende-statistikk` og `rediger-lenker-i-lister` ligger 3 til 13 commits bak og har ingen egne commits. Ingen pågående endringer i arbeidskopien. |
| Endring | `test/prosjekter/` (A, B, C og `klargjor.mjs`), `docs/admin-2/`, devDependency `playwright@1.63.0`, skriptet `test:nettleser`. Ingen endring i `editor/`, `build/`, `api/`. |
| Tilbakeføring | `git switch bestillinger` og slett grenen. Ingen migrering. |

## Testprosjekter

| Prosjekt | Innhold | Dekker |
|---|---|---|
| `a-enkel` | én side: tittel, ingress, telefonlenke, bilde, liste med tre kort | T1, T4, T6, T7 |
| `b-modulrik` | `index` (norsk) og `en`: fanen Show med to lister på forsiden og én engelsk, Logoer, Nøkkeltall, omtaler og nyhetsbrev (simulert i `dev`) | T2, T4, T10 |
| `c-samling` | samlingen `aktuelt` med to innlegg og én skjult kladd, bilder, `skjema.js` | T3, T4 |

Alt innhold er oppdiktet. Ingen ekte navn, adresser eller kundetekst.

## Kommandoer og resultat

```sh
npm test                                   # 469 tester, 469 bestått
node --test test/*.test.mjs                # 469 tester, samme antall
TESTKOPIER=/tmp/testkopier node test/prosjekter/klargjor.mjs   # kopierer, bygger og kjører doctor på A, B, C
PORT=8899 node bin/oppskalert-admin.mjs dev /tmp/testkopier/b-modulrik   # PIN 1234
npm run test:nettleser                     # nettlesertestene fra 01 (Chromium og WebKit)
npm pack --dry-run                         # 59 filer, test/ og docs/ er ikke med
```

Doctor: A 0 feil 0 varsler, B 0 feil 1 varsel (`gjentatt-gruppe`, tre seksjoner på rad, bevisst), C 0 feil 0 varsler.

`klargjor.mjs` lager ferske kopier utenfor repoet og lenker `node_modules/oppskalert-admin` til denne arbeidskopien, så en endring i `editor/` testes uten `npm install`. Originalene i `test/prosjekter/` røres aldri.

## Eksisterende feil og risiko (ikke rettet her)

1. `oppskalert-admin dev` har ingen `/api/bestillinger`. Fanen Bestillinger feiler derfor lokalt. Samme funn som i planens grunnlag. Ikke med i B.
2. `npm audit`: moderat sårbarhet i `css-what` via `node-html-parser@6`. Retting krever `node-html-parser@9` (brytende). Bare byggetid, aldri i nettleseren. Egen sak.
3. `npm test` bruker `test/**/*.test.mjs` uten anførselstegn. `sh` tolker `**` som `*`: så snart en `*.test.mjs` legges i en undermappe, kjøres bare undermappene. Hold enhetstester i `test/` direkte, eller sett mønsteret i anførselstegn i en egen endring.
4. Chromium kjører som headless shell (1243), WebKit 26.6 (2359). Ingen fysisk mobil er testet, 390 px er emulert.

## Arbeidsdeling

01 eier `test/nettleser/`. 02 eier `verktoy/kartlegg/` og rapporten, og leser bare i `~/Desktop/Antigravity/Nettsider`. 03 eier `editor/utkast.js` og tilhørende tester. Delte filer (`build/index.mjs`, `package.json`, `README.md`) endres bare av integrasjonsansvarlig.
