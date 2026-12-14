// Oppdrag 12: data-panel-innstilling samler eksisterende felt i fanen
// «Innstillinger», og doctor varsler om ukjente verdier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'node-html-parser';
import { lesPanel, lagPanel } from '../build/panel.mjs';
import { kjor } from '../doctor/index.mjs';

const mal = `<body data-page-key="index">
  <p data-edit="telefon" data-panel-innstilling="kontakt">000 00 000</p>
  <p data-edit="tider" data-panel-innstilling="aapningstider" data-panel-etikett="Når vi har åpent">Man til fre</p>
  <ul data-editable-list="folk" data-panel-innstilling="ansatte"><li data-list-item><b data-list-field="navn">Testperson</b></li></ul>
  <ul data-editable-list="show" data-panel="Show"><li data-list-item><b data-list-field="navn">x</b></li></ul>
  <p data-edit="annet">uten merke</p>
</body>`;

test('innstillingsmerket gir fanen Innstillinger med etiketter, etter andre faner', () => {
  const panel = lagPanel([lesPanel(parse(mal), 'index')]);
  assert.deepEqual(panel.faner.map((f) => f.navn), ['Show', 'Innstillinger']);
  const inn = panel.faner.find((f) => f.navn === 'Innstillinger');
  assert.deepEqual(inn.tekster.map((t) => [t.nokkel, t.etikett]), [['telefon', 'Kontakt'], ['tider', 'Når vi har åpent']]);
  assert.deepEqual(inn.lister.map((l) => [l.liste, l.etikett]), [['folk', 'Ansatte']]);
  assert.equal(panel.faner.flatMap((f) => f.tekster).some((t) => t.nokkel === 'annet'), false);
});

test('uten merker blir det ingen Innstillinger-fane', () => {
  const panel = lagPanel([lesPanel(parse('<body><ul data-editable-list="show" data-panel="Show"><li data-list-item><b data-list-field="navn">x</b></li></ul></body>'), 'index')]);
  assert.deepEqual(panel.faner.map((f) => f.navn), ['Show']);
});

test('doctor varsler om ukjent data-panel-innstilling', () => {
  const p = { rot: '/x', filer: [{ sti: 'templates/index.html', tekst: '<body data-page-key="index">\n<p data-edit="a" data-panel-innstilling="kontakt">x</p>\n<p data-edit="b" data-panel-innstilling="apningstider">y</p></body>' }] };
  const v = kjor(p).varsler.filter((f) => f.regel === 'panel-innstilling');
  assert.deepEqual(v.map((f) => `${f.fil}:${f.linje}`), ['templates/index.html:3']);
  assert.match(v[0].melding, /aapningstider/);
});

test('Vises på: speilede felt nevner sidene som speiler dem', () => {
  const eier = lesPanel(parse('<body><a href="tel:1" data-edit-lenke="tel:telefon"><span data-edit="telefon" data-panel-innstilling="kontakt">1</span></a></body>'), 'kontakt');
  const speil = lesPanel(parse('<body><a href="tel:1" data-content-src="kontakt" data-edit-lenke="tel:telefon">Ring</a><p data-content-src="kontakt"><span data-edit="epost">x</span></p></body>'), 'om-oss');
  const t = lagPanel([eier, speil]).faner.find((f) => f.navn === 'Innstillinger').tekster;
  assert.deepEqual(t.map((x) => [x.nokkel, x.side, x.ogsaa]), [['telefon', 'kontakt', ['om-oss']]]);
});
