/**
 * Responsables publics visés par une activité. La HATVP publie une catégorie de
 * responsables, parfois suivie des ministères, autorités ou collectivités
 * concernés, sans nommer de personne :
 *
 *   « Membre du Gouvernement ou membre de cabinet ministériel - Premier
 *     ministre, Environnement, énergie et mer »
 *
 * Jusqu'en décembre 2026, CLAIR ne gardait que la première, et devinait son
 * type en cherchant « api » ou « maire » dans le texte.
 */
export type TypeCible =
  | 'parlementaire'
  | 'ministre'
  | 'presidence'
  | 'autorite'
  | 'collectivite'
  | 'administration'
  | 'autre';

export interface Cible {
  type: TypeCible;
  /** Catégorie de responsables, telle que publiée. */
  responsable: string;
  /** Ministère, autorité ou collectivité, telle que publiée ; `null` si la catégorie n'en a pas. */
  organisme: string | null;
}

/** Les libellés du répertoire, relevés le 24/12/2026 et en août 2026. */
export const RESPONSABLES_HATVP: Record<string, TypeCible> = {
  "Député, sénateur, collaborateur du Président de l'Assemblée nationale ou du Président du Sénat, d'un député, d'un sénateur ou d'un groupe parlementaire, agents des services des assemblées parlementaires": 'parlementaire',
  'Membre du Gouvernement ou membre de cabinet ministériel': 'ministre',
  'Collaborateur du Président de la République': 'presidence',
  "Directeur ou secrétaire général, ou leur adjoint, ou membre du collège ou d'une commission des sanctions d'une autorité administrative ou publique indépendante": 'autorite',
  "Élu ou membre de cabinet d'une collectivité territoriale": 'collectivite',
  "Agent d'une collectivité territoriale": 'collectivite',
  "Agent de l'État": 'administration',
  "Titulaire d'un emploi à la décision du Gouvernement": 'administration',
  "Agent d'un centre hospitalier": 'administration',
};

const cle = (libelle: string): string => libelle.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const PAR_CLE = new Map(Object.entries(RESPONSABLES_HATVP).map(([libelle, type]) => [cle(libelle), type]));

/**
 * Découpe un libellé du répertoire en une cible par organisme. Les organismes y
 * sont séparés par des virgules, que leurs noms contiennent aussi
 * (« Environnement, énergie et mer ») : un morceau qui commence par une
 * minuscule est la suite du précédent. Vérifié sur les 3 768 libellés du
 * 24/12/2026 : aucun organisme ne commence par une minuscule.
 */
export function ciblesDuLibelle(libelle: string): Cible[] {
  const coupure = libelle.indexOf(' - ');
  const responsable = (coupure < 0 ? libelle : libelle.slice(0, coupure)).trim();
  const type = PAR_CLE.get(cle(responsable)) ?? 'autre';
  if (coupure < 0) return [{ type, responsable, organisme: null }];
  return libelle
    .slice(coupure + 3)
    .split(/,(?!\s*\p{Ll})/u)
    .map((organisme) => organisme.trim())
    .filter(Boolean)
    .map((organisme) => ({ type, responsable, organisme }));
}
