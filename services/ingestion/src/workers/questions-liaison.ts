// =============================================================================
// Questions au Gouvernement : rattachement au poste ministériel (G1)
// =============================================================================
//
// Fonctions pures, appelées par workers/questions.ts sur toute la base à chaque
// synchronisation (pas de passe « IS NULL » qui comblerait sans corriger).
// Règles et mesures : SPEC-QUESTIONS-GOUVERNEMENT.md §2.
//
// - AN 16e et suivantes : l'organe de l'attribution (`organeRef` = organe du
//   poste) ;
// - AN 15e : la source ne publie que le libellé, comparé à l'intitulé du poste ;
// - Sénat : le nom du ministre (`tam_ministeres.nomministre`), départagé par
//   l'intitulé ;
// - QG de l'AN reliée à sa séance : le poste de la réponse en séance, plus sûr
//   que l'organe (la source attribue des QG du 11/02/2026 à un organe créé le
//   27/02) ;
// - Sénat avant le 21/06/2017, sans nom de ministre (G6, D16.4) : de 2002 à
//   2017, l'intitulé daté du ministère (`libelle`) ; avant le 17/06/2002, et en
//   dernier recours après, le ministre DÉDUIT du thème de la réponse et de la
//   composition du gouvernement à sa date (`theme_date`). La déduction trouve
//   le bon ministre 91 fois sur 100, le bon domaine 93 fois sur 100 quand on
//   peut la vérifier (2007-2017, SPEC-HISTORIQUE-GOUVERNEMENTS.md §12.2) : elle
//   compte pour un gouvernement et un domaine, à part pour une personne.
//
// La date de référence est celle de la réponse ; pour une question en attente,
// la date du jour (le ministre chargé aujourd'hui) ; pour une question close
// sans réponse, sa date de clôture. Un poste terminé 31 jours au plus avant
// cette date est accepté (`apres_depart`) : une réponse est souvent publiée au
// JO après le départ du ministre (304 à 7 jours ou moins, 13 entre 8 et 31 jours
// sur la 17e, mesuré le 22/11/2026).
// =============================================================================

/** Écart maximal entre la fin du poste et la date de référence pour `apres_depart`. */
export const DELAI_APRES_DEPART_JOURS = 31;

export type Liaison = 'organe' | 'libelle' | 'nom_intitule' | 'apres_depart' | 'seance' | 'theme_date';

/** Dépôt à partir duquel la nuit relit les questions du Sénat (questions-client.ts). */
const DEBUT_NUIT_SENAT = '2017-06-21';
/**
 * Avant ce jour, les ministères du Sénat sont 163 libellés « reprise », valables
 * de 1978 à 2002 d'un bloc : un thème, pas un ministère daté.
 */
export const DEBUT_MINISTERES_DATES_SENAT = '2002-06-17';

export interface PostePourQuestion {
  id: string;
  organeUid: string;
  intitule: string;
  intituleCourt: string | null;
  /** « Ministre », « Secrétaire d'État »… */
  qualite: string;
  membreId: string;
  prenom: string;
  nom: string;
  rangProtocolaire: number;
  /** AAAA-MM-JJ */
  dateDebut: string;
  dateFin: string | null;
}

export interface AttributionPourLiaison {
  rang: number;
  ministereRef: string | null;
  libelle: string;
  libelleCourt: string | null;
  nomMinistre: string | null;
  dateJo: string | null;
}

export interface QuestionPourLiaison {
  chambre: 'assemblee' | 'senat';
  statut: string;
  dateDepot: string;
  dateReponse: string | null;
  dateCloture: string | null;
  attributions: readonly AttributionPourLiaison[];
}

export interface Rattachement {
  posteId: string;
  liaison: Liaison;
}

