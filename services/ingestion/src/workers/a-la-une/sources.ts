// =============================================================================
// À la une : les articles que Google Actualités remonte et qui ne sont pas de
// la presse
// =============================================================================
//
// La sélection des articles reste celle de Google Actualités (D5 de
// SPEC-A-LA-UNE) : on ne choisit pas les journaux. Mais chaque média compte
// dans la chaleur d'un sujet, et le flux remonte aussi des sites qui ne sont
// pas des médias : un communiqué de parti y ferait monter le sujet de ce parti.
// On écarte donc, par CATÉGORIE et pour tous de la même façon :
// - les partis, mouvements politiques et sites de campagne ;
// - les syndicats et organisations patronales ;
// - les institutions publiques (Parlement, Gouvernement, administrations) :
//   l'activité du Parlement est déjà comptée par ses propres signaux ;
// - les réseaux sociaux.
// La liste est publique (ce fichier, et /methodologie) ; un site de ces
// catégories qui apparaît dans le flux y est ajouté.
//
// On écarte aussi les titres qui ne sont pas en écriture latine : le flux
// français remonte parfois des dépêches en coréen, en chinois ou en arabe.
// =============================================================================

export type CategorieEcartee = 'parti' | 'syndicat' | 'institution' | 'reseau_social';

export const SOURCES_ECARTEES: Record<CategorieEcartee, readonly string[]> = {
  parti: [
    'attalpresident.fr',
    'debout-la-france.fr',
    'eelv.fr',
    'generation-s.fr',
    'horizonsleparti.fr',
    'lafranceinsoumise.fr',
    'lesecologistes.fr',
    'lutte-ouvriere.org',
    'mouvementdemocrate.fr',
    'npa-lanticapitaliste.org',
    'parti-animaliste.fr',
    'parti-reconquete.fr',
    'parti-renaissance.fr',
    'parti-socialiste.fr',
    'parti-udi.fr',
    'partiradical.net',
    'pcf.fr',
    'place-publique.eu',
    'rassemblementnational.fr',
    'republicains.fr',
  ],
  syndicat: [
    'cfdt.fr',
    'cfecgc.org',
    'cftc.fr',
    'cgt.fr',
    'cpme.fr',
    'fnsea.fr',
    'force-ouvriere.fr',
    'fsu.fr',
    'medef.com',
    'solidaires.org',
    'u2p-france.fr',
    'unsa.org',
  ],
  institution: [
    'assemblee-nationale.fr',
    'conseil-constitutionnel.fr',
    'elysee.fr',
    'gouv.fr',
    'gouvernement.fr',
    'senat.fr',
    'vie-publique.fr',
  ],
  reseau_social: [
    'facebook.com',
    'instagram.com',
    'linkedin.com',
    'tiktok.com',
    'twitter.com',
    'x.com',
    'youtube.com',
  ],
};

const PAR_DOMAINE = new Map<string, CategorieEcartee>(
  (Object.entries(SOURCES_ECARTEES) as [CategorieEcartee, readonly string[]][]).flatMap(([c, ds]) => ds.map((d) => [d, c] as const)),
);

/**
 * La catégorie d'un site écarté, ou null. Un sous-domaine suit son domaine
 * (`www2.assemblee-nationale.fr`, `economie.gouv.fr`) ; la comparaison porte
 * sur des étiquettes entières (`monx.com` n'est pas `x.com`).
 */
export function categorieEcartee(domaine: string | null | undefined): CategorieEcartee | null {
  if (!domaine) return null;
  const etiquettes = domaine.toLowerCase().replace(/^www\./, '').split('.');
  for (let i = 0; i < etiquettes.length - 1; i++) {
    const c = PAR_DOMAINE.get(etiquettes.slice(i).join('.'));
    if (c) return c;
  }
  return null;
}

/** Vrai si la majorité des lettres du titre sont latines (accents compris). */
export function ecritureLatine(titre: string): boolean {
  const lettres = titre.match(/\p{L}/gu) ?? [];
  if (lettres.length === 0) return false;
  const latines = lettres.filter((l) => /\p{Script=Latin}/u.test(l)).length;
  return latines / lettres.length >= 0.5;
}
