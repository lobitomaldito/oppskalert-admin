# oppskalert-admin

Motoren som gir en statisk nettside et redigeringspanel klienten kan bruke selv.
Klienten skriver rett på siden, trykker Publiser, og innholdet blir committet til
git. Vercel bygger, og besøkende får ren statisk HTML uten kall på lesestien.

Én pakke, versjonert. En rettelse her når alle sider som oppgraderer.

## Slik henger det sammen

```
templates/*.html  +  content/<side>.json   ->  build  ->  dist/*.html
```

Malene bærer instrumenteringen (`data-edit` og resten). `content/<side>.json` er
det klienten har skrevet. Byggesteget baker innholdet inn i malen og skriver
`dist/`. Editoren `dist/admin/edit.js` lastes bare for den som har oppgitt riktig
PIN, så en besøkende henter ingenting ekstra.

Publisering går til `POST /api/save`, som skriver `content/<side>.json` og
eventuelle nye bilder i ett commit via GitHub Git Trees API. Ett commit betyr
ett bygg, også når tekst og bilder endres i samme runde.

## Installering i et prosjekt

Krever Node 18 eller nyere.

```bash
npm i "github:lobitomaldito/oppskalert-admin#v1.3.1"
npx oppskalert-admin init .
```

`init` skriver fem filer og hopper over dem som finnes fra før:

| Fil | Innhold |
|---|---|
| `build.mjs` | tre linjer som kaller `build()` fra pakken |
| `api/save.js` | re-eksport av pakkens handler |
| `api/verify-pin.js` | re-eksport av pakkens handler |
| `api/historikk.js` | re-eksport av pakkens handler (Historikk i Mer-menyen) |
| `static/css/tokens.css` | de fem `--adm-*`-fargene admin-baren arver |

`api/`-filene må ligge som ekte filer i prosjektet fordi Vercel ruter på filsti.
Ett re-eksport-uttrykk holder, Node File Trace følger importen inn i
`node_modules`.

`init` setter også `"type": "module"` i `package.json`. Re-eksportene er ESM,
og uten typen laster Vercel dem som CommonJS: hvert kall til `/api/save` og
`/api/verify-pin` svarer `FUNCTION_INVOCATION_FAILED`, og loggen viser
`ERR_REQUIRE_ESM`. `npm init -y` skriver `"type": "commonjs"` på nyere npm, så
dette rammer nesten alle nye prosjekter. `dev` og bygget merker ingenting, feilen
viser seg først etter deploy. Retter du `package.json` for hånd:
`npm pkg set type=module`. Har siden egne endepunkter i `api/` skrevet med
`require` eller `module.exports`, må de skrives om til `import`/`export`.
`doctor` flagger begge tilfellene (regelen `api-modultype`).

Fjern `node-html-parser` fra prosjektets egne `dependencies` hvis den ligger der.
Pakken tar den med seg.

I `vercel.json`:

```json
{ "buildCommand": "node build.mjs", "outputDirectory": "dist", "cleanUrls": true }
```

I hver mal under `templates/`:

```html
<body data-page-key="index">
  ...
  <script src="/admin/edit.js" defer></script>
</body>
```

`data-page-key` avgjør hvilken `content/<side>.json` siden leser og skriver.
Uten den starter editoren ikke.

**Ikke lenk `/admin/edit.css` i `<head>`.** `edit.js` injiserer stilarket selv
når en verifisert admin er inne. Lenkes det i malen også, laster hver
besøkende 14,7 kB CSS de aldri bruker.

Admin åpnes ved å skrive `admin` på tastaturet, eller ved å trykke fem ganger på
kredittlinja i bunnen (`.footer__credit`) på mobil. Et element med
`data-admin-login` gir en synlig innloggingslenke i tillegg.

### Migrere et eksisterende prosjekt

Gjelder et prosjekt som fra før har sin egen, håndbygde versjon av panelet.
Rydd den bort før `init` kjører.

```bash
rm -f api/save.js api/save-image.js api/verify-pin.js api/_rateLimit.js
rm -rf build.mjs dev-server.mjs static/admin node_modules dist
npm pkg delete dependencies.node-html-parser
```

Første linje sletter admin-motorens egne filer i `api/` ved navn. Siden kan ha
egne endepunkter der, som et kontaktskjema, og en `rm -rf api` sletter dem
også. Andre filer i `api/` er sidens egne og skal stå.

Fortsett med installeringen over: `npm i`, så `npx oppskalert-admin init .`.
Kjør `oppskalert-admin doctor .` og `node build.mjs` etterpå for å bekrefte at
siden bygger med det nye panelet.

### Oppgradere

Et prosjekt får en rettelse først når avhengigheten peker på den nye taggen.
Bytt taggen og installer på nytt, kjør så `doctor` og bygget:

```bash
npm i "github:lobitomaldito/oppskalert-admin#v1.15.4"
npx oppskalert-admin doctor .
node build.mjs
```

**v1.15.4:** `api/nyhetsbrev.js` og `api/tilbakemelding.js` avviser også
innsendinger uten `_t`, som `henvendelse.js` fra v1.15.3. Sjekk at begge skjemaene
sender det før du oppgraderer. Samme rettelse i v1.13.2.

**v1.15.3:** `api/henvendelse.js` avviser innsendinger uten `_t` (spamroboter som
poster utenom scriptet). Skjemaer uten `_t` slutter å virke, så sjekk at
`main.js` på siden sender det før du oppgraderer. Samme rettelse i v1.9.5.

**v1.15.2:** `doctor` krever «Logg inn» på alle redigerbare maler, også
`404.html` og innleggsmaler (`_*.html`), og på maler som har `data-edit` eller
laster `/admin/edit.js` uten `data-page-key`. Legg
`<button type="button" class="footer__admin-link" data-admin-login>Logg inn</button>`
nederst i bunnteksten. Motoren er uendret.

**v1.15.0, Admin 2.0.** Det gamle virker som før uten endringer i prosjektet.
Historikk og besøk trenger hvert sitt endepunkt (se `docs/admin-2/14-pilot.md`).
Alt-tekst i bildelister følger bildet, som i v1.9.4. Teksten på Publiser og de andre knappene i aksentfargen
velges nå etter kontrast. Motoren tar den av `--adm-flate` og `--adm-tekst` som
synes best mot `--adm-aksent`. Før var den alltid `--adm-flate`, og på 34
kundesider med mørk aksent var Publiser nesten usynlig. Vil en side ha en
bestemt farge, setter den `--adm-paa-aksent` selv. `doctor` feiler nå også
på en redigerbar side uten synlig «Logg inn» (`data-admin-login`) og på
`--adm-aksent` med under 2:1 kontrast mot `--adm-flate`.

