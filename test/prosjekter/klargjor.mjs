#!/usr/bin/env node
// Lager ferske, isolerte kopier av testprosjektene A, B og C, bygger dem og
// kjoerer doctor. Originalene i test/prosjekter/ roeres aldri: dev-serveren
// skriver content/ og dist/ i kopien.
//
//   node test/prosjekter/klargjor.mjs            alle tre til standardmappa
//   node test/prosjekter/klargjor.mjs a-enkel    bare en
//   TESTKOPIER=/sti node test/prosjekter/klargjor.mjs
//
// Standardmappa er $TMPDIR/oppskalert-admin-testkopier. Hver kopi faar
// node_modules/oppskalert-admin som symlenke til denne arbeidskopien av
// pakken, saa en endring i editor/ eller build/ testes uten npm install.
import { cpSync, rmSync, mkdirSync, symlinkSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HER = dirname(fileURLToPath(import.meta.url));
const PAKKE = resolve(HER, '../..');
const ALLE = ['a-enkel', 'b-modulrik', 'c-samling'];

export function klargjor(navn, maal = process.env.TESTKOPIER || join(tmpdir(), 'oppskalert-admin-testkopier')) {
  if (!ALLE.includes(navn)) throw new Error(`Ukjent testprosjekt: ${navn}`);
  const kopi = join(maal, navn);
  rmSync(kopi, { recursive: true, force: true });
  mkdirSync(maal, { recursive: true });
  cpSync(join(HER, navn), kopi, { recursive: true });
  mkdirSync(join(kopi, 'node_modules'), { recursive: true });
  symlinkSync(PAKKE, join(kopi, 'node_modules', 'oppskalert-admin'), 'dir');
  execFileSync(process.execPath, ['build.mjs'], { cwd: kopi, stdio: 'pipe' });
  if (!existsSync(join(kopi, 'dist', 'admin', 'edit.js'))) throw new Error(`${navn}: bygget ga ingen dist/admin/edit.js`);
  return kopi;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const valgt = process.argv[2] ? [process.argv[2]] : ALLE;
  let feil = 0;
  for (const navn of valgt) {
    const kopi = klargjor(navn);
    let ut;
    try {
      ut = execFileSync(process.execPath, [join(PAKKE, 'bin/oppskalert-admin.mjs'), 'doctor', kopi], { encoding: 'utf8' });
    } catch (e) { ut = e.stdout; feil++; }
    console.log(`${navn}: ${kopi}`);
    console.log(ut.trim().split('\n').map((l) => '  ' + l).join('\n'));
  }
  console.log(`\nDev-server: PORT=8899 node ${join(PAKKE, 'bin/oppskalert-admin.mjs')} dev <kopi>  (PIN 1234)`);
  process.exit(feil ? 1 : 0);
}
