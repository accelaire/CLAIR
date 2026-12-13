/**
 * Les filtres de l'agenda, appliqués dans le navigateur au mois déjà chargé.
 *
 * POURQUOI CÔTÉ CLIENT. Le mois le plus chargé compte environ 600 réunions :
 * filtrer sur place est instantané, et l'agenda ne demande qu'une URL par mois
 * à l'API, mise en cache une fois pour tous les lecteurs, quels que soient
 * leurs filtres. Avant, chaque combinaison de filtres coûtait un aller-retour
 * et un objet de cache de plus.
 */
import { estSeance } from './agenda';
import { deriveChambre } from './chambre';

/** Les valeurs du filtre « Type », à choix multiple. */
export type CategorieAgenda = 'seances' | 'commissions' | 'missions' | 'gouvernement' | 'reperes' | 'autres';

export const CATEGORIES: ReadonlyArray<{ value: CategorieAgenda; label: string }> = [
  { value: 'seances', label: 'Séances publiques' },
  { value: 'commissions', label: 'Commissions' },
  { value: 'missions', label: 'Missions et délégations' },
  { value: 'gouvernement', label: 'Gouvernement' },
  { value: 'reperes', label: 'Repères institutionnels' },
  { value: 'autres', label: 'Autres réunions' },
];

const CATEGORIE_PAR_TYPE_ORGANE: Record<string, CategorieAgenda> = {
  hemicycle: 'seances',
  permanente: 'commissions',
  speciale: 'commissions',
  enquete: 'commissions',
  mixte_paritaire: 'commissions',
  mission_info: 'missions',
  delegation: 'missions',
  office: 'missions',
  groupe_amitie: 'autres',
  groupe_etudes: 'autres',
  assemblee_internationale: 'autres',
  autre: 'autres',
};

export interface ReunionFiltrable {
  uid?: string | null;
  type: string;
  dateDebut: string;
  odjResume?: string | null;
  lieu?: string | null;
  captationVideo?: boolean | null;
  urlVideo?: string | null;
  compteRenduRef?: string | null;
  commission?: { slug?: string | null; nom?: string | null; type?: string | null; chambre?: string | null } | null;
  membresGouvernement?: ReadonlyArray<{ prenom: string; nom: string }>;
}

/**
 * La catégorie d'une réunion. Une réunion de l'Assemblée dont l'organe n'est
 * pas rattaché est presque toujours une audition de rapporteurs (budget,
 * mission flash) : elle va avec les missions.
 */
export function categorieDeReunion(r: Pick<ReunionFiltrable, 'type' | 'commission'>): CategorieAgenda {
  if (estSeance(r)) return 'seances';
  if (r.type === 'initiative_parlementaire') return 'autres';
  const type = r.commission?.type;
  if (type) return CATEGORIE_PAR_TYPE_ORGANE[type] ?? 'autres';
  return 'missions';
}

