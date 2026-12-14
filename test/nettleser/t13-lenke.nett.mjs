// Lenkemerket data-edit-lenke i ekte nettleser (testprosjekt A): kunden skriver
// et nytt nummer, og tel:-lenken følger med mens hun skriver og etter publisering.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startProsjekt, aapne, lukkAlle, loggInn, trykk, lagringer } from './_felles.mjs';

let p;
after(async () => { await lukkAlle(); p && p.stopp(); });

test('tel-lenken følger teksten under redigering og etter publisering', async () => {
  p = await startProsjekt('a-enkel');
  const n = await aapne();
  await loggInn(n.side, p.url + '/');
  await n.side.waitForSelector('.adm');
  await trykk(n.side, 'toggle');
  const felt = n.side.locator('a[data-edit="telefon"]');
  assert.equal(await felt.getAttribute('href'), 'tel:+4700000000');
  await felt.click();
  await n.side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await n.side.keyboard.type('+47 22 33 44 55');
  assert.equal(await felt.getAttribute('href'), 'tel:+4722334455', 'følger med mens hun skriver');
  // Angre helt tilbake: malens href igjen.
  while (await n.side.isEnabled('.adm [data-act="undo"]').catch(() => false)) await n.side.click('.adm [data-act="undo"]');
  assert.equal(await n.side.locator('a[data-edit="telefon"]').textContent(), '000 00 000', 'Angre kjørte');
  assert.equal(await n.side.locator('a[data-edit="telefon"]').getAttribute('href'), 'tel:+4700000000', 'Angre gir malens href');
  await n.side.locator('a[data-edit="telefon"]').click();
  await n.side.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await n.side.keyboard.type('+47 22 33 44 55');
  await n.side.click('[data-act="publish"]');
  await n.side.getByText('Publisert', { exact: true }).waitFor();
  assert.equal(lagringer(n.nett).pop().kropp.edits.telefon, '+47 22 33 44 55');
  const html = await (await fetch(p.url + '/')).text();
  assert.match(html, /href="tel:\+4722334455"[^>]*data-edit="telefon"/, 'bygget siden med ny href');
  await n.lukk();
});
