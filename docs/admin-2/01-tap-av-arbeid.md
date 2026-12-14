# 01 · Reproduser tap av arbeid (overlevering)

| Punkt | Innhold |
|---|---|
| Grunnlag | `codex/admin-2-milepael-a` fra `ed2ef9c` (v1.13.0), 14.12.2026. Testprosjekt A, B og C fra 00. Chromium headless shell 1243 og WebKit 26.6, macOS. 390 px er emulert. |
| Endring | `test/nettleser/` (`_felles.mjs`, `t1-direkteredigering`, `t2-panel`, `t3-samling`), `npm run test:nettleser`. Ingen endring i pakkens kode. |
| Tilbakeføring | Slett `test/nettleser/`. |

## Kommando

```sh
npm run test:nettleser                    # Chromium
NETTLESER=webkit npm run test:nettleser   # WebKit
```

Hver testfil lager en fersk kopi av prosjektet og sin egen dev-server på ledig port. Skjermbilder havner i `test/nettleser/bilder/` (ikke i git). Utvalgte førbilder ligger i `docs/admin-2/bilder/01-*.png`.

Testene beskriver ønsket oppførsel. Det som feiler i v1.13.0, er merket `todo` med kortet som skal rette det. Kjente feil holdes slik adskilt fra andre feil: kjøringen er grønn, og en ny feil utenfor todo-merkene gir `fail`. Når et kort retter en feil, fjernes todo-merket i samme endring.

## Resultat

Chromium og WebKit: 23 tester, 10 bestått, 13 kjente feil, 0 feil.

| Test | Flate | Forventet | Faktisk i v1.13.0 |
|---|---|---|---|
| T1 | direkteredigering | tittel og listerekkefølge kommer tilbake etter omlasting, med «Fortsett» | **tapt**, siden viser originalen og ingen spør |
| T1 | direkteredigering | ingen lagring til Git før Publiser | bestått |
| T2 | panel, Show | endring etter Ferdig overlever bytte til Logoer og tilbake | **tapt** (Cécile-feilen) |
| T2 | panel, Show | åpent skjema overlever fanebytte | **tapt** |
| T2 | panel, Show | endring etter Ferdig overlever omlasting | **tapt** |
| T2 | panel, to lister og engelsk | lagring av én liste bevarer de to andre | sender riktig bare `show`, men **Turné og engelsk endring forsvinner** ved fanebytte |
| T2 | panel | Ferdig sender ingenting | bestått, Ferdig er bare lokalt |
| T3 | samling | nytt innlegg og endret kladd overlever omlasting | **tapt** |
| T3 | samling | utløpt innlogging (401) ved Publiser | **tapt**: «Det du skrev, er ikke lagret» |
| T4 | alle tre | Logg ut med ulagret arbeid varsler først | **ingen varsel** (verktøylinjen, bunnteksten, panelet, samlingen) |
| T4 | direkteredigering | 500 og 413 gir norsk beskjed og teksten står | bestått |
| T4 | direkteredigering | frakoblet Publiser gir norsk beskjed | viser `✗ TypeError: Failed to fetch` |
| T4 | panel | 500 ved Lagre beholder lista | bestått |

## Nettverk ved lagring

| Handling | Kall |
|---|---|
| Ferdig i panelskjema | ingen |
| Lagre endringene (panel) | `POST /api/save` `{ page, edits: { <liste>: [...] }, bilder }`, bare den ene lista |
| Publiser (direkteredigering) | `POST /api/save` `{ page, edits: <alle felt på siden>, bilder }` |
| Publiser (samling) | `POST /api/save` `{ bilder, samling: { navn, handling: 'ny' \| 'oppdater', innlegg } }` |

## Mål ved 390 px (T6-grunnlag)

| Flate | Minste knapp | Under 44 px | scrollWidth / innerWidth |
|---|---|---|---|
| Verktøylinja (A) | 28 px | 4 av 4 | 390 / 390 |
| Verktøylinja (A), 1440 px | 31 px | 4 av 4 | 1440 / 1440 |
| Panelet (B) | 40 px | 6 av 21 (fanene) | 390 / 390 |

## Restarbeid

1. 03 lager utkastmodulen. 04, 05 og 06 kobler den inn og fjerner todo-merkene for sin flate.
2. Frakoblet-beskjeden (`TypeError`) hører til 04 og 07.
3. T5 (konflikt) og T6 til T11 er ikke skrevet her. Målene over er grunnlag for 08.
4. Ingen fysisk mobil testet.
