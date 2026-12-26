// =============================================================================
// Amendements cités dans les prompts IA : huit par dossier, huit par groupe
// =============================================================================
//
// Chaque nuit, la relecture IA recalcule l'empreinte de tous les dossiers et de
// tous les sujets, et n'écrit presque rien. Trier les amendements de chaque
// dossier pour en garder huit faisait lire à Postgres 650 000 pages
// d'une table qui en compte 85 000 : le plus gros de l'étape, sur une base plus
// grande que son cache. Ils sont donc choisis en une seule passe, et leurs
// textes, absents de l'empreinte, ne sont lus que pour un résumé à refaire.
// =============================================================================

import { Prisma, type PrismaClient } from '@prisma/client';
import { ordrePeriode } from '../utils/groupe-epoque.js';

/** Amendements montrés au modèle, par dossier comme par groupe. */
const AMENDEMENTS_PAR_PROMPT = 8;

/** Groupe d'époque de l'auteur d'un amendement (alias `a`), à son dépôt. Expose `gp`. */
const GROUPE_DE_L_AMENDEMENT = Prisma.sql`
  JOIN LATERAL (
    SELECT m.groupe_id
    FROM mandats_parlementaires m
    WHERE m.personne_id = a.parlementaire_id
      AND m.chambre = a.chambre
      AND m.groupe_id IS NOT NULL
      AND (
        (a.chambre = 'assemblee' AND a.legislature IS NOT NULL AND m.legislature = a.legislature)
        OR (a.chambre = 'senat' AND a.date_depot IS NOT NULL
            AND m.date_debut <= a.date_depot AND (m.date_fin IS NULL OR m.date_fin >= a.date_depot))
      )
    -- AN : la période du dépôt (cf. ordrePeriode) ; sans date de dépôt, la plus ancienne.
    ORDER BY ${ordrePeriode(Prisma.raw('m'), Prisma.raw('a.date_depot'))}, m.id
    LIMIT 1
  ) groupe_epoque ON TRUE
  JOIN groupes_politiques gp ON gp.id = groupe_epoque.groupe_id
`;

export interface AmendementClef {
  id: string;
  numero: string;
  sort: string | null;
}

/** Amendements clés de chaque dossier : adoptés d'abord, puis les plus récents. */
export async function choisirAmendementsParDossier(prisma: PrismaClient): Promise<Map<string, AmendementClef[]>> {
  const lignes = await prisma.$queryRaw<(AmendementClef & { dossier_id: string })[]>`
    SELECT dossier_id, id, numero, sort
    FROM (
      SELECT a.dossier_id, a.id, a.numero, a.sort,
             -- a.id départage : ces lignes alimentent le hash dans leur ordre.
             row_number() OVER (PARTITION BY a.dossier_id ORDER BY a.sort ASC, a.date_depot DESC, a.id ASC) AS rang
      FROM amendements a
      WHERE a.dossier_id IS NOT NULL AND a.expose_sommaire IS NOT NULL
    ) classes
    WHERE rang <= ${AMENDEMENTS_PAR_PROMPT}
    ORDER BY dossier_id, rang
  `;
  const parDossier = new Map<string, AmendementClef[]>();
  for (const { dossier_id, ...amendement } of lignes) {
    const liste = parDossier.get(dossier_id);
    if (liste) liste.push(amendement);
    else parDossier.set(dossier_id, [amendement]);
  }
  return parDossier;
}

export interface GroupeEtSesAmendements {
  nom: string;
  slug: string;
  chambre: string;
  /** Les plus récents d'abord ; `ids` et `numeros` vont de pair. */
  ids: string[];
  numeros: string[];
}

/** Derniers amendements de chaque groupe sur chaque sujet. */
export async function choisirAmendementsParGroupe(prisma: PrismaClient): Promise<Map<string, GroupeEtSesAmendements[]>> {
  const lignes = await prisma.$queryRaw<(GroupeEtSesAmendements & { sujet_id: string })[]>`
    SELECT sujet_id, slug, chambre,
           -- Un même sigle change de nom d'une législature à l'autre : celui du dernier dépôt.
           (array_agg(nom ORDER BY rang))[1] AS nom,
           array_agg(id ORDER BY rang) AS ids,
           array_agg(numero ORDER BY rang) AS numeros
    FROM (
      SELECT dl.sujet_id, gp.slug, gp.chambre, gp.nom, a.id, a.numero,
             -- a.id départage : deux dépôts du même jour qui permutent
             -- suffiraient à régénérer la description.
             row_number() OVER (
               PARTITION BY dl.sujet_id, gp.slug, gp.chambre
               ORDER BY a.date_depot DESC NULLS LAST, a.id
             ) AS rang
      FROM amendements a
      JOIN dossiers_legislatifs dl ON a.dossier_id = dl.id
      ${GROUPE_DE_L_AMENDEMENT}
      WHERE dl.sujet_id IS NOT NULL
        AND a.expose_sommaire IS NOT NULL
        AND a.expose_sommaire != ''
    ) classes
    WHERE rang <= ${AMENDEMENTS_PAR_PROMPT}
    GROUP BY sujet_id, slug, chambre
    ORDER BY sujet_id, slug, chambre
  `;
  const parSujet = new Map<string, GroupeEtSesAmendements[]>();
  for (const { sujet_id, ...groupe } of lignes) {
    const liste = parSujet.get(sujet_id);
    if (liste) liste.push(groupe);
    else parSujet.set(sujet_id, [groupe]);
  }
  return parSujet;
}

export interface TexteAmendement {
  numero: string;
  exposeSommaire: string;
  auteurLibelle: string | null;
  sort: string | null;
}

/** Les textes de ces amendements, par identifiant. */
export async function lireTextesAmendements(prisma: PrismaClient, ids: string[]): Promise<Map<string, TexteAmendement>> {
  if (ids.length === 0) return new Map();
  const lus = await prisma.amendement.findMany({
    where: { id: { in: ids } },
    select: { id: true, numero: true, exposeSommaire: true, auteurLibelle: true, sort: true },
  });
  return new Map(lus.map(({ id, exposeSommaire, ...reste }) => [id, { ...reste, exposeSommaire: exposeSommaire ?? '' }]));
}
