# 13 · Intern driftsoversikt (overlevering)

Grunnlag: `codex/admin-2-milepael-a` (52aec7d). Bygger på kartleggingen fra 02 (`verktoy/kartlegg.mjs`).

## Endring

- `verktoy/driftsoversikt.mjs` (ny, ikke med i npm-pakken): leser prosjektmappene med `finnProsjekter` og `analyser` fra kartlegg.mjs, kjører doctor i samme prosess og skriver tre filer til `--ut`:
  - `driftsoversikt.csv`: én rad per prosjekt.
  - `driftsoversikt.html`: selvstendig side med søk og filter på versjonsstatus og neste handling. Ingen eksterne skript, fonter eller kall. Tabellen vises også uten JavaScript.
  - `driftsoversikt.json`: samme data, kan gis til `--forrige` neste gang.
- Kolonner: prosjekt, versjon, versjonsstatus og grunn, deklarert, låst, installert, moduler, samlinger, tilpasninger, Vercel koblet (ja/nei), dublett med, avvik, siste kontroll, doctor feil, doctor varsler, doctor-regler med feil, neste handling.
- **Versjonsstatus**: `bekreftet aktiv` når låsefila har pakken løst til en ekstern kilde og versjonen stemmer med taggen (taggene v1.0.0 og v1.3.0 har versjonsfeltet 0.1.0, det regnes som samsvar). `lokal` når versjonen bare finnes i package.json eller node_modules, låsefila er uenig, eller pakken peker på en lokal kopi (`file:`, symlenke). `ukjent` når ingen versjon kan leses. Ingen nettverkskall: deployet versjon undersøkes ikke.
- **Tilpasninger**: egen adminrute (`templates/admin.html`, `templates/admin/index.html`, `static/admin/index.html`), egne filer i `static/admin/`, `vercel.json` med rewrites, redirects, routes eller headers som treffer `/admin`, og egne API-filer.
- **Dubletter**: likt navn eller samme Vercel-prosjekt (regelen fra 02), og i tillegg identisk fingeravtrykk (package.json-navn og alle maler), som fanger samme prosjekt kopiert til en annen mappe.
- **Siste kontroll**: tidspunktet doctor ble kjørt. Med `--uten-doctor` eller `--doctor-for` hentes resultat og tidspunkt for de andre prosjektene fra `--forrige`, ellers står feltet tomt.
- **Neste handling**, den første som gjelder: finn versjonen, avklar hvilken kopi som er i bruk, avklar om siden skal kunne redigeres (malene laster ikke edit.js), lås versjonen, doctor feilet, rett doctor-feil, egen gjennomgang (tilpasninger), kan oppgraderes til nyeste versjon (manuelt), ingen.
- Personvern: rapporten tar aldri med tekst fra prosjektene. Doctor-meldinger utelates (de kan sitere kundetekst), bare antall og regelnavn. `.env` og andre skjulte filer leses ikke. Brukernavn og token i URL-er fjernes. Vercel-prosjektets navn og id tas ikke med.
- Skriving: `--ut` avvises hvis den ligger inne i rotmappa. Ingenting skrives i prosjektmappene, og ingenting oppgraderes.
- `test/driftsoversikt.test.mjs` (ny): 6 tester med syntetiske mapper i tmp.

## Kommandoer og resultat

```sh
node verktoy/driftsoversikt.mjs --ut /tmp/drift                      # rot er ~/Desktop/Antigravity/Nettsider
node verktoy/driftsoversikt.mjs <rot> --ut <mappe>                    # annen rot
node verktoy/driftsoversikt.mjs --ut <mappe> --uten-doctor --forrige <forrige>/driftsoversikt.json
node verktoy/driftsoversikt.mjs --ut <mappe> --doctor-for "cecile" --doctor-for "obpc"
```

| Kommando | Resultat |
|---|---|
| `node --test test/driftsoversikt.test.mjs` | 6/6: versjonsstatus (ukjent, lokal, bekreftet, kjent 0.1.0-avvik, lokal sti, symlenke), tilpasninger, dublett kopiert til `Arkiv/`, skjulte mapper (`.skjult kopi`, `.cache/Kunde`) hoppes over, ingen lekkasje av `.env`, skjemadata, innhold, token i spesifikasjon eller låsefil, to kjøringer like bortsett fra tidspunkt, prosjektmappene urørt (mtime og størrelse), doctor av, begrenset og fra forrige kjøring, `--ut` i rot avvist, CSV-escaping |
| `npm test` | 525/525 |
| `npm pack --dry-run` | 67 filer, ingen fra `verktoy/` |
| Prøvekjøring mot Nettsider, til mappe utenfor repoet | 214 prosjekter, 31 s med doctor, under 1 s med `--uten-doctor --forrige`. Kjøring 1 og 2 er like når tidspunktene maskeres (CSV, HTML og JSON) |
| HTML i Chromium (syntetiske data) | Filter på status og søk gir riktig antall, ingen horisontal rulling på siden (tabellen ruller i egen boks) |

## Risiko og rulling tilbake

1. «Bekreftet aktiv» betyr at låsefila i mappa er entydig. Det sier ikke at siden er deployet med den versjonen, og heller ikke at mappa er den levende kopien.
2. Fingeravtrykket for dubletter krever identiske maler. En kopi som har fått én endring, fanges bare av navneregelen fra 02.
3. Neste handling viser bare den første som gjelder. Doctor-regelen `logg-inn-knapp` (lagt til 14.12.2026) slår ut på nesten alle eldre sider, så «Rett doctor-feil først» blir vanligst. Det er en del av oppgraderingen og trenger ikke rettes for seg.
4. Rapportfilene har mappenavn og dermed kundenavn. De skal ligge utenfor repoet.

Tilbakerulling: slett `verktoy/driftsoversikt.mjs`, `test/driftsoversikt.test.mjs` og denne fila, eller `git revert` av committen. Ingen andre filer er endret.
