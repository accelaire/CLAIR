// =============================================================================
// Amendements de la 14e législature : l'archive figée Amendements_XIV
// =============================================================================
//
// L'archive de la 14e (figée le 09/03/2018) ne range pas un fichier par
// amendement comme celles de la 15e et suivantes : elle tient en UN seul JSON
// de 677 Mo, trop long pour une chaîne V8. Il est donc découpé en flux, texte
// par texte :
//
//   { "textesEtAmendements": { "texteleg": [
//       { "refTexteLegislatif": "PIONANR5L14B0013",
//         "amendements": { "amendement": [ {...}, {...} ] } },   ← un objet seul
//       ...                                                         s'il n'y en a qu'un
//   ] } }
//
// Chaque amendement suit l'ancien schéma de l'Assemblée (`identifiant`,
// `sort`, `etat`, `corps` sans `contenuAuteur`...). Il est réécrit dans le
// schéma courant pour passer par le même `transformAmendement` que les autres
// législatures, avec ces écarts de la source corrigés au passage :
//  - l'auteur figure parmi ses propres cosignataires (154 296 fois sur 154 296),
//    ce que le schéma courant ne fait jamais ;
//  - 6 919 auteurs écrivent `acteur` et `groupePolitique`, sans le `Ref` des
//    autres : la seconde émission d'un amendement sur le texte de la
//    commission porte souvent l'une, la première l'autre ;
//  - le sort tient en `sort.sortEnSeance`, ou à défaut en `etat` (irrecevable,
//    retiré avant la séance, à discuter) ;
//  - la date du sort est une heure de Paris sans décalage ;
//  - un amendement de séance sur le texte de la commission est publié deux
//    fois (11 943 amendements), et pas à l'identique comme en 17e : la
//    référence du texte n'est juste que dans l'émission `BTC` (cf.
//    fusionnerEmissions).
// =============================================================================

import * as fs from 'fs';
import type { ANAmendementFile } from './client';
import { uneEmissionParAmendement, uidCanoniqueAmendement } from '../../utils/uid-amendement';

/** Un amendement de l'archive XIV, réduit aux champs lus. */
export interface ANAmendementXIV {
  uid: string;
  identifiant: {
    legislature: string;
    numero: string;
    saisine: { refTexteLegislatif: string };
  };
  numeroLong: string;
  triAmendement?: string | null;
  amendementParent?: string | null;
  etat?: string | null;
  signataires?: {
    auteur?: {
      typeAuteur?: string | null;
      acteurRef?: string | null;
      groupePolitiqueRef?: string | null;
      acteur?: string | null;
      groupePolitique?: string | null;
    } | null;
    cosignataires?: { acteurRef?: string | string[] | null } | null;
    texteAffichable?: string | null;
  } | null;
  pointeurFragmentTexte?: {
    division?: {
      titre?: string | null;
      articleDesignationCourte?: string | null;
      type?: string | null;
    } | null;
    alinea?: {
      numero?: string | null;
      avant_A_Apres?: string | null;
      alineaDesignation?: string | null;
    } | null;
  } | null;
  corps?: { dispositif?: string | null; exposeSommaire?: string | null } | null;
  seanceDiscussion?: string | null;
  sort?: { dateSaisie?: string | null; sortEnSeance?: string | null } | null;
  dateDepot?: string | null;
}

interface TexteLegXIV {
  refTexteLegislatif: string;
  amendements?: { amendement?: ANAmendementXIV | ANAmendementXIV[] } | null;
}

