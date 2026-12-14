# 12 · Oversikt og kundemoduler (overlevering)

Grunnlag: integrasjonsgrenen med 08, 09, 10 (bc1e81c), 11 (0996a7e) og 13 (7125357) flettet inn.

## Endring

- **Startsiden på /admin** (`editor/logg-inn.js`, `logg-inn.html`) viser nå:
  - **Rediger nettsiden** (hovedvalg).
  - **Snarveier fra reelle merker:** Kontrollpanel når `panel.json` finnes, Innstillinger når siden har `data-panel-innstilling`, og én rad per samling. En enkel side uten panel får bare Rediger nettsiden og Siste endringer.
  - **Besøk:** tallet for siste 30 dager vises bare når `/api/statistikk` svarer med tall. Ikke koblet (404, 405, `ikke-koblet`): ingenting vises. Feil: en kort melding. Eksempeltallene fra dev-serveren er merket som eksempeltall.
  - **Siste endringer:** fra historikken (oppdrag 10) for opptil 6 sider fra `felt.json`, de 5 nyeste med side og tidspunkt. Hver tilstand har egen tekst: henter, ingen endringer ennå, ikke koblet til, og feil med «Prøv igjen». Svarer bare noen sider, vises lista med en merknad.
  - Hver del henter for seg. Én tjeneste som feiler stopper aldri resten.
- **Nytt merke `data-panel-innstilling`** (`build/panel.mjs`): `aapningstider`, `kontakt`, `tjenester` eller `ansatte` på et eksisterende `data-edit`-felt eller en liste. Feltet havner i fanen «Innstillinger» (sist i panelet) med riktig etikett, og redigeres med samme felt som på siden. `data-panel-etikett` overstyrer etiketten.
- **doctor:** ny regel `panel-innstilling` (varsel) for ukjente verdier.
- Fanen Innstillinger har eget ikon i panelet.

![Start, enkel side](bilder/12-start-enkel-390-chromium.png) ![Start, modulrik side](bilder/12-start-modulrik-390-chromium.png) ![Innstillinger](bilder/12-innstillinger-390-chromium.png) ![Feil per modul](bilder/12-start-feil-1440-chromium.png)

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `test/oversikt.test.mjs` | 3/3: Innstillinger-fanen med etiketter og rekkefølge, ingen fane uten merker, doctor-varsel med linje |
| `t12-oversikt.nett.mjs` (T10) | 6/6: enkel side uten panel.json, modulrik side med Innstillinger som åpner riktig fane, samlinger, ventende/tom/utilgjengelig/feil per modul med Prøv igjen, utlogget bruker henter ingen private data, offentlig side gjør ingen API-kall og ingen kall til andre nettsteder |
| Gamle innganger og direkte /admin | dekket av `t8-innlogging` |

## Risiko og rulling tilbake

- Siste endringer gjør ett kall per side (maks 6) mot GitHub ved hver visning av startsiden.
- Innstillinger bruker bare felt siden allerede har. Mangler siden et felt for åpningstider, må det merkes opp i malen først.
- Rulles tilbake med `git revert`. Merket `data-panel-innstilling` ignoreres av eldre versjoner.
