import type { PrismaClient } from '@prisma/client';
import { jourAParis } from '../../utils/jour-paris';

/**
 * Textes repris (#165) : les textes déposés avant ce dossier qu'il reprend, et
 * ceux déposés après qui le reprennent. Rapprochement automatique par
 * comparaison des dispositifs déposés (`dossiers_reprises`, calculé chaque
 * nuit par l'ingestion).
 */
export interface TexteRepris {
  uid: string;
  titre: string;
  legislature: number;
  /** AAAA-MM-JJ, jour de Paris. */
  dateDepot: string | null;
  etat: string | null;
  /** 'reprend' : l'essentiel du texte ancien se retrouve dans le récent ; 'en_partie' : une partie. */
  relation: 'reprend' | 'en_partie';
  /** Part des mots du texte ancien retrouvée dans le récent (0 à 1). */
  partRetrouvee: number;
  /** Part des mots du texte récent venue de l'ancien (0 à 1). */
  partReprise: number;
  /** Premier signataire, avec son groupe au jour du dépôt. */
  auteur: {
    slug: string;
    nom: string;
    groupe: { slug: string; nom: string; couleur: string | null } | null;
  } | null;
}

interface Ligne {
  uid: string;
  titre: string;
  legislature: number;
  date_depot: Date | null;
  etat: string | null;
  relation: 'reprend' | 'en_partie';
  part_retrouvee: number;
  part_reprise: number;
  auteur_slug: string | null;
  auteur_nom: string | null;
  groupe_slug: string | null;
  groupe_nom: string | null;
  groupe_couleur: string | null;
}

/**
 * Les deux sens d'un dossier. Tri : les reprises entières d'abord, puis la plus
 * forte des deux parts (un texte court repris par un texte fourre-tout pèse
 * peu dans celui-ci, mais il y est tout entier), puis le dépôt le plus récent ;
 * `uid` départage.
 */
export async function reprisesDuDossier(
  prisma: PrismaClient,
  dossierId: string,
): Promise<{ reprend: TexteRepris[]; reprisPar: TexteRepris[] }> {
  const lignes = await prisma.$queryRaw<Array<Ligne & { sens: 'reprend' | 'repris_par' }>>`
    WITH liens AS (
      SELECT 'reprend' AS sens, r.dossier_repris_id AS autre_id, r.relation, r.part_retrouvee, r.part_reprise
      FROM dossiers_reprises r WHERE r.dossier_id = ${dossierId}
      UNION ALL
      SELECT 'repris_par', r.dossier_id, r.relation, r.part_retrouvee, r.part_reprise
      FROM dossiers_reprises r WHERE r.dossier_repris_id = ${dossierId}
    )
    SELECT l.sens, d.uid, d.titre, d.legislature, d.date_depot, d.etat,
           l.relation, l.part_retrouvee, l.part_reprise,
           p.slug AS auteur_slug, trim(concat_ws(' ', p.prenom, p.nom)) AS auteur_nom,
           gp.slug AS groupe_slug, COALESCE(gp.nom_court, gp.nom) AS groupe_nom, gp.couleur AS groupe_couleur
    FROM liens l
    JOIN dossiers_legislatifs d ON d.id = l.autre_id
    -- Premier signataire : l'acteur AN du dépôt, ou l'identifiant qu'un député
    -- devenu sénateur garde à l'Assemblée.
    LEFT JOIN LATERAL (
      SELECT COALESCE(
        d.source_data #>> '{initiateur,acteurs,acteur,0,acteurRef}',
        d.source_data #>> '{initiateur,acteurs,acteur,acteurRef}'
      ) AS ref
    ) i ON TRUE
    LEFT JOIN LATERAL (
      SELECT p.id, p.slug, p.prenom, p.nom FROM parlementaires p
      WHERE p.source_id = i.ref
         OR p.id = (SELECT pi.personne_id FROM parlementaires_identifiants pi WHERE pi.source_id = i.ref LIMIT 1)
      ORDER BY (p.source_id = i.ref) DESC
      LIMIT 1
    ) p ON TRUE
    -- Son groupe pendant la période de député où tombe le dépôt.
    LEFT JOIN LATERAL (
      SELECT m.groupe_id FROM mandats_parlementaires m
      WHERE m.personne_id = p.id AND m.chambre = 'assemblee' AND m.legislature = d.legislature
        AND m.groupe_id IS NOT NULL
      ORDER BY (m.date_debut::date <= d.date_depot::date) DESC NULLS LAST,
               CASE WHEN m.date_debut::date <= d.date_depot::date THEN m.date_debut END DESC NULLS LAST,
               m.date_debut ASC, m.id
      LIMIT 1
    ) m ON TRUE
    LEFT JOIN groupes_politiques gp ON gp.id = m.groupe_id
    ORDER BY l.sens, (l.relation = 'reprend') DESC, GREATEST(l.part_retrouvee, l.part_reprise) DESC,
             d.date_depot DESC NULLS LAST, d.uid`;

  const versTexte = (l: Ligne): TexteRepris => ({
    uid: l.uid,
    titre: l.titre,
    legislature: l.legislature,
    dateDepot: l.date_depot ? jourAParis(l.date_depot) : null,
    etat: l.etat,
    relation: l.relation,
    partRetrouvee: l.part_retrouvee,
    partReprise: l.part_reprise,
    auteur: l.auteur_slug && l.auteur_nom
      ? {
          slug: l.auteur_slug,
          nom: l.auteur_nom,
          groupe: l.groupe_slug ? { slug: l.groupe_slug, nom: l.groupe_nom ?? l.groupe_slug, couleur: l.groupe_couleur } : null,
        }
      : null,
  });
  return {
    reprend: lignes.filter((l) => l.sens === 'reprend').map(versTexte),
    reprisPar: lignes.filter((l) => l.sens === 'repris_par').map(versTexte),
  };
}