const ENTETE_EXPORT = /^\s*\{\s*"textesEtAmendements"\s*:\s*\{\s*"texteleg"\s*:\s*\[/;

const OUVRE_OBJET = 0x7b; // {
const FERME_OBJET = 0x7d; // }
const OUVRE_TABLEAU = 0x5b; // [
const FERME_TABLEAU = 0x5d; // ]
const GUILLEMET = 0x22;
const ANTISLASH = 0x5c;

/**
 * Les éléments de `textesEtAmendements.texteleg`, lus en flux un à un.
 *
 * Le découpage suit les accolades et crochets hors des chaînes. Les octets
 * d'un caractère UTF-8 multi-octets valent tous 0x80 ou plus : ils ne sont
 * jamais pris pour un délimiteur.
 */
export async function* textesDeLArchiveXIV(chemin: string, tailleBloc = 1 << 22): AsyncGenerator<TexteLegXIV> {
  const debut = Buffer.alloc(256);
  const fd = await fs.promises.open(chemin, 'r');
  try {
    await fd.read(debut, 0, debut.length, 0);
  } finally {
    await fd.close();
  }
  if (!ENTETE_EXPORT.test(debut.toString('utf8'))) {
    throw new Error(`${chemin} : ce n'est pas un export textesEtAmendements.texteleg`);
  }

  // Pile des conteneurs ouverts : l'élément commence quand la pile vaut
  // racine { > textesEtAmendements { > texteleg [.
  const pile: number[] = [];
  let dansChaine = false;
  let echappe = false;
  let morceaux: Buffer[] = [];
  let enCours = false;

  for await (const bloc of fs.createReadStream(chemin, { highWaterMark: tailleBloc }) as AsyncIterable<Buffer>) {
    let debutElement = enCours ? 0 : -1;
    for (let i = 0; i < bloc.length; i++) {
      const c = bloc[i];
      if (dansChaine) {
        if (echappe) echappe = false;
        else if (c === ANTISLASH) echappe = true;
        else if (c === GUILLEMET) dansChaine = false;
        continue;
      }
      if (c === GUILLEMET) {
        dansChaine = true;
      } else if (c === OUVRE_OBJET || c === OUVRE_TABLEAU) {
        if (c === OUVRE_OBJET && pile.length === 3 && pile[0] === OUVRE_OBJET
          && pile[1] === OUVRE_OBJET && pile[2] === OUVRE_TABLEAU) {
          enCours = true;
          debutElement = i;
          morceaux = [];
        }
        pile.push(c);
      } else if (c === FERME_OBJET || c === FERME_TABLEAU) {
        const ouvert = pile.pop();
        if (ouvert !== (c === FERME_OBJET ? OUVRE_OBJET : OUVRE_TABLEAU)) {
          throw new Error(`${chemin} : JSON mal formé (délimiteur inattendu)`);
        }
        if (enCours && pile.length === 3) {
          morceaux.push(bloc.subarray(debutElement, i + 1));
          yield JSON.parse(Buffer.concat(morceaux).toString('utf8')) as TexteLegXIV;
          enCours = false;
          morceaux = [];
          debutElement = -1;
        }
      }
    }
    if (enCours) morceaux.push(bloc.subarray(debutElement));
  }
  if (pile.length !== 0 || dansChaine) throw new Error(`${chemin} : JSON tronqué`);
}

/**
 * Tous les amendements de l'archive XIV, dans le schéma courant. Refuse un
 * amendement d'une autre législature ou rattaché à un autre texte que celui
 * qui le range : l'archive n'en contient aucun.
 */
export async function amendementsDeLArchiveXIV(
  chemin: string,
  legislature: number,
): Promise<ANAmendementFile['amendement'][]> {
  const amendements: ANAmendementXIV[] = [];
  for await (const texte of textesDeLArchiveXIV(chemin)) {
    if (typeof texte.refTexteLegislatif !== 'string') {
      throw new Error(`${chemin} : texte sans refTexteLegislatif`);
    }
    const brut = texte.amendements?.amendement;
    const liste = brut == null ? [] : Array.isArray(brut) ? brut : [brut];
    for (const a of liste) {
      if (a.identifiant?.legislature !== String(legislature)) {
        throw new Error(`${a.uid} : législature ${a.identifiant?.legislature}, ${legislature} attendue`);
      }
      if (a.identifiant.saisine?.refTexteLegislatif !== texte.refTexteLegislatif) {
        throw new Error(`${a.uid} : saisi sur ${a.identifiant.saisine?.refTexteLegislatif}, rangé sous ${texte.refTexteLegislatif}`);
      }
      amendements.push(a);
    }
  }
  return fusionnerEmissions(amendements).map(versSchemaCourant);
}

/**
 * Une ligne par amendement. Un amendement de séance sur le texte de la
 * commission est publié sous deux uid (`…B2498P0D1N13` et `…BTC2498P0D1N13`)
 * qui tombent sur la même clé canonique. Les deux émissions ont le même
 * dispositif et le même auteur, mais pas la même référence de texte :
 * `PRJLANR5L14B2498` dans la première, texte qu'aucun dossier ne connaît,
 * `PRJLANR5L14BTC2498` dans la seconde, celui que le dossier cite. On garde
 * l'émission que retient uneEmissionParAmendement, avec la référence de
 * l'émission `BTC`, et le sort de l'autre quand elle seule en a un (1 cas ;
 * 28 en sens inverse).
 */
export function fusionnerEmissions(emissions: ANAmendementXIV[]): ANAmendementXIV[] {
  const parCle = new Map<string, ANAmendementXIV[]>();
  for (const e of emissions) {
    const cle = uidCanoniqueAmendement(e.uid);
    const deja = parCle.get(cle);
    if (deja) deja.push(e);
    else parCle.set(cle, [e]);
  }
  return uneEmissionParAmendement(emissions).map((retenue) => {
    const soeurs = parCle.get(uidCanoniqueAmendement(retenue.uid))!;
    if (soeurs.length === 1) return retenue;
    if (soeurs.length > 2) throw new Error(`${retenue.uid} : ${soeurs.length} émissions`);
    const autre = soeurs.find((e) => e !== retenue)!;
    const surCommission = [retenue, autre].find((e) => /BTC\d+$/.test(e.identifiant.saisine.refTexteLegislatif));
    const sortDeLAutre = !retenue.sort?.sortEnSeance && !!autre.sort?.sortEnSeance;
    return {
      ...retenue,
      identifiant: {
        ...retenue.identifiant,
        saisine: { ...retenue.identifiant.saisine, refTexteLegislatif: (surCommission ?? retenue).identifiant.saisine.refTexteLegislatif },
      },
      ...(sortDeLAutre && { sort: autre.sort, etat: autre.etat, seanceDiscussion: autre.seanceDiscussion }),
    };
  });
}

const ouIndefini = <T>(v: T | null | undefined): T | undefined => v ?? undefined;

/**
 * Un instant écrit en heure de Paris sans décalage (« 2014-02-20T12:45:45 »),
 * rendu avec son décalage, comme le schéma courant écrit ses dates de sort
 * (« 2025-11-27T19:19:54+01:00 »). Sans lui, la date serait lue dans le
 * fuseau de la machine qui charge.
 */
export function heureDeParisAvecDecalage(locale: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(locale);
  if (!m) return undefined;
  const [, a, mo, j, h, mi, s] = m.map(Number);
  const murale = Date.UTC(a!, mo! - 1, j!, h!, mi!, s!);
  // Décalage de Paris à un instant donné, en minutes.
  const decalageA = (instant: number): number => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Paris', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
    const vu = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
    return Math.round((vu - instant) / 60_000);
  };
  // Deux passes : la première estimation peut tomber de l'autre côté d'un
  // changement d'heure.
  let decalage = decalageA(murale);
  decalage = decalageA(murale - decalage * 60_000);
  const signe = decalage >= 0 ? '+' : '-';
  const abs = Math.abs(decalage);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${locale}${signe}${hh}:${mm}`;
}

/** Un amendement de l'archive XIV dans le schéma courant. */
export function versSchemaCourant(a: ANAmendementXIV): ANAmendementFile['amendement'] {
  const auteur = a.signataires?.auteur ?? undefined;
  const auteurRef = auteur?.acteurRef ?? auteur?.acteur ?? undefined;
  const refs = a.signataires?.cosignataires?.acteurRef;
  const cosignataires = (refs == null ? [] : Array.isArray(refs) ? refs : [refs])
    .filter((r) => r !== auteurRef);
  const division = a.pointeurFragmentTexte?.division ?? undefined;
  const alinea = a.pointeurFragmentTexte?.alinea ?? undefined;
  const dateSort = a.sort?.dateSaisie ? heureDeParisAvecDecalage(a.sort.dateSaisie) : undefined;

  return {
    uid: a.uid,
    legislature: a.identifiant.legislature,
    identification: { numeroLong: a.numeroLong, numeroOrdreDepot: a.identifiant.numero },
    texteLegislatifRef: a.identifiant.saisine.refTexteLegislatif,
    triAmendement: ouIndefini(a.triAmendement),
    amendementParentRef: ouIndefini(a.amendementParent),
    seanceDiscussionRef: ouIndefini(a.seanceDiscussion),
    signataires: {
      auteur: auteur && {
        acteurRef: auteurRef,
        groupePolitiqueRef: ouIndefini(auteur.groupePolitiqueRef ?? auteur.groupePolitique),
        typeAuteur: ouIndefini(auteur.typeAuteur),
      },
      ...(cosignataires.length > 0 && { cosignataires: { acteurRef: cosignataires } }),
      libelle: ouIndefini(a.signataires?.texteAffichable),
    },
    pointeurFragmentTexte: {
      division: division && {
        titre: ouIndefini(division.titre),
        articleDesignationCourte: ouIndefini(division.articleDesignationCourte),
        type: ouIndefini(division.type),
      },
      amendementStandard: {
        alinea: alinea && {
          numero: ouIndefini(alinea.numero),
          avant_A_Apres: ouIndefini(alinea.avant_A_Apres),
          alineaDesignation: ouIndefini(alinea.alineaDesignation),
        },
      },
    },
    corps: {
      contenuAuteur: {
        dispositif: ouIndefini(a.corps?.dispositif),
        exposeSommaire: ouIndefini(a.corps?.exposeSommaire),
      },
    },
    cycleDeVie: {
      dateDepot: ouIndefini(a.dateDepot),
      dateSort,
      sort: ouIndefini(a.sort?.sortEnSeance ?? a.etat),
    },
  };
}
