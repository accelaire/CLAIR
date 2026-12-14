// =============================================================================
// Sénat — projets de loi déposés au Sénat et leurs auteurs (DOSLEG)
// =============================================================================
//
// L'Assemblée ne publie que le Premier ministre comme signataire d'un projet de
// loi déposé d'abord au Sénat (247 projets ordinaires sur 247 depuis 2017). Le
// dump DOSLEG du Sénat nomme les ministres : les auteurs du texte de dépôt
// (`texte.oritxtcod = 1`, « déposé au Sénat ») sont dans `ecr`, dans l'ordre
// `ecrnumtri`, et un auteur ministre a `auteur.typautcod = 4`, avec sa fonction
// (`autfct`). Mesuré le 11/11/2026 : 305 projets de loi sur 309 et 91
// conventions sur 91 déposés depuis le 21/06/2017 nomment au moins un ministre
// autre que le Premier ministre. Voir SPEC-BILAN-MINISTRE.md, §2.
//
// Ce module ne fait que lire : le rattachement des auteurs aux postes
// ministériels est fait par le worker du bilan.

import { telechargerTablesDump, type DumpSenat, type LigneDump } from './sens-client';

export const DUMP_DOSLEG: DumpSenat = {
  url: 'https://data.senat.fr/data/dosleg/dosleg.zip',
  fichierSql: 'dosleg.sql',
  nom: 'dosleg',
};

export const TABLES_DOSLEG_DEPOTS = ['loi', 'lecture', 'lecass', 'texte', 'oritxt', 'ecr', 'auteur'] as const;

/** Types de loi (`typloicod`) déposés par le Gouvernement. */
export const TYPES_PROJET = new Set(['pjl', 'pjlo', 'pjlc', 'pjlr', 'pjlf', 'pjfs', 'pjlg', 'cvn']);

/** Origine « déposé au Sénat » d'un texte (`oritxt`). */
const ORIGINE_DEPOT_SENAT = '1';
/**
 * Origine « déposé à l'Assemblée nationale » : le texte de dépôt d'un projet
 * transmis ensuite au Sénat. Lu pour l'historique seulement (G6, étape 3) ;
 * depuis 2017, la nuit lit ces projets dans les dossiers de l'Assemblée.
 */
const ORIGINE_DEPOT_AN = '4';
/** Type d'auteur « ministre » (`typaut`). */
const AUTEUR_MINISTRE = '4';
/**
 * Origines de séance qui ne sont pas un examen : retrait de l'ordre du jour,
 * retrait par l'auteur, retrait par le Premier ministre.
 */
const ORIGINES_RETRAIT = new Set(['10', '15', '24']);
/** Retrait du texte lui-même (par son auteur, par le Premier ministre) : un texte « déposé » ensuite est un nouveau dépôt. */
const ORIGINES_RETRAIT_TEXTE = new Set(['15', '24']);
/** État « promulgué » d'une loi (`etaloi`). */
const ETAT_PROMULGUE = '04';

export interface AuteurMinistre {
  rang: number;
  prenom: string;
  nom: string;
  fonction: string | null;
}

export interface DepotSenat {
  /** `pjl24-661`, la fin de l'URL du dossier sur senat.fr */
  signet: string;
  /** Chambre du premier dépôt : toujours le Sénat la nuit ; l'Assemblée aussi pour l'historique */
  chambre: 'senat' | 'assemblee';
  typloicod: string;
  /** Titre long (`loiint`, à défaut `loitit`) : le titre court ne dit pas toujours la nature */
  titreLong: string;
  /** YYYY-MM-DD */
  dateDepot: string;
  /**
   * Numéro du texte de dépôt (`texte.texnum`), unique dans sa session
   * seulement : avec la date, il retrouve le dépôt cité par l'acte `SN1-DEPOT`
   * d'un dossier AN qui n'a pas de lien vers le Sénat.
   */
  numeroTexte: number | null;
  promulgue: boolean;
  /** Une décision de séance au Sénat (texte adopté, modifié ou rejeté) */
  examine: boolean;
  /** Une adoption définitive au Sénat */
  adopteDefinitivement: boolean;
  /** Les ministres auteurs du texte de dépôt, dans l'ordre */
  ministres: AuteurMinistre[];
  /**
   * Les décisions de séance de chaque chambre (`oriordre = 1`, chambre lue
   * dans `oritxt.codass`) : un texte que la chambre du premier dépôt a adopté
   * ou rejeté est ensuite transmis à l'autre, qui n'en reçoit pas un nouveau
   * dépôt. Absent : aucune.
   */
  decisions?: Array<{ chambre: 'senat' | 'assemblee'; date: string }>;
  /**
   * Les textes « déposé » de ce dépôt, le premier compris (numéro, chambre,
   * jour) : DOSLEG emploie aussi ces codes pour une nouvelle lecture, une
   * lettre rectificative ou un texte adopté transmis. Ils retrouvent le dépôt
   * qu'un dossier AN cite. Absent : le seul premier texte.
   */
  textes?: Array<{ chambre: 'senat' | 'assemblee'; numero: number | null; date: string }>;
}

