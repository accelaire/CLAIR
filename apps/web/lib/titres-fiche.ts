import { enumererFonctions, fonctionsLocalesEnVue, type MandatLocal } from './mandats-locaux';

export interface TitreFiche {
  titre: string;
  depuis?: string | null;
  lien?: { href: string; libelle: string } | null;
}

/**
 * Le poste au gouvernement d'abord, puis la mairie ou la présidence locale, puis
 * les fonctions parlementaires. Un siège en cours est nommé avec elle, sur la
 * même ligne (« Député et maire de Nice ») : la mairie seule laisserait croire
 * qu'il l'a quitté.
 */
export function titresDeLaFiche(
  gouvernement: {
    titre: string;
    depuis: string;
    gouvernement: { slug: string; nom: string } | null;
  } | null,
  fonctions: readonly { libelle: string; depuis: string | null }[],
  mandat?: { libelle: string; enCours: boolean },
  mandatsLocaux?: readonly MandatLocal[],
): TitreFiche[] {
  const titres: TitreFiche[] = [];
  if (gouvernement) {
    titres.push({
      titre: gouvernement.titre,
      depuis: gouvernement.depuis,
      lien: gouvernement.gouvernement
        ? { href: `/gouvernements/${gouvernement.gouvernement.slug}`, libelle: `Gouvernement ${gouvernement.gouvernement.nom}` }
        : null,
    });
  }
  const locales = fonctionsLocalesEnVue(mandatsLocaux).map((m) => m.libelle);
  if (locales.length > 0) titres.push({ titre: enumererFonctions(mandat?.enCours ? [mandat.libelle, ...locales] : locales) });
  for (const f of fonctions) titres.push({ titre: f.libelle, depuis: f.depuis });
  return titres;
}
