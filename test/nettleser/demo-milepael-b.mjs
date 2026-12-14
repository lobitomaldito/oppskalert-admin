// Demonstrasjon for milepael B (kjoeres for haand, ikke del av testpakken):
//   BILDER=docs/admin-2/bilder node test/nettleser/demo-milepael-b.mjs
// Syntetiske data. Lager skjermbilder av:
//   1. Cécile-tilfellet: showendring, Ferdig, bytt til Logoer og tilbake
//   2. NARD-tilfellet: tekst skrevet, siden lastet paa nytt, Fortsett
// Konflikten vises i test/nettleser/t6-konflikt.nett.mjs (07-*-bildene).
import { startProsjekt, aapne, lukkAlle, loggInn, bilde } from './_felles.mjs';

const prosjekter = [];
const sjekk = (ok, tekst) => { console.log((ok ? 'OK: ' : 'FEIL: ') + tekst); if (!ok) process.exitCode = 1; };
try {
  // 1. Fanebytte i kontrollpanelet
  const b = await startProsjekt('b-modulrik'); prosjekter.push(b);
  const n = await aapne();
  await loggInn(n.side, b.url + '/admin/panel#Show');
  await n.side.waitForSelector('section.del');
  const norge = n.side.locator('section.del', { has: n.side.locator('h2', { hasText: 'Show i Norge' }) });
  await norge.locator('li.rad').first().getByRole('button', { name: /Endre/ }).click();
  await norge.locator('li.skjema label.felt', { hasText: /Navn/ }).locator('input').fill('Endret show (syntetisk)');
  await norge.getByRole('button', { name: 'Ferdig' }).click();
  await n.side.locator('#faner button', { hasText: 'Logoer' }).click();
  await n.side.locator('#faner button', { hasText: 'Show' }).click();
  await norge.waitFor();
  await bilde(n.side, 'B-b-etter-fanebytte-1440');
  sjekk(/Endret show \(syntetisk\)/.test(await norge.textContent()), 'showendringen står etter bytte til Logoer og tilbake');
  await n.side.reload();
  await n.side.waitForSelector('.utkastvalg');
  await bilde(n.side, 'B-b-tilbud-etter-omlasting-1440');
  await n.side.locator('.utkastvalg').getByRole('button', { name: 'Fortsett' }).click();
  await norge.waitFor();
  sjekk(/Endret show \(syntetisk\)/.test(await norge.textContent()), 'showendringen er tilbake etter omlasting og Fortsett');

  // 2. Omlasting i direkteredigering, og Fortsett
  const a = await startProsjekt('a-enkel'); prosjekter.push(a);
  const m = await aapne();
  await loggInn(m.side, a.url + '/');
  await m.side.waitForSelector('.adm');
  await m.side.click('[data-act="toggle"]');
  await m.side.click('h1[data-edit="tittel"]');
  await m.side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await m.side.keyboard.type('Ny tekst om NARD-behandling (syntetisk)');
  await m.side.waitForTimeout(700);
  await m.side.reload();
  await m.side.locator('[data-u="fortsett"]').waitFor();
  await bilde(m.side, 'B-a-tilbud-etter-omlasting-1440');
  await m.side.click('[data-u="fortsett"]');
  await bilde(m.side, 'B-a-etter-fortsett-1440');
  sjekk((await m.side.textContent('h1[data-edit="tittel"]')).trim() === 'Ny tekst om NARD-behandling (syntetisk)', 'teksten er tilbake etter omlasting og Fortsett');
} finally {
  await lukkAlle();
  prosjekter.forEach((p) => p.stopp());
}