const t = (v: string | null | undefined): string => (v ?? '').trim();
const jour = (v: string | null | undefined): string | null => /^\d{4}-\d{2}-\d{2}/.exec(t(v))?.[0] ?? null;

function grouper(lignes: readonly LigneDump[] | undefined, colonne: string): Map<string, LigneDump[]> {
  const r = new Map<string, LigneDump[]>();
  for (const l of lignes ?? []) {
    const k = t(l[colonne]);
    if (!k) continue;
    const liste = r.get(k);
    if (liste) liste.push(l);
    else r.set(k, [l]);
  }
  return r;
}

/**
 * Les projets déposés au Sénat à partir de `depuis` (YYYY-MM-DD), avec leurs
 * ministres auteurs. Un projet sans texte de dépôt au Sénat (venu de
 * l'Assemblée) n'y figure pas.
 */
export function depotsSenat(tables: ReadonlyMap<string, LigneDump[]>, depuis: string): DepotSenat[] {
  return lireDepots(tables, { origines: [ORIGINE_DEPOT_SENAT], debut: depuis, avant: null });
}

/**
 * Les projets déposés du `debut` inclus à `avant` exclu (YYYY-MM-DD), au Sénat
 * ou à l'Assemblée : le premier texte de dépôt, l'un ou l'autre, fait la date.
 * L'Assemblée n'est vue que pour les projets transmis ensuite au Sénat. Avant
 * 1997, ses textes de dépôt ne nomment aucun ministre (SPEC G6, §13.1).
 */
export function depotsHistoriques(tables: ReadonlyMap<string, LigneDump[]>, debut: string, avant: string): DepotSenat[] {
  return lireDepots(tables, { origines: [ORIGINE_DEPOT_SENAT, ORIGINE_DEPOT_AN], debut, avant });
}

/**
 * Tous les dépôts de projets de DOSLEG, au Sénat ou à l'Assemblée, quelle que
 * soit leur date (SPEC G6, §14) : la référence qui retrouve le dépôt que
 * décrit un dossier AN, ou celui qu'il ne fait que transmettre.
 */
export function depotsDeReference(tables: ReadonlyMap<string, LigneDump[]>): DepotSenat[] {
  return lireDepots(tables, { origines: [ORIGINE_DEPOT_SENAT, ORIGINE_DEPOT_AN], debut: '0000-01-01', avant: null });
}

