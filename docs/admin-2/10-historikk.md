# 10 · Historikk og gjenoppretting (overlevering)

Grunnlag: `codex/admin-2-milepael-a` på 52aec7d (etter 08 og 09). Gren `worktree-agent-a0d405146cc2c63cf`. 14.12.2026, macOS, Chromium headless og WebKit fra Playwright 1.63. 390 og 1440 px er emulert.

## Endring

**Server**
- `api/historikk.js` (ny): `POST { pin, side }` gir de 20 siste commitene på `GITHUB_BRANCH` som endret `content/<side>.json`, med dato og melding. `POST { pin, side, versjon }` gir innholdet i den versjonen og revisjonen (blob-sha). Bare lesing. Sidenavnet må være et rent sidenavn, så samlinger og andre filer kan ikke nås. En versjon som ikke er i fila sin historikk på grenen, gir 404.
- `api/_git.mjs`: `lesHistorikk()` (GitHub `GET /commits?sha=<gren>&path=<fil>`).
- `api/_revisjon.mjs`: `gyldigFjern`, `flett` og `medFjern`, delt av `api/save.js` og dev-serveren.
- `api/save.js`: valgfritt `fjern: ['felt', …]` sammen med `page` og `edits`. Publisering fletter `{ ...nå, ...edits }`, så et felt kunne aldri fjernes. Nå tas feltene i `fjern` ut etter flettingen. Konfliktsjekken regner et fjernet felt som en endring til «ingen verdi»: har andre endret det siden grunnlaget, gir det 409 som andre felt. Uten `fjern` er alt som før.
- `build/index.mjs`: skriver `dist/admin/felt.json`, feltnavnene hver innholdsfil brukes med i alle maler, også gjennom `data-content-src` fra andre sider. Bare navn, aldri innhold.
- `bin/oppskalert-admin.mjs dev`: `/api/historikk` fra en historikk i minnet (`bin/_historikk.mjs`, hver versjon siden serveren startet), og `fjern` som i produksjon. `init` skriver også `api/historikk.js`.
- `package.json`: eksport `./api/historikk.js`.

**Klient**
- `editor/historikk.js` (ny, ES5): Mer → Historikk viser versjonene med dato. Valgt versjon sammenlignes felt for felt med det som er ute nå (`/api/save` `les`):

| Type | Når | Hva skjer |
|---|---|---|
| Endret | Feltet redigeres på siden og var ulikt | Hentes tilbake |
| Nytt | Feltet kom til etter versjonen | Beholdes som i dag (det samme som synes på siden) |
| Bilde mangler | Bildet fra den gang svarer ikke på samme nettsted (HEAD) | Forklares, dagens bilde og utsnitt beholdes. I en liste tas bare bildet ut, kortet får malens bilde |
| Ikke i mal | Feltet i versjonen brukes ikke av noen mal i dag | Forklares, hentes ikke |
| Fjernes | Feltet brukes ikke av noen mal i dag og fantes ikke i versjonen | Tas ut av fila ved publisering |
| Utenfor | Feltet redigeres et annet sted (kontrollpanelets lister, speil) | Røres ikke |

  «Gjenopprett denne versjonen» ber om bekreftelse. «Hent inn som utkast» fyller siden og lager et vanlig utkast i fanen (`utkast.js`, samme nøkkel som direkteredigering). Ingenting publiseres: kunden ser over og trykker «Publiser endringer», med revisjonen fra bygget som ellers. Publiseringen blir en ny commit. Ulagrede endringer stopper gjenopprettingen med en forklaring. Bilder på andre adresser sjekkes ikke (ingen tredjepartskall).
- `editor/edit.js`: Historikk i Mer, `historikk.js` lastes etter PIN i `lastUtkast()`. Felt som skal fjernes, ligger i utkastet som `@fjern` og sendes som `fjern` ved Publiser. Angre forbi innhentingen tar `@fjern` bort. Ved 409 vises fjernede felt i konfliktdialogen, og velger kunden «Publisert nå», sendes de ikke.

