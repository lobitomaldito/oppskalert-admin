// test/build.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from '../build/index.mjs';

function lagProsjekt() {
  const rot = mkdtempSync(join(tmpdir(), 'oa-'));
  mkdirSync(join(rot, 'templates'));
  mkdirSync(join(rot, 'content'));
  mkdirSync(join(rot, 'static', 'css'), { recursive: true });
  writeFileSync(join(rot, 'templates', 'index.html'), '<html><body><h1 data-edit="t">Standard</h1></body></html>');
  writeFileSync(join(rot, 'content', 'index.json'), JSON.stringify({ t: 'Bakt' }));
  writeFileSync(join(rot, 'static', 'css', 'site.css'), 'body{margin:0}');
  return rot;
}

test('baker innhold inn i html og skriver til dist', () => {
  const rot = lagProsjekt();
  const res = build({ rot });
  assert.equal(res.sider, 1);
  assert.match(readFileSync(join(rot, 'dist', 'index.html'), 'utf8'), /<h1 data-edit="t">Bakt<\/h1>/);
});

test('legger paa doctype naar malen mangler den', () => {
  const rot = lagProsjekt();
  build({ rot });
  assert.match(readFileSync(join(rot, 'dist', 'index.html'), 'utf8'), /^<!DOCTYPE html>/);
});

test('kopierer static/ inn i dist', () => {
  const rot = lagProsjekt();
  build({ rot });
  assert.ok(existsSync(join(rot, 'dist', 'css', 'site.css')));
});

test('kopierer editorfilene til dist/admin', () => {
  const rot = lagProsjekt();
  build({ rot });
  assert.ok(existsSync(join(rot, 'dist', 'admin', 'edit.js')));
  assert.ok(existsSync(join(rot, 'dist', 'admin', 'edit.css')));
});

test('detail-modal.js havner i dist/admin etter et bygg', () => {
  const rot = lagProsjekt();
  build({ rot });
  assert.ok(existsSync(join(rot, 'dist', 'admin', 'detail-modal.js')));
});

test('kollaps.js havner i dist/admin etter et bygg', () => {
  const rot = lagProsjekt();
  build({ rot });
  assert.ok(existsSync(join(rot, 'dist', 'admin', 'kollaps.js')));
});

test('en side uten json bygges med malens standardtekst', () => {
  const rot = lagProsjekt();
  writeFileSync(join(rot, 'templates', 'om.html'), '<h1 data-edit="t">Om oss</h1>');
  const res = build({ rot });
  assert.equal(res.sider, 2);
  assert.match(readFileSync(join(rot, 'dist', 'om.html'), 'utf8'), /Om oss/);
});

test('oedelagt json stopper ikke bygget', () => {
  const rot = lagProsjekt();
  writeFileSync(join(rot, 'content', 'index.json'), '{ dette er ikke json');
  const res = build({ rot });
  assert.equal(res.sider, 1);
  assert.match(readFileSync(join(rot, 'dist', 'index.html'), 'utf8'), /Standard/);
});

test('publikumsstilen bakes inn, saa skjulte kort faktisk er skjult for besokende', () => {
  const rot = lagProsjekt();
  writeFileSync(join(rot, 'templates', 'index.html'), '<html><head><title>x</title></head><body><ul data-editable-list="k"><li data-list-item><h3 data-list-field="t">A</h3></li></ul></body></html>');
  writeFileSync(join(rot, 'content', 'index.json'), JSON.stringify({ k: [{ t: 'skjult', _skjult: '1' }] }));
  build({ rot });
  const html = readFileSync(join(rot, 'dist', 'index.html'), 'utf8');
  assert.match(html, /is-hidden-item\{display:none\}/);
  assert.match(html, /class="[^"]*is-hidden-item/);
});

test('detaljblokkene skjules av den inline stilen, ikke av detail-modal.js', () => {
  const rot = lagProsjekt();
  writeFileSync(join(rot, 'templates', 'index.html'), '<html><head><title>x</title></head><body><ul data-editable-list="k"><li data-list-item><h3 data-list-field="t">A</h3><div data-list-detail>Lang tekst</div></li></ul></body></html>');
  build({ rot });
  const html = readFileSync(join(rot, 'dist', 'index.html'), 'utf8');
  // Uten denne regelen i <head> faar hver besoekende hele detaljteksten dumpet
  // rett inn i lista den dagen detail-modal.js ikke laster.
  assert.match(html, /\[data-list-detail\]\{display:none\}/);
  assert.match(html, /body\.adm-editing \[data-list-detail\]\{display:block\}/);
  // Regelen maa staa i dokumentets egen head, ikke i en fil siden laster.
  assert.ok(html.indexOf('[data-list-detail]{display:none}') < html.indexOf('</head>'));
});

test('dist-mappa kan ikke vaere prosjektroten, som ville slettet kildefilene', () => {
  const rot = lagProsjekt();
  assert.throws(() => build({ rot, dist: '.' }), /kan ikke slettes/);
  assert.ok(existsSync(join(rot, 'templates', 'index.html')));
  assert.ok(existsSync(join(rot, 'content', 'index.json')));
});

test('dist lik en kildemappe kaster, og kilden staar urort', () => {
  for (const farlig of ['templates', 'content', 'static']) {
    const rot = lagProsjekt();
    assert.throws(() => build({ rot, dist: farlig }), /kildefilene/);
    assert.ok(existsSync(join(rot, farlig)), `${farlig} skal fortsatt finnes`);
  }
});

// Oppdrag 08: /admin er felles innlogging, med mindre siden har sin egen
// adminrute. Da roerer bygget den ikke.
test('/admin blir innloggingssiden naar siden ikke har egen adminrute', () => {
  const rot = lagProsjekt();
  build({ rot });
  assert.equal(readFileSync(join(rot, 'dist', 'admin', 'index.html'), 'utf8'), readFileSync(join(rot, 'dist', 'admin', 'logg-inn.html'), 'utf8'));
});

for (const [hvor, fil] of [['templates/admin.html', 'admin.html'], ['static/admin/index.html', 'admin/index.html']]) {
  test(`egen adminrute i ${hvor} blir staaende`, () => {
    const rot = lagProsjekt();
    mkdirSync(join(rot, hvor, '..'), { recursive: true });
    writeFileSync(join(rot, hvor), '<html><body>Egen admin</body></html>');
    build({ rot });
    assert.match(readFileSync(join(rot, 'dist', fil), 'utf8'), /Egen admin/);
    if (fil === 'admin.html') assert.equal(existsSync(join(rot, 'dist', 'admin', 'index.html')), false);
  });
}
