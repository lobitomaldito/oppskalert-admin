# 05 · Sikre kontrollpanelet (overlevering)

Grunnlag: `codex/admin-2-milepael-a` på a94930c (v1.13.0 + kort 00 til 03 + demo). Gren: `codex/admin-2-05`.

## Endring

- `editor/panel.html`: laster `/admin/utkast.js` før `panel.js`.
- `editor/panel.js`:
  - Listene og tekstfeltene i en fane lever i `lister` (nøkkel `side|liste`) og `tekstTilstand` (per fane), ikke i tegningen. `tegn()` bygger visningen fra dem, så fanebytte mister ingenting (Cécile-feilen).
  - Hver liste har sitt eget utkast (`oppskalertUtkast.lag({ side, modul: 'panel', liste })`) med feltene `poster` (lista etter Ferdig), `skjema` (åpent skjema før Ferdig: posisjon og tekstverdier) og `bilder` (nye bilder, bare i minnet fordi de er `data:`). Tekstfeltene har ett utkast per fane (`modul: 'panel-tekst'`).
  - Ett åpent skjema per liste. Mens det er åpent, er Endre, Flytt, Fjern og Legg til i samme liste låst, så posisjonen det gjelder ikke flytter seg.
  - Etter Ferdig vises en fast knapp «Publiser endringer» med status («Ulagrede endringer», «Utkast lagret i denne fanen»). Faner med ulagrede endringer får en prikk i menyen.
  - Ved oppstart med utkast i fanen: kort med hver liste, side og tidspunkt (og om et skjema ikke er ferdig), og knappene «Fortsett» og «Forkast» (Forkast spør først).
  - Publisering sender bare den ene lista. Etter godkjent svar rydder `bekreft(innsendt)` bare det som ble sendt; et åpent skjema i samme liste og andre listers utkast står. Endres lista mens den sendes, blir utkastet stående.
  - Nytt bilde: «Bildet må velges på nytt hvis du laster siden på nytt» ved valget og i statuslinja; nettleseren spør før omlasting (utkast.js). Et gjenopprettet utkast med et bilde som ikke finnes lenger, kan ikke publiseres: «Bildet til «X» må velges på nytt før du publiserer».
  - «Hent» (data-panel-synk) spør bare når lista har lokale endringer eller et åpent skjema, og forkaster utkastet når hentingen er godtatt.
  - `send()`: tidsavbrudd (45 s, `window.oaPanelTidsavbrudd` i testene) og egne norske beskjeder for svar uten JSON (401, 413, 429, 5xx), frakobling og tidsavbrudd. Tidsavbrudd sier at endringen kan være lagret likevel. Publiseringsfeil får alltid «Endringene ligger fortsatt som utkast i denne fanen»; 401 sier at innloggingen ikke gjelder lenger.
  - «Logg ut» (`#loggut`) går gjennom `oppskalertUtkast.loggUt()`: spør når noe ligger igjen, rydder alle utkast ved ja.
  - Omtaler, påmeldte og bestillinger berøres ikke av utkast. Publiseres en omtale til en liste uten lokale endringer, leser lista det nye innholdet.
- `editor/side.css`: blokk «05» nederst (`.utkastvalg`, `.utkaststatus`, `.fane-utkast`).
- `test/nettleser/t2-panel.nett.mjs`: todo fjernet på de fem kjente panelfeilene, knappenavn «Publiser endringer», omlasting går via «Fortsett», utlogging sjekker at utkastene slettes.
- Ny `test/nettleser/t4-panel.nett.mjs` (7 tester), se under.

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `npm test` | 495/495 |
| `npm run test:nettleser` (Chromium) | 35 tester: 27 bestått, 8 todo (t1 og t3, kort 04 og 06), 0 feil |
| `NETTLESER=webkit npm run test:nettleser` | 35 tester: 27 bestått, 8 todo, 0 feil |
| `node --test test/nettleser/t2-panel.nett.mjs` | 8/8, ingen todo |
| `node --test test/nettleser/t4-panel.nett.mjs` | 7/7: feilsvar (frakobling, 400, 401, 413, 429, 500, tidsavbrudd) med norsk beskjed, ingen bekreftelse og urørt utkast, nytt forsøk uten duplikater; Show og Logoer der bare den lagrede lista ryddes; Forkast; Hent med og uten lokale endringer; omtaler og påmeldte aldri i utkast; brutt bildereferanse stoppes; rekkefølge bevares |
| `node test/prosjekter/klargjor.mjs` (A, B, C) | doctor 0 feil (B: 1 varsel som før) |
| `npm pack --dry-run` | 60 filer |

## Restarbeid og risiko

1. **Revisjon (kort 07):** utkastet lagrer ingen `grunn`. Endres lista et annet sted mens utkastet ligger, overskriver Publiser den endringen.
2. **Omtale og utkast i samme liste:** er en omtale-liste også en panelliste med lokale endringer, mangler utkastet den nye omtalen, og Publiser fjerner den igjen. Finnes ikke i A til C.
3. **Ett skjema per liste:** Endre på en annen rad er låst mens et skjema er åpent.
4. **Mobil:** «Logg ut» er skjult under 860 px (`.meny .bunn{display:none}`, gammelt). Fanene er 40 px høye på 390 px (gammelt). Nye knapper er 44 px eller mer.
5. **Tekstfelt-knappen** heter fortsatt «Lagre». Endre til «Publiser endringer» hvis integrator vil ha samme ord overalt.
6. **Begrensningen** («dekker ikke lukket fane eller annen enhet») vises ikke i panelet ennå. Tekst og plassering bør avtales felles for 04 til 06.

Ingen endring i `utkast.js`, `_felles.mjs`, `bilde.js`, `api/` eller `package.json`.

## Tilbakerulling

`git revert` av committen. Uten utkast.js-linja i panel.html og med gammel panel.js oppfører panelet seg som v1.13.0. CSS-blokken «05» kan stå uten virkning.
