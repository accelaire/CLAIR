import { dateLongue } from './gouvernements';
import type { SourceLigne } from '@/components/ui/ligne-sources';

// =============================================================================
// Mandats locaux d'un parlementaire, en exercice ou ancien (#198)
// =============================================================================
//
// Lus dans le Répertoire national des élus. La fiche de David Guiraud, maire de
// Roubaix, disait seulement « Mandat terminé » ; celle d'Éric Ciotti ne disait
// pas qu'il est aussi maire de Nice.
//
// `debutMandat` est celui du mandat en cours : un maire réélu y « commence » à
// chaque élection, comme un député à chaque législature. C'est une période de la
// frise des mandats, pas une ancienneté à écrire « depuis ».
// =============================================================================

export interface MandatLocal {
  id: string;
  famille: string;
  role: string;
  /** « Maire de Nice », « Conseiller régional (Occitanie) » */
  libelle: string;
  lieu: string | null;
  codeInsee: string | null;
  debutMandat: string | null;
  sourceDate: string;
}

export interface MandatsLocaux {
  source: { nom: string; url: string; licence: string };
  mandats: MandatLocal[];
}

/**
 * Les fonctions à montrer sous le nom : maire d'une commune (pas d'arrondissement,
 * à ne pas confondre avec le maire de la ville), présidence d'un département, d'une
 * région ou d'une collectivité à statut particulier. Le reste est dans le bloc des
 * mandats. Même règle que `estFonctionLocaleEnVue` de l'ingestion, qui décide des
 * mandats donnés à la fiche IA.
 */
export function fonctionsLocalesEnVue(mandats: readonly MandatLocal[] | undefined): MandatLocal[] {
  return (mandats ?? []).filter(
    (m) =>
      (m.role === 'maire' && m.famille === 'commune') ||
      (m.role === 'president' && ['departement', 'region', 'collectivite'].includes(m.famille)),
  );
}

const minuscule = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** « Député et maire de Nice », « Maire de X et président du conseil départemental (Y) » */
export function enumererFonctions(libelles: readonly string[]): string {
  const [premiere = '', ...suite] = libelles;
  const tete = [premiere.charAt(0).toUpperCase() + premiere.slice(1), ...suite.map(minuscule)];
  const derniere = tete.length > 1 ? ` et ${tete.pop()}` : '';
  return tete.join(', ') + derniere;
}

/**
 * La fonction dans un titre de page : « député et maire de Nice » en exercice,
 * « maire de Roubaix, ancien député » ensuite, ce qu'il est aujourd'hui d'abord.
 */
export function fonctionAvecMandatLocal(
  fonction: { libelle: string; enCours: boolean },
  mandats: readonly MandatLocal[] | undefined,
): string {
  const locales = fonctionsLocalesEnVue(mandats).map((m) => m.libelle);
  if (locales.length === 0) return fonction.libelle;
  return fonction.enCours
    ? minuscule(enumererFonctions([fonction.libelle, ...locales]))
    : `${minuscule(enumererFonctions(locales))}, ${fonction.libelle}`;
}

/** « Conseiller régional (Occitanie) » → la fonction et son lieu, pour une entrée à deux lignes. */
export function fonctionEtLieu(libelle: string): { fonction: string; lieu: string | null } {
  const m = /^(.+?) \((.+)\)$/.exec(libelle);
  return m ? { fonction: m[1]!, lieu: m[2]! } : { fonction: libelle, lieu: null };
}

/**
 * La source, avec la date du fichier lu : il a des mois de retard. Les fichiers
 * n'ont pas tous la même date, la plus ancienne vaut pour tous.
 */
export function sourceMandatsLocaux(locaux: MandatsLocaux | undefined): SourceLigne[] {
  if (!locaux || locaux.mandats.length === 0) return [];
  const date = locaux.mandats.map((m) => m.sourceDate).sort()[0]!;
  return [{ libelle: `Répertoire national des élus au ${dateLongue(date)}`, url: locaux.source.url }];
}
