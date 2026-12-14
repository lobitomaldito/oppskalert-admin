// doctor/index.mjs
// Kjoerer regelsettet mot et prosjekt. Regler er rene funksjoner over
// { rot, filer }, saa de kan testes uten aa skrive en eneste fil.
import margin from './regler/ingen-inline-margin.mjs';
import strongB from './regler/strong-og-b.mjs';
import tokens from './regler/admin-tokens.mjs';
import fonts from './regler/ingen-google-fonts.mjs';
import byggetid from './regler/malt-byggetid.mjs';
import strek from './regler/tankestrek.mjs';
import ikkeXmenY from './regler/ikke-x-men-y.mjs';
import sidenokkel from './regler/sidenokkel.mjs';
import dekningTekst, { dekningListe, dekningRammeTekst } from './regler/dekning-tekst.mjs';
import dekningBilde, { dekningRammeBilde } from './regler/dekning-bilde.mjs';
import gjentattGruppe from './regler/gjentatt-gruppe.mjs';
import samlingMal, { samlingFelt, malUnderstrek } from './regler/samling.mjs';
import apiModultype from './regler/api-modultype.mjs';
import dodeLenker from './regler/dode-lenker.mjs';
import sidehode from './regler/sidehode.mjs';
import sidestruktur from './regler/sidestruktur.mjs';
import hardkodetArstall from './regler/hardkodet-arstall.mjs';
import toneOgEdit from './regler/tone-og-edit.mjs';
import editSkript from './regler/edit-skript.mjs';
import loggInn from './regler/logg-inn-knapp.mjs';
import panelInnstilling from './regler/panel-innstilling.mjs';
import editLenke from './regler/edit-lenke.mjs';

export const STANDARDREGLER = [
  margin, strongB, tokens, fonts, byggetid, strek, ikkeXmenY, sidenokkel,
  dekningTekst, dekningListe, dekningRammeTekst, dekningBilde, dekningRammeBilde, gjentattGruppe,
  samlingMal, samlingFelt, malUnderstrek, apiModultype,
  dodeLenker, sidehode, sidestruktur, hardkodetArstall, toneOgEdit, editSkript, loggInn, panelInnstilling, editLenke
];

export function kjor(prosjekt, regler = STANDARDREGLER) {
  const feil = [], varsler = [];
  for (const regel of regler) {
    for (const { alvor, ...funn } of regel.sjekk(prosjekt)) {
      // Et funn kan selv vaere strengere enn regelen (edit-lenke).
      ((alvor || regel.alvor) === 'feil' ? feil : varsler).push({ ...funn, regel: regel.navn });
    }
  }
  return { feil, varsler };
}
