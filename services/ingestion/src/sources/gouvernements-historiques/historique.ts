// =============================================================================
// Historique des gouvernements (1959-2007) : lecture et validation du fichier
// =============================================================================
//
// Les quatre fichiers JSON de ce dossier, construits une fois par
// `construire.ts` (relevé data.gouv.fr recoupé et corrigé), sont importés : le
// build les intègre au bundle, l'image Docker n'a rien à copier.
//
// `validerHistorique` est le garde-fou de SPEC-HISTORIQUE-GOUVERNEMENTS.md, D2 :
// la commande `sync-gouvernements-historique` n'écrit rien tant qu'il reste un
// défaut. Un fichier vide, tronqué ou incohérent est refusé avant toute
// écriture ; les tests chargent les vrais fichiers, la CI refuse donc aussi.
// =============================================================================

import gouvernementsJson from './gouvernements.json';
import personnesJson from './personnes.json';
import postesJson from './postes.json';
import presidencesJson from './presidences.json';
import { FIN_HISTORIQUE, PREFIXE_HISTORIQUE } from './frontiere';

/** Premier gouvernement de la Ve République (Debré) */
export const DEBUT_HISTORIQUE = '1959-01-08';
export { FIN_HISTORIQUE, PREFIXE_HISTORIQUE } from './frontiere';

/** Minimums (D2) : un fichier qui en a moins est tronqué. */
export const MINIMUMS_HISTORIQUE = { gouvernements: 31, postes: 1300, personnes: 450, presidences: 5 } as const;

export interface GouvernementHistorique {
  uid: string;
  libelleSource: string;
  dateDebut: string;
  dateFin: string;
  source: string;
}

export interface PersonneHistorique {
  /** PA… pour une personne déjà membre par l'AMO30, sinon HIST-M-… */
  id: string;
  /** Personne de l'AMO30 : sa ligne appartient à la synchro de nuit, jamais écrite ici */
  amo30: boolean;
  civilite: string | null;
  prenom: string;
  nom: string;
  dateNaissance: string | null;
  wikidata: string | null;
  /**
   * Comment la personne de Wikidata a été retenue (construction.ts,
   * `rapprocherPersonne`) : `debut_poste`, `fonction_ministerielle` ou `revue`
   * (à la main) sont sûrs ; `seul_politique`, plus faible, ne sert qu'à l'état
   * civil, jamais à la photo.
   */
  preuveWikidata: 'debut_poste' | 'fonction_ministerielle' | 'seul_politique' | 'revue' | null;
  source: string;
}

/** Preuves assez sûres pour que la recherche de photo reprenne la personne retenue. */
export const PREUVES_SURES: ReadonlySet<string> = new Set(['debut_poste', 'fonction_ministerielle', 'revue']);

export interface PosteHistorique {
  uid: string;
  gouvernement: string;
  personne: string;
  organe: string;
  qualite: string;
  qualiteAccordee: string;
  rangProtocolaire: number;
  intitule: string;
  intituleCourt: string | null;
  intituleComplement: string | null;
  dateDebut: string;
  dateFin: string;
  source: string;
}

export interface PresidenceHistorique {
  uid: string;
  /** Identifiant de la personne si elle a été membre d'un gouvernement */
  personne: string | null;
  civilite: string | null;
  prenom: string;
  nom: string;
  dateNaissance: string | null;
  wikidata: string | null;
  preuveWikidata: PersonneHistorique['preuveWikidata'];
  dateDebut: string;
  dateFin: string;
  interim: boolean;
  source: string;
}

export interface DonneesHistoriques {
  gouvernements: GouvernementHistorique[];
  personnes: PersonneHistorique[];
  postes: PosteHistorique[];
  presidences: PresidenceHistorique[];
}

