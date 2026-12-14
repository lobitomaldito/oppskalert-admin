# 08 · Mobil, innlogging og navigasjon (overlevering)

Grunnlag: `codex/admin-2-milepael-a` etter 07 og kontrastrettelsen (63106c0).

## Endring

- **Felles innlogging:** `editor/logg-inn.html` og `logg-inn.js` (nye). PIN-skjema med `inputmode=numeric` og retur til siden brukeren kom fra (`?til=`). Uten `til` vises «Hva vil du gjøre?»: Rediger nettsiden, Kontrollpanel (når `panel.json` finnes), én rad per samling, og Logg ut.
- **`til` godtar bare egne stier.** Den avviser `//`, `/\`, kontrolltegn (nettleseren fjerner tab og linjeskift, så `/<tab>/ond.no` blir `//ond.no`) og alt som etter tolkning har en annen opprinnelse.
- **/admin:** bygget kopierer innloggingssiden til `dist/admin/index.html`, men bare når siden ikke har egen adminrute (`templates/admin.html`, `templates/admin/index.html` eller `static/admin/index.html`). Dev-serveren tolker stier uten endelse som `.html` eller `/index.html`, slik Vercel gjør med og uten cleanUrls.
- **Gamle innganger virker:** «admin» på tastaturet, fem trykk, `?edit` og `data-admin-login` sender alle til det nye skjemaet med `til`.
- **Baren:** Rediger, Angre, Forhåndsvis, Publiser endringer og Mer. Avslutt redigering, Forkast, Kontrollpanel, Alt du kan redigere, Vis veiledningen og Logg ut ligger i Mer. Mer åpnes med tastaturet, Escape lukker og fokus går tilbake. Alle flater er minst 44 × 44. Under 600 px brytes baren i rader, og Publiser får full bredde. Knappeteksten kuttes ikke lenger.
- **Kontrollpanelet på mobil:** under 860 px ligger alle faner, «Alt du kan redigere», «Se nettsiden» og «Logg ut» bak en Meny-knapp. Før rullet fanene sidelengs, og utlogging var skjult.
- Testene trykker knappene gjennom Mer med `trykk()` i `test/nettleser/_felles.mjs`.

![Baren på 390 px](bilder/08-bar-390-chromium.png) ![Mer på 1440 px](bilder/08-mer-1440-chromium.png) ![/admin på 390 px](bilder/08-admin-oversikt-390-chromium.png) ![Kontrollpanelets meny](bilder/08-panel-meny-390-chromium.png)

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `npm test` | 519/519 (3 nye byggetester for /admin) |
| `npm run test:nettleser` Chromium og WebKit | grønt i begge, se 09 |
| `t8-innlogging.nett.mjs` | 11/11: skjema og retur, gamle innganger, /admin-oversikt og Logg ut, `til` mot fremmed nettsted, baren og Mer på 320, 390, 768 og 1440 px (44 px, ingen kuttet tekst, ingen vannrett rulling), Mer med tastatur, 200 % zoom, panelets mobilmeny |

## Risiko og rulling tilbake

- Sider med egen `/admin`-rute får ikke den nye oversikten på `/admin`, men `/admin/logg-inn` virker for alle.
- Sider der `vercel.json` skriver om `/admin` (Cécile Moroni Ny) må sjekkes ved oppgradering.
- Rulles tilbake med `git revert` av commiten. Innhold og utkast berøres ikke.
