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
//   27/02).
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

export type Liaison = 'organe' | 'libelle' | 'nom_intitule' | 'apres_depart' | 'seance';

export interface PostePourQuestion {
  id: string;
  organeUid: string;
  intitule: string;
  intituleCourt: string | null;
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
  if (q.chambre === 'senat') return parNom(q.attributions, jour, index);
  if (q.attributions.some((a) => a.ministereRef)) return parOrgane(q.attributions, jour, index);
  return parLibelle(q.attributions, jour, index);
}

/**
 * Le poste d'une attribution à sa propre date de JO (sans date, comme en
 * AN 15e, pas de poste). Sert à compter les questions REÇUES par un poste.
 */
export function rattacherAttribution(
  chambre: 'assemblee' | 'senat',
  a: AttributionPourLiaison,
  index: IndexPostes,
): string | null {
  if (!a.dateJo) return null;
  if (chambre === 'senat') return parNom([a], a.dateJo, index)?.posteId ?? null;
  if (!a.ministereRef) return null;
  return choisir(index.parOrgane.get(a.ministereRef) ?? [], a.dateJo, 'organe')?.posteId ?? null;
}

// =============================================================================
// QG de l'Assemblée ↔ interventions de la séance
// =============================================================================
//
// Une QG est datée du JO des débats, le lendemain de la séance. Dans la séance
// de la veille, son échange commence à la question de son auteur (type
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

/** Les échanges de l'auteur d'une QG dans les séances de la veille de son JO. */
export function candidatsQG(q: QGPourLiaison, parAuteurJour: ReadonlyMap<string, readonly Echange[]>): readonly Echange[] {
  if (!q.parlementaireId) return [];
  return parAuteurJour.get(`${q.parlementaireId}|${veille(q.dateDepot)}`) ?? [];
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
 * dont le texte correspond, s'il est seul. Un échange revendiqué par deux QG
 * n'est donné à aucune.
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
    const candidats = candidatsQG(q, parAuteurJour);
    if (candidats.length === 0) {
      r.sansEchange.push(q.id);
      continue;
    }
    const plusieurs = candidats.length > 1 || (qgParAuteurDate.get(`${q.parlementaireId}|${q.dateDepot}`) ?? 0) > 1;
    const retenus = plusieurs ? (departager ? candidats.filter((e) => departager(q.id, e)) : []) : candidats;
    if (retenus.length === 1) r.echanges.set(q.id, retenus[0]!);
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