export function historiqueEmbarque(): DonneesHistoriques {
  return {
    gouvernements: gouvernementsJson as GouvernementHistorique[],
    personnes: personnesJson as PersonneHistorique[],
    postes: postesJson as PosteHistorique[],
    presidences: presidencesJson as PresidenceHistorique[],
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function doublons(valeurs: readonly string[]): string[] {
  const vus = new Set<string>();
  return [...new Set(valeurs.filter((v) => vus.has(v) || !vus.add(v)))];
}

/**
 * Les défauts du fichier ; vide = chargeable. `domaine` donne le domaine d'un
 * portefeuille (table de `domaines-ministeriels.ts`) : un poste sans domaine
 * est un défaut ici, pas seulement un avertissement comme la nuit.
 */
export function validerHistorique(
  d: DonneesHistoriques,
  domaine: (intituleCourt: string | null, intitule: string) => string | null,
): string[] {
  const erreurs: string[] = [];
  const min = MINIMUMS_HISTORIQUE;
  if (d.gouvernements.length < min.gouvernements) erreurs.push(`${d.gouvernements.length} gouvernements (au moins ${min.gouvernements})`);
  if (d.postes.length < min.postes) erreurs.push(`${d.postes.length} postes (au moins ${min.postes})`);
  if (d.personnes.length < min.personnes) erreurs.push(`${d.personnes.length} personnes (au moins ${min.personnes})`);
  if (d.presidences.length < min.presidences) erreurs.push(`${d.presidences.length} présidences (au moins ${min.presidences})`);

  // Identifiants : uniques, préfixés (sauf les PA des personnes de l'AMO30).
  for (const [quoi, ids] of [
    ['gouvernement', d.gouvernements.map((g) => g.uid)],
    ['personne', d.personnes.map((p) => p.id)],
    ['poste', d.postes.map((p) => p.uid)],
    ['présidence', d.presidences.map((p) => p.uid)],
  ] as const) {
    for (const id of doublons(ids)) erreurs.push(`${quoi} ${id} en double`);
  }
  for (const g of d.gouvernements) if (!g.uid.startsWith(`${PREFIXE_HISTORIQUE}G-`)) erreurs.push(`gouvernement ${g.uid} : préfixe ${PREFIXE_HISTORIQUE}G- absent`);
  for (const p of d.postes) {
    if (!p.uid.startsWith(`${PREFIXE_HISTORIQUE}P-`)) erreurs.push(`poste ${p.uid} : préfixe ${PREFIXE_HISTORIQUE}P- absent`);
    if (!p.organe.startsWith(`${PREFIXE_HISTORIQUE}O-`)) erreurs.push(`poste ${p.uid} : portefeuille ${p.organe} sans préfixe`);
  }
  for (const p of d.presidences) if (!p.uid.startsWith(`${PREFIXE_HISTORIQUE}R-`)) erreurs.push(`présidence ${p.uid} : préfixe ${PREFIXE_HISTORIQUE}R- absent`);
  for (const p of d.personnes) {
    const attendu = p.amo30 ? /^PA\d+$/.test(p.id) : p.id.startsWith(`${PREFIXE_HISTORIQUE}M-`);
    if (!attendu) erreurs.push(`personne ${p.id} : identifiant ${p.amo30 ? 'PA' : `${PREFIXE_HISTORIQUE}M-`} attendu`);
    if (!p.prenom || !p.nom) erreurs.push(`personne ${p.id} sans prénom ou sans nom`);
    // D12 : la composition compte les femmes, une civilité inconnue fausserait le compte.
    if (p.civilite !== 'M.' && p.civilite !== 'Mme') erreurs.push(`personne ${p.id} (${p.prenom} ${p.nom}) : civilité ${p.civilite ?? 'inconnue'}`);
    if (p.dateNaissance !== null && !DATE.test(p.dateNaissance)) erreurs.push(`personne ${p.id} : date de naissance ${p.dateNaissance}`);
  }

  // Gouvernements : continus du 08/01/1959 au 16/05/2007, passation le même jour (D3).
  const gouvernements = [...d.gouvernements].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  for (const g of gouvernements) {
    if (!DATE.test(g.dateDebut) || !DATE.test(g.dateFin) || g.dateFin < g.dateDebut) erreurs.push(`gouvernement ${g.uid} : dates ${g.dateDebut} → ${g.dateFin}`);
    if (!g.libelleSource) erreurs.push(`gouvernement ${g.uid} sans libellé`);
  }
  if (gouvernements[0] && gouvernements[0].dateDebut !== DEBUT_HISTORIQUE) erreurs.push(`premier gouvernement le ${gouvernements[0].dateDebut}, attendu le ${DEBUT_HISTORIQUE}`);
  const dernier = gouvernements[gouvernements.length - 1];
  // Frontière avec l'AMO30 (D2) : ni trou ni chevauchement le 17/05/2007.
  if (dernier && dernier.dateFin !== FIN_HISTORIQUE) erreurs.push(`dernier gouvernement fini le ${dernier.dateFin}, attendu le ${FIN_HISTORIQUE}`);
  for (let i = 1; i < gouvernements.length; i++) {
    const [a, b] = [gouvernements[i - 1]!, gouvernements[i]!];
    if (b.dateDebut !== a.dateFin) erreurs.push(`${a.uid} finit le ${a.dateFin}, ${b.uid} commence le ${b.dateDebut} : ni trou ni chevauchement attendus`);
  }

  // Postes : références, dates, un Premier ministre par gouvernement à ses dates, domaine.
  const parUid = new Map(d.gouvernements.map((g) => [g.uid, g]));
  const personnes = new Set(d.personnes.map((p) => p.id));
  const premiers = new Map<string, number>();
  for (const p of d.postes) {
    const ou = `poste ${p.uid}`;
    const g = parUid.get(p.gouvernement);
    if (!g) erreurs.push(`${ou} : gouvernement ${p.gouvernement} inconnu`);
    if (!personnes.has(p.personne)) erreurs.push(`${ou} : personne ${p.personne} inconnue`);
    if (!DATE.test(p.dateDebut) || !DATE.test(p.dateFin) || p.dateFin < p.dateDebut) erreurs.push(`${ou} : dates ${p.dateDebut} → ${p.dateFin}`);
    // Un poste peut finir jusqu'au début du gouvernement suivant, qui est sa fin (D3).
    if (g && (p.dateDebut < g.dateDebut || p.dateFin > g.dateFin)) erreurs.push(`${ou} : ${p.dateDebut} → ${p.dateFin} hors de ${g.uid}`);
    if (!p.qualite || !p.qualiteAccordee || !p.intitule) erreurs.push(`${ou} : qualité ou intitulé absent`);
    if (![1, 10, 20, 25, 30, 40, 50].includes(p.rangProtocolaire)) erreurs.push(`${ou} : rang ${p.rangProtocolaire}`);
    if (!domaine(p.intituleCourt, p.intitule)) erreurs.push(`${ou} : « ${p.intituleCourt ?? p.intitule} » sans domaine`);
    if (p.rangProtocolaire === 1) {
      premiers.set(p.gouvernement, (premiers.get(p.gouvernement) ?? 0) + 1);
      if (g && (p.dateDebut !== g.dateDebut || p.dateFin !== g.dateFin)) erreurs.push(`${ou} : Premier ministre hors des dates de ${g.uid}`);
    }
  }
  for (const g of d.gouvernements) {
    if (premiers.get(g.uid) !== 1) erreurs.push(`gouvernement ${g.uid} : ${premiers.get(g.uid) ?? 0} postes de Premier ministre`);
  }
  const avecPoste = new Set(d.postes.map((p) => p.personne));
  for (const p of d.personnes) if (!avecPoste.has(p.id)) erreurs.push(`personne ${p.id} sans poste`);

  // Présidences : continues, sans chevauchement hors passation, jusqu'au 16/05/2007.
  const presidences = [...d.presidences].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  for (const p of presidences) {
    if (!DATE.test(p.dateDebut) || !DATE.test(p.dateFin) || p.dateFin < p.dateDebut) erreurs.push(`présidence ${p.uid} : dates ${p.dateDebut} → ${p.dateFin}`);
    if (p.personne && !personnes.has(p.personne)) erreurs.push(`présidence ${p.uid} : personne ${p.personne} inconnue`);
    if (!p.prenom || !p.nom) erreurs.push(`présidence ${p.uid} sans nom`);
  }
  for (let i = 1; i < presidences.length; i++) {
    const [a, b] = [presidences[i - 1]!, presidences[i]!];
    if (b.dateDebut !== a.dateFin) erreurs.push(`présidence ${a.uid} finie le ${a.dateFin}, ${b.uid} commence le ${b.dateDebut}`);
  }
  if (presidences[0] && presidences[0].dateDebut !== DEBUT_HISTORIQUE) erreurs.push(`première présidence le ${presidences[0].dateDebut}`);
  const derniere = presidences[presidences.length - 1];
  if (derniere && derniere.dateFin !== FIN_HISTORIQUE) erreurs.push(`dernière présidence finie le ${derniere.dateFin}, attendu le ${FIN_HISTORIQUE}`);
  return erreurs;
}