![Liste](bilder/10-historikk-liste-1440-chromium.png) ![Sammenligning](bilder/10-sammenligning-1440-chromium.png) ![Bekreft](bilder/10-bekreft-1440-chromium.png) ![Utkast](bilder/10-utkast-1440-chromium.png) ![390 px](bilder/10-sammenligning-390-chromium.png)

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `node --test test/historikk.test.mjs` | 15/15. Mot simulert Git: liste og versjon, bare godkjent fil og grenens versjoner, feil PIN uten GitHub-kall, bare lesing, utgått felt fjernes til tross for fletting, gjenoppretting er ny commit og gamle versjoner står, 409 på fjernet felt, ugyldig `fjern`. Sammenligningen (alle typer, manglende bilde i felt og liste, uten feltliste fjernes ingenting), `felt.json` med speil, dev-historikken |
| `npm test` | 534/534 (519 + 15) |
| `npm run test:nettleser` Chromium | 90/90, 0 todo |
| `NETTLESER=webkit npm run test:nettleser` | 90/90, 0 todo |
| `t10-historikk.nett.mjs` (T8) | 5/5 i begge: vis, gjenopprett, avbryt, gjenta, bekreft, omlast med Fortsett, publiser (A, med manglende bilde, felt fra eldre mal, utgått felt og nytt felt); Angre etter innhenting; ulagrede endringer stopper, Escape lukker og fokus går til Mer; 390 px med 44 px knapper og scrollWidth 390; B der panelets liste og den engelske siden er urørt |
| doctor A, B, C | 0 feil (B 1 varsel som før) |
| `npm pack --dry-run` | 70 filer |

T8 i tall: før bekreftelse er `content/index.json` byte for byte lik, ingen `/api/save`-skriving og intet utkast. Etter Publiser sendes `edits: { tittel }`, `fjern: ['utgaatt_felt']` og revisjonen; historikken har én versjon mer, og de tre gamle er uendret.

## Det kunderepoer må legge til

```js
// api/historikk.js i prosjektet, ingenting annet
export { default } from 'oppskalert-admin/api/historikk.js';
```

Ingen nye miljøvariabler: samme `ADMIN_PIN`, `GITHUB_REPO`, `GITHUB_TOKEN` og `GITHUB_BRANCH` som `api/save.js`. Tokenet trenger lesetilgang til commits, som det allerede har. Uten fila viser Historikk «Historikken er ikke slått på for denne nettsiden ennå», og resten virker som før. `felt.json` kommer av seg selv ved neste bygg; uten den fjernes ingenting.

## Endrede delte filer

`editor/edit.js` (menyvalg, lasting, `visHistorikk`, `@fjern` i `sync`, `undo` og `publish`), `build/index.mjs` (`felt.json`), `bin/oppskalert-admin.mjs` (rute, `fjern`, init), `README.md` (init-tabell og API), `api/save.js`, `api/_git.mjs`, `api/_revisjon.mjs`, `package.json` (+1 eksport), `test/_falsk-git.mjs` (commitliste, sha-formede id-er, dato og melding). Ikke endret: `edit.css`, `utkast.js`, `konflikt.js`, `test/nettleser/_felles.mjs`.

## Risiko og rulling tilbake

1. **Ikke prøvd mot ekte GitHub** (grensene). `GET /commits?path=` og `per_page` er dokumentert API; svaret antas likt det simulerte.
2. **Bare vanlige sider.** Samlinger og kontrollpanelets lister vises som «Utenfor» og røres ikke. Kort 12 kan utvide.
3. **Bilder inne i rik tekst** (galleri i et tekstfelt) sjekkes ikke for manglende filer. Toppnivå bildefelt og listebilder sjekkes.
4. **«Nytt» felt beholdes.** Et felt som kom til etter versjonen, får ikke malens standardtekst tilbake, fordi siden ikke kjenner den og forhåndsvisningen da ville vist noe annet enn det som publiseres.
5. **Dev-serveren** husker bare versjoner siden den startet. Ingen Git-lesing lokalt.
6. **Utdatert bygg:** sammenligningen er mot Git nå, utkastet bygger på revisjonen fra bygget. Er de ulike, fanger revisjonskontrollen det ved Publiser (409), som før.
7. Listen er de 20 siste endringene av fila. Eldre versjoner krever GitHub.

Tilbakerulling: `git revert` av committen. Ingen datamigrering. Uten `fjern` oppfører `api/save.js` seg som før, så klienter fra 07 til 09 virker også mot den nye serveren. Rulles pakken tilbake i et kunderepo, må `api/historikk.js` fjernes samtidig: en re-eksport av en fil pakken ikke har, kan stoppe deployen.