**v1.15.0, innlogging og forhåndsvisning:** `/admin` er felles innlogging med
retur til siden du kom fra, og viser alt som kan redigeres. Baren har Angre,
Forhåndsvis, Publiser og Mer (Avslutt, Forkast, Kontrollpanel, Logg ut). Forhåndsvis
viser siden med endringene uten adminmarkeringer, på mobil og PC, uten at noe kan
sendes. En kort veiledning vises første gang. Kontrollpanelet har Meny-knapp på
mobil. Har siden en egen `/admin`, røres den ikke.

**v1.15.0, historikk, bilder og startside:** Historikk i Mer viser tidligere
versjoner av en side og henter dem inn som et utkast (krever `api/historikk.js`
i prosjektet, se `docs/admin-2/10-historikk.md`). Bildemenyen kan velge et bilde
som ligger på siden fra før, med eget utsnitt og egen alt-tekst per bruk.
`/admin` viser siste endringer for hele nettstedet (ett kall, sidenavn fra `<title>`)
og besøk der det finnes. Nytt merke
`data-panel-innstilling="kontakt|aapningstider|tjenester|ansatte"` legger
eksisterende felt i fanen Innstillinger. `data-edit-lenke="tel:telefon"` gjør at
telefon- og e-postlenker følger feltet, og `doctor` varsler om lenker som ikke gjør
det. Vanlig tekst som bildeadresse bakes ikke lenger inn. Oppgradering, endepunkter og tilbakeføring:
`docs/admin-2/14-pilot.md`. Veiledning til kunden: `docs/admin-2/kundeguide.md`.

**v1.14.0:** feilrettingsversjon, ingen endring i prosjektet trengs. Det kunden skriver,
går ikke lenger tapt ved fanebytte, omlasting eller utløpt innlogging: direkteredigering,
panelet og samlinger lagrer et utkast i fanen (sessionStorage, 8 timer) og tilbyr
«Fortsett» eller «Forkast» etter omlasting. Endrer to personer det samme feltet, får
den siste spørsmålet om hvilken versjon som skal stå, i stedet for å skrive over den
andre. Ulike felt publiseres begge. Status sier «Sendt til publisering», og
«Publisert» først når den bygde siden har den nye versjonen. Bygget skriver
`/admin/revisjoner.json` (bare sjekksummer). Direkteredigering sender bare feltene som
er endret. Detaljer i `docs/admin-2/03-utkast.md` til `07-revisjon.md`.

**v1.13.0:** hente-knapp på en liste i panelet. `data-panel-synk="/api/x"` (og
`data-panel-synk-tekst`) på en `data-panel`-liste gir en knapp som sender `{ pin }` til
endepunktet. Svarer det `{ ok, poster, melding }`, vises de nye postene med en gang. Brukt til
å hente show fra Linktree. `_git.mjs` og `_rateLimit.mjs` kan nå importeres.

**v1.12.1:** fanen «Bestillinger» i panelet. Merk et bestillingsskjema med
`data-panel-bestillinger`, og legg `export { default } from 'oppskalert-admin/api/bestillinger.js'`
i `api/bestillinger.js`. Sidens eget betalingsendepunkt skriver radene i Supabase-tabellen
`bestillinger` (status venter, betalt, sendt; `oppskalert-admin/api/_supabase.mjs` kan importeres),
panelet viser de betalte og lar kunden merke dem sendt. (v1.12.0 manglet eksportene.)

**v1.11.0:** kontrollpanelet har fått nytt utseende: mørk meny til venstre med
ikoner, store overskrifter og kort, og fargene og fontene hentes fra sidens egen
`tokens.css` (se «Utseende» under «Kontrollpanel»). Ny fane med besøkstall fra
Vercel Web Analytics, opt-in med `data-panel-statistikk` og `api/statistikk.js`.
Ingenting må endres i et prosjekt som oppgraderer: uten tokens får panelet
nøytrale farger, uten merket ingen besøkstall.

**v1.9.2:** under redigering navigerer et trykk aldri bort fra et listeelement
som ligger i en lenke (kort som lenker til en underside), heller ikke fra et
tekstfelt i en knapp. Teksten får markøren, resten av kortet åpner bildemenyen,
også når et overlegg (`a::after`) ligger over bildet. Utenfor redigering virker
lenkene som før. Kom fra Cécile Moroni 27.11.2026. Har et prosjekt et eget
påplaster for dette i `main.js` (`preventDefault` på kortlenker i
`adm-editing`), kan det fjernes etter oppgraderingen.

**v1.8.0:** kontrollpanel på `/admin/panel`, med egen knapp i admin-baren:
omtaler fra kundene, show med dato, logoer i fast format, media og nøkkeltall.
Opt-in med `data-panel`-merker, se «Kontrollpanel». Lister med `data-panel`
redigeres bare i panelet, ikke lenger inline. Nytt i bygget: `data-list-href`
gir lenker i listekort, og et tomt bildefelt skjuler bildet.

**v1.7.0:** ny modul `api/instagram.js` henter kundens Instagram-innlegg til
forsiden hver natt. Opt-in, se «Instagram på forsiden». Ingenting endres for
prosjekter som ikke tar den i bruk.

**v1.6.5:** `doctor` feiler når en mal har `data-page-key` men ikke laster
`/admin/edit.js` (regelen `edit-skript`). Uten skriptet åpner verken `?edit`,
tastaturkoden eller trykk i bunnteksten innloggingen. Kom fra Waaltorp
18.11.2026. Gir `doctor` denne feilen etter oppgraderingen, legg
`<script src="/admin/edit.js" defer></script>` inn før `</body>` i malen.

**v1.5.8:** knappen som skjuler et listeelement sier «Skjul» og «Vis» i stedet
for et øye-ikon, og redigeringslinja forteller at elementet ikke vises for
besøkende. Øyet ble lest som «forhåndsvis», og en klient skjulte sin egen profil
uten å merke det. «Fjern» spør nå før elementet tas bort.

**v1.5.7:** hurtigknappen «Merk som …» i lista på `/admin/samling` vises bare
når `data-innlegg-valg` har nøyaktig to valg (Til salgs|Solgt). Med tre eller
flere er feltet en kategori, og knappen flyttet innlegget til en annen kategori
med ett trykk. Kategorien endres nå bare i skjemaet.

**v1.5.5:** `doctor` feiler når et element har både `data-edit` og en
`data-tone-N`. Design Lab fra `/quick-demo` kjører `settTone('1')` ved hver
sidelasting, og leser den tone 1 fra `data-tone-1`, ser besøkende den gamle
demoteksten i stedet for det kunden har lagret. Feilen forsvinner når skriptet
leser tone 1 fra elementets egen tekst (`el.__t1 = el.textContent`), eller når
`data-tone-*` fjernes fra redigerbare elementer.

