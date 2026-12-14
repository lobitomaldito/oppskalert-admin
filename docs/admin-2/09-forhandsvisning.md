# 09 · Forhåndsvisning og introduksjon (overlevering)

## Endring

- **Forhåndsvis** (`editor/forhandsvis.js`, ny) viser siden med alle ulagrede endringer i sidens egen mal, uten rammer, knapper eller adminskript. Kopien vises i en ramme med `sandbox="allow-scripts"`. Der stoppes alt annet enn GET (fetch, XHR, sendBeacon), skjemaer og lenker til andre sider. Ingenting kan sendes fra visningen.
- Mobil (390 px) og PC kan velges når vinduet er minst 900 px bredt. På mobil vises siden i full bredde.
- «← Tilbake til redigering» eller Escape lukker. Rulleposisjon, bilder i minnet, utkastet og Angre står, og fokus går tilbake til Forhåndsvis.
- **Veiledning** (`editor/veiledning.js`, ny): fire korte steg første gang redigeringen slås på. «Hopp over» og «Ferdig» lagrer valget i `localStorage` (`oppskalert-veiledning-sett`). «Vis veiledningen» i Mer åpner den igjen. På mobil ligger kortet øverst, så baren synes.
- **Panelet** viser «Vises på: Forsiden, /side» øverst i hver fane, med lenker, så det er tydelig hvor listeendringene havner. Panelets lister forhåndsvises ikke i sidemalen ennå. Det er sammendraget i panelet som gjelder der.

![Forhåndsvisning 390 px](bilder/09-forhandsvis-390-chromium.png) ![Mobilvisning på PC](bilder/09-forhandsvis-mobil-1440-chromium.png) ![Veiledning](bilder/09-veiledning-390-chromium.png)

## Kommandoer og resultat

| Kommando | Resultat |
|---|---|
| `t9-forhandsvisning.nett.mjs` | 3/3 i begge: endret tekst og liste uten adminmarkeringer, mobil 390 px og PC, POST fra visningen stoppes og når aldri serveren, tilbake med fokus og Angre, Escape, veiledning hopp over, ikke igjen av seg selv, åpne fra Mer og bla til Ferdig |
| `t1`, `t6` | uendret oppførsel, nå gjennom Mer |

## Risiko og rulling tilbake

- Skript på siden kjører i visningen (animasjoner, menyer). Et skript som sender data med GET, når fortsatt ut. Sporing som bruker bilder eller GET-kall, stoppes ikke.
- Veiledningen lagrer ett flagg i `localStorage` per nettleser.
- Rulles tilbake med `git revert`. Ingen datamodell er endret.
