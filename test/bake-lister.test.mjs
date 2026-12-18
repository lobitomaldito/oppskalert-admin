// test/bake-lister.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'node-html-parser';
import { bakeLister } from '../build/bake.mjs';

const fast = (innhold) => (_el, nokkel) => innhold[nokkel];
const MAL = `<ul data-editable-list="kort">
  <li data-list-item><h3 data-list-field="tittel">A</h3></li>
</ul>`;

test('rendrer ett element per array-post', () => {
  const dom = parse(MAL);
  assert.equal(bakeLister(dom, fast({ kort: [{ tittel: 'En' }, { tittel: 'To' }] })), 2);
  const rader = dom.querySelectorAll('[data-list-item]');
  assert.equal(rader.length, 2);
  assert.equal(rader[0].querySelector('h3').innerHTML, 'En');
  assert.equal(rader[1].querySelector('h3').innerHTML, 'To');
});

test('tom eller manglende liste lar malen staa uroert', () => {
  const dom = parse(MAL);
  assert.equal(bakeLister(dom, fast({ kort: [] })), 0);
  assert.equal(dom.querySelectorAll('[data-list-item]').length, 1);
});

test('hvert element rendres fra SIN egen mal etter indeks', () => {
  const dom = parse(`<ul data-editable-list="k">
    <li data-list-item class="vanlig"><h3 data-list-field="t">A</h3></li>
    <li data-list-item class="framhevet"><h3 data-list-field="t">B</h3></li>
  </ul>`);
  bakeLister(dom, fast({ k: [{ t: 'en' }, { t: 'to' }] }));
  const rader = dom.querySelectorAll('[data-list-item]');
  assert.equal(rader[0].getAttribute('class'), 'vanlig');
  assert.equal(rader[1].getAttribute('class'), 'framhevet');
});

test('flere poster enn maler faller tilbake paa den siste malen', () => {
  const dom = parse(`<ul data-editable-list="k">
    <li data-list-item class="a"><h3 data-list-field="t">A</h3></li>
    <li data-list-item class="b"><h3 data-list-field="t">B</h3></li>
  </ul>`);
  bakeLister(dom, fast({ k: [{ t: '1' }, { t: '2' }, { t: '3' }] }));
  const rader = dom.querySelectorAll('[data-list-item]');
  assert.equal(rader.length, 3);
  assert.equal(rader[2].getAttribute('class'), 'b');
});

test('_skjult gir klassen is-hidden-item', () => {
  const dom = parse(MAL);
  bakeLister(dom, fast({ kort: [{ tittel: 'X', _skjult: '1' }] }));
  assert.match(dom.querySelector('[data-list-item]').getAttribute('class'), /is-hidden-item/);
});

test('bildefelt i et listeelement faar src og alt fra tittelen', () => {
  const dom = parse(`<ul data-editable-list="k">
    <li data-list-item><img data-list-image-field="bilde" src=""><h3 data-list-field="tittel">A</h3></li>
  </ul>`);
  bakeLister(dom, fast({ k: [{ bilde: '/b.jpg', tittel: 'Portrett av Kari' }] }));
  const img = dom.querySelector('img');
  assert.equal(img.getAttribute('src'), '/b.jpg');
  assert.equal(img.getAttribute('alt'), 'Portrett av Kari');
});

test('modalen har sitt eget fokuspunkt, siden utsnittet er en annen form', () => {
  const dom = parse(`<ul data-editable-list="k">
    <li data-list-item><img data-list-image-field="b" src=""></li>
  </ul>`);
  bakeLister(dom, fast({ k: [{ b: '/x.jpg', 'b@pos': '50% 10%', 'b@pos-modal': '50% 80%' }] }));
  const img = dom.querySelector('img');
  assert.match(img.getAttribute('style'), /object-position:50% 10%/);
  assert.equal(img.getAttribute('data-pos-modal'), '50% 80%');
});

// Byggeria 14.12.2026: kunden flyttet og la til bilder i en prosjektliste, og
// hvert bilde fikk alt, width og height fra malbildet paa samme indeks.
test('alt og stoerrelse foelger bildet, ikke plassen i lista', () => {
  const dom = parse(`<ul data-editable-list="b">
    <li data-list-item><img src="/a.webp" alt="Bad A" width="100" height="200" data-list-image-field="bilde"></li>
    <li data-list-item><img src="/b.webp" alt="Tak B" width="300" height="400" data-list-image-field="bilde"></li>
  </ul>`);
  bakeLister(dom, fast({ b: [
    { bilde: '/b.webp' },                         // malbilde 2 flyttet foerst
    { bilde: '/ny.jpg' },                         // lastet opp, ingen beskrivelse
    { bilde: '/a.webp' },                         // malbilde 1 forbi malens lengde
    { bilde: '/ny2.jpg', tittel: 'Nytt kjoekken' }, // beskrivelse lagret av editoren
  ] }));
  const bilder = dom.querySelectorAll('img');
  assert.deepEqual(bilder.map((b) => b.getAttribute('alt')), ['Tak B', '', 'Bad A', 'Nytt kjoekken']);
  assert.deepEqual(bilder.map((b) => b.getAttribute('width') ?? null), ['300', null, '100', null]);
  assert.deepEqual(bilder.map((b) => b.getAttribute('height') ?? null), ['400', null, '200', null]);
});

const OMTALER = `<ul data-editable-list="omtaler">
  <li data-list-item><p data-list-field="fra">A</p><img data-list-image-field="logo" src="/a.png" alt="A"></li>
  <li data-list-item><p data-list-field="fra">B</p></li>
  <li data-list-item><p data-list-field="fra">C</p><img data-list-image-field="logo" src="" alt="" hidden></li>
</ul>`;

test('bilde beholdes naar malen paa samme plass mangler bildefeltet', () => {
  const dom = parse(OMTALER);
  bakeLister(dom, fast({ omtaler: [{ fra: 'A' }, { fra: 'UDI', logo: '/udi.png' }] }));
  const kort = dom.querySelectorAll('[data-list-item]')[1];
  assert.equal(kort.querySelector('[data-list-field="fra"]').innerHTML, 'UDI');
  assert.equal(kort.querySelector('img').getAttribute('src'), '/udi.png');
});

test('post uten bilde bruker fortsatt sin egen mal', () => {
  const dom = parse(OMTALER);
  bakeLister(dom, fast({ omtaler: [{ fra: 'A' }, { fra: 'Uten logo' }] }));
  assert.equal(dom.querySelectorAll('[data-list-item]')[1].querySelector('img'), null);
});

test('skjult malbilde vises naar posten har bilde', () => {
  const dom = parse(OMTALER);
  bakeLister(dom, fast({ omtaler: [{ fra: 'A' }, { fra: 'B' }, { fra: 'C', logo: '/c.png' }] }));
  const img = dom.querySelectorAll('[data-list-item]')[2].querySelector('img');
  assert.equal(img.getAttribute('src'), '/c.png');
  assert.equal(img.hasAttribute('hidden'), false);
});

test('tomt bildefelt skjuler fortsatt bildet', () => {
  const dom = parse(OMTALER);
  bakeLister(dom, fast({ omtaler: [{ fra: 'A', logo: '' }] }));
  assert.equal(dom.querySelector('img').hasAttribute('hidden'), true);
});