/** Minuscules, sans accents ni ponctuation : « Nuñez » se trouve en tapant « nunez ». */
export function normaliserRecherche(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Tous les mots cherchés doivent figurer, dans n'importe quel ordre. */
function trouve(textes: ReadonlyArray<string | null | undefined>, recherche: string): boolean {
  const mots = normaliserRecherche(recherche).split(' ').filter(Boolean);
  if (mots.length === 0) return true;
  const corpus = ` ${normaliserRecherche(textes.filter(Boolean).join(' '))} `;
  return mots.every((m) => corpus.includes(m));
}

export interface FiltresAgenda {
  q: string;
  chambre: '' | 'assemblee' | 'senat';
  types: CategorieAgenda[];
  /** Slugs d'organes (`commission.slug`). */
  organes: string[];
  video: boolean;
}

export const AUCUN_FILTRE: FiltresAgenda = { q: '', chambre: '', types: [], organes: [], video: false };

/** Les anciennes valeurs de `?type=`, gardées pour les liens déjà partagés. */
const TYPE_HERITE: Record<string, CategorieAgenda[]> = {
  seance: ['seances'],
  commission: ['commissions', 'missions', 'autres'],
  evenement: ['reperes'],
};

const VALEURS_CATEGORIES = new Set<string>(CATEGORIES.map((c) => c.value));

/** Les filtres d'une URL, valeurs inconnues ignorées. */
export function lireFiltres(params: { get(cle: string): string | null }): FiltresAgenda {
  const liste = (cle: string) => (params.get(cle) ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  const chambre = params.get('chambre');
  const types = liste('types').filter((t): t is CategorieAgenda => VALEURS_CATEGORIES.has(t));
  const herite = TYPE_HERITE[params.get('type') ?? ''] ?? [];
  return {
    q: params.get('q') ?? '',
    chambre: chambre === 'assemblee' || chambre === 'senat' ? chambre : '',
    types: types.length > 0 ? types : herite,
    organes: liste('organes'),
    video: params.get('video') === '1',
  };
}

export function nombreDeFiltres(f: FiltresAgenda): number {
  return (f.q.trim() ? 1 : 0) + (f.chambre ? 1 : 0) + (f.types.length > 0 ? 1 : 0) + (f.organes.length > 0 ? 1 : 0) + (f.video ? 1 : 0);
}

export function reunionPasse(r: ReunionFiltrable, f: FiltresAgenda): boolean {
  if (f.chambre && deriveChambre(r) !== f.chambre) return false;
  if (f.types.length > 0) {
    const gouvernement = f.types.includes('gouvernement') && (r.membresGouvernement?.length ?? 0) > 0;
    if (!gouvernement && !f.types.includes(categorieDeReunion(r))) return false;
  }
  if (f.organes.length > 0 && !(r.commission?.slug && f.organes.includes(r.commission.slug))) return false;
  if (f.video && !(r.captationVideo || r.urlVideo)) return false;
  if (f.q.trim()) {
    const titre = estSeance(r) ? 'Séance publique' : null;
    const membres = (r.membresGouvernement ?? []).map((m) => `${m.prenom} ${m.nom}`);
    if (!trouve([titre, r.commission?.nom, r.odjResume, r.lieu, ...membres], f.q)) return false;
  }
  return true;
}

/**
 * Un repère institutionnel ou un acte du Gouvernement n'est pas une réunion :
 * ni organe ni vidéo. Filtrer par organe ou sur la vidéo, c'est chercher des
 * réunions ; on ne les garde alors que si leur type est demandé.
 */
function horsReunionPasse(
  categorie: 'reperes' | 'gouvernement',
  chambre: string | null,
  textes: ReadonlyArray<string | null | undefined>,
  f: FiltresAgenda,
): boolean {
  if (f.types.length > 0 ? !f.types.includes(categorie) : f.organes.length > 0 || f.video) return false;
  if (f.chambre && chambre && chambre !== f.chambre) return false;
  return !f.q.trim() || trouve(textes, f.q);
}

export function evenementPasse(
  e: { titre: string; description?: string | null; chambre: string | null },
  f: FiltresAgenda,
): boolean {
  return horsReunionPasse('reperes', e.chambre, [e.titre, e.description], f);
}

export function actePasse(a: { chambre: string | null; textes: ReadonlyArray<string | null | undefined> }, f: FiltresAgenda): boolean {
  return horsReunionPasse('gouvernement', a.chambre, a.textes, f);
}

/**
 * Les organes du mois, pour le filtre : ceux de la chambre choisie, les plus
 * actifs d'abord, avec leur nombre de réunions. La chambre suit le nom quand
 * on montre les deux, deux commissions des finances se ressemblant fort.
 */
export function optionsOrganes(
  reunions: readonly ReunionFiltrable[],
  chambre: FiltresAgenda['chambre'],
): Array<{ value: string; label: string; count: number }> {
  const parSlug = new Map<string, { label: string; count: number }>();
  for (const r of reunions) {
    const c = r.commission;
    if (!c?.slug || !c.nom || estSeance(r)) continue;
    const ch = deriveChambre(r);
    if (chambre && ch !== chambre) continue;
    const label = chambre ? c.nom : `${c.nom} (${ch === 'senat' ? 'Sénat' : 'AN'})`;
    const o = parSlug.get(c.slug) ?? { label, count: 0 };
    o.count++;
    parSlug.set(c.slug, o);
  }
  return [...parSlug.entries()]
    .map(([value, o]) => ({ value, ...o }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));
}