/** « Ministère de l’Europe et des affaires étrangères » → « ministere de l europe et des affaires etrangeres ». */
export function normaliserLibelle(valeur: string | null | undefined): string {
  return (valeur ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const JOUR_MS = 86_400_000;
const ecartJours = (avant: string, apres: string): number =>
  Math.round((Date.parse(`${apres}T00:00:00Z`) - Date.parse(`${avant}T00:00:00Z`)) / JOUR_MS);

const actif = (p: PostePourQuestion, jour: string) => p.dateDebut <= jour && (p.dateFin === null || jour <= p.dateFin);
const termineDepuisPeu = (p: PostePourQuestion, jour: string) =>
  p.dateFin !== null && p.dateFin < jour && ecartJours(p.dateFin, jour) <= DELAI_APRES_DEPART_JOURS;

/** La date à laquelle chercher le poste d'une question. */
export function dateDeReference(q: QuestionPourLiaison, aujourdhui: string): string {
  if (q.statut === 'repondue') return q.dateReponse ?? q.dateCloture ?? q.dateDepot;
  if (q.statut === 'en_attente') return aujourdhui;
  return q.dateCloture ?? q.dateDepot;
}

/** Index des postes, construit une fois pour toute la base. */
export class IndexPostes {
  readonly parOrgane = new Map<string, PostePourQuestion[]>();
  readonly parLibelle = new Map<string, PostePourQuestion[]>();
  readonly parPersonne = new Map<string, PostePourQuestion[]>();

  constructor(readonly postes: readonly PostePourQuestion[]) {
    const ajouter = (m: Map<string, PostePourQuestion[]>, k: string, p: PostePourQuestion) => {
      const l = m.get(k);
      if (l) l.push(p);
      else m.set(k, [p]);
    };
    for (const p of postes) {
      ajouter(this.parOrgane, p.organeUid, p);
      ajouter(this.parLibelle, `${normaliserLibelle(p.intituleCourt)}|${normaliserLibelle(p.intitule)}`, p);
      ajouter(this.parPersonne, normaliserLibelle(p.nom), p);
    }
  }
}

/**
 * Parmi des postes candidats : l'unique actif à la date (`liaisonActif`), sinon
 * le plus récemment terminé dans le délai (`apres_depart`). Plusieurs actifs
 * distincts : pas de choix.
 */
function choisir(candidats: readonly PostePourQuestion[], jour: string, liaisonActif: Liaison): Rattachement | null {
  const actifs = candidats.filter((p) => actif(p, jour));
  if (actifs.length === 1) return { posteId: actifs[0]!.id, liaison: liaisonActif };
  if (actifs.length > 1) return null;
  const recents = candidats.filter((p) => termineDepuisPeu(p, jour)).sort((a, b) => b.dateFin!.localeCompare(a.dateFin!));
  if (recents.length === 0) return null;
  if (recents.length > 1 && recents[0]!.dateFin === recents[1]!.dateFin && recents[0]!.id !== recents[1]!.id) return null;
  return { posteId: recents[0]!.id, liaison: 'apres_depart' };
}

/** AN 16e et suivantes : attributions de la plus récente à la plus ancienne (date de JO, puis rang). */
function parOrgane(attributions: readonly AttributionPourLiaison[], jour: string, index: IndexPostes): Rattachement | null {
  const ordonnees = [...attributions]
    .filter((a) => a.ministereRef)
    .sort((a, b) => (b.dateJo ?? '').localeCompare(a.dateJo ?? '') || b.rang - a.rang);
  // D'abord un poste actif à la date, toutes attributions confondues : une
  // question transférée entre deux ministères du même gouvernement garde le
  // plus récent (3 361 cas en 17e).
  for (const a of ordonnees) {
    const actifs = (index.parOrgane.get(a.ministereRef!) ?? []).filter((p) => actif(p, jour));
    if (actifs.length === 1) return { posteId: actifs[0]!.id, liaison: 'organe' };
  }
  for (const a of ordonnees) {
    const r = choisir(index.parOrgane.get(a.ministereRef!) ?? [], jour, 'organe');
    if (r) return r;
  }
  return null;
}

/** AN 15e : la dernière attribution, par son abrégé et son développé. */
function parLibelle(attributions: readonly AttributionPourLiaison[], jour: string, index: IndexPostes): Rattachement | null {
  const derniere = attributions[attributions.length - 1];
  if (!derniere) return null;
  const cle = `${normaliserLibelle(derniere.libelleCourt)}|${normaliserLibelle(derniere.libelle)}`;
  return choisir(index.parLibelle.get(cle) ?? [], jour, 'libelle');
}

/**
 * Le nom du membre figure-t-il dans `nomministre` (« M. Jean-Noël BARROT ») ?
 * Prénom et nom, comme des mots entiers.
 */
export function nomCorrespond(nomMinistre: string, p: Pick<PostePourQuestion, 'prenom' | 'nom'>): boolean {
  const cible = ` ${normaliserLibelle(nomMinistre)} `;
  return cible.includes(` ${normaliserLibelle(p.prenom)} ${normaliserLibelle(p.nom)} `);
}

/** L'intitulé du Sénat désigne-t-il ce poste ? Libellé court égal, ou libellé long contenant l'intitulé. */
export function intituleCorrespond(a: Pick<AttributionPourLiaison, 'libelle' | 'libelleCourt'>, p: PostePourQuestion): boolean {
  const court = normaliserLibelle(a.libelleCourt);
  if (court && court === normaliserLibelle(p.intituleCourt)) return true;
  const intitule = normaliserLibelle(p.intitule);
  return intitule !== '' && ` ${normaliserLibelle(a.libelle)} `.includes(` ${intitule} `);
}

/**
 * Sénat : la dernière attribution qui nomme un ministre. Candidats : les postes
 * de cette personne actifs à la date ou terminés dans le délai. On préfère
 * celui dont l'intitulé correspond (un ministre passé à un autre portefeuille
 * qui répond, au JO, pour l'ancien), puis un poste actif.
 */
function parNom(attributions: readonly AttributionPourLiaison[], jour: string, index: IndexPostes): Rattachement | null {
  const a = [...attributions].reverse().find((x) => x.nomMinistre);
  if (!a) return null;
  const nomNormalise = ` ${normaliserLibelle(a.nomMinistre)} `;
  const candidats: PostePourQuestion[] = [];
  for (const [nom, postes] of index.parPersonne) {
    if (!nomNormalise.includes(` ${nom} `)) continue;
    for (const p of postes) if (nomCorrespond(a.nomMinistre!, p) && (actif(p, jour) || termineDepuisPeu(p, jour))) candidats.push(p);
  }
  if (candidats.length === 0) return null;

  const note = (p: PostePourQuestion) => (intituleCorrespond(a, p) ? 2 : 0) + (actif(p, jour) ? 1 : 0);
  const tries = [...candidats].sort((x, y) => note(y) - note(x) || (y.dateFin ?? '9999').localeCompare(x.dateFin ?? '9999'));
  const meilleur = tries[0]!;
  const second = tries[1];
  // Deux postes à égalité de note (même personne, deux portefeuilles, aucun
  // intitulé ne départage) : on ne choisit pas.
  if (second && note(second) === note(meilleur) && second.id !== meilleur.id && (second.dateFin ?? '') === (meilleur.dateFin ?? '')) return null;
  return { posteId: meilleur.id, liaison: actif(meilleur, jour) ? 'nom_intitule' : 'apres_depart' };
}

// -----------------------------------------------------------------------------
// Sénat avant 2017 : intitulé daté, puis thème et date (G6, D16.4)
// -----------------------------------------------------------------------------

/** Mots vides des libellés et des intitulés. */
const MOTS_VIDES = new Set([
  'et', 'de', 'des', 'du', 'la', 'le', 'les', 'l', 'd', 'a', 'aux', 'au', 'en', 'pour', 'charge', 'chargee', 'aupres',
]);

/** Un mot, au pluriel près (« postes » = « poste »). */
const racine = (m: string): string => (m.length > 3 && /[sx]$/.test(m) ? m.slice(0, -1) : m);

/** Les mots significatifs, « outre-mer » d'un seul tenant (sinon « Mer » désignerait l'outre-mer). */
export function motsDuLibelle(valeur: string | null | undefined): string[] {
  return normaliserLibelle(valeur)
    .replace(/\boutre mer\b/g, 'outremer')
    .split(' ')
    .filter((m) => m !== '' && !MOTS_VIDES.has(m))
    .map(racine);
}

/**
 * Les libellés « reprise » dont les mots ne sont pas ceux de l'intitulé du
 * poste : d'autres jeux de mots, dont un seul doit s'y trouver. Clé : les mots
 * du libellé (`motsDuLibelle`), joints par une espace.
 */
export const SYNONYMES_THEMES: Readonly<Record<string, readonly (readonly string[])[]>> = {
  poste: [['poste'], ['p', 't'], ['telecommunication']],
  'relation exterieure': [['relation', 'exterieure']],
  handicape: [['handicape'], ['handicapee']],
  'dom tom': [['outremer']],
  'departement territoire outremer dom tom': [['outremer']],
  'enseignement superieur': [['enseignement', 'superieur'], ['universite']],
  'droit femme': [['droit', 'femme'], ['condition', 'feminine']],
  'condition feminine': [['condition', 'feminine'], ['droit', 'femme']],
  'collectivite locale': [['collectivite'], ['decentralisation']],
  'collectivite territoriale': [['collectivite'], ['decentralisation']],
};

/** Rang d'une qualité, du plus haut (0) au plus bas (4). */
export function rangDeQualite(qualite: string): number {
  const q = normaliserLibelle(qualite);
  if (q.startsWith('premier ministre')) return 0;
  if (q.startsWith('ministre d etat')) return 1;
  if (q.startsWith('ministre delegue') || q.startsWith('ministre conseiller')) return 3;
  if (q.startsWith('secretaire d etat')) return 4;
  return 2;
}

/** « Budget (M.D.) » : un ministre délégué ; « Défense (S.E.) » : un secrétaire d'État. */
function rangImpose(libelle: string): number | null {
  if (/\(\s*m\.\s*d\.\s*\)/i.test(libelle)) return 3;
  if (/\(\s*s\.\s*e\.\s*\)/i.test(libelle)) return 4;
  return null;
}

/** Les jeux de mots d'un libellé, sans ses mentions entre parenthèses. */
export function clesDuTheme(libelle: string): readonly (readonly string[])[] {
  const mots = motsDuLibelle(libelle.replace(/\([^)]*\)/g, ' '));
  return SYNONYMES_THEMES[mots.join(' ')] ?? [mots];
}

const motsDuPoste = (p: PostePourQuestion): Set<string> => new Set(motsDuLibelle(`${p.intituleCourt ?? ''} ${p.intitule}`));
const motsDuPortefeuille = (p: PostePourQuestion): string[] => motsDuLibelle(p.intituleCourt ?? p.intitule);

/**
 * Le ministre déduit du thème de la réponse (`libelle` court du Sénat) et de la
 * composition du gouvernement à sa date :
 * 1. les postes en fonction à la date dont l'intitulé contient les mots du
 *    thème (« (S.E.) », « (M.D.) » : de ce rang seulement) ; « Premier
 *    ministre » seul : le Premier ministre ;
 * 2. le jour d'une passation, le sortant (la réponse publiée ce jour-là a été
 *    signée avant) ;
 * 3. plusieurs personnes : le plus haut rang, puis le thème dans le
 *    portefeuille propre du poste (pas seulement « auprès du ministre de… »),
 *    puis le portefeuille le plus étroit. Sinon, rien : jamais un choix au
 *    hasard entre deux postes que rien ne départage.
 *
 * Prototype : 99,5 % des 123 774 réponses d’avant 2002 rattachées (99,4 % en base le 13/12/2026), 0,2 %
 * d'égalités, 0,3 % sans poste ; sur 2007-2017, bon ministre 91 %.
 */
export function parTheme(libelle: string, jour: string, index: IndexPostes): Rattachement | null {
  const enFonction = index.postes.filter((p) => actif(p, jour));
  const theme = normaliserLibelle(libelle.replace(/\([^)]*\)/g, ' '));
  let candidats: PostePourQuestion[];
  if (theme === 'premier ministre' && !/\(/.test(libelle)) {
    candidats = enFonction.filter((p) => rangDeQualite(p.qualite) === 0);
  } else {
    const cles = clesDuTheme(libelle);
    if (cles.every((c) => c.length === 0)) return null;
    candidats = enFonction.filter((p) => {
      const mots = motsDuPoste(p);
      return cles.some((c) => c.length > 0 && c.every((m) => mots.has(m)));
    });
    const impose = rangImpose(libelle);
    if (impose !== null) {
      const duRang = candidats.filter((p) => rangDeQualite(p.qualite) === impose);
      if (duRang.length > 0) candidats = duRang;
    }
  }
  if (candidats.length === 0) return null;

  // Jour de passation : le sortant l'emporte sur l'entrant.
  const sortants = candidats.filter((p) => p.dateFin === jour);
  if (sortants.length > 0 && sortants.length < candidats.length) {
    const membresSortants = new Set(sortants.map((p) => p.membreId));
    candidats = candidats.filter((p) => !(p.dateDebut === jour && !membresSortants.has(p.membreId)));
  }

  const unSeul = (postes: readonly PostePourQuestion[]): Rattachement | null => {
    if (new Set(postes.map((p) => p.membreId)).size !== 1) return null;
    // Une personne, plusieurs postes (ministre d'État et ministre) : le plus
    // haut, puis le plus étroit, puis le plus ancien (ordre stable).
    const tri = [...postes].sort(
      (a, b) =>
        rangDeQualite(a.qualite) - rangDeQualite(b.qualite) ||
        motsDuPortefeuille(a).length - motsDuPortefeuille(b).length ||
        a.dateDebut.localeCompare(b.dateDebut) ||
        a.id.localeCompare(b.id),
    );
    return { posteId: tri[0]!.id, liaison: 'theme_date' };
  };

  const seul = unSeul(candidats);
  if (seul) return seul;
  const haut = Math.min(...candidats.map((p) => rangDeQualite(p.qualite)));
  let restants = candidats.filter((p) => rangDeQualite(p.qualite) === haut);
  const parRang = unSeul(restants);
  if (parRang) return parRang;

  // Le thème dans le portefeuille propre du poste ; aucun (deux secrétaires
  // d'État « auprès du Premier ministre ») : pas de choix.
  const cles = clesDuTheme(libelle);
  const propres = restants.filter((p) => {
    const mots = new Set(motsDuPortefeuille(p));
    return cles.some((c) => c.length > 0 && c.every((m) => mots.has(m)));
  });
  if (propres.length === 0) return null;
  restants = propres;
  const parPortefeuille = unSeul(restants);
  if (parPortefeuille) return parPortefeuille;

  const etroit = Math.min(...restants.map((p) => motsDuPortefeuille(p).length));
  return unSeul(restants.filter((p) => motsDuPortefeuille(p).length === etroit));
}

/** « Ministère de la santé et des solidarités » → les mots de « Santé et solidarités ». */
export function coeurDuMinistere(libelle: string | null | undefined): string {
  const n = normaliserLibelle(libelle).replace(
    /^(ministere|ministre|secretariat d etat|secretaire d etat)( delegue)?( (a|aux|au|aupres|charge|chargee))*( (de|du|des))?( (la|l|le|les|d))?\s*/,
    '',
  );
  return motsDuLibelle(n).join(' ');
}

/**
 * De 2002 à 2017, sans nom : le ministère daté de la réponse désigne-t-il un
 * seul ministre en fonction (intitulé égal à celui de son poste) ?
 */
export function parIntituleDate(a: Pick<AttributionPourLiaison, 'libelle'>, jour: string, index: IndexPostes): Rattachement | null {
  const coeur = coeurDuMinistere(a.libelle);
  if (!coeur) return null;
  const postes = index.postes.filter((p) => coeurDuMinistere(p.intituleCourt ?? p.intitule) === coeur);
  const actifs = postes.filter((p) => actif(p, jour));
  if (actifs.length > 0) {
    return new Set(actifs.map((p) => p.membreId)).size === 1 ? { posteId: actifs[0]!.id, liaison: 'libelle' } : null;
  }
  return choisir(postes, jour, 'libelle');
}

/**
 * Sénat avant le 21/06/2017, quand aucun nom ne désigne le ministre : la
 * réponse (dernière attribution), par son ministère daté puis par son thème.
 */
function senatSansNom(q: QuestionPourLiaison, jour: string, index: IndexPostes): Rattachement | null {
  const derniere = q.attributions[q.attributions.length - 1];
  if (!derniere) return null;
  if (q.dateDepot >= DEBUT_MINISTERES_DATES_SENAT) {
    const r = parIntituleDate(derniere, jour, index);
    if (r) return r;
  }
  return parTheme(derniere.libelleCourt ?? derniere.libelle, jour, index);
}

/**
 * Le poste d'une question, ou null. `posteSeance` : celui de la réponse en
 * séance d'une QG reliée à ses interventions.
 */
export function rattacherQuestion(
  q: QuestionPourLiaison,
  index: IndexPostes,
  aujourdhui: string,
  posteSeance: string | null = null,
): Rattachement | null {
  if (posteSeance) return { posteId: posteSeance, liaison: 'seance' };
  const jour = dateDeReference(q, aujourdhui);
  if (q.chambre === 'senat') {
    const r = parNom(q.attributions, jour, index);
    if (r || q.dateDepot >= DEBUT_NUIT_SENAT) return r;
    return senatSansNom(q, jour, index);
  }
  if (q.attributions.some((a) => a.ministereRef)) return parOrgane(q.attributions, jour, index);
  return parLibelle(q.attributions, jour, index);
}

/**
 * Le poste d'une attribution à sa propre date de JO (sans date, comme en
 * AN 15e, pas de poste). Sert à compter les questions REÇUES par un poste.
 * Sénat de 2002 à 2017 sans nom : l'intitulé daté ; jamais par déduction du
 * thème, qui ne vaut que pour la question.
 */
export function rattacherAttribution(
  chambre: 'assemblee' | 'senat',
  a: AttributionPourLiaison,
  index: IndexPostes,
  dateDepot: string | null = null,
): string | null {
  if (!a.dateJo) return null;
  if (chambre === 'senat') {
    const r = parNom([a], a.dateJo, index);
    if (r || !dateDepot || dateDepot >= DEBUT_NUIT_SENAT || dateDepot < DEBUT_MINISTERES_DATES_SENAT) return r?.posteId ?? null;
    return parIntituleDate(a, a.dateJo, index)?.posteId ?? null;
  }
  if (!a.ministereRef) return null;
  return choisir(index.parOrgane.get(a.ministereRef) ?? [], a.dateJo, 'organe')?.posteId ?? null;
}

// =============================================================================
// QG de l'Assemblée ↔ interventions de la séance
// =============================================================================
//
// Une QG est datée du JO des débats, en général le lendemain de la séance
// (parfois le jour même ou quelques jours après : `candidatsQG`). Dans la
// séance, son échange commence à la question de son auteur (type
// `question`, hors présidence) et court jusqu'à la question d'un autre député :
// les réponses du Gouvernement et les répliques de l'auteur en font partie.
// Mesure locale (22/11/2026, 17e) : 1 736 QG sur 1 942 trouvent un échange
// unique ; aucun choix n'est fait quand il y en a deux.
// =============================================================================

export interface InterventionSeance {
  id: string;
  seanceUid: string;
  /** AAAA-MM-JJ */
  jour: string;
  ordre: number;
  type: 'question' | 'reponse_gouvernement';
  parlementaireId: string | null;
  estPresidence: boolean;
  /** Poste de la réponse (`reponses_gouvernement`), pour une réponse. */
  posteId: string | null;
}

export interface Echange {
  seanceUid: string;
  jour: string;
  auteurId: string;
  interventions: Array<{ id: string; role: 'question' | 'reponse' }>;
  /** Poste de la première réponse rattachée à un poste. */
  posteId: string | null;
}

/** Les échanges des séances de questions, dans l'ordre. */
export function echangesDesSeances(interventions: readonly InterventionSeance[]): Echange[] {
  const parSeance = new Map<string, InterventionSeance[]>();
  for (const i of interventions) {
    if (i.estPresidence) continue;
    const l = parSeance.get(i.seanceUid);
    if (l) l.push(i);
    else parSeance.set(i.seanceUid, [i]);
  }
  const echanges: Echange[] = [];
  for (const liste of parSeance.values()) {
    liste.sort((a, b) => a.ordre - b.ordre);
    let courant: Echange | null = null;
    for (const i of liste) {
      if (i.type === 'question') {
        // Prise de parole d'un député sans fiche : on ne sait pas à qui elle
        // est, l'échange en cours s'arrête là.
        if (!i.parlementaireId) {
          courant = null;
          continue;
        }
        if (!courant || courant.auteurId !== i.parlementaireId) {
          courant = { seanceUid: i.seanceUid, jour: i.jour, auteurId: i.parlementaireId, interventions: [], posteId: null };
          echanges.push(courant);
        }
        courant.interventions.push({ id: i.id, role: 'question' });
      } else if (courant) {
        courant.interventions.push({ id: i.id, role: 'reponse' });
        courant.posteId ??= i.posteId;
      }
    }
  }
  return echanges;
}

/** Veille d'une date AAAA-MM-JJ. */
export function veille(jour: string): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export interface QGPourLiaison {
  id: string;
  parlementaireId: string | null;
  /** Date du JO des débats */
  dateDepot: string;
}

export interface LiaisonsQG {
  echanges: Map<string, Echange>;
  sansEchange: string[];
  ambigues: string[];
}

/**
 * Jours entre la séance et le JO qui la publie, au plus. D'ordinaire le JO
 * paraît le lendemain ; mesuré en prod le 29/11/2026, il paraît aussi le jour
 * même (séances du jeudi 16/07/2020 et du 03/11/2022), deux jours après (146 QG,
 * par exemple la séance du mardi 18/10/2022 publiée le 20) et jusqu'à huit.
 */
export const ECART_JO_MAX_JOURS = 8;

/** Jour AAAA-MM-JJ décalé de `n` jours. */
function decaler(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Les échanges de l'auteur d'une QG dans les séances de la veille de son JO ;
 * à défaut (`elargi`), dans celles des jours d'avant ou du jour même, du plus
 * proche au plus lointain. Hors de la veille, seul le texte peut désigner
 * l'échange : une QG publiée deux jours après sa séance ressemble trop à la
 * question du même député la semaine précédente.
 *
 * `voisins` : quand la veille a des échanges, ceux des autres jours de la
 * fenêtre. Un échange unique la veille n'est pas forcément la QG : c'est
 * parfois l'orale sans débat du matin, la QG étant publiée au JO du jour même
 * de sa séance (QANR5L15QG2004, Agnès Firmin Le Bodo, 28 et 29/05/2019).
 */
export function candidatsQG(
  q: QGPourLiaison,
  parAuteurJour: ReadonlyMap<string, readonly Echange[]>,
): { echanges: readonly Echange[]; elargi: boolean; voisins: readonly Echange[] } {
  if (!q.parlementaireId) return { echanges: [], elargi: false, voisins: [] };
  const auteur = q.parlementaireId;
  const veilleDuJo = parAuteurJour.get(`${auteur}|${veille(q.dateDepot)}`) ?? [];
  const autres: Echange[] = [];
  for (const n of [0, ...Array.from({ length: ECART_JO_MAX_JOURS - 1 }, (_, i) => -(i + 2))]) {
    autres.push(...(parAuteurJour.get(`${auteur}|${decaler(q.dateDepot, n)}`) ?? []));
  }
  if (veilleDuJo.length > 0) return { echanges: veilleDuJo, elargi: false, voisins: autres };
  return { echanges: autres, elargi: true, voisins: [] };
}

export function echangesParAuteurJour(echanges: readonly Echange[]): Map<string, Echange[]> {
  const r = new Map<string, Echange[]>();
  for (const e of echanges) {
    const k = `${e.auteurId}|${e.jour}`;
    const l = r.get(k);
    if (l) l.push(e);
    else r.set(k, [e]);
  }
  return r;
}

/**
 * La question de l'auteur figure-t-elle dans le texte publié de la QG (l'AN y
 * met tout l'échange) ? Comparaison sur les 80 premières lettres de sa
 * première prise de parole, sans casse, accents ni ponctuation.
 */
export function texteCorrespond(texteQG: string, premiereQuestion: string): boolean {
  const extrait = normaliserLibelle(premiereQuestion).slice(0, 80);
  return extrait.length >= 20 && normaliserLibelle(texteQG).includes(extrait);
}

/**
 * L'échange de chaque QG : celui de son auteur dans une séance de la veille.
 * Plusieurs candidats (une orale sans débat le matin, une QG l'après-midi ;
 * deux QG du même auteur publiées le même jour) : `departager` garde celui
 * dont le texte correspond, s'il est seul. Aucun la veille : les jours voisins
 * (`candidatsQG`), toujours départagés par le texte ; sans texte qui
 * corresponde, la QG reste sans échange. Un échange revendiqué par deux QG
 * n'est donné à aucune.
 *
 * Sans `departager`, une QG qui en aurait besoin est rangée parmi les
 * ambiguës : l'appelant lit alors les textes de leurs candidats et rappelle.
 */
export function relierQG(
  qgs: readonly QGPourLiaison[],
  echanges: readonly Echange[],
  departager?: (qgId: string, echange: Echange) => boolean,
): LiaisonsQG {
  const parAuteurJour = echangesParAuteurJour(echanges);
  const qgParAuteurDate = new Map<string, number>();
  for (const q of qgs) {
    if (q.parlementaireId) qgParAuteurDate.set(`${q.parlementaireId}|${q.dateDepot}`, (qgParAuteurDate.get(`${q.parlementaireId}|${q.dateDepot}`) ?? 0) + 1);
  }

  const r: LiaisonsQG = { echanges: new Map(), sansEchange: [], ambigues: [] };
  for (const q of qgs) {
    const { echanges: candidats, elargi, voisins } = candidatsQG(q, parAuteurJour);
    if (candidats.length === 0) {
      r.sansEchange.push(q.id);
      continue;
    }
    const plusieurs = elargi || candidats.length > 1 || (qgParAuteurDate.get(`${q.parlementaireId}|${q.dateDepot}`) ?? 0) > 1;
    // Échange unique la veille, l'auteur ayant aussi parlé un jour voisin : le
    // texte vérifie que c'est bien la QG.
    const aVerifier = !plusieurs && voisins.length > 0;
    if ((plusieurs || aVerifier) && !departager) {
      r.ambigues.push(q.id);
      continue;
    }
    if (aVerifier) {
      // Un échange voisin ne le remplace que si son texte concorde, et lui
      // seul : `texteCorrespond` manque des échanges justes (apostrophes,
      // coupures « … … » du compte rendu), la veille reste le choix par défaut.
      const unique = candidats[0]!;
      const parTexte = departager!(q.id, unique) ? [] : voisins.filter((e) => departager!(q.id, e));
      r.echanges.set(q.id, parTexte.length === 1 ? parTexte[0]! : unique);
      continue;
    }
    const retenus = plusieurs ? candidats.filter((e) => departager!(q.id, e)) : candidats;
    if (retenus.length === 1) r.echanges.set(q.id, retenus[0]!);
    else if (retenus.length === 0 && elargi) r.sansEchange.push(q.id);
    else r.ambigues.push(q.id);
  }

  // Un même échange ne répond qu'à une QG.
  const parEchange = new Map<Echange, string[]>();
  for (const [id, e] of r.echanges) parEchange.set(e, [...(parEchange.get(e) ?? []), id]);
  for (const ids of parEchange.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) {
      r.echanges.delete(id);
      r.ambigues.push(id);
    }
  }
  return r;
}

// =============================================================================
// QG du Sénat ↔ interventions de la séance
// =============================================================================
//
// Le compte rendu du Sénat ne type pas ses séances de questions (une réponse du
// Gouvernement y est souvent une simple `intervention`, une interruption aussi)
// et la base des questions ne donne ni la séance ni l'adresse du compte rendu
// (`tam_reponses.urlrep` vide). Mais elle publie le texte de la question et de
// la réponse, et le JO paraît toujours le lendemain de la séance : l'échange se
// retrouve par le texte. Sa première prise est celle de l'auteur, la veille du
// JO, dont le début figure dans le texte publié ; il court jusqu'au début de
// l'échange suivant, et n'en garde que les prises de l'auteur (question et
// réplique) et du Gouvernement (réponse) que le texte publié contient aussi.
// Mesuré en prod le 29/11/2026 : 4 368 QG reliées sur 4 404, toutes la veille
// du JO ; 18 des autres n'ont pas encore de texte publié, les 18 dernières
// aucune prise de leur auteur ce jour-là.
// =============================================================================

export interface PriseSenat {
  id: string;
  /** AAAA-MM-JJ */
  jour: string;
  /** Rang de la prise dans la journée (unique, `uidInterventionSenat`). */
  ordre: number;
  parlementaireId: string | null;
  /** Qualité imprimée : ministre, secrétaire d'État… (`estMembreDuGouvernement`). */
  gouvernement: boolean;
  /** Poste de la réponse (`reponses_gouvernement`), pour une prise du Gouvernement. */
  posteId: string | null;
  contenu: string;
}

export interface QGSenatPourLiaison extends QGPourLiaison {
  /** Texte publié de la question et de la réponse (l'échange entier). */
  texte: string;
}

/** Lettres et chiffres seuls, sans casse ni accents : « M. le ministre. » → « mleministre ». */
export function compacter(valeur: string | null | undefined): string {
  return normaliserLibelle(valeur).replace(/ /g, '');
}

/** Longueur du début d'une prise cherché dans le texte publié. */
const DEBUT_PRISE = 60;
/** Une prise plus courte ne prouve rien (« Très bien ! »). */
const DEBUT_MINIMAL = 25;
/** La première prise d'un échange doit être assez longue pour ne pas se retrouver par hasard. */
const DEBUT_MINIMAL_QUESTION = 40;
/** Prises d'un échange, au plus, après sa première (réponse, répliques, interruptions). */
const LONGUEUR_MAX_ECHANGE = 40;

/** Le début de la prise figure-t-il dans le texte publié (déjà compacté) ? */
function priseDansLeTexte(prise: PriseSenat, texte: string, minimum: number): boolean {
  const debut = compacter(prise.contenu).slice(0, DEBUT_PRISE);
  return debut.length >= minimum && texte.includes(debut);
}

/**
 * L'échange de chaque QG du Sénat. `prisesParJour` : les prises de chaque
 * journée, triées par `ordre`. Deux QG qui revendiquent la même première prise
 * n'en reçoivent aucune.
 */
export function relierQGSenat(
  qgs: readonly QGSenatPourLiaison[],
  prisesParJour: ReadonlyMap<string, readonly PriseSenat[]>,
): LiaisonsQG {
  const r: LiaisonsQG = { echanges: new Map(), sansEchange: [], ambigues: [] };
  const textes = new Map(qgs.map((q) => [q.id, compacter(q.texte)]));
  const auteurs = new Map(qgs.map((q) => [q.id, q.parlementaireId]));

  // 1. La première prise : celle de l'auteur, la veille du JO, retrouvée dans le texte.
  const debuts = new Map<string, { jour: string; index: number }>();
  for (const q of qgs) {
    const texte = textes.get(q.id)!;
    const jour = veille(q.dateDepot);
    const prises = prisesParJour.get(jour) ?? [];
    const index = q.parlementaireId
      ? prises.findIndex((p) => p.parlementaireId === q.parlementaireId && priseDansLeTexte(p, texte, DEBUT_MINIMAL_QUESTION))
      : -1;
    if (index < 0) r.sansEchange.push(q.id);
    else debuts.set(q.id, { jour, index });
  }
  const parDebut = new Map<string, string[]>();
  for (const [id, d] of debuts) parDebut.set(`${d.jour}|${d.index}`, [...(parDebut.get(`${d.jour}|${d.index}`) ?? []), id]);
  for (const ids of parDebut.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) {
      debuts.delete(id);
      r.ambigues.push(id);
    }
  }

  // 2. L'échange court jusqu'au début du suivant (ou au plus LONGUEUR_MAX_ECHANGE prises).
  const debutsParJour = new Map<string, number[]>();
  for (const d of debuts.values()) debutsParJour.set(d.jour, [...(debutsParJour.get(d.jour) ?? []), d.index]);
  for (const [id, { jour, index }] of debuts) {
    const prises = prisesParJour.get(jour)!;
    const texte = textes.get(id)!;
    const auteur = auteurs.get(id)!;
    const suivant = Math.min(...(debutsParJour.get(jour) ?? []).filter((i) => i > index), index + 1 + LONGUEUR_MAX_ECHANGE, prises.length);
    const echange: Echange = { seanceUid: jour, jour, auteurId: auteur, interventions: [{ id: prises[index]!.id, role: 'question' }], posteId: null };
    for (let i = index + 1; i < suivant; i++) {
      const p = prises[i]!;
      const role = p.parlementaireId === auteur ? 'question' : p.gouvernement ? 'reponse' : null;
      if (!role || !priseDansLeTexte(p, texte, DEBUT_MINIMAL)) continue;
      echange.interventions.push({ id: p.id, role });
      if (role === 'reponse') echange.posteId ??= p.posteId;
    }
    r.echanges.set(id, echange);
  }
  return r;
}
