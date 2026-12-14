# 06 · Sikre samlinger (overlevering)

## Grunnlag

`codex/admin-2-milepael-a` på a94930c (v1.13.0 + kort 00 til 03). Gren `codex/admin-2-06`. Testprosjekt C (samlingen «aktuelt» med to innlegg og en skjult kladd).

## Endring

| Fil | Hva |
|---|---|
| `editor/samling.html` | Laster `/admin/utkast.js` før `samling.js` (lastekontrakten i 03). |
| `editor/samling.js` | Utkast per innlegg i fanen, gjenoppretting, 401 uten tap, utlogging som spør, konkrete feilmeldinger, tidsavbrudd og nytt forsøk uten duplikat. |
| `editor/side.css` | Egen blokk nederst merket «06» (`.utkast-status`, `.utkast-boks`, `.utkast-rad`). |
| `test/nettleser/t3-samling.nett.mjs` | Fire todo fjernet, tre nye tester. |
| `test/nettleser/t4-samling.nett.mjs` | Ny: T4 for samlinger, 9 tester. |
| `docs/admin-2/bilder/06-*.png` | Utkastboksen i lista og statuslinja i skjemaet, 390 px. |

Slik virker det:

1. **Identitet.** Et nytt innlegg får en lokal id `ny:<tid><tilfeldig>` når skjemaet åpnes. Den er aldri en gyldig slug, så den kan ikke kollidere med et lagret innlegg. Eksisterende innlegg bruker slugen. Id-en er `element` i utkastnøkkelen (`side: 'samling'`, `modul: 'samling'`, `liste: <samling>`).
2. **Hva som lagres.** Bare felt som er endret fra det lagrede innlegget: tekstfelt, rik tekst, valg, bildeadresse, utsnitt (`<felt>@pos`) og `_kladd`. Nye bildefiler blir i minnet. Et nytt bilde gir `_nyttBilde`, og etter omlasting står det at bildet må velges på nytt. Utsnittet til et nytt bilde lagres ikke, fordi det hører til fila. Gjenopprettet utkast kan derfor ikke publisere en brutt bildereferanse.
3. **Lagres når.** Hver `input`- og `change`-hendelse i skjemaet, og etter bildevalg, galleri og utsnitt. Skrives innen 500 ms og straks ved navigasjon (utkast.js). Statuslinja viser «Ulagrede endringer» og «Utkast lagret i denne fanen. Ikke publisert.». Nettleseren spør før siden lukkes bare når et nytt bilde er i minnet.
4. **Ved åpning.** Lista får boksen «Ulagrede endringer» med tittel, «Nytt innlegg», «Endring i skjult innlegg» eller «Endring i publisert innlegg», tidspunkt og «Fortsett» og «Forkast». Rediger på et innlegg med utkast åpner utkastet og sier fra med klokkeslett.
5. **Rensing.** Gjenoppretting går gjennom samme rensing som et lagret innlegg: rik tekst gjennom `rensHtml`, linje- og kortfelt via `htmlTilTekst` og `escapeHtml`, valg bare blant de gyldige, bilder bare som adresser på nettstedet, utsnitt bare på formen `NN% NN%`.
6. **Kladd og synlighet.** Et utkast er ulagret arbeid i fanen. En kladd (`_kladd`) er et lagret, skjult innlegg. Synligheten følger det lagrede innlegget. Et utkast kan skjule et innlegg, men aldri gjøre et skjult innlegg offentlig: da står haken, og skjemaet sier «Innlegget er fortsatt skjult fra nettsiden. Fjern haken selv hvis det skal vises.»
7. **401.** Utkastet skrives før kallet. Ved 401 vises innloggingen med «Det du skrev, er tatt vare på». Etter ny innlogging åpnes skjemaet igjen med verdiene fra minnet (nye bilder også), og ingenting publiseres før kunden trykker Publiser.
8. **Logg ut** kaller `oppskalertUtkast.loggUt()`. Ved ja ryddes utkastene og bildene i minnet.
9. **Feil ved Publiser.** Frakoblet, 400, 413, 429, 5xx og tidsavbrudd (90 s, `oppskalertSamling.ventetid`) gir egen norsk setning som slutter med «Det du skrev, er tatt vare på i denne fanen.» Knappen kan trykkes igjen, utkastet står.
10. **Ingen duplikater.** Når et nytt innlegg får usikkert svar (frakoblet, tidsavbrudd, 5xx), huskes tittelen og slugene som fantes (`_sendt` i utkastet, så det overlever omlasting). Neste Publiser leser lista først. Finnes et innlegg med samme tittel og en ny slug fra samme rot (`tittel` eller `tittel-2`), oppdateres det i stedet for å lage et nytt.
11. **Godkjent lagring** kaller `bekreft(innsendt)`. Det som ble skrevet mens lagringen gikk, blir stående, for et nytt innlegg under den nye slugen. Andre utkast røres ikke.

