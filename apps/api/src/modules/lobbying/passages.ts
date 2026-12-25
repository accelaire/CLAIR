// =============================================================================
// Lobbying : un même passage, des déclarations HATVP aux amendements
// =============================================================================
//
// Une concordance relie UNE fiche d'activité à UN amendement. Ici, on les
// rassemble : un passage déclaré par une organisation, et tous les amendements
// où il se lit. Le choix des passages mis en avant suit une règle fixe
// (`misEnAvant`), jamais une main : elle est donnée dans la méthodologie.
// =============================================================================

import { Prisma, type PrismaClient } from '@prisma/client';
import { CONCORDANCE_PUBLIEE, CONCORDANCE_SELECT, enContexte } from '../../utils/origine-texte';

export interface AmendementDuPassage {
  id: string;
  uid: string;
  numero: string;
  chambre: string;
  sort: string | null;
  dateDepot: Date | null;
  auteurLibelle: string | null;
  /** Celui de l'auteur au dépôt, tel qu'il s'affiche. Nul : inconnu, ou amendement du Gouvernement. */
  groupe: string | null;
  dossier: { uid: string; titre: string | null; titreCourt: string | null } | null;
}

export interface Ligne {
  fiche: string;
  organisationId: string;
  theme: string | null;
  passage: string;
  amendement: AmendementDuPassage;
}

export interface Passage {
  fiche: string;
  organisationId: string;
  theme: string | null;
  passage: string;
  groupes: string[];
  amendements: AmendementDuPassage[];
}

/** « NI » rassemble les non-inscrits : ce n'est pas un groupe. */
const NON_INSCRITS = new Set(['NI', 'RASNAG']);

/** Compare deux passages à la casse, aux espaces et aux traits d'union près. */
const mots = (t: string): string => ` ${t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/**
 * Un passage par fiche d'activité : celui qui se lit chez le plus de groupes,
 * puis dans le plus d'amendements. Seuls comptent les amendements qui le
 * contiennent en entier : le nombre affiché vaut pour le texte affiché.
 */
export function grouperParFiche(lignes: readonly Ligne[]): Passage[] {
  const parFiche = new Map<string, Ligne[]>();
  for (const l of lignes) parFiche.set(l.fiche, [...(parFiche.get(l.fiche) ?? []), l]);
  return [...parFiche.values()]
    .map((siennes) => {
      const candidats = [...new Map(siennes.map((l) => [mots(l.passage), l.passage])).entries()];
      return candidats
        .map(([cle, passage]) => {
          const amendements = [...new Map(siennes.filter((l) => mots(l.passage).includes(cle)).map((l) => [l.amendement.id, l.amendement])).values()];
          const { fiche, organisationId, theme } = siennes[0]!;
          return { fiche, organisationId, theme, passage, groupes: groupesDe(amendements), amendements: amendements.sort(parDepot) };
        })
        .sort(parEtendue)[0]!;
    })
    .sort(parEtendue);
}

const groupesDe = (amendements: readonly AmendementDuPassage[]): string[] =>
  [...new Set(amendements.flatMap((a) => (a.groupe && !NON_INSCRITS.has(a.groupe) ? [`${a.chambre}:${a.groupe}`] : [])))].sort();

const parDepot = (a: AmendementDuPassage, b: AmendementDuPassage): number =>
  a.chambre.localeCompare(b.chambre) || (a.dateDepot?.getTime() ?? 0) - (b.dateDepot?.getTime() ?? 0) || a.uid.localeCompare(b.uid);

/** Le plus de groupes, puis le plus d'amendements, puis le passage le plus long. */
const parEtendue = (a: Passage, b: Passage): number =>
  b.groupes.length - a.groupes.length || b.amendements.length - a.amendements.length || b.passage.length - a.passage.length || a.fiche.localeCompare(b.fiche);

/** Part des amendements en commun à partir de laquelle deux fiches portent la même demande. */
const MEME_DEMANDE = 0.5;

export interface PassageDeclare extends Passage {
  /** Fiches d'autres organisations dont le passage se lit dans les mêmes amendements. */
  aussi: Array<{ fiche: string; organisationId: string }>;
}

/** Plusieurs organisations déclarent souvent la même demande : un seul passage, qui les nomme toutes. */
export function rassembler(passages: readonly Passage[]): PassageDeclare[] {
  const gardes: Array<PassageDeclare & { ids: Set<string> }> = [];
  for (const p of passages) {
    const meme = gardes.find((g) => p.amendements.filter((a) => g.ids.has(a.id)).length >= MEME_DEMANDE * p.amendements.length);
    if (!meme) gardes.push({ ...p, aussi: [], ids: new Set(p.amendements.map((a) => a.id)) });
    else if (p.organisationId !== meme.organisationId && !meme.aussi.some((o) => o.organisationId === p.organisationId)) {
      meme.aussi.push({ fiche: p.fiche, organisationId: p.organisationId });
    }
  }
  return gardes.map(({ ids: _, ...p }) => p);
}

/** Les passages lus chez le plus de groupes, un seul par organisation et par domaine déclaré. */
export function misEnAvant(passages: readonly PassageDeclare[], nombre: number): PassageDeclare[] {
  const vus = new Set<string>();
  return passages
    .filter((p) => {
      const cles = [`o:${p.organisationId}`, `t:${p.theme}`];
      if (!p.theme || cles.some((c) => vus.has(c))) return false;
      cles.forEach((c) => vus.add(c));
      return true;
    })
    .slice(0, nombre);
}

/**
 * Le groupe de l'auteur au dépôt : écrit sur l'amendement à l'Assemblée, celui
 * du mandat en cours ce jour-là au Sénat, qui ne le publie pas.
 */
export const GROUPE_AU_DEPOT = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT COALESCE(g.nom_court, g.nom) AS nom FROM groupes_politiques g WHERE a.chambre = 'assemblee' AND g.source_id = a.groupe_ref
    UNION ALL
    (SELECT COALESCE(g.nom_court, g.nom) FROM mandats_parlementaires m JOIN groupes_politiques g ON g.id = m.groupe_id
      WHERE a.chambre = 'senat' AND m.personne_id = a.parlementaire_id AND m.chambre = 'senat' AND m.date_debut <= a.date_depot AND (m.date_fin IS NULL OR m.date_fin >= a.date_depot)
      ORDER BY m.date_debut DESC, m.id LIMIT 1)
    LIMIT 1
  ) gd ON true`;

