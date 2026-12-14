# Admin 2.0 del 14: oppgradering, endepunkter og tilbakeføring

Gjelder samlet versjon etter v1.14.0 (Admin 2.0 del 08 til 13). Ingen endring i prosjektet trengs for at det gamle skal virke som før. Det nye kommer i tre nivåer.

## 1. Virker straks etter oppgradering

| Funksjon | Hvor | Trenger |
|---|---|---|
| Felles innlogging på `/admin` og startsiden «Hva vil du gjøre?» | `dist/admin/index.html` | ingenting. Har prosjektet egen `/admin`, røres den ikke |
| Baren med Angre, Forhåndsvis, Publiser og Mer | direkteredigering | ingenting |
| Forhåndsvisning og veiledning første gang | direkteredigering | ingenting |
| Mediebiblioteket («Velg fra biblioteket») | bildemenyen i direkteredigering | ingenting. Bygget skriver `/admin/media.json` |
| Lesbar tekst på Publiser uansett aksentfarge | `edit.css` | ingenting |

## 2. Trenger ett endepunkt i prosjektet

| Funksjon | Fil i prosjektet | Miljøvariabler |
|---|---|---|
| Historikk og gjenoppretting (Mer → Historikk) | `api/historikk.js`: `export { default } from 'oppskalert-admin/api/historikk.js';` | `GITHUB_REPO`, `GITHUB_TOKEN`, `GITHUB_BRANCH` (samme som `api/save.js`) |
| Siste endringer på startsiden | samme `api/historikk.js`, kalt med `{ alle: true }` | samme |
| Besøkstall på startsiden og i panelet | `api/statistikk.js`: `export { default } from 'oppskalert-admin/api/statistikk.js';` | `VERCEL_STATISTIKK_TOKEN`, valgfritt `STATISTIKK_DOMENE`. Vercel Web Analytics må være slått på, og sidene må laste `/_vercel/insights/script.js` |

`oppskalert-admin init` legger til `api/historikk.js` i nye prosjekter. Uten fila viser startsiden «Historikken er ikke koblet til på denne nettsiden ennå», og Mer viser ikke Historikk som virksom. Uten statistikk vises ingen besøkstall, og ingen feilmelding.

## 3. Trenger merker i malen

| Funksjon | Merke |
|---|---|
| Fanen Innstillinger i kontrollpanelet | `data-panel-innstilling="kontakt"` (eller `aapningstider`, `tjenester`, `ansatte`) på et felt som alt har `data-edit` |

Kontaktfelt med lenke trenger `data-edit-lenke` på `<a>`, ellers blir `href` stående med det gamle nummeret når teksten endres:

```html
<!-- Eiersiden (kontakt.html) -->
<a href="tel:+4711111111" data-edit-lenke="tel:telefon"><span data-edit="telefon" data-panel-innstilling="kontakt">+47 11 11 11 11</span></a>
<!-- Andre sider speiler eiersiden, også en knapp som bare sier «Ring» -->
<a href="tel:+4711111111" data-content-src="kontakt" data-edit-lenke="tel:telefon">Ring</a>
```

`doctor` varsler om `tel:`- og `mailto:`-lenker med redigerbar tekst uten merket, og feiler på et merke med feil form.

## Nye filer i `dist/admin/`

`index.html`, `logg-inn.html`, `logg-inn.js`, `forhandsvis.js`, `veiledning.js`, `historikk.js`, `media.js`, `media.css`, `felt.json` (feltene per side), `media.json` (bildene på siden), `standard.json` (malens tekst per felt, brukes ved gjenoppretting), `sider.json` (sidetitler til startsiden). Alt er offentlig lesbart og inneholder bare det som alt står på de offentlige sidene.

## Oppgradering, steg for steg

1. Bytt versjonen i `package.json` og kjør `npm install`, så låsefila følger med.
2. Legg til `api/historikk.js` (og `api/statistikk.js` om besøk skal vises).
3. Kjør `node build.mjs` og `npx oppskalert-admin doctor .`. Doctor skal gi 0 feil.
4. Sammenlign de offentlige HTML-filene i `dist/` med bygget før oppgraderingen. De skal være like byte for byte. Bare `dist/admin/` skal endre seg.
5. Commit og push. Kontroller innlogging på `/admin` og én testpublisering på forhåndsadressen før produksjon.

## Tilbakeføring

1. Sett `package.json` og `package-lock.json` tilbake til forrige versjon (fra git) og kjør `npm ci`.
2. Fjern `api/historikk.js` og `api/statistikk.js` om de ble lagt til. Miljøvariablene kan stå.
3. Bygg og sammenlign som over.

Innhold kunden har lagret med ny versjon, beholdes: `content/*.json` har samme format. Alt-tekst satt per bilde (`<felt>@alt`) ignoreres av eldre versjoner, så bildene får malens alt-tekst igjen til neste oppgradering. Prøvd 14.12 på en kopi av en kundeside: v1.14.0 bygget alle 25 sider med teksten fra den nye versjonen.

## Testdekning (TESTPLAN.md)

| ID | Fil | Merknad |
|---|---|---|
| T1 | `t1-direkteredigering`, `t5-utkast` | |
| T2 | `t2-panel`, `t4-panel` | |
| T3 | `t3-samling`, `t4-samling` | |
| T4 | `t1-direkteredigering`, `t4-panel`, `t4-samling` | |
| T5 | `t5-revisjon-dev`, `t6-konflikt`, `test/revisjon.test.mjs` | mot simulert Git |
| T6 | `t8-innlogging`, `t9-mediebibliotek` | 320, 390, 768 og 1440 px, emulert. Ingen fysisk mobil |
| T7 | `t9-forhandsvisning` | |
| T8 | `t10-historikk`, `test/historikk.test.mjs` | mot simulert Git og dev-serveren, ikke ekte GitHub |
| T9 | `t9-mediebibliotek` | |
| T10 | `t12-oversikt`, `test/oversikt.test.mjs` | |
| T11 | manuelt på kopi av kundeside, se rapporten for piloten | én kundeside, fra v1.14.0 |