**v1.5.4:** lange tekstfelt på redigeringssiden (`data-innlegg` på `div`,
`section`, `article`) er formaterte felt i stedet for et vanlig tekstfelt:
knapper for mellomtittel, fet, kursiv, punktliste, nummerert liste og lenke, og
klienten ser formateringen mens hun skriver. Innliming fra Word og nettsider
beholder fet, kursiv, lister, titler og lenker og mister resten. Alt renses mot
en hviteliste (`p`, `h2`, `h3`, `strong`, `em`, `ul`, `ol`, `li`, `a`, `br`)
på vei inn og ut. **Endring for prosjekter med samling:** innleggsmalen bør
style `h2`, `h3`, `ul`, `ol` og `a` inne i brødteksten, ellers ser en
mellomtittel ut som vanlig tekst på siden. Gamle innlegg er rene `<p>` og
vises som før.

**v1.5.2:** et bilde med gjennomsiktighet som lastes opp på redigeringssiden
for samlinger (`/admin/samling`), får hvit bunn når det gjøres om til jpg.
Før ble de gjennomsiktige delene svarte.

**v1.5.1:** et png-bilde uten gjennomsiktighet (skjermbilde, bokomslag) lagres
nå som jpg når panelet krymper det. Før forble det png, kvaliteten virket ikke,
og et enkelt bilde kunne fylle hele publiseringskøen og gi meldingen «For mange
bilder på én gang». En png med gjennomsiktige piksler forblir png. Er ett bilde
alene over grensen, sier panelet nå «Bildet er for stort» i stedet. jpg-bilder
laget av webp eller avif med gjennomsiktighet får hvit bunn, før ble den svart.

**v1.5.0:** samlinger får en egen redigeringsside (`/admin/samling`) med
liste, nytt innlegg, rediger, skjul og slett, og `editor/skjema.js` gir store
knapper inn dit fra nettsiden. **Endring for prosjekter med samling:** det gamle
«Nytt innlegg»-overlegget i admin-baren er borte; knappen står nå over lista og
går til redigeringssiden. Legg `<script src="/admin/skjema.js" defer></script>`
også i innleggsmalen for å få Rediger-knappen der. Nytt: egen mal per samling
(`_<navn>.html`), felttypene valg, galleri og rekkefølge, relaterte innlegg,
`data-samling-sist`, og handlingene `oppdater`, `slett` og `les` i `/api/save`.
Bildevelgeren i panelet godtar også avif og heic, som gjøres om til jpg i
nettleseren (heic bare i Safari).

**v1.4.0:** `doctor` fanger fire nye ting, hentet fra en sjekkliste over vanlige
vibekoding-feil: lenker uten mål (`href="#"`, tom `href`, et internt anker uten
matchende `id`), manglende `<title>`/meta description/favicon på en side,
manglende `templates/404.html` og en header/nav uten lenke hjem (alle fire som
feil), og et hardkodet årstall ved siden av `©` (varsel). Et prosjekt som
allerede manglet noe av dette feiler på `doctor` etter oppgraderingen; rett
opp det som meldes, det var reelle mangler før også.

**v1.3.1:** `doctor` feiler når `api/*.js` bruker `import`/`export` og
`package.json` mangler `"type": "module"`, og `init` setter typen. Et prosjekt
som allerede kjører på Vercel har typen fra før, ellers hadde publiseringen aldri
virket. Gir `doctor` denne feilen etter oppgraderingen, kjør
`npm pkg set type=module` før neste deploy.

**v1.3.0: alle prosjekter bør oppgradere.** To feil i admin-baren er rettet:

- Sidens `--adm-*`-farger ble overstyrt. `edit.js` legger `edit.css` sist i
  `<head>`, og fallbackene der sto på `:root` med samme spesifisitet som sidens
  egne, så hver side fikk den blå standardbaren. Fallbackene står nå på
  `:where(:root)` med spesifisitet 0, og `:root` i sidens `tokens.css` vinner.
  `init` skriver `html:root`, som vinner også mot eldre versjoner. Et prosjekt
  som har omgått feilen med `html:root` kan beholde det.
- Baren har fått mobiloppsett. Under 600 px ligger den i full bredde med to
  rader: knappene øverst, statusteksten under, kuttet med ellipse. Under 360 px
  viker Admin-merket for knappene. En lang feilmelding vises derfor bare
  delvis på mobil.

Taggen tar også med samlinger (se egen seksjon), som står av til prosjektet
oppretter `content/samlinger/`.

## Miljøvariabler

Settes i Vercel, på prosjektet.

| Variabel | Påkrevd | Beskrivelse |
|---|---|---|
| `ADMIN_PIN` | ja | PIN-en klienten logger inn med. Mangler den, svarer API-et 500 og ingen slipper inn. |
| `GITHUB_REPO` | ja | `konto/repo` som publiseringen committer til. |
| `GITHUB_TOKEN` | ja | Token med skrivetilgang til innholdet i repoet. |
| `GITHUB_BRANCH` | nei | Standard `main`. |
| `ADMIN_REBUILD_MS` | nei | Nedtellingen klienten ser etter Publiser. Standard 50000. |

`ADMIN_REBUILD_MS` skal måles på det enkelte prosjektet:

```bash
npx oppskalert-admin tid          # forklarer målingen
npx oppskalert-admin tid 62000    # skriver admin-tid.json med den målte verdien
```

Sett den samme verdien i Vercel. En nedtelling som går ut før siden er klar leser
som en feil, og da trykker klienten Publiser en gang til.

## `kobler`: koble en side til admin-panelet

```bash
oppskalert-admin kobler [sti]
```

Setter de fire miljøvariablene over i Vercel, på riktig prosjekt, uten å lime
inn i fire felter i et nettgrensesnitt. Forutsetter at prosjektet allerede er
lenket med `vercel link`, og at det har en GitHub-remote (`git remote get-url
origin`).

| Variabel | Hvordan den settes |
|---|---|
| `ADMIN_PIN` | genereres, seks tilfeldige siffer |
| `GITHUB_REPO` | leses fra git sin origin-remote |
| `GITHUB_TOKEN` | limes inn av deg, se under |
| `ADMIN_REBUILD_MS` | måles: en merkefil committes, pushes, og kommandoen poller den
  live siden til den nye verdien dukker opp der |

Kommandoen viser hva den vil gjøre og venter på en bekreftelse før den setter
noe som helst. Til slutt kjører den `doctor` automatisk og skriver resultatet,
så du vet om noe mangler før lenken går til kunden.

**Tokenet er det ene manuelle steget.** GitHub har ikke noe endepunkt for å
lage et fine-grained tilgangstoken, så det må lages for hånd i nettleseren.
De to veiene rundt det er begge dårligere sikkerhet: gjenbruk av ditt
personlige token gir hver kundeside skrivetilgang til alt kontoen din eier
(lekker én side, ryker alle), og en delt GitHub-app må ha privatnøkkelen sin
liggende i hvert eneste kundeprosjekt (lekker én, kan angriperen lage tokens
for samtlige). Et fine-grained token per kundeside begrenser skaden ved
lekkasje til den ene siden.