interface LigneSql {
  fiche: string; organisation_id: string; theme: string | null; passage: string;
  id: string; uid: string; numero: string; chambre: string; sort: string | null; date_depot: Date | null; auteur_libelle: string | null; groupe: string | null;
  d_uid: string | null; d_titre: string | null; d_titre_court: string | null;
}

/** Les passages publiés, du plus partagé au moins partagé. `dossierIds` : dans les seuls amendements de ces dossiers. */
export async function passagesPublies(prisma: PrismaClient, dossierIds?: readonly string[]): Promise<PassageDeclare[]> {
  if (dossierIds?.length === 0) return [];
  const lignes = await prisma.$queryRaw<LigneSql[]>`
    SELECT c.activite_id AS fiche, al.lobbyiste_id AS organisation_id, al.domaines[1] AS theme, c.passage_hatvp AS passage,
           a.id, a.uid, a.numero, a.chambre, a.sort, a.date_depot, a.auteur_libelle, gd.nom AS groupe,
           d.uid AS d_uid, d.titre AS d_titre, d.titre_court AS d_titre_court
    FROM concordances c
    JOIN activites_lobby al ON al.id = c.activite_id
    JOIN amendements a ON a.id = c.amendement_id
    LEFT JOIN dossiers_legislatifs d ON d.id = a.dossier_id
    ${GROUPE_AU_DEPOT}
    WHERE c.sens = 'meme' AND c.retire_le IS NULL AND al.masquee IS NULL ${dossierIds ? Prisma.sql`AND a.dossier_id IN (${Prisma.join([...dossierIds])})` : Prisma.empty}
    ORDER BY c.activite_id, a.uid`;
  return rassembler(
    grouperParFiche(
      lignes.map((l) => ({
        fiche: l.fiche,
        organisationId: l.organisation_id,
        theme: l.theme,
        passage: l.passage,
        amendement: {
          id: l.id, uid: l.uid, numero: l.numero, chambre: l.chambre, sort: l.sort, dateDepot: l.date_depot, auteurLibelle: l.auteur_libelle, groupe: l.groupe,
          dossier: l.d_uid ? { uid: l.d_uid, titre: l.d_titre, titreCourt: l.d_titre_court } : null,
        },
      })),
    ),
  );
}

/** Le détail à afficher : les deux textes autour du passage, l'organisation et ce qu'elle déclare. */
export async function detailler(prisma: PrismaClient, passages: readonly PassageDeclare[]) {
  const [concordances, organisations] = await Promise.all([
    prisma.concordance.findMany({
      where: { ...CONCORDANCE_PUBLIEE, activiteId: { in: passages.map((p) => p.fiche) } },
      select: { ...CONCORDANCE_SELECT, amendement: { select: { exposeSommaire: true, dispositif: true } } },
      orderBy: { id: 'asc' },
    }),
    prisma.lobbyiste.findMany({
      where: { id: { in: passages.flatMap((p) => [p.organisationId, ...p.aussi.map((a) => a.organisationId)]) } },
      select: { id: true, nom: true, nomUsage: true, acteurCite: { select: { nom: true } } },
    }),
  ]);
  // Le registre écrit les noms en capitales : celui du dictionnaire relu se lit mieux.
  const noms = new Map(organisations.map((o) => [o.id, { id: o.id, nom: o.nom, nomUsage: o.acteurCite?.nom ?? o.nomUsage }]));
  return passages.flatMap((p) => {
    // Le premier amendement montré, dont on lit le passage en regard.
    const c = concordances.find((x) => x.activite.id === p.fiche && x.passageHatvp === p.passage);
    const organisation = noms.get(p.organisationId);
    if (!c || !organisation) return [];
    const { activite: a } = c;
    return [{
      fiche: p.fiche,
      theme: p.theme,
      organisation,
      aussi: p.aussi.flatMap((x) => noms.get(x.organisationId) ?? []),
      champHatvp: c.champHatvp,
      passageHatvp: enContexte(c.champHatvp === 'objet' ? a.objet : a.observation, c.passageHatvp),
      champAmendement: c.champAmendement,
      passageAmendement: enContexte(c.champAmendement === 'dispositif' ? c.amendement.dispositif : c.amendement.exposeSommaire, c.passageAmendement),
      datePublication: a.datePublication,
      exerciceDebut: a.exercice.dateDebut,
      exerciceFin: a.exercice.dateFin,
      enPropre: a.enPropre,
      tiers: a.tiers.slice(0, 3),
      tiersCount: a.tiers.length,
      retireeLe: a.retireeLe,
      groupesCount: p.groupes.length,
      amendements: p.amendements.map(({ id: _, ...x }) => x),
    }];
  });
}
