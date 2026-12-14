# 04 · Sikre direkteredigering (overlevering)

## Grunnlag

| Punkt | Innhold |
|---|---|
| Kort | 04, krever 03 |
| Gren | `codex/admin-2-04`, laget fra `a94930c` (milepæl A) |
| Dato og miljø | 14.12.2026, macOS, Chromium headless og WebKit 26.6 fra Playwright. 320, 390 og 1440 px er emulert, ingen fysisk mobil. |

## Endring

Bare `editor/edit.js`, `editor/edit.css` (én blokk nederst merket «Kort 04») og `test/nettleser/t1-direkteredigering.nett.mjs`. Ingen endring i `utkast.js`, `_felles.mjs`, `api/`, `package.json` eller panel- og samlingsfilene.

1. **Lasting.** `edit.js` henter `/admin/utkast.js` med et script-element først når `verifyPin` har svart ja, og bygger editoren når den er lastet. Feiler hentingen, bygges editoren uten utkast og viser «Utkastet kan ikke lagres i denne fanen».
2. **Hva som lagres.** Utkastet holder bare feltene som er ulike det publiserte, i samme form som Publiser sender (`samle()`, felles for begge). Tekstfelt, bildefelt, `<nøkkel>@pos`, lister (rekkefølge, skjul, felt, utsnitt). Tillatte nøkler er de siden hadde ved innlogging. Aldri DOM-utdrag, aldri bildefiler.
3. **Registrering.** En MutationObserver på redigeringsområdet fanger tekst under skriving, listeknappene, skjul og vis, bildebytte, utsnitt, galleri, formatering og Angre. Endringer som går tilbake til det publiserte, fjernes fra utkastet, og står ingenting igjen, forsvinner statusen.
4. **Bilder.** En sti til et bilde som ikke er publisert, kommer aldri i utkastet. I et tekst- eller bildefelt byttes den mot bildedataene, som `utkast.js` holder i minnet og spør om før siden forlates. I en liste tas bare bildet ut, så listeteksten overlever og kortet faller tilbake på malens bilde. Beskjeden «Bildet må velges på nytt hvis du laster siden på nytt» vises når bildet er valgt. Et gjenopprettet utkast kan derfor ikke publisere en brutt bildereferanse.
5. **Etter innlogging.** Med et utkast i fanen vises «Du har endringer som ikke er publisert» med tidspunkt og side, og knappene «Fortsett» og «Forkast». Fortsett bygger listene på nytt fra utkastet (fjerner først, så ingen duplikater), renser HTML fra fanen (skript, `on*`, `javascript:`), og legger det publiserte i Angre. Forkast spør én gang og sletter utkastet.
6. **Verktøylinja.** «Rediger» / «Avslutt redigering» (forhåndsvisning: utkast og angrehistorikk blir stående), «↶ Angre», «Publiser endringer», «Forkast» (når noe er endret: tilbake til det publiserte etter bekreftelse), «Logg ut», og utkaststatusen «Ulagrede endringer» / «Utkast lagret i denne fanen». Publiser vises også i forhåndsvisning når noe er endret.
7. **Utlogging.** Verktøylinja og bunnlenken går begge gjennom `oppskalertUtkast.loggUt()` og logger ut bare ved ja. Kontrollpanel-lenken skriver utkastet straks før navigasjon.
8. **Publiser (T4).** Frakoblet, 400, 401, 413, 429, 500: konkret norsk beskjed med «Ingenting er publisert. Endringene står på siden og i utkastet i denne fanen.» 504 eller ingen svar på 120 s (AbortController): «vi vet ikke om publiseringen gikk gjennom», uten løfte i noen retning. Ingen ✓ og ikke publiseringsvinduet uten godkjent svar. Utkastet røres ikke ved feil. Etter godkjent lagring rydder `bekreft(innsendt)` bare det som ble sendt, og det publiserte blir nytt grunnlag.
9. **Smal skjerm.** Under 600 px viser knappene bare første ord (fullt navn i `aria-label`), alle knapper i baren er minst 44 px høye, og utkaststatusen ligger som et merke over baren. Knappene i Fortsett-vinduet er 44 px på alle bredder. Synlig fokusring på `.adm__btn`.

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `npm test` | 495/495 |
| `npm run test:nettleser` (Chromium) | 42 tester: 33 bestått, 9 todo (kort 05 og 06), 0 feil |
| `NETTLESER=webkit npm run test:nettleser` | 42 tester: 33 bestått, 9 todo (kort 05 og 06), 0 feil |
| `node --test test/nettleser/t1-direkteredigering.nett.mjs` | 23/23 i begge nettlesere, 0 todo (før: 9 tester, 4 todo) |
| `node test/prosjekter/klargjor.mjs a-enkel` / `b-modulrik` / `c-samling` | doctor 0 feil (B: 1 varsel som før) |

Testene i t1 dekker: T1 (tittel og rekkefølge tilbake med Fortsett, tidspunkt og side i spørsmålet, Angre til originalen fjerner status og utkast, Forkast i baren og i spørsmålet, tekst lagret før feltet forlates, ingen duplikater etter to gjenåpninger, Angre etter forhåndsvisning, ingen lagring til Git), side uten panel.json (A: 404 på `/admin/panel.json`, knappen skjult, `utkast.js` hentes først etter `verify-pin` og aldri for besøkende), bilde i minnet, full lagringsplass, alle T4-svarene over, bekreft under pågående lagring, og Kontrollpanel-lenken på B.

Mål ved 390 px med endringer (5 knapper): alle 44 px høye, ingen kuttet tekst, scrollWidth 390. Ved 320 px er knappetekstene fortsatt kuttet med ellipse, slik de var før.

## Restarbeid og risiko

1. **320 px:** fem knapper får ikke plass uten ellipse. Hører til T6 (kort 08): to rader eller en meny.
2. **Revisjon:** utkastet lagrer ingen grunnrevisjon (`grunn`), og Fortsett sjekker ikke om siden er publisert på nytt siden. Kort 07.
3. **Uklart utfall (504, tidsavbrudd):** beskjeden ber henne se på siden før nytt forsøk. Lesing tilbake før ny innsending er kort 07.
4. **Listemal etter indeks:** Fortsett bygger hver post fra det publiserte kortet på samme plass, som bygget gjør. En liste der kortene har ulik struktur, kan vise et flyttet kort i naboens form til siden er publisert. Det publiserte resultatet er likt.
5. **Rikt felt med nytt galleribilde:** hele feltet holdes i minnet (bildedata), så teksten i det feltet overlever ikke omlasting. Beskjeden om bildet vises.
6. **Eksisterende, ikke rettet:** etter en 400 med bilder fjernes `data-img-url` fra de avviste, og `src` er da fortsatt base64. Neste Publiser kan sende den strengen som innhold. Uendret fra før, bør ses på i 07 eller 09.
7. **Eksisterende, ikke rettet:** uten `<main>` er redigeringsområdet `<body>`, og Angre og Forkast bytter da hele body, verktøylinja inkludert.
8. **Ytelse:** observatøren samler alle felt ved hver endring i et redigerbart felt. Raskt på testsidene; en side med en animasjon som skriver stil på et `data-edit-image` hver ramme, vil samle hver ramme.

Ønsker om delte filer: ingen. `utkast.js` dekket alt uten endring.

## Tilbakerulling

`git revert` av committen. Ingen datamigrering: utkast ligger bare i fanens `sessionStorage` og forsvinner med fanen eller etter 8 timer.
