# 03 · Felles utkast og vern mot tap (overlevering)

Grunnlag: `codex/admin-2-milepael-a` på e89d161 (v1.13.0 + kort 00 til 02).

## Endring

- Ny fil `editor/utkast.js` (ES5, ingen avhengigheter). Gir `window.oppskalertUtkast` med `lag`, `loggUt`, `rydd`, `lagreAlle`, `noeUlagret`, `noeUtrygt`.
- Ingen eksisterende fil er endret. Modulen er ennå ikke koblet til edit.js, panel.js eller samling.js: det er kort 04, 05 og 06.
- Bygget kopierer hele `editor/` til `dist/admin/`, så fila følger med uten endring i byggesteget. `npm pack` har nå 60 filer (14,1 kB for utkast.js).

## Kontrakten modulen oppfyller

| Krav (KONTRAKT.md) | Slik |
|---|---|
| Lagring i fanen | `sessionStorage`, nøkkel `oppskalert-utkast:v1:<nettsted>:<språk>:<side>:<modul>[:<liste>][:<element>]` |
| Ventetid | 500 ms etter siste endring, straks ved `pagehide` og når fanen skjules |
| Utløp | 8 timer (`maksAlder`, kan settes kortere) |
| Versjon | `skjema` per flate; annen versjon forkastes ved lesing |
| Grunnlag | `grunn` (revisjon innholdet bygger på) og `endring` (teller) lagres med utkastet |
| Bare tillatte felt | `felt: [...]` eller funksjon; PIN, passord, token og hemmeligheter avvises alltid |
| Ingen bildedata | Verdier med `data:` blir bare i minnet; `utrygt()` sier fra, og `beforeunload` spør da |
| Bekreft | `innsendt()` før lagring, `bekreft(sendt)` etter godkjent svar fjerner bare felt som fortsatt er like det som ble sendt |
| Utlogging | `loggUt()` spør («Du har endringer som ikke er publisert …») og sletter alle utkast i fanen ved ja |
| Full lagring / blokkert | Status `feil` (`full`, `for-stort`, `utilgjengelig`), arbeidet blir i minnet, ingen unntak |

## Lastekontrakt for 04 til 06

1. **04 (edit.js):** last `/admin/utkast.js` med et `<script>`-element først etter at `verifyPin` har svart ja. Aldri før, så besøkende ikke henter den.
2. **05 (panel.html) og 06 (samling.html):** legg `<script src="/admin/utkast.js"></script>` før flatens eget skript. Sidene er bare for admin.
3. Hver flate lager én instans per side eller listeelement, bruker `les()` ved oppstart og viser «Fortsett» eller «Forkast» før `gjenoppta()`.
4. Utloggingsknappene (verktøylinje, bunnlenke, panel, samling) kaller `oppskalertUtkast.loggUt()` og logger ut bare når den gir `true`.

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `node --test test/utkast.test.mjs` | 22/22. Kontrollert klokke, utløp, skjemabytte, ødelagt innhold, full lagring, blokkert lagring, ny endring under lagring, to skrivere, to faner, pagehide, beforeunload, loggUt |
| `npm test` | 495/495 (469 + 4 kartlegg + 22 utkast) |
| `npm run test:nettleser` (Chromium og WebKit) | 28 tester: 15 bestått, 13 kjente feil (todo fra kort 01), 0 feil |
| `test/nettleser/t5-utkast.nett.mjs` | 5/5 i begge: utkast overlever omlasting, omlasting før 500 ms (pagehide), to faner adskilt, utlogging spør og sletter, besøkende |
| `node test/prosjekter/klargjor.mjs a-enkel` / `b-modulrik` / `c-samling` | doctor 0 feil (B: 1 varsel som før) |
| `npm pack --dry-run` | 60 filer |

**Besøkende:** bygget HTML i A har ingen henvisning til utkast, en besøkende henter ikke `/admin/utkast.js`, `window.oppskalertUtkast` finnes ikke og ingen `oppskalert-utkast:`-nøkler skrives (t5, første test).

## Restarbeid og risiko

1. **Rikt innhold:** modulen lagrer strenger som de er. Rensing av HTML fra contenteditable før lagring og ved gjenoppretting hører til 04.
2. **Dekker ikke:** lukket fane, annen enhet, privat modus som tømmes, full lagring. Flatene må si dette til kunden (04 til 06, tekst i KONTRAKT.md).
3. **Varighet og hva som lagres lokalt** venter på Aleksanders svar ved milepæl A. Begge er parametre (`maksAlder`, `felt`), så svaret endrer ikke modulen.
4. Ingen kjente feil fra kort 01 er rettet ennå: de 13 todo-testene står til 04 til 06 kobler modulen inn.

## Tilbakerulling

`git revert` av committen, eller slett `editor/utkast.js`, `test/utkast.test.mjs` og `test/nettleser/t5-utkast.nett.mjs`. Ingen annen fil er endret.