Kommandoen åpner GitHub-skjemaet ferdig utfylt med URL-parametrene GitHub
dokumenterer ([Pre-filling fine-grained personal access token details using URL
parameters](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)):

| Felt | Verdi |
|---|---|
| Token name | `admin-<repo>`, kuttet til 40 tegn |
| Description | `oppskalert-admin: publisering fra admin-panelet til <eier>/<repo>` |
| Resource owner | eieren av repoet |
| Expiration | No expiration (`expires_in=none`) |
| Permissions | Contents = Read and write |

**Ingen utløp, med vilje.** Går tokenet ut, slutter Publiser-knappen på
kundesiden å virke uten forvarsel. Tilgangen er allerede begrenset til ett repo
og Contents, så et token som varer gir mindre risiko enn en kundeside som
stopper.

Repovalget har ingen URL-parameter, og GitHub forhåndsvelger **All
repositories**. Du gjør derfor tre klikk:

1. **Repository access:** bytt til Only select repositories.
2. **Select repositories:** velg det ene repoet siden ligger i.
3. **Generate token**, og kopier tokenet.

Lim inn det ferdige tokenet når kommandoen ber om det. Det vises ikke mens du
skriver, og det havner aldri på disk, i en logg eller på en kommandolinje.
`vercel env add` leser det fra stdin.

PIN-en skrives til skjermen én gang, helt til slutt. Noter den og send den
videre til kunden. Kommandoen sender den ikke selv.

## Instrumentering

Attributtene i malen bestemmer hva klienten kan redigere.

| Attributt | Virkning |
|---|---|
| `data-edit="nokkel"` | Redigerbar tekst. Innholdet hentes fra `nokkel` i sidens JSON. |
| `data-edit-image="nokkel"` | Bilde. En `<img>` får `src`, alt annet får `background-image`. |
| `data-editable-list="nokkel"` | Beholder for en liste. Verdien i JSON er en tabell med objekter. |
| `data-list-item` | Ett kort i lista. Hvert kort er sin egen mal, etter indeks. |
| `data-list-field="felt"` | Redigerbar tekst inne i et kort. |
| `data-list-image-field="felt"` | Bilde inne i et kort. |
| `data-content-src="side"` | Elementet og alt under henter innholdet sitt fra en annen sides JSON. |
| `data-edit-lenke="tel:felt"` | På en `<a>`: `href` lages fra feltet (`tel:` eller `mailto:`), også når lenketeksten er «Ring». Uten innhold står malens `href`. Ugyldig verdi gir ingen `href`. |

To detaljer verdt å kjenne:

**Fokuspunkt.** Nøkkelen `nokkel@pos` styrer utsnittet i et beskåret bilde, for
eksempel `"50% 22%"`. Den settes som `object-position` på en `<img>` og
`background-position` ellers. Uten den beholder nettleseren midten og kutter
gjerne hoder. Samlinger har det samme: `bilde@pos` paa innlegget gjelder kortet
paa foreldresiden, toppbildet paa innleggssiden og de relaterte kortene. Det
settes i skjemaet (trykk paa det som skal synes) eller ved aa dra bildet paa et
kort i redigeringsmodus, som lagrer rett i innlegget med handlingen `utsnitt`.

**Speiling.** Et blokk med `data-content-src` er skrivebeskyttet i editoren, slik
at speilet innhold har én eier. Endringen gjøres på siden som eier innholdet, og
viser likt begge steder.

## Innholdsfilene

`content/<side>.json` er flat. Tekstfelt og bildefelt ligger på toppnivå, lister
som tabeller.

```json
{
  "hero_tittel": "Schei Restaurering",
  "hero_bilde": "/assets/uploads/verksted-1757251200.jpg",
  "hero_bilde@pos": "50% 30%",
  "prosjekter": [
    { "tittel": "Kirkebenk, 1890", "tekst": "…", "bilde": "/assets/uploads/benk.jpg" }
  ]
}
```

Filene skrives av publiseringen. Ødelagt JSON stopper aldri et bygg: malen faller
tilbake til standardteksten sin, og bygget logger en advarsel.

Bilder klienten laster opp havner i `static/assets/uploads/`. Tillatte format er
jpg, png, webp og gif. Svg er utelatt med vilje, siden en svg kan bære `<script>`
og ville kjørt på kundens eget origin. Én publisering tar maks 3,0 MB til sammen,
og over det ber editoren om å ta tekst og bilder i hver sin runde. Taket er satt i
dekodede byte: kroppen sendes som base64, som er en tredjedel større på tråden, og
over 4,5 MB avviser Vercel den før handleren kjører.

## Kommandoer

```bash
oppskalert-admin init [sti]      # stillaserer build.mjs, api/ og tokens.css
oppskalert-admin doctor [sti]    # kjører byggereglene, avslutter med 1 ved feil
oppskalert-admin tid [ms]        # måler og lagrer byggetiden
oppskalert-admin dev [sti]       # lokal redigeringsløkke på http://localhost:8899
oppskalert-admin kobler [sti]    # setter miljøvariablene i Vercel, se egen seksjon under
```

`doctor` håndhever disse som feil: inline `margin` på et listeelement, CSS som
styler `strong` uten å style `b`, manglende `--adm-*`-farger, lenker til Google
Fonts, `api/*.js` med et modulsystem som ikke stemmer med `"type"` i
`package.json`, manglende redigeringsmarkør på tekst og bilder (se
Dekningskontrollen under), lenker uten mål (`href="#"`, tom `href`, eller et
internt anker uten matchende `id`), manglende `<title>`/meta description/
favicon på en side, manglende `templates/404.html`, en header/nav uten
lenke hjem, en mal med `data-page-key` som ikke laster `/admin/edit.js`
(`edit-skript`, da åpner ingenting innloggingen), en redigerbar mal uten
synlig «Logg inn» (`logg-inn-knapp`: et element med `data-admin-login`, også
på 404 og innleggsmaler), og
`--adm-aksent` med under 2:1 kontrast mot `--adm-flate` (`admin-tokens`, da blir
Publiser-knappen usynlig). Disse varsles: umålt byggetid, tankestrek, mulige «ikke X, men
Y»-setninger, manglende redigeringsmarkør i `li`, `h4` og topp-/bunntekst, tre
eller flere like søsken-elementer på rad, og et hardkodet årstall ved siden av
`©`. Varsler er kandidater til gjennomlesing og stopper ingenting.

`dev` serverer `dist/`, tar imot publisering lokalt og bygger om med én gang. Det
er samme løkke som i produksjon, uten ventetiden på Vercel.

## Dekningskontrollen