function lireDepots(
  tables: ReadonlyMap<string, LigneDump[]>,
  periode: { origines: readonly string[]; debut: string; avant: string | null },
): DepotSenat[] {
  const lectures = grouper(tables.get('lecture'), 'loicod');
  const lecass = grouper(tables.get('lecass'), 'lecidt');
  const textes = grouper(tables.get('texte'), 'lecassidt');
  const ecrits = grouper(tables.get('ecr'), 'texcod');
  const auteurs = new Map((tables.get('auteur') ?? []).map((a) => [t(a.autcod), a]));
  const origines = new Map((tables.get('oritxt') ?? []).map((o) => [t(o.oritxtcod), o]));

  const depots: DepotSenat[] = [];
  for (const loi of tables.get('loi') ?? []) {
    const typloicod = t(loi.typloicod);
    const signet = t(loi.signet);
    if (!TYPES_PROJET.has(typloicod) || !signet) continue;

    const textesLoi = (lectures.get(t(loi.loicod)) ?? [])
      .flatMap((le) => lecass.get(t(le.lecidt)) ?? [])
      .flatMap((la) => textes.get(t(la.lecassidt)) ?? []);
    // Les dépôts du projet : un texte « déposé » ouvre un nouveau dépôt quand
    // le précédent a été retiré entre-temps (retrait par l'auteur ou par le
    // Premier ministre). Sans retrait, c'est le même dépôt qui suit son cours :
    // DOSLEG emploie aussi « déposé » pour une nouvelle lecture, une lettre
    // rectificative ou le texte adopté transmis à l'autre chambre (loi de
    // modernisation de l'économie, 2008). La convention d'extradition avec le
    // Cambodge a ainsi quatre dépôts : Assemblée 2016, Sénat avril 2017,
    // Assemblée octobre 2017, Sénat 2022, chacun après un retrait.
    const textesDepot = textesLoi
      .filter((x) => (t(x.oritxtcod) === ORIGINE_DEPOT_SENAT || t(x.oritxtcod) === ORIGINE_DEPOT_AN) && jour(x.txtoritxtdat))
      .sort((a, b) => jour(a.txtoritxtdat)!.localeCompare(jour(b.txtoritxtdat)!) || Number(a.texcod) - Number(b.texcod));
    if (textesDepot.length === 0) continue;
    const retraits = textesLoi
      .filter((x) => ORIGINES_RETRAIT_TEXTE.has(t(x.oritxtcod)))
      .map((x) => jour(x.txtoritxtdat))
      .filter((d): d is string => !!d);
    const segments: LigneDump[][] = [];
    for (const x of textesDepot) {
      const courant = segments[segments.length - 1];
      const debutCourant = courant ? jour(courant[0]!.txtoritxtdat)! : null;
      const date = jour(x.txtoritxtdat)!;
      // Le retrait du jour où commence le dépôt en cours est celui qui l'a
      // ouvert (retrait et nouveau dépôt le même jour) : il ne compte plus.
      if (!courant || retraits.some((r) => r > debutCourant! && r <= date)) segments.push([x]);
      else courant.push(x);
    }

    // Une décision de séance : `oriordre = 1` (adopté, modifié, rejeté…), à
    // distinguer des textes de commission (2) et des dépôts ou transmissions
    // (0). Un retrait n'est pas un examen.
    const seance = textesLoi.filter(
      (x) => t(origines.get(t(x.oritxtcod))?.oriordre) === '1' && !ORIGINES_RETRAIT.has(t(x.oritxtcod)),
    );
    const decisions = seance
      .map((x) => ({ codass: t(origines.get(t(x.oritxtcod))?.codass), date: jour(x.txtoritxtdat) }))
      .filter((x): x is { codass: 'S' | 'A'; date: string } => (x.codass === 'S' || x.codass === 'A') && !!x.date)
      .map((x) => ({ chambre: x.codass === 'S' ? ('senat' as const) : ('assemblee' as const), date: x.date }));
    for (const segment of segments) {
      const depot = segment[0]!;
      if (!periode.origines.includes(t(depot.oritxtcod))) continue;
      const dateDepot = jour(depot.txtoritxtdat)!;
      if (dateDepot < periode.debut) continue;
      if (periode.avant !== null && dateDepot >= periode.avant) continue;
      const ministres = (ecrits.get(t(depot.texcod)) ?? [])
        .slice()
        .sort((a, b) => Number(a.ecrnumtri) - Number(b.ecrnumtri))
        .map((e) => auteurs.get(t(e.autcod)))
        .filter((a): a is LigneDump => !!a && t(a.typautcod) === AUTEUR_MINISTRE)
        .map((a, i) => ({ rang: i + 1, prenom: t(a.prenom), nom: t(a.nomuse), fonction: t(a.autfct) || null }));

      depots.push({
        signet,
        chambre: t(depot.oritxtcod) === ORIGINE_DEPOT_AN ? 'assemblee' : 'senat',
        typloicod,
        titreLong: t(loi.loiint) || t(loi.loitit) || t(loi.loient),
        dateDepot,
        numeroTexte: /^\d+$/.test(t(depot.texnum)) ? Number(t(depot.texnum)) : null,
        promulgue: t(loi.etaloicod) === ETAT_PROMULGUE,
        examine: seance.length > 0,
        adopteDefinitivement: seance.some((x) => t(origines.get(t(x.oritxtcod))?.oritxtado) === 'D'),
        ministres,
        decisions,
        textes: segment.map((x) => ({
          chambre: t(x.oritxtcod) === ORIGINE_DEPOT_AN ? ('assemblee' as const) : ('senat' as const),
          numero: /^\d+$/.test(t(x.texnum)) ? Number(t(x.texnum)) : null,
          date: jour(x.txtoritxtdat)!,
        })),
      });
    }
  }
  return depots.sort((a, b) => a.dateDepot.localeCompare(b.dateDepot) || a.signet.localeCompare(b.signet));
}

/** Les projets déposés au Sénat depuis `depuis`, lus dans le dump du jour (ou `archive`). */
export async function telechargerDepotsSenat(
  depuis: string,
  options: { archive?: string } = {},
): Promise<{ depots: DepotSenat[]; reference: DepotSenat[] }> {
  const tables = await telechargerTablesDump(DUMP_DOSLEG, TABLES_DOSLEG_DEPOTS, options);
  return { depots: depotsSenat(tables, depuis), reference: depotsDeReference(tables) };
}
