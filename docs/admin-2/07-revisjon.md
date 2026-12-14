# 07 · Samtidige endringer og lagringsstatus (overlevering)

Grunnlag: `codex/admin-2-milepael-a` med 04, 05 og 06 flettet inn (1a64295).

## Endring

**Server (api/, bin/, build/)**
- `api/_git.mjs`: `lesHode`, `lesFilMedRevisjon` (blob-sha, `mangler` for fil som ikke finnes), `lesRevisjon` (grunnlaget fra en blob), `blobSha`. `commitFiler` tar `forelder` og flytter grenen uten tvang (`force: false`); 422 gir `kode: 'ikke-ff'`. `lesFil` virker som før.
- `api/_revisjon.mjs` (ny, delt med dev-serveren): `konfliktSide` og `konfliktSamling`. Konflikt bare når samme felt (eller innlegg) er endret både av andre og av klienten. Samme verdi som klienten sender, er ingen konflikt (nytt forsøk etter tapt svar).
- `api/save.js`: alt leses fra ett grenhode, commiten bygges på det samme hodet. Flytter grenen seg imens, tas hele runden på nytt (inntil 3 ganger). Klienter kan sende `revisjoner: { 'content/<fil>.json': sha }`. Ved konflikt: 409 med `konflikter: [{ fil, nokler, naa }]` og nye `revisjoner`; ingenting skrives. Lesing (`les`, samling `les`) og godkjent lagring svarer med revisjon. Nytt innlegg sendt på nytt etter tapt svar gir `allerede: true` og ingen `-2`.
- `build/index.mjs`: skriver `dist/admin/revisjoner.json` (sjekksum per innholdsfil, aldri innhold, aldri i offentlig HTML).
- `bin/oppskalert-admin.mjs dev`: samme revisjonsregler som produksjon.

**Klienter (editor/)**
- `editor/konflikt.js` (ny): dialogen «Noen andre har publisert i mellomtiden» med «Min versjon» og «Publisert nå» per felt; for lister vises bare elementene som er ulike. `ventPaaLevering()` følger `/admin/revisjoner.json` til den bygde siden har riktig versjon.
- Direkteredigering: revisjonen fra bygget (eller fra utkastet ved Fortsett), og **bare endrede felt** sendes. Modalen sier «Sendt til publisering», og «Publisert» først når bygget er bekreftet.
- Kontrollpanelet: `publiser()` sender revisjon, venter på forrige publisering og bruker revisjonen den ga. Nye omtaler bygges automatisk på det som ligger publisert. Statusord som over.
- Samlinger: samme kø og revisjon for alle skrivinger; ferdigsiden sier «Sendt til publisering» til bygget er bekreftet.

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `node --test test/revisjon.test.mjs` | 16/16 mot simulert Git (`test/_falsk-git.mjs`): A før B, endring under Git-kallet (samme og annet felt), flere sider uten delvis skriving, utdatert bygd HTML, nytt forsøk uten duplikat, samling, eldre klient, bygget revisjon lik `git hash-object` |
| `npm test` | 514/514 |
| `npm run test:nettleser` Chromium og WebKit | 67/67 hver, 0 todo |
| `t6-konflikt.nett.mjs` | 5/5 i begge: tre flater med to faner, «Min versjon» og «Publisert nå», ny redigering mens første publisering går |
| `t5-revisjon-dev.nett.mjs` | 2/2: dev-serveren følger samme regler |
| doctor A, B, C | 0 feil (B 1 varsel som før) |
| `npm pack --dry-run` | 62 filer |

Skjermbilder: `docs/admin-2/bilder/07-direkte-konflikt-1440.png`, `07-panel-konflikt-1440.png`, `07-samling-konflikt-1440.png`.

## Eldre klienter

Sender ingen revisjon og får dagens oppførsel felt for felt: siste skriving vinner på samme felt (dokumentert i test). Én forbedring gjelder også dem: en publisering som skjer mens deres egen er underveis, blir ikke lenger stille overskrevet, fordi grenen bare flyttes ved fast-forward. Direkteredigering i 1.4.0 til 1.13.0 sender hele siden, så der kan et urørt felt fortsatt skrive en gammel verdi over en nyere. Det forsvinner først når kundesiden oppgraderes.

## Restarbeid og risiko

1. `lagreSamlingsUtsnitt` i edit.js (utsnitt rett på siden) sender ingen revisjon. Den rører bare ett felt i ett innlegg.
2. «Publisert» krever at `/admin/revisjoner.json` serveres fra det nye bygget. Uten den viser flatene anslaget, som før.
3. GitHub sitt svar ved ikke-fast-forward er antatt å være 422 (dokumentert oppførsel). Ikke prøvd mot ekte GitHub, i tråd med grensene.
4. Konfliktdialogen er ikke målt ved 320 px (kort 08, T6).

## Tilbakerulling

`git revert` av committene merket «oppdrag 07 del 1» til «del 5». Uten `revisjoner` i forespørselen oppfører api/save.js seg som før, så klienter fra 04 til 06 virker også etter tilbakerulling av klientdelen alene.