`doctor` sier hvilke felter i en mal som mangler redigeringsmarkør: `data-edit`,
`data-edit-image`, `data-list-item` og de andre attributtene fra
Instrumentering over. Skillet mellom feil og varsel er målt, ikke valgt.
Tabellen under er kalibreringen, fra 22 maler på fire kundesider som er
instrumentert for hånd.

| Tagg | Historisk dekning | Gir |
|---|---|---|
| `h3` | 100 % | feil |
| `blockquote` | 100 % | feil |
| `p` | 84 % | feil |
| `h2` | 81 % | feil |
| `h1` | 56 % | feil |
| `li` | 15 % | varsel |
| `h4` | 13 % | varsel |

`li` og `h4` er stort sett navigasjon og bunntekst, derfor varsel istedenfor
feil.

Fire avgrensninger, også målt:

- Maler editoren aldri åpner (`404.html`, en mal med
  `<meta http-equiv="refresh">`) hoppes over.
- Ren `{{PLASSHOLDER}}`-tekst hoppes over.
- Treff i `<header>`, `<footer>` og `<nav>` nedgraderes fra feil til varsel.
- `gjentatt-gruppe` (under) leser aldri `<head>`.

Effekt målt på de samme 22 malene: 75 feil ned til 39, falske positive fra
49 % til 23 %, uten at et eneste ekte funn forsvant.

`gjentatt-gruppe` varsler når tre eller flere søsken-elementer deler tagg og
klasse uten å være en `data-editable-list`. To like elementer er ofte bare et
layoutgrep (to kolonner), tre ligner en liste kunden selv burde få legge til og
fjerne rader i.

**`data-edit-ignore`** er avmeldingsmarkøren. Sett den på et element eller en
forelder, og alle tre dekningsreglene tier om det. Bruk den på juridisk tekst,
genererte datoer og annet som med rette skal stå fast.

## detail-modal.js og kollaps.js

To valgfrie filer i `editor/`, kopiert til `dist/admin/` av bygget som
`edit.js`. Begge må lenkes i malen med sin egen `<script>`-tag.

### Detaljvisning

```html
<script src="/admin/detail-modal.js" defer></script>
```

Klikk på et `[data-list-item]` som inneholder `[data-list-detail]` åpner et
fullskjerms overlegg. Kortet er en kort teaser, detaljblokken bærer den lange
teksten (beskrivelse, kreditering, lenker). Tekst-URL-er til YouTube og Vimeo i
detaljblokken blir innebygde spillere, både som ekte lenker og som ren tekst
limt inn av klienten.

`data-pos-modal` på bildet gir overlegget sitt eget utsnitt, uavhengig av
utsnittet kortet bruker (`nokkel@pos`, se Instrumentering over). Uten den
arver overlegget kortets utsnitt.

### Kollaps

```html
<script src="/admin/kollaps.js" defer></script>
```

`data-collapsible="N"` på en liste-beholder viser de første N
`[data-list-item]` for besøkende, med en «Vis 5 forestillinger til»-knapp for
resten. Tallet er antallet skjulte elementer, ordet kommer fra
`data-collapsible-noun`. Uten det attributtet står det bare «Vis 5 til».
Utvidet bytter knappen til «Vis færre». Admin ser alltid alle
elementene, uten kollaps.

## Samlinger (blogg, aktuelt, siste nytt)

Valgfritt, og helt av til noen faktisk oppretter `content/samlinger/`. Uten den
mappa bygger og oppfører motoren seg nøyaktig som før, og ingen av admin-flatene
under vises.

```
content/samlinger/aktuelt.json   ett innlegg per objekt i en tabell
templates/_aktuelt.html          malen for denne samlingen (valgfri)
templates/_innlegg.html          malen for samlinger uten sin egen
```

Navnet på `.json`-fila (uten endelsen) blir samlingens navn og URL-segment:
`aktuelt.json` bygger sidene på `/aktuelt/<slug>/`. Har samlingen en egen mal,
`templates/_<navn>.html`, brukes den; ellers `_innlegg.html`. Én mal per prosjekt holder
til vi ser et kundebehov for flere.

Et innlegg:

```json
{
  "slug": "nytt-bygg-i-sentrum",
  "tittel": "Nytt bygg i sentrum",
  "ingress": "Kort inngang, en til to setninger.",
  "brodtekst": "Den lange teksten.",
  "bilde": "/assets/uploads/nytt-bygg.jpg",
  "dato": "2026-03-01",
  "_kladd": false
}
```

`_kladd: true` gjør at innlegget ikke havner i `dist/` i det hele tatt, verken
som egen side eller i listeseksjonen på foreldresiden. Det er en annen
mekanisme enn `_skjult` på et vanlig listeelement, som bare gjemmes med CSS: et
utkast bygges aldri.

Malen instrumenteres med `data-innlegg="felt"` og `data-innlegg-image="felt"`,
samme prinsipp som `data-edit`/`data-edit-image` på en vanlig side, bare med
kilden i innleggets egne felt i stedet for sidas JSON.

Listeseksjonen på foreldresiden (typisk forsiden):

| Attributt | Virkning |
|---|---|
| `data-samling="navn"` | Beholder for lista. `navn` matcher `.json`-filens navn uten endelse. |
| `data-list-item` | Ett kort per innlegg. Første kort brukes som mal for alle, siden antall innlegg er ukjent. |
| `data-list-field="felt"` | Redigerbar tekst inne i kortet. |
| `data-list-image-field="felt"` | Bilde inne i kortet. |
| `data-samling-lenke` | Lenken til innleggets egen side. `href` settes automatisk. |
| `data-samling-antall="N"` | Begrenser lista til de N nyeste. Utelates attributtet, vises hele samlingen. Er verdien ikke et positivt tall, vises hele samlingen og bygget skriver et varsel. |

Hele `[data-samling]`-elementet låses som skrivebeskyttet i editoren (motoren
setter `data-content-src` på beholderen, og `edit.js` sjekker den med
`closest()`). Legg derfor aldri egne `data-edit`- eller
`data-edit-image`-elementer inne i beholderen utenom listemalen: de blir
uredigerbare. Trenger seksjonen en redigerbar overskrift eller ingress, sett
den utenfor `[data-samling]`.

Sitemap: har prosjektet en `static/sitemap.xml` med minst én absolutt `<loc>`
(`https://kundedomene.no/…`), legger bygget innleggssidene inn i den med samme
skjema og host. Finnes ingen slik fil, skrives ingen `dist/sitemap.xml`, og
bygget sier fra i stedet. Sitemap-protokollen krever fullt kvalifiserte URL-er,
og motoren kjenner ikke kundens domene fra noe annet sted.

### Redigeringssiden

