# 11 · Mediebibliotek og bildevalg (overlevering)

Grunnlag: `codex/admin-2-milepael-a` på 52aec7d (etter 08 og 09). Gren `codex/admin-2-11`. 14.12.2026, macOS, Chromium headless og WebKit fra Playwright 1.63. 390 og 1440 px er emulert, ingen fysisk mobil.

## Endring

**Indeksbygger (ny):** `build/media.mjs` skriver `dist/admin/media.json` ved hvert bygg. Med:
- bildefiler under `static/assets/` og bilder innholdet peker på (`content/*.json`, samlingene, også `src` inne i rik tekst), bare når fila ligger i `static/` (aldri `static/admin/`);
- for hvert bilde: sti, bredde og høyde (lest fra filhodet: png, jpg, gif, webp, svg) og hvor det brukes (side, felt og alt-tekst for den bruken), lest fra de bygde sidene.

Uten: eksterne adresser, `data:`, stier ut av `static/`, filer som ikke finnes, og bilder som bare en skjult kladd bruker. Ingen offentlig side lenker til fila, og den har bare sti, mål og bruk.

**Mediebiblioteket (nytt):** `editor/media.js` og `editor/media.css`, lastet etter PIN i `lastUtkast()` som de andre modulene.
- Bildemenyen i direkteredigering har fått «Velg fra biblioteket» ved siden av «↑ Bytt bilde» (opplasting, som før).
- **Velg bilde:** miniatyrer, søk på filnavn, side, felt og alt-tekst, merker «Står her nå», «Brukes 2 steder», «Ikke i bruk», «Lastet opp nå, ikke publisert» og «Mangler alt-tekst». «Last opp nytt bilde» bruker samme opplasting og samme kontroller som før.
- **Bruk bildet:** fokuspunkt (trykk, dra eller piltaster) med forhåndsvisning av utsnittet i plassens form, hvor bildet ellers brukes med alt-teksten hver plass har, alternativ tekst for denne plassen og valget «Bildet er bare pynt». Én hovedknapp: «Bruk bildet».
- **Utsnitt per bruk:** beskjærer plassen (`object-fit: cover`), lagres fokuspunktet som `<felt>@pos`, slik «Flytt utsnitt» gjør. Samme fil kan dermed ha ulikt utsnitt to steder.
- **Beskåret kopi ved behov:** viser plassen hele bildet og formen er en annen, tilbys «Beskjær bildet til formen på denne plassen». Det lager en ny jpg (`<tid>-<navn>-utsnitt.jpg`) som publiseres med siden. Originalen røres ikke.
- **Alt-tekst per bruk:** for `data-edit-image` lagres den som `<felt>@alt`. `build/bake.mjs` setter `alt` og `data-alt-egen` (merket gjør at editoren sender teksten igjen). I rik tekst følger alt-teksten HTML-en. I lister, se under.
- Et valgt bilde er bare en sti: ingen ny fil, ingen opplasting. Ingenting slettes.

**Alt-tekst i lister og regelen fra dfd6ee9.** I en `data-editable-list` er bildets alt postens `tittel` (når lista ikke har et synlig tittelfelt), slik panelet redigerer den. Biblioteket setter bare `alt` på bildet. Etter fletting med c194b3f skriver `collectList` den til `tittel`, og `bake.mjs` bruker den. `@alt` brukes derfor bare for `data-edit-image`, og `bakeLister` er urørt. Uten dfd6ee9 (denne grenen alene) lagres ikke alt-teksten for listebilder.

![Biblioteket på 1440 px](bilder/11-bibliotek-1440-chromium.png) ![Biblioteket på 390 px](bilder/11-bibliotek-390-chromium.png) ![Bruk bildet på 1440 px](bilder/11-bruk-bildet-1440-chromium.png) ![Bruk bildet på 390 px](bilder/11-bruk-bildet-390-chromium.png)

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `npm test` | 524/524 (5 nye i `test/media.test.mjs`) |
| `npm run test:nettleser` (Chromium) | 89/89, 0 todo (4 nye) |
| `NETTLESER=webkit npm run test:nettleser` | 89/89, 0 todo |
| `node --test test/nettleser/t9-mediebibliotek.nett.mjs` | 4/4 i begge nettlesere |
| `node test/prosjekter/klargjor.mjs` | doctor A, B, C 0 feil (B 1 varsel som før) |
| `npm pack --dry-run` | 70 filer, med `build/media.mjs`, `editor/media.js` og `editor/media.css` |

