# 02 · Kartlegg versjoner og migrering (overlevering)

| Punkt | Innhold |
|---|---|
| Grunnlag | `codex/admin-2-milepael-a`, 14.12.2026. Lest fra `~/Desktop/Antigravity/Nettsider`, aldri skrevet dit. Status fra en SELECT på `prospects.prosjektmapper` i ringeappens base. |
| Endring | `verktoy/kartlegg.mjs` (ikke med i npm-pakken), `test/kartlegg.test.mjs`. |
| Rapport | Ligger utenfor pakken fordi den har kundenavn: `admin-2-plan/rapporter/02-versjonskart.md` og `02-versjonskart-tabeller.md`. |
| Tilbakeføring | Slett de to filene. |

## Kommando

```sh
node verktoy/kartlegg.mjs                         # markdown til stdout
node verktoy/kartlegg.mjs --json                  # rådata
node verktoy/kartlegg.mjs --status status.json    # med stage fra ringeappen: { "sold": ["mappe", ...], ... }
node --test test/kartlegg.test.mjs                # 4 tester, 4 bestått
```

Testene bruker syntetiske mapper med manglende låsefil, ulik installert versjon, egen API-kode, samling, panelmodul og et duplikatnavn, og kontrollerer at ingen fil i mappene endres (mtime og størrelse før og etter).

## Resultat i korte trekk

212 mapper (planen sa 207: fire ligger én mappe dypere, resten er trolig nye siden tellingen). 99 på 1.4.0, 41 på 1.9.3, én på 1.13.0. 18 solgte, ingen av dem nyere enn 1.9.3. 48 mapper laster ikke `edit.js`. Taggene v1.0.0 og v1.3.0 har versjonsfeltet 0.1.0, så verktøy for oppgradering (13) må lese taggen.

## Restarbeid

1. Deployet versjon er ukjent. 13 (driftsoversikt) bør lese den fra Vercel eller fra `dist/admin/edit.js`.
2. 39 mapper er ikke koblet i ringeappen. Aleksander bør bekrefte hvilke som er aktive kunder.