Klienten skriver, retter, skjuler og sletter innlegg på `/admin/samling?navn=<samling>`:
en liste over innleggene, en stor knapp for nytt innlegg, og et skjema med de
feltene malen har. Siden logger inn med samme PIN som resten av panelet.
Innleggene hentes fra GitHub gjennom `/api/save`, med utkastene, så de aldri
ligger åpent i `dist/`. Hvert trykk på Publiser er ett commit og ett bygg,
bildene med. Bildene gjøres om til jpg (maks 1600 px) i nettleseren, også
avif og heic.

`editor/skjema.js` gir inngangene fra selve nettsiden, og bare for en innlogget
admin: en stor knapp foran hver `[data-samling]`-liste, som åpner et tomt
skjema, og en fast «Rediger»-knapp på hver innleggsside. Den må lenkes i malene
manuelt, både på siden med lista og i innleggsmalen:

```html
<script src="/admin/skjema.js" defer></script>
```

Skjemaets felt lages av innleggsmalen (bygget skriver dem til
`dist/admin/samlinger.json`). Hvert `data-innlegg`, `data-innlegg-image` og
`data-innlegg-galleri` utenfor `[data-relaterte]`, `<title>` og `<meta>` blir
ett felt:

| Merke i malen | Felt i skjemaet |
|---|---|
| `data-innlegg` på `h1`–`h6`, `span` o.l. | én linje |
| `data-innlegg` på `p`, `blockquote` | kort tekst |
| `data-innlegg` på `div`, `section`, `article` | formatert tekst: mellomtittel, fet, kursiv, lister og lenker |
| `data-innlegg-type="linje\|kort\|lang"` | overstyrer typen over |
| `data-innlegg-valg="Til salgs\|Solgt"` | valgknapper; med nøyaktig to valg får lista en hurtigknapp som bytter mellom dem |
| `data-innlegg-image="felt"` | ett bilde |
| `data-innlegg-galleri="felt"` | inntil 8 bilder; bygget skriver ett `<img>` per adresse |
| `data-innlegg-etikett="Pris"` | overskriften på feltet |
| `data-innlegg-hjelp="F.eks. 2 500 kr"` | hjelpeteksten under |
| `data-innlegg-rekke="1"` | rekkefølgen i skjemaet, når den skal være en annen enn på siden |

På lista:

| Attributt | Virkning |
|---|---|
| `data-samling-ny="Legg ut nytt møbel til salgs"` | teksten på den store knappen og overskriften i skjemaet |
| `data-samling-tittel="Møbler til salgs"` | overskriften på redigeringssiden |
| `data-samling-sist="status=solgt"` | innlegg der feltet inneholder verdien, havner sist, før `data-samling-antall` kutter |

På `<body>` i innleggsmalen: `data-samling-rediger="Rediger møbelet"` gir
teksten på Rediger-knappen. Bygget setter selv `data-samling-innlegg="<samling>/<slug>"`.

### Relaterte innlegg

```html
<section data-relaterte="4" data-relaterte-sist="status=solgt">
  <h2>Flere møbler til salgs</h2>
  <div class="varer">
    <a data-relatert data-samling-lenke href="/tilsalgs/">
      <img data-innlegg-image="bilde" src="/tom.jpg" alt="">
      <span data-innlegg="tittel">Tittel</span>
    </a>
  </div>
</section>
```

`[data-relatert]` er kortmalen, klonet for hvert av de N neste innleggene i
listerekkefølge (nyeste først), fra innlegget etter dette og rundt. Uten andre
innlegg fjernes hele seksjonen. `<title>` og `<meta>` med `data-innlegg` får ren
tekst, og `{}` i malens tekst byttes mot verdien: `{} | Butikknavn`.

### API: handlinger på en samling

`POST /api/save` med `samling: { navn, handling, ... }` og uten `page`/`edits`:

| `handling` | Gjør |
|---|---|
| `ny` (standard) | legger `innlegg` først; en slug i bruk får `-2`, aldri overskriving |
| `oppdater` | bytter ut innlegget med samme slug, som må finnes (ellers 404) |
| `slett` | fjerner innlegget med `samling.slug` |
| `les` | svarer `{ ok, innlegg }` uten å committe |

Sidens egen `content/<side>.json` skrives bare når `edits` har innhold.

## Skjemaer: henvendelser på e-post

`api/henvendelse.js` tar imot kontaktskjema, bestillingsforespørsel og
interesseskjema, og sender dem som e-post til kunden gjennom Resend. Ingenting
lagres. Svar-til er den som fylte ut, så kunden svarer rett fra innboksen.
Opt-in: sider uten skjema trenger den ikke.

```js
// api/henvendelse.js i prosjektet, ingenting annet
export { default } from 'oppskalert-admin/api/henvendelse.js';
```

| Variabel | Hvor | Beskrivelse |
|---|---|---|
| `RESEND_API_KEY` | delt i Vercel-teamet | Nøkkel med bare sendetilgang. |
| `AVSENDER_EPOST` | delt i Vercel-teamet | `skjema@oppskalert.no`. Domenet må være verifisert i Resend. |
| `KONTAKT_EPOST` | prosjektet | Kundens adresse, der henvendelsene skal. Flere skilles med komma. |
| `SIDENAVN` | prosjektet, valgfri | Navnet i Fra-feltet. Ellers domenet. |

oppskalert.no har `DMARC p=reject`. Før domenet er verifisert i Resend (DKIM),
avvises hver mail, og endepunktet svarer 502.

### Feltene

Påkrevd: `navn`, og `epost` eller `telefon`. `melding` står sist i mailen. Alle
andre felt (`tjeneste`, `dag`, `tid` …) listes i rekkefølgen de kom, høyst 20.
Styrefeltene:

| Felt | Hva |
|---|---|
| `skjema` | Emnet. `Bestilling` gir «Bestilling fra nettsiden: Kari Nordmann». Standard «Henvendelse». |
| `nettside` | Honningkrukke. Skjult for mennesker, fylt ut av roboter. Svarer ok og sender ingenting. |
| `_t` | Påkrevd fra v1.15.3. Millisekunder fra skjemaet ble åpnet til det ble sendt. Under 3000 regnes som robot. Mangler det, avvises innsendingen med feil. |
| `_retur` | Stien brukeren sendes tilbake til uten JavaScript. Bare stier på egen side. |

Fem innsendinger per IP per ti minutter, deretter 429.

### Markup

`action` og `method` står i HTML-en, så skjemaet svarer også uten JavaScript.
Uten scriptet mangler `_t`, og da sendes ingenting: endepunktet sender brukeren
tilbake til siden med `#skjema-feil`. Den teksten må derfor alltid ha telefon og
e-post (byggeregel 5). Robotene poster på samme måte, utenom scriptet.

```html
<form action="/api/henvendelse" method="post" data-henvendelse>
  <input type="hidden" name="skjema" value="Bestilling">
  <input type="hidden" name="_retur" value="/">
  <label class="honning" aria-hidden="true">Nettside <input name="nettside" tabindex="-1" autocomplete="off"></label>
  …
</form>
```

