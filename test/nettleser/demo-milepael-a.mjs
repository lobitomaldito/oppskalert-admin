// Demonstrasjon for milepael A (kjoeres for haand, ikke del av testpakken):
//   node test/nettleser/demo-milepael-a.mjs
// Viser utkastmodulen paa testprosjekt A med syntetisk tekst. Modulen er ikke
// koblet til edit.js foer kort 04, saa demoen kobler den selv: input i
// [data-edit] skrives til utkastet, og etter omlasting fylles feltene inn igjen.
import { startProsjekt, aapne, lukkAlle, loggInn, bilde } from './_felles.mjs';

const TEKST = 'Ny tekst om NARD-behandling (syntetisk)';
const p = await startProsjekt('a-enkel');
try {
  const n = await aapne();
  const kobleTil = async () => {
    await n.side.addScriptTag({ url: '/admin/utkast.js' });
    return n.side.evaluate(() => {
      const u = window.oppskalertUtkast.lag({ side: 'index', modul: 'direkte', felt: ['tittel', 'ingress'] });
      const lest = u.les();
      if (lest && lest.felt) {
        u.gjenoppta(lest);
        for (const [navn, verdi] of Object.entries(lest.felt)) {
          const el = document.querySelector(`[data-edit="${navn}"]`);
          if (el) el.textContent = verdi;
        }
      }
      document.addEventListener('input', (e) => {
        const el = e.target.closest && e.target.closest('[data-edit]');
        if (el) u.endre(el.getAttribute('data-edit'), el.textContent);
      });
      return lest ? lest.felt : null;
    });
  };

  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  console.log('Utkast ved start:', await kobleTil());
  await n.side.click('[data-act="toggle"]');
  await n.side.click('h1[data-edit="tittel"]');
  await n.side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await n.side.keyboard.type(TEKST);
  await bilde(n.side, '03-a-utkast-foer-omlasting-1440');

  await n.side.reload();
  await n.side.waitForSelector('.adm');
  const hentet = await kobleTil();
  console.log('Utkast etter omlasting:', hentet);
  await bilde(n.side, '03-a-utkast-etter-omlasting-1440');
  const tittel = await n.side.textContent('h1[data-edit="tittel"]');
  console.log(tittel === TEKST ? 'OK: teksten overlevde omlastingen' : `FEIL: tittel er "${tittel}"`);
  if (tittel !== TEKST) process.exitCode = 1;
} finally {
  await lukkAlle();
  p.stopp();
}