Laget uten at det sto i kortet: knappen «Avbryt» i skjemaet heter nå «Tilbake til listen», fordi den ikke lenger kaster arbeidet.

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `npm test` | 495/495 |
| `npm run test:nettleser` (Chromium) | 40 tester: 31 bestått, 9 todo (t1 og t2, kort 04 og 05), 0 feil |
| `NETTLESER=webkit npm run test:nettleser` | 40 tester: 31 bestått, 9 todo, 0 feil |
| `node --test test/nettleser/t3-samling.nett.mjs` | 9/9 i begge, ingen todo igjen |
| `node --test test/nettleser/t4-samling.nett.mjs` | 9/9 i begge |
| `node test/prosjekter/klargjor.mjs c-samling` | doctor: ingen feil, 0 varsler |

Tester for «Ferdig når»:

- To nye innlegg: to nøkler, to rader, Fortsett åpner riktig, Publiser av det ene lar det andre stå, Forkast fjerner det.
- Skjult kladd: endret tittel og fjernet hake, omlasting, Fortsett: haken står, Publiser lagrer `_kladd: true`, utkastet er ryddet.
- Rensing: et utkast med `<script>`, `onclick` og `<img onerror>` gir `<p>Hei</p>`.
- T4: seks feiltyper med konkret beskjed, ingen «✓» eller «Publisert», tittel og utkast står, ingenting lagret. Tre varianter av lagret-men-uten-svar (tidsavbrudd, 500, tidsavbrudd + omlasting): nøyaktig ett innlegg, kallene er `ny` og så `oppdater`.

## Restarbeid og risiko

1. **Ønske i `editor/utkast.js` (delt fil, ikke endret):** `harBildedata` slår ut på teksten «data:» hvor som helst. Skriver kunden «Nøkkeldata: …» i et felt, blir feltet bare i minnet. Forslag: test på `/data:[a-z]+\/[\w.+-]+;base64,/i`.
2. **Ønske i `editor/utkast.js`:** en funksjon som lister utkast for et prefiks. Samling.js bygger nøkkelprefikset selv og er dermed bundet til formatet i `nokkel()`.
3. **Revisjon:** utkastet sammenlignes ikke med en nyere versjon på serveren (kort 07). Utkastet har bare endrede felt, så urørte felt følger serveren.
4. **Duplikatsjekken** kjenner igjen innlegget på tittel og ny slug. Lager noen andre et innlegg med samme tittel i samme øyeblikk, kan det bli oppdatert i stedet.
5. «Merk som …» og «Slett for godt» bruker fortsatt serverens feiltekst. De har ikke utkast og var utenfor kortet.
6. Ingen fysisk mobil testet. 390 px er emulert.

## Tilbakerulling

`git revert <commit>`. Ingen data eller skjema er endret, og utkast i sessionStorage forsvinner av seg selv etter 8 timer eller når fanen lukkes.