```css
.honning{position:absolute;left:-9999px}
```

Med JavaScript: send `_t` og `Accept: application/json`, og vis svaret i skjemaet.

```js
const startet = performance.now();
skjema.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(skjema));
  data._t = Math.round(performance.now() - startet);
  const r = await fetch('/api/henvendelse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(data)
  }).catch(() => null);
  const svar = r ? await r.json().catch(() => ({})) : {};
  // svar.ok: vis kvittering. Ellers: vis svar.feil, med telefon som reserve.
});
```

Før levering: prøv de tre utfallene i nettleseren (byggeregel 15): tomt skjema,
gyldig innsending som kommer fram i kundens innboks, og en feil (for eksempel
uten `KONTAKT_EPOST`).

## Kontrollpanel

`/admin/panel` samler det kunden oppdaterer ofte, i faner, med samme PIN som
resten av admin. Admin-baren får knappen **Kontrollpanel** når siden har noe
merket, med antall nye omtaler i parentes. Lister med `data-panel` eies av
panelet og er låst for inline-redigering, så de har én eier.

| Merke | Hvor | Virkning |
|---|---|---|
| `data-panel="Show"` | `data-editable-list` | Egen fane med et skjema for lista: legg til, endre, flytt, fjern. |
| `data-panel="Nøkkeltall"` | `data-edit` | Tekstfelt i fanen. |
| `data-panel-etikett="…"` | lista eller feltet | Overskriften i panelet. |
| `data-panel-rekke="1"` | lista eller feltet | Rekkefølgen på fanene. |
| `data-panel-type="dato"` | felt i kortet | Datovelger. Lagres som `2026-12-16`, vises som `16.12`. Passerte kort tas ut i bygget og skjules av et lite skript mellom byggene. Sett den også på speilede kopier. |
| `data-panel-type="logo"` | bildefelt | Hvit bakgrunn som henger sammen med kanten blir gjennomsiktig, tom kant kuttes, maks 400 × 160, png. |
| `data-panel-type="lenke"` / `data-list-href="felt"` | `<a>` i kortet | Lenkefelt. Tom lenke skjuler elementet. Bare http(s), mailto, tel og stier. |
| `data-panel-type="lang"` | felt i kortet | Flere linjer. |
| `data-panel-type="stjerner"` | felt i kortet | Velg 1 til 5 stjerner. Lagres som HTML: tallet for skjermlesere (`.sr-only`) og ★☆ for øyet. Tomt felt = ingen stjerner. |
| `data-panel-nyhetsbrev` | påmeldingsskjema | Fanen **Nyhetsbrev** med påmeldingene fra `/api/nyhetsbrev`: last ned som CSV, kopier adressene, fjern. |
| `data-panel-statistikk` | et felt i fanen | Besøkstall fra Vercel øverst i fanen feltet ligger i. Uten merket får panelet en egen fane **Besøk** når API-et svarer. Se «Besøkstall». |
| `data-panel-omtaler` | omtaleliste | En godkjent omtale kan legges her. Med verdi (`="Konferansier"`) er lista bare forhåndsvalgt når kunden valgte det oppdraget. |

### Omtaler fra kundene

```js
// api/tilbakemelding.js i prosjektet
export { default } from 'oppskalert-admin/api/tilbakemelding.js';
```

Skjemaet på siden sender JSON til `/api/tilbakemelding`: `navn`, `firma`,
`tekst` og `samtykke` er påkrevd, `rolle`, `arrangement`, `oppdrag` og `stjerner` (1–5) valgfrie,
`nettside` (honningkrukke) og `_t` (millisekunder brukt, påkrevd fra v1.15.4) som i `henvendelse.js`.
Omtalen lagres i Supabase-tabellen `tilbakemeldinger` (prosjektet `oppskalert`,
RLS uten policyer) med `GITHUB_REPO` som nøkkel, og vises ikke før kunden
trykker «Publiser» i panelet. Da fylles feltene i hver valgt liste etter navn:
`tekst` (med «»), `fra` (Kari N., firma, arrangement), `logo`/`bilde`, `navn`,
`firma`, `tittel`, og `stjerner` når kunden ga stjerner. Alle listene skrives i ett commit.

### Nyhetsbrev

```js
// api/nyhetsbrev.js i prosjektet
export { default } from 'oppskalert-admin/api/nyhetsbrev.js';
```

Skjemaet sender JSON til `/api/nyhetsbrev`: `epost` (påkrevd), `sprak` (`no`/`en`),
`nettside` og `_t` som over. Påmeldingen lagres i Supabase-tabellen `nyhetsbrev`
(unik per side og adresse, samme adresse to ganger gir ok uten duplikat). Merk
skjemaet med `data-panel-nyhetsbrev`, så får panelet fanen. Sending skjer fra
kundens egen tjeneste: lista lastes ned derfra.

Miljøvariabler: `SUPABASE_URL` og `SUPABASE_SERVICE_ROLE_KEY` (delt i
Vercel-teamet, koble dem til prosjektet), `GITHUB_REPO`, `ADMIN_PIN`.

### Besøkstall

```js
// api/statistikk.js i prosjektet
export { default } from 'oppskalert-admin/api/statistikk.js';
```

Henter besøkende per dag, sider vist, andel fra mobil, mest besøkte sider og
hvor besøkende kom fra, for 7, 30 eller 90 dager, fra Vercel Web Analytics
(`/v2/observability/query`). Svaret holdes ti minutter i minnet. Krever at Web
Analytics er slått på i Vercel-prosjektet.

| Variabel | Påkrevd | Beskrivelse |
|---|---|---|
| `VERCEL_STATISTIKK_TOKEN` | ja | Vercel-token med lesetilgang til teamet. Mangler den, viser panelet ingen besøkstall. |
| `STATISTIKK_DOMENE` | nei | Domenet som telles, f.eks. `kunde.no` (www. tas med). Standard er `VERCEL_PROJECT_PRODUCTION_URL`. |

`VERCEL_PROJECT_ID` settes av Vercel selv. `oppskalert-admin dev` svarer med
eksempeltall, merket som det i panelet.

### Utseende

Panelet bruker sidens `/css/tokens.css`. Alle variablene er valgfrie:

| Variabel | Brukes til |
|---|---|
| `--adm-flate` / `--adm-tekst` | menyen til venstre og teksten i den |
| `--adm-aksent` | valgt fane i menyen |
| `--adm-knapp` / `--adm-knapp-tekst` | hovedknappene |
| `--adm-papir` / `--adm-blekk` | bakgrunnen og teksten i panelet |
| `--adm-font-overskrift` / `--adm-font-tekst` | fontene |
| `--adm-fare` / `--adm-ok` | fjern og lagret |