T9 i `t9-mediebibliotek.nett.mjs` (prosjekt A med to beskårne plasser og en ubrukt `foto.png` lagt til i kopien):
1. Velg eksisterende bilde to steder: samme fil, fokuspunkt 10/20 og 90/80, hver sin alt-tekst. Publiseringen sender `bilder: []`, ingen nye filer, originalen byte for byte lik, bygget HTML har hver sin alt, og indeksen viser begge bruksstedene.
2. Manglende alt-tekst: «Bruk bildet» stopper med feltnær beskjed og fokus i feltet.
3. Avvist fil: `notat.txt` (feil type) og en gif på 3,3 MB (for stor) gir beskjed i dialogen, dialogen står og tittelteksten er urørt. En gyldig png kan så lastes opp, og publiseringen gir ett commit med tekst og bilde, med nøyaktig én fil, uendret.
4. Beskåret kopi: én ny `-utsnitt.jpg` i plassens form (400 × 240), originalen urørt.
5. T6: 390 og 1440 px, alle knapper i dialogen minst 44 px, ingen vannrett rulling, synlig fokus, Escape lukker uten endring.

Enhetstestene dekker filmål, hva indeksen tar med og utelater, at indeksen ikke nevnes i offentlig HTML, at bygget ikke rører bildefiler, alt per bruk i bygget og utsnittsregningen.

## Risiko og rulling tilbake

1. `@alt` i et utkast som hentes tilbake med Fortsett er kodet (`gjenopprett`), men ikke nettlesertestet.
2. Alt-tekst for listebilder krever dfd6ee9 (se over).
3. Biblioteket er bare koblet til direkteredigering. Bildefeltene i kontrollpanelet (`panel.js`) og samlingene har det ikke ennå.
4. Opplastinger i samme fane kan velges i biblioteket før publisering. Laster hun opp samme fil to ganger, blir det to filer i køen (bare de som faktisk står på siden, publiseres).
5. Serveren hindrer ikke at en klient skriver over en eksisterende fil i `static/assets/uploads/`. Klienten bruker alltid nytt navn med tidsstempel, så det skjer ikke fra editoren.
6. Bildemenyen har fått 44 px knapper og bryter linjen på smal skjerm (regel i `media.css`).
7. `media.json` er offentlig lesbar under `/admin/` (som `revisjoner.json`). Den har bare det offentlige sider og `static/assets/` allerede viser.
8. Testmerknad: End på macOS ruller siden i stedet for å flytte markøren i et felt. Testene bruker Cmd+A.

Rulles tilbake med `git revert` av committen. Ingen datamigrering: uten `media.js` faller bildemenyen tilbake til «Bytt bilde», `media.json` leses bare av biblioteket, og `<felt>@alt` i innholdet blir stående som en ufarlig nøkkel som bygget ignorerer.

## Endrede delte filer

| Fil | Endring |
|---|---|
| `editor/edit.js` | `media.js` i `lastUtkast()`, `onFeil` i `uploadImage`, knappen og `aapneBibliotek`/`brukValg`, `@alt` i `samle()`, `tillatte` og `gjenopprett` |
| `build/index.mjs` | import og ett kall til `skrivMedieindeks` |
| `build/bake.mjs` | `settAlt` for `<felt>@alt` i `bakeBilder` |
| `test/nettleser/_felles.mjs` | `startProsjekt(navn, { foer })` for å endre kopien før bygg |

Ikke endret: `edit.css`, `bin/oppskalert-admin.mjs`, `README.md`, `api/`.
