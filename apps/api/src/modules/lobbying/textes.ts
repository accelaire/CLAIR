// =============================================================================
// Lobbying : qui est cité, partout ou dans un texte
// =============================================================================
//
// On compte des amendements dont l'auteur nomme une organisation, et les
// groupes de ces auteurs. Rien d'autre : un nombre ne dit pas le poids d'une
// organisation, seulement combien de fois on la nomme.
// =============================================================================

import { Prisma, type PrismaClient } from '@prisma/client';
import { CONCORDANCE_PUBLIEE, SOURCE_PUBLIEE, preuvesOuvertes } from '../../utils/origine-texte';
import { GROUPE_AU_DEPOT, detailler, passagesPublies } from './passages';

const ORGANISATIONS_PAR_TEXTE = 8;

export interface OrganisationLaPlusCitee {
  slug: string;
  nom: string;
  lobbyisteId: string | null;
  amendements: number;
  /** Groupes des auteurs au dépôt, du plus fréquent au moins fréquent. */
  groupes: string[];
}

const dansLesDossiers = (ids: readonly string[] | null): Prisma.Sql => (ids ? Prisma.sql`AND a.dossier_id IN (${Prisma.join([...ids])})` : Prisma.empty);

/** Les organisations que le plus d'amendements citent, avec les groupes de leurs auteurs. Les antennes locales n'en sont pas. */
export async function lesPlusCitees(prisma: PrismaClient, nombre: number, dossierIds: readonly string[] | null = null): Promise<OrganisationLaPlusCitee[]> {
  if (dossierIds?.length === 0) return [];
  const lignes = await prisma.$queryRaw<Array<{ slug: string; nom: string; lobbyiste_id: string | null; amendements: number; groupes: string[] | null }>>`
    WITH tete AS (
      SELECT ac.id, ac.nom, ac.lobbyiste_id, COUNT(*)::int AS amendements
      FROM amendements_sources s JOIN acteurs_cites ac ON ac.id = s.acteur_id AND ac.retire_le IS NULL JOIN amendements a ON a.id = s.amendement_id
      WHERE s.retire_le IS NULL AND s.nom_tel_quel IS NULL ${dansLesDossiers(dossierIds)}
      GROUP BY ac.id ORDER BY amendements DESC, ac.nom, ac.id LIMIT ${nombre}
    ), par_groupe AS (
      SELECT t.id, gd.nom AS groupe, COUNT(*) AS n
      FROM tete t JOIN amendements_sources s ON s.acteur_id = t.id AND s.retire_le IS NULL AND s.nom_tel_quel IS NULL JOIN amendements a ON a.id = s.amendement_id
      ${GROUPE_AU_DEPOT}
      WHERE gd.nom IS NOT NULL AND gd.nom NOT IN ('NI', 'RASNAG') ${dansLesDossiers(dossierIds)}
      GROUP BY t.id, gd.nom
    )
    SELECT t.id AS slug, t.nom, t.lobbyiste_id, t.amendements, (SELECT array_agg(g.groupe ORDER BY g.n DESC, g.groupe) FROM par_groupe g WHERE g.id = t.id) AS groupes
    FROM tete t ORDER BY t.amendements DESC, t.nom, t.id`;
  return lignes.map((l) => ({ slug: l.slug, nom: l.nom, lobbyisteId: l.lobbyiste_id, amendements: l.amendements, groupes: l.groupes ?? [] }));
}

/** Les groupes dont les auteurs citent une organisation, avec leur nombre d'amendements. */
export const groupesQuiCitent = (prisma: PrismaClient, acteurId: string) =>
  prisma.$queryRaw<Array<{ groupe: string; chambre: string; amendements: number }>>`
    SELECT gd.nom AS groupe, a.chambre, COUNT(*)::int AS amendements
    FROM amendements_sources s JOIN amendements a ON a.id = s.amendement_id
    ${GROUPE_AU_DEPOT}
    WHERE s.acteur_id = ${acteurId} AND s.retire_le IS NULL AND s.nom_tel_quel IS NULL AND gd.nom IS NOT NULL
    GROUP BY 1, 2 ORDER BY 3 DESC, 2, 1`;

/** D'où viennent les amendements d'un ou plusieurs dossiers. `null` : rien à montrer. Absent tant que les preuves sont fermées. */
export async function origineDesTextes(prisma: PrismaClient, dossierIds: readonly string[]) {
  if (!preuvesOuvertes()) return undefined;
  if (dossierIds.length === 0) return null;
  const dossierId = { in: [...dossierIds] };
  const citants = { dossierId, sourcesCitees: { some: SOURCE_PUBLIEE } } satisfies Prisma.AmendementWhereInput;
  const [amendementsCitants, adoptes, amendementsConcordants, organisationsCount, organisations, passages] = await Promise.all([
    prisma.amendement.count({ where: citants }),
    prisma.amendement.count({ where: { ...citants, sort: ADOPTE } }),
    prisma.amendement.count({ where: { dossierId, concordances: { some: CONCORDANCE_PUBLIEE } } }),
    prisma.acteurCite.count({ where: { retireLe: null, sources: { some: { retireLe: null, nomTelQuel: null, amendement: { dossierId } } } } }),
    lesPlusCitees(prisma, ORGANISATIONS_PAR_TEXTE, dossierIds),
    passagesPublies(prisma, dossierIds),
  ]);
  if (amendementsCitants === 0 && passages.length === 0) return null;
  return { amendementsCitants, adoptes, amendementsConcordants, organisationsCount, organisations, passagesCount: passages.length, passages: await detailler(prisma, passages.slice(0, 1)) };
}

/** « Adopté », « adopte », « Adopté modifié »… */
export const ADOPTE = { contains: 'adopt', mode: 'insensitive' } satisfies Prisma.StringNullableFilter;

/** Nombre d'amendements qui citent chaque organisation inscrite, ou qui partagent un passage avec elle. */
export async function comptesParOrganisation(prisma: PrismaClient): Promise<Map<string, { citations: number; passages: number }>> {
  const lignes = await prisma.$queryRaw<Array<{ id: string; citations: number; passages: number }>>`
    SELECT id, SUM(citations)::int AS citations, SUM(passages)::int AS passages FROM (
      SELECT ac.lobbyiste_id AS id, COUNT(*) AS citations, 0 AS passages
      FROM amendements_sources s JOIN acteurs_cites ac ON ac.id = s.acteur_id AND ac.retire_le IS NULL
      WHERE s.retire_le IS NULL AND s.nom_tel_quel IS NULL AND ac.lobbyiste_id IS NOT NULL GROUP BY 1
      UNION ALL
      SELECT al.lobbyiste_id, 0, COUNT(DISTINCT c.amendement_id)
      FROM concordances c JOIN activites_lobby al ON al.id = c.activite_id AND al.masquee IS NULL
      WHERE c.sens = 'meme' AND c.retire_le IS NULL GROUP BY 1
    ) x GROUP BY id`;
  return new Map(lignes.map((l) => [l.id, { citations: l.citations, passages: l.passages }]));
}