Bygget kopierer sidens lokale font-stilark (`<link rel="stylesheet">` med «font»
i stien) fra `templates/index.html` inn i panelet, så fontene finnes der. Navnet
øverst i menyen er tittelen på forsiden, fram til ` | ` eller tankestrek.

### API

- `POST /api/save` med `{ pin, les: 'side' }` gir `content/<side>.json` fra GitHub.
- `POST /api/save` med `{ pin, sider: { side: edits, … }, bilder }` skriver
  flere sider i ett commit (maks 10).
- `POST /api/save` med `{ pin, page, edits, fjern: ['felt'] }` tar feltene i
  `fjern` ut av `content/<page>.json` (gjenoppretting fra historikken).
- `POST /api/historikk` med `{ pin, side }` gir de 20 siste versjonene av
  `content/<side>.json` på grenen, og med `versjon` innholdet i én av dem. Bare
  lesing. Kunderepoer trenger `api/historikk.js`:
  `export { default } from 'oppskalert-admin/api/historikk.js';`

`oppskalert-admin dev` kan alt dette lokalt, med omtalene i minnet.

## Instagram på forsiden

`api/instagram.js` henter de 18 siste innleggene fra kundens Instagram hver
natt, laster ned bildene til `static/assets/img/insta/` og skriver lista og
tallene inn i `content/index.json` i ett commit. Besøkende kobler seg aldri til
Instagram. Opt-in: sider uten Instagram-seksjon trenger den ikke.

```js
// api/instagram.js i prosjektet, ingenting annet
export { default } from 'oppskalert-admin/api/instagram.js';
```

```json
// vercel.json
"crons": [{ "path": "/api/instagram", "schedule": "15 4 * * *" }]
```

| Variabel | Hvor | Beskrivelse |
|---|---|---|
| `IG_APP_ID`, `IG_CONFIG_ID` | delt i Vercel-teamet | Meta-appen «Oppskalert nettsider» og innloggingsoppsettet «Nettside Instagram» (bare `instagram_basic`). |
| `IG_APP_SECRET` | delt i Vercel-teamet | App-hemmeligheten fra Meta. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | delt i Vercel-teamet | Supabase `oppskalert`, tabellen `instagram_tilkoblinger`. Secret-nøkkelen (`sb_secret_…`). |
| `IG_BRUKER` | prosjektet | Kundens Instagram-brukernavn, uten @. Bare den kontoen kan fylle siden. |
| `CRON_SECRET` | prosjektet | `openssl rand -hex 32 \| vercel env add CRON_SECRET production`. Uten den avvises cron. |
| `IG_REDIRECT_URI` | prosjektet, valgfri | Ellers `https://<host>/api/instagram`. Sett den når siden nås på flere domener. |

### Ny kunde (ca. 10 minutter)

1. Legg `https://<domenet>/api/instagram` til som redirect URL i Meta-appen
   (Instagram API, «API setup with Unified login»). Gjenta når siden flytter
   til kundens eget domene.
2. Inviter kundens brukernavn som **Instagram Tester** under App roles → Roller.
   Appen er i utviklingsmodus: maks 50 testere, og bare de med rolle kan logge inn.
3. Koble de fem delte variablene til prosjektet (Vercel → Team Settings →
   Environment Variables → hver av dem → legg til prosjektet), og sett
   `IG_BRUKER` og `CRON_SECRET` i prosjektet. Så et nytt bygg.
4. Test selv: åpne `/api/instagram?koble` og logg inn med Oppskalert sin
   Instagram. Siden «Innloggingen virker» viser hva den fant, og ingenting lagres.
5. Send kunden: godta invitasjonen på
   https://www.instagram.com/accounts/manage_access/ (fanen «Testerinvitasjoner»,
   bare i nettleseren), og klikk `https://<domenet>/api/instagram?koble`.

### Markup

Forsiden må ha lista `data-editable-list="insta"` med et bilde i
`data-list-image-field="bilde"` per kort (alt-teksten settes fra bildeteksten),
og gjerne `data-edit="ig_innlegg"` og `data-edit="ig_folgere"` for tallene.
Høydepunktene og bioen er ikke tilgjengelige fra Meta og forblir manuelle.

## Kjente begrensninger

**IP-sperren teller per funksjonsinstans.** Fem feil PIN fra samme IP gir 15
minutters sperre, men telleren ligger i minnet i den instansen som tok imot
forsøket. Tre ting svekker den. En kald start nullstiller telleren.
`/api/save` og `/api/verify-pin` er to funksjoner på Vercel, med hver sin
modulinstans og hvert sitt kart, så de teller hver for seg. Og kjører Vercel
flere instanser samtidig, fordeler forsøkene seg utover dem, så den samlede
grensen ligger godt over fem uten at noen instans har startet kaldt. For en side
med én admin er det akseptabelt. Skal det holde mot en seriøs angriper, må
telleren flyttes til delt lagring, og da koster siden penger.

**Sett en PIN på minst seks siffer.** Sperren over er svakere enn de fem
forsøkene den ser ut til å gi, siden hver funksjonsinstans teller for seg. Fire
siffer er 10 000 kombinasjoner og lar seg gjette. Seks siffer er hundre ganger
flere, og det holder mot den gjettehastigheten sperren slipper gjennom.

**Skjulte listeelementer ligger fortsatt i HTML-en.** Skjuler klienten et kort,
får det klassen `is-hidden-item` og `display:none`. Innholdet står i kildekoden og
kan leses av hvem som helst. Bruk skjuling til å ta noe midlertidig ut av visning,
aldri til noe som skal være hemmelig. Skal innholdet bort, slett kortet.

**`oppskalert-admin dev` hører hjemme på egen maskin.** Den lytter bare på
127.0.0.1 og bruker samme PIN-sperre som produksjon, men den faller tilbake på
PIN `1234` når `ADMIN_PIN` mangler, og den skriver filer i prosjektet. Legg den
aldri ut gjennom en tunnel eller en proxy.

**Utkast finnes bare i fanen de ble skrevet i.** De ligger i sessionStorage i
8 timer. En lukket fane, en annen nettleser eller en annen enhet ser dem ikke.
Bilder som ikke er publisert, lagres ikke i utkastet; nettleseren spør før siden
lukkes mens et slikt bilde venter.

**Konfliktvernet krever v1.14.0 i nettleseren.** Eldre redigering (1.4.0 til
1.13.0) sender ingen revisjon og får siste skriving vinner per felt, som før.
Utsnitt av et samlingsbilde rett på siden sender heller ingen revisjon.

**Instagram-bilder blir liggende i repoet.** Henteren laster bare ned nye
innlegg, men sletter aldri gamle bilder. Med 18 bilder i rutenettet og noen
innlegg i uka er det noen få MB i året. Rydd hvis et repo blir tungt.

## Lisens

MIT.
