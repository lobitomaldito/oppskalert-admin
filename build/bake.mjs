// Skriver innhold inn i en parset DOM. Modulen vet ingenting om filsystemet og
// ingenting om speiling: den faar et oppslag inn og bruker det.
import { parse } from 'node-html-parser';

// Bytt EN deklarasjon i et inline style-attributt, la resten staa.
export function settStilProp(el, prop, verdi) {
  const gammel = (el.getAttribute('style') || '')
    .replace(new RegExp(`${prop}\\s*:[^;]*;?`, 'i'), '')
    .trim();
  el.setAttribute('style', `${gammel}${gammel ? ' ' : ''}${prop}:${verdi};`);
}

// "50% 22%" styrer hva som vises i et beskaaret bilde. Uten den beholder
// nettleseren midten, og kutter gjerne hoder. Verdien skrives rett inn i et
// style-attributt, saa alt annet enn to prosenttall avvises.
const POS = /^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/;
export function posErGyldig(pos) { return typeof pos === 'string' && POS.test(pos); }

export function settFokuspunkt(el, pos) {
  if (!posErGyldig(pos)) return;
  settStilProp(el, el.tagName === 'IMG' ? 'object-position' : 'background-position', pos);
}

// En bildeadresse er en sti eller en http(s)-/data:image-adresse uten
// mellomrom, anførselstegn eller vinkelparenteser. Alt annet (vanlig tekst,
// javascript:) bakes ikke inn: malens bilde blir stående.
export function bildeErGyldig(v) {
  return typeof v === 'string' && !/[\s"'<>]/.test(v) &&
    (!/^[a-z][a-z0-9+.-]*:/i.test(v) || /^(https?:|data:image\/)/i.test(v));
}

// data-edit-lenke="tel:telefon" eller "mailto:epost" paa en lenke: href lages
// fra feltet, saa knappen ringer det nye nummeret naar teksten endres.
// Ugyldig verdi gir ingen href: hellere en doed lenke enn et gammelt nummer.
export const LENKE = /^(tel|mailto):([\w.-]+)$/;
export function lenkeFra(type, verdi) {
  const t = String(verdi).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
  if (type === 'tel') {
    const sifre = t.replace(/[^\d]/g, '');
    return sifre.length >= 3 ? `tel:${t.startsWith('+') ? '+' : ''}${sifre}` : null;
  }
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(t) ? `mailto:${t}` : null;
}
export function bakeLenker(dom, slaOpp) {
  let treff = 0;
  for (const el of dom.querySelectorAll('[data-edit-lenke]')) {
    const m = LENKE.exec(el.getAttribute('data-edit-lenke'));
    if (!m) continue; // doctor feiler paa et ugyldig merke
    const verdi = slaOpp(el, m[2]);
    if (verdi == null) continue; // uten innhold staar malens href
    const href = lenkeFra(m[1], verdi);
    if (href) el.setAttribute('href', href); else el.removeAttribute('href');
    treff++;
  }
  return treff;
}

export function bakeTekst(dom, slaOpp) {
  let treff = 0;
  for (const el of dom.querySelectorAll('[data-edit]')) {
    const verdi = slaOpp(el, el.getAttribute('data-edit'));
    // != null slipper tom streng gjennom. En klient som toemmer et felt skal faa
    // det toemt, og ikke se standardteksten komme tilbake ved neste bygg.
    if (verdi != null) { el.set_content(verdi); treff++; }
  }
  return treff;
}

// Alternativ tekst per bruk (oppdrag 11): "<felt>@alt" for et data-edit-image.
// Samme bildefil kan ha ulik tekst paa ulike plasser. data-alt-egen forteller
// editoren at teksten er valgt for denne plassen, saa den sendes med igjen.
// Bilder i lister bruker ikke dette: der er alt postens «tittel» (bakeLister).
export function settAlt(el, alt) {
  if (typeof alt !== 'string' || el.tagName !== 'IMG') return false;
  el.setAttribute('alt', alt);
  el.setAttribute('data-alt-egen', '');
  return true;
}

export function bakeBilder(dom, slaOpp) {
  let treff = 0;
  for (const el of dom.querySelectorAll('[data-edit-image]')) {
    const nokkel = el.getAttribute('data-edit-image');
    const url = slaOpp(el, nokkel);
    const pos = slaOpp(el, `${nokkel}@pos`);
    const alt = settAlt(el, slaOpp(el, `${nokkel}@alt`));
    if (url == null && !pos) { if (alt) treff++; continue; }
    treff++;
    if (url != null && bildeErGyldig(url)) {
      if (el.tagName === 'IMG') el.setAttribute('src', url);
      else settStilProp(el, 'background-image', `url('${url}')`);
    }
    settFokuspunkt(el, pos);
  }
  return treff;
}

export function bakeLister(dom, slaOpp) {
  let treff = 0;

  for (const beholder of dom.querySelectorAll('[data-editable-list]')) {
    const poster = slaOpp(beholder, beholder.getAttribute('data-editable-list'));
    if (!Array.isArray(poster) || poster.length === 0) continue;

    const maler = beholder.querySelectorAll('[data-list-item]');
    if (maler.length === 0) continue;

    // Hver post rendres fra SIN egen mal etter indeks. En liste der kort 2 er
    // framhevet beholder framhevingen naar kort 1 redigeres. Rendres alt fra
    // den foerste malen, forsvinner strukturen ved foerste publisering.
    const malStrenger = Array.from(maler).map((el) => el.toString());
    // alt, width og height hoerer til BILDET, ikke til plassen i lista. De slaas
    // opp paa felt og src, saa et malbilde som er flyttet tar sine egne med seg,
    // og et opplastet bilde aldri arver beskrivelsen til bildet det erstattet.
    const malBilder = new Map();
    for (const el of maler) {
      for (const img of el.querySelectorAll('img[data-list-image-field]')) {
        malBilder.set(`${img.getAttribute('data-list-image-field')}\n${img.getAttribute('src')}`, img);
      }
    }
    maler.forEach((el) => el.remove());

    // Har posten et bilde i et felt som malen paa samme plass mangler (en omtale
    // med logo der malkortet var uten), brukes foerste mal som har feltet.
    // Ellers forsvinner bildet stille fra den ferdige siden.
    const harBildefelt = (s, k) => s.includes(`data-list-image-field="${k}"`);
    const bildefelter = [...malBilder.keys()].map((n) => n.split('\n')[0])
      .concat(malStrenger.flatMap((s) => [...s.matchAll(/data-list-image-field="([^"]+)"/g)].map((m) => m[1])));
    const velgMal = (post, i) => {
      const egen = malStrenger[i] || malStrenger[malStrenger.length - 1];
      const mangler = [...new Set(bildefelter)].filter((k) => post[k] && bildeErGyldig(post[k]) && !harBildefelt(egen, k));
      if (mangler.length === 0) return egen;
      return malStrenger.find((s) => mangler.every((k) => harBildefelt(s, k))) || egen;
    };

    poster.forEach((post, i) => {
      const rot = parse(velgMal(post, i));
      const element = rot.querySelector('[data-list-item]');
      if (!element) return;

      for (const felt of element.querySelectorAll('[data-list-field]')) {
        const k = felt.getAttribute('data-list-field');
        if (post[k] != null) felt.set_content(post[k]);
      }

      for (const felt of element.querySelectorAll('[data-list-image-field]')) {
        const k = felt.getAttribute('data-list-image-field');
        const pos = post[`${k}@pos`];
        // Bildet i "Les mer"-modalen har sitt eget punkt, fordi utsnittet der er
        // en annen form enn kortets. Leses tilbake av detail-modal.js.
        const posModal = post[`${k}@pos-modal`];
        if (posModal) felt.setAttribute('data-pos-modal', posModal);
        if (post[k] == null && !pos) continue;
        // Tomt bildefelt (f.eks. en omtale uten logo): skjul bildet, ellers
        // viser kortet logoen til kortet som sto paa samme plass i malen.
        if (post[k] === '') { felt.setAttribute('hidden', ''); continue; }
        if (post[k] != null && bildeErGyldig(post[k])) {
          // Et bilde som var skjult i malen (kortet hadde ingen logo) skal vises
          // naar posten faar et.
          felt.removeAttribute('hidden');
          if (felt.tagName === 'IMG') {
            felt.setAttribute('src', post[k]);
            // «tittel» er bildets beskrivelse: editoren lagrer alt der naar lista
            // ikke har et eget tittelfelt, og panelet redigerer det samme feltet.
            // Uten tittel: malbildets egen alt, ellers tom (et bilde uten kjent
            // beskrivelse skal hoppes over av skjermlesere, ikke feilbeskrives).
            const mal = malBilder.get(`${k}\n${post[k]}`);
            felt.setAttribute('alt', post.tittel != null ? post.tittel : (mal?.getAttribute('alt') ?? ''));
            for (const a of ['width', 'height']) {
              if (mal?.getAttribute(a)) felt.setAttribute(a, mal.getAttribute(a));
              else felt.removeAttribute(a);
            }
          } else {
            settStilProp(felt, 'background-image', `url('${post[k]}')`);
          }
        }
        settFokuspunkt(felt, pos);
      }

      // Lenker i kortet (billett, mediesak). Bare http(s), mailto, tel og
      // stier paa siden: en «javascript:»-lenke skal aldri bakes inn.
      for (const felt of element.querySelectorAll('[data-list-href]')) {
        const v = post[felt.getAttribute('data-list-href')];
        if (v == null) continue;
        if (v && /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(String(v).trim())) {
          felt.setAttribute('href', String(v).trim());
          felt.removeAttribute('hidden');
        } else {
          felt.removeAttribute('href');
          felt.setAttribute('hidden', '');
        }
      }

      if (post._skjult) {
        const klasser = (element.getAttribute('class') || '').trim();
        element.setAttribute('class', `${klasser}${klasser ? ' ' : ''}is-hidden-item`);
      }

      beholder.appendChild(element);
      treff++;
    });
  }

  return treff;
}
