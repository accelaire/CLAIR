// =============================================================================
// Application des lois (G3, #126) : types des réponses de l'API et règles
// d'affichage.
//
// - Une loi sans mesure n'a pas de taux : « d'application directe » ou « sans
//   échéancier publié », jamais « 100 % » ni « 0 % ».
// - Pas de taux sous 5 mesures attendues (D4) : les nombres (« 2 sur 3 »).
// - Une mesure en attente d'une loi de moins de six mois est « dans le délai »,
//   au-delà « en retard depuis N mois » (D5).
// =============================================================================

export const METHODOLOGIE_APPLICATION = '/methodologie#application-des-lois';

export interface SourceApplication {
  nom: string;
  url: string;
  licence: string;
  /** Date du fichier lu par la dernière synchronisation, null avant la première */
  miseAJour: string | null;
}

export interface StatsApplication {
  lois: number;
  loisAvecMesures: number;
  loisApplicationDirecte: number;
  loisSansEcheancier: number;
  mesuresAttendues: number;
  mesuresAppliquees: number;
  mesuresEnAttente: number;
  enAttenteHorsDelai: number;
  taux: number | null;
  sixMois: { mesures: number; appliquees: number; part: number | null };
  delaiMedianJours: number | null;
  auDepart: { appliquees: number; taux: number | null } | null;
}

export type StatutLoi = 'mesures' | 'application_directe' | 'sans_echeancier';
export type StatutMesure = 'appliquee' | 'sans_objet' | 'dans_le_delai' | 'en_retard' | 'inconnu';

export interface LoiApplication {
  jorftext: string;
  numero: string | null;
  titre: string;
  dateLoi: string;
  urlLegifrance: string;
  statut: StatutLoi;
  nature: { ratificationAccord: boolean; habilitation: boolean; ratificationOrdonnances: boolean };
  dateLimite: string;
  delaiEcoule: boolean;
  dossiers: { assemblee: string | null; senat: string | null };
  gouvernement: string | null;
  mesuresAttendues: number;
  mesuresAppliquees: number;
  mesuresEnAttente: number;
  enAttenteHorsDelai: number;
  sixMois: StatsApplication['sixMois'] | null;
  delaiMedianJours: number | null;
}

/** Le bloc `application` du détail d'un dossier */
export type ApplicationDuDossier = LoiApplication & { dateCalcul: string; source: SourceApplication };

export interface MesureApplication {
  ordre: number;
  articles: string | null;
  baseLegale: string | null;
  objet: string | null;
  observation: string | null;
  etat: string;
  statut: StatutMesure;
  datePrevue: string | null;
  datePrevueSource: string | null;
  delaiJours: number | null;
  dateParution: string | null;
  texte: { cid: string; titre: string | null; nature: string | null; numero: string | null; date: string | null; url: string } | null;
}

export interface MesuresDuDossier {
  loi: LoiApplication;
  mesures: MesureApplication[];
  dateCalcul: string;
  source: SourceApplication;
}

export interface GouvernementRepere {
  uid: string;
  slug: string;
  nom: string;
  dateDebut: string;
  dateFin: string | null;
  enCours: boolean;
}

export interface ApplicationDuGouvernement {
  data: { gouvernement: GouvernementRepere; application: StatsApplication; lois: LoiApplication[] };
  dateCalcul: string;
  source: SourceApplication;
}

export interface ApplicationDuMembre {
  data: {
    chefDeFile: StatsApplication | null;
    cosignataire: StatsApplication | null;
    lois: Array<LoiApplication & { role: 'chef_de_file' | 'cosignataire' }>;
  };
  dateCalcul: string;
  source: SourceApplication;
}

const fr = (n: number) => n.toLocaleString('fr-FR');

/** Un pourcentage à une décimale, à la française (« 87,5 % »). */
export function pourcentage(v: number): string {
  return `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
}

/**
 * Une part : le pourcentage quand il existe, sinon les nombres (D4). `sur` = 0 :
 * rien à compter.
 */
export function part(n: number, sur: number, taux: number | null): string {
  if (sur === 0) return '—';
  return taux === null ? `${fr(n)} sur ${fr(sur)}` : pourcentage(taux);
}

/** Libellé d'une loi sans mesure ; null pour une loi qui en attend. */
export function libelleSansMesure(statut: StatutLoi): string | null {
  if (statut === 'application_directe') return 'D’application directe : aucune mesure réglementaire attendue';
  if (statut === 'sans_echeancier') return 'Pas d’échéancier publié par Légifrance : mesures inconnues';
  return null;
}

/** Mois entiers écoulés de `debut` à `fin` (AAAA-MM-JJ). */
export function moisEntre(debut: string, fin: string): number {
  const [a1, m1, j1] = debut.split('-').map(Number) as [number, number, number];
  const [a2, m2, j2] = fin.split('-').map(Number) as [number, number, number];
  return Math.max(0, (a2 - a1) * 12 + (m2 - m1) - (j2 < j1 ? 1 : 0));
}

/** Un délai en jours, lisible : « 152 jours », « 1 jour ». */
export function enJours(j: number | null): string | null {
  if (j === null) return null;
  return `${fr(j)} jour${j > 1 ? 's' : ''}`;
}

/**
 * Ce qu'on dit d'une mesure (D5). Une mesure en retard l'est depuis la date
 * limite de la loi (six mois après elle).
 */
export function libelleStatutMesure(m: Pick<MesureApplication, 'statut'>, dateLimite: string, aujourdhui: string): string {
  switch (m.statut) {
    case 'appliquee':
      return 'Appliquée';
    case 'sans_objet':
      return 'Sans objet';
    case 'dans_le_delai':
      return 'En attente, dans le délai de six mois';
    case 'en_retard': {
      const mois = moisEntre(dateLimite, aujourdhui);
      return mois >= 1 ? `En attente, en retard de ${mois} mois` : 'En attente, délai de six mois dépassé';
    }
    default:
      return 'État inconnu';
  }
}

/** Rang de tri des mesures pour le lecteur : en retard, dans le délai, appliquées, sans objet. */
export const ORDRE_STATUT: Record<StatutMesure, number> = {
  en_retard: 0,
  dans_le_delai: 1,
  inconnu: 2,
  appliquee: 3,
  sans_objet: 4,
};
