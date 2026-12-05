// =============================================================================
// Textes parlementaires qu'une pétition cite ou désigne (`petitions_textes`)
// =============================================================================
//
// Deux sortes de liens, que l'API ne confond jamais :
// - `cite` : la pétition cite le texte (numéro de loi ou de texte, lien
//   officiel). Un fait lu dans la pétition ;
// - `designe` : un rapprochement automatique (Mistral) : la pétition désigne ce
//   texte, et `extrait` est la phrase de la pétition qui le montre, retrouvée
//   mot pour mot. Jamais dans les statistiques.
//
// Une ligne par lien en base ; une entrée par texte dans l'API.
// =============================================================================

export interface LigneTexteVise {
  relation: string;
  provenance: string | null;
  extrait: string;
  dossier: {
    uid: string;
    titre: string;
    sujet: { slug: string; label: string; actif: boolean } | null;
  };
}

export interface TexteVise {
  dossier: { uid: string; titre: string };
  /** Sujet CLAIR du texte, s'il en a un (actif) */
  sujet: { slug: string; label: string } | null;
  /** La référence telle que la pétition l'écrit, si elle cite le texte */
  cite: string | null;
  /** Rapprochement automatique : la phrase qui désigne le texte et comment il a été trouvé */
  designe: { extrait: string; provenance: 'citation' | 'auteur' | 'similarite' } | null;
}

const RANG_PROVENANCE: Record<string, number> = { citation: 0, auteur: 1, similarite: 2 };

/**
 * Un texte par dossier : désigné d'abord (par provenance), puis seulement
 * cité ; à rang égal, l'ordre alphabétique des dossiers.
 */
export function textesVises(lignes: readonly LigneTexteVise[]): TexteVise[] {
  const parDossier = new Map<string, TexteVise>();
  for (const l of lignes) {
    const t = parDossier.get(l.dossier.uid) ?? {
      dossier: { uid: l.dossier.uid, titre: l.dossier.titre },
      sujet: l.dossier.sujet?.actif ? { slug: l.dossier.sujet.slug, label: l.dossier.sujet.label } : null,
      cite: null,
      designe: null,
    };
    if (l.relation === 'cite') t.cite = l.extrait;
    if (l.relation === 'designe') {
      t.designe = { extrait: l.extrait, provenance: (l.provenance ?? 'similarite') as 'citation' | 'auteur' | 'similarite' };
    }
    parDossier.set(l.dossier.uid, t);
  }
  const rang = (t: TexteVise) => (t.designe ? RANG_PROVENANCE[t.designe.provenance] ?? 3 : 4);
  return [...parDossier.values()].sort((a, b) => rang(a) - rang(b) || a.dossier.uid.localeCompare(b.dossier.uid));
}
