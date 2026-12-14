// Demonstrasjon for milepael C (kjoeres for haand, ikke del av testpakken):
//   BILDER=docs/admin-2/bilder node test/nettleser/demo-milepael-c.mjs
// Syntetiske data. Samme loep paa telefon (390 px) og PC (1440 px):
//   1. Logg inn fra bunnteksten  2. Rediger tittelen  3. Mer-menyen
//   4. Forhaandsvis  5. Tilbake til redigering
import { startProsjekt, aapne, lukkAlle, bilde, trykk, PIN } from './_felles.mjs';

const prosjekter = [];
const sjekk = (ok, tekst) => { console.log((ok ? 'OK: ' : 'FEIL: ') + tekst); if (!ok) process.exitCode = 1; };
try {
  const a = await startProsjekt('a-enkel'); prosjekter.push(a);
  for (const [navn, bredde, hoyde] of [['telefon', 390, 844], ['pc', 1440, 900]]) {
    const n = await aapne({ bredde, hoyde });
    const s = n.side;
    await s.goto(a.url + '/');
    await s.click('[data-admin-login]');
    await s.waitForSelector('#pin');
    await bilde(s, `C-${navn}-1-logg-inn`);
    await s.fill('#pin', PIN);
    await s.click('button[type="submit"]');
    await s.waitForSelector('.adm-veil');
    await bilde(s, `C-${navn}-2-veiledning`);
    await s.click('[data-veil="hopp"]');

    await s.click('h1[data-edit="tittel"]');
    await s.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await s.keyboard.type('Nybakt hver morgen (syntetisk)');
    await s.waitForSelector('[data-act="publish"]:visible');
    await bilde(s, `C-${navn}-3-redigerer`);

    await s.click('[data-act="mer"]');
    await bilde(s, `C-${navn}-4-mer`);
    await s.keyboard.press('Escape');

    await s.click('[data-act="forhandsvis"]');
    const ramme = () => s.frames().find((f) => f.url() === 'about:srcdoc');
    await s.waitForFunction(() => document.querySelector('.adm-forh iframe')?.srcdoc.length > 0);
    await ramme().waitForSelector('h1');
    await s.waitForTimeout(300);
    await bilde(s, `C-${navn}-5-forhandsvisning`);
    sjekk((await ramme().textContent('h1')) === 'Nybakt hver morgen (syntetisk)', `${navn}: forhåndsvisningen viser den nye tittelen`);
    if (bredde >= 900) {
      await s.click('[data-forh="mobil"]');
      await s.waitForTimeout(300);
      await bilde(s, `C-${navn}-6-forhandsvisning-mobil`);
    }
    await s.click('[data-forh="lukk"]');
    sjekk(await s.getAttribute('h1[data-edit="tittel"]', 'contenteditable') === 'true', `${navn}: tilbake i redigering`);
    await trykk(s, 'undo');
    sjekk((await s.textContent('h1[data-edit="tittel"]')).trim() === 'Ferskt brød hver morgen', `${navn}: Angre virker etter forhåndsvisning`);
    sjekk(!n.nett.some((x) => x.metode === 'POST' && x.sti === '/api/save'), `${navn}: ingenting er publisert`);
    await n.lukk();
  }
} finally {
  await lukkAlle();
  prosjekter.forEach((p) => p.stopp());
}
