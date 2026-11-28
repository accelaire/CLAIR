// =============================================================================
// Identité des fiches — séparer deux homonymes, lier l'identifiant d'une chambre
//
// `parlementaires` est une table de PERSONNES : une fiche porte les mandats des
// deux chambres d'un élu passé de l'une à l'autre. Avant que le rapprochement de
// l'ingestion AN soit borné à la chambre (sync.ts), un député homonyme d'un
// sénateur était résolu sur la ligne du sénateur et l'écrasait : la fiche passait
// à l'Assemblée sous le PA du député, en gardant les mandats et les votes du
// Sénat. Jean-Louis Masson, député du Var né en 1954, portait ainsi 1 778 votes
// du sénateur de Moselle né en 1947, et ce dernier n'avait plus de fiche.
//
// `separerHomonyme` rend au sénateur sa fiche (sous son matricule) avec ses
// mandats et ses votes du Sénat. `lierIdentifiant` range l'identifiant de l'autre
// chambre d'un élu réellement passé de l'une à l'autre : le contrôle
// `fiches_deux_chambres_sans_identifiant` exige ce lien, et l'ingestion AN des
// législatures passées retrouve ainsi la fiche au lieu d'en recréer une.
//
// `fusionnerFiches` fait l'inverse de la séparation : une même personne avec
// une fiche par chambre (contrôle `fiches_en_double_deux_chambres`) n'en garde
// qu'une, qui reçoit les votes, mandats et prises de parole de l'autre, et
// l'identifiant de la chambre quittée.
// =============================================================================

import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { normaliserNom } from '../utils/rapprochement-fiche';

const prisma = new PrismaClient();

type Chambre = 'assemblee' | 'senat';
const autre = (c: Chambre): Chambre => (c === 'assemblee' ? 'senat' : 'assemblee');

export interface SeparationResult {
  fiche: string;
  ficheSeparee: string;
  creee: boolean;
  mandats: number;
  votes: number;
  groupeRetabli: boolean;
  appliquee: boolean;
}

/** Slug de la fiche rendue : celui de la personne, suffixé du matricule s'il est pris. */
export function slugSepare(slug: string, sourceId: string, pris: boolean): string {
  return pris ? `${slug}-${sourceId.toLowerCase()}` : slug;
}

/**
 * Rend à l'homonyme de l'AUTRE chambre sa fiche : crée (ou retrouve) la fiche
 * `chambre autre / sourceId`, puis y déplace les mandats parlementaires et les
 * votes de cette chambre. Le reste (fonctions, interventions, amendements) est
 * vérifié : s'il en existe dans l'autre chambre, la séparation s'arrête, rien
 * n'est déplacé à l'aveugle.
 *
 * Sans `appliquer`, ne fait que compter.
 */
export async function separerHomonyme(opts: {
  slug: string;
  sourceId: string;
  appliquer: boolean;
}): Promise<SeparationResult> {
  const fiche = await prisma.parlementaire.findUnique({
    where: { slug: opts.slug },
    select: { id: true, slug: true, chambre: true, nom: true, prenom: true, sexe: true, groupeId: true, circonscriptionId: true },
  });
  if (!fiche) throw new Error(`Fiche introuvable : ${opts.slug}`);
  const chambre = fiche.chambre as Chambre;
  const cible = autre(chambre);

  // Données de l'autre chambre portées par la fiche.
  const [mandats, votesRows, autresRows] = await Promise.all([
    prisma.mandatParlementaire.findMany({
      where: { personneId: fiche.id, chambre: cible },
      orderBy: { dateDebut: 'desc' },
      select: { id: true, groupeId: true, circonscriptionId: true, dateDebut: true, dateFin: true },
    }),
    prisma.$queryRaw<{ votes: number }[]>`
      SELECT COUNT(*)::int AS votes FROM votes v JOIN scrutins s ON s.id = v.scrutin_id
      WHERE v.parlementaire_id = ${fiche.id} AND s.chambre = ${cible}`,
    prisma.$queryRaw<{ autres: number }[]>`
      SELECT ((SELECT COUNT(*) FROM interventions WHERE parlementaire_id = ${fiche.id} AND chambre = ${cible})
            + (SELECT COUNT(*) FROM amendements WHERE parlementaire_id = ${fiche.id} AND chambre = ${cible}))::int AS autres`,
  ]);
  const votes = votesRows[0]?.votes ?? 0;
  const autres = autresRows[0]?.autres ?? 0;
  if (mandats.length === 0) throw new Error(`${opts.slug} ne porte aucun mandat ${cible} : rien à séparer`);
  if (autres > 0) {
    throw new Error(
      `${opts.slug} porte ${autres} interventions ou amendements ${cible} : à examiner avant toute séparation`,
    );
  }

  const existante = await prisma.parlementaire.findFirst({
    where: { chambre: cible, sourceId: opts.sourceId },
    select: { id: true, slug: true },
  });
  const pris = !existante && (await prisma.parlementaire.findUnique({ where: { slug: fiche.slug }, select: { id: true } })) !== null;
  const slugCible = existante?.slug ?? slugSepare(fiche.slug, opts.sourceId, pris);

  // La fiche gardée affichait peut-être le groupe ou la circonscription de
  // l'homonyme : on les reprend de son dernier mandat dans sa propre chambre.
  const dernierPropre = await prisma.mandatParlementaire.findFirst({
    where: { personneId: fiche.id, chambre },
    orderBy: { dateDebut: 'desc' },
    select: { groupeId: true, circonscriptionId: true },
  });
  const groupesCible = new Set(mandats.map((m) => m.groupeId).filter(Boolean));
  const circosCible = new Set(mandats.map((m) => m.circonscriptionId).filter(Boolean));
  const groupeRetabli =
    (fiche.groupeId !== null && groupesCible.has(fiche.groupeId)) ||
    (fiche.circonscriptionId !== null && circosCible.has(fiche.circonscriptionId));

  const result: SeparationResult = {
    fiche: fiche.slug,
    ficheSeparee: slugCible,
    creee: !existante,
    mandats: mandats.length,
    votes,
    groupeRetabli,
    appliquee: false,
  };
  if (!opts.appliquer) return result;

  await prisma.$transaction(
    async (tx) => {
      const separee =
        existante ??
        (await tx.parlementaire.create({
          data: {
            slug: slugCible,
            chambre: cible,
            nom: fiche.nom,
            prenom: fiche.prenom,
            sexe: fiche.sexe,
            actif: false,
            sourceId: opts.sourceId,
            groupeId: mandats[0]!.groupeId,
            circonscriptionId: mandats[0]!.circonscriptionId,
          },
          select: { id: true, slug: true },
        }));
      await tx.mandatParlementaire.updateMany({
        where: { personneId: fiche.id, chambre: cible },
        data: { personneId: separee.id },
      });
      await tx.$executeRaw`
        UPDATE votes v SET parlementaire_id = ${separee.id}
        FROM scrutins s
        WHERE s.id = v.scrutin_id AND v.parlementaire_id = ${fiche.id} AND s.chambre = ${cible}`;
      if (groupeRetabli && dernierPropre) {
        await tx.parlementaire.update({
          where: { id: fiche.id },
          data: { groupeId: dernierPropre.groupeId, circonscriptionId: dernierPropre.circonscriptionId },
        });
      }
    },
    { timeout: 120_000 },
  );
  result.appliquee = true;
  logger.info(result, 'Homonymes séparés');
  return result;
}

export interface LiaisonResult {
  fiche: string;
  chambre: Chambre;
  sourceId: string;
  deja: boolean;
  appliquee: boolean;
}

/**
 * Range l'identifiant `sourceId` de la chambre `chambre` sur la fiche, pour un
 * élu réellement passé d'une chambre à l'autre. Refuse un identifiant déjà porté
 * par une autre fiche (source_id ou identifiants) : ce serait un homonyme.
 */
export async function lierIdentifiant(opts: {
  slug: string;
  chambre: Chambre;
  sourceId: string;
  appliquer: boolean;
}): Promise<LiaisonResult> {
  const fiche = await prisma.parlementaire.findUnique({
    where: { slug: opts.slug },
    select: { id: true, slug: true, chambre: true },
  });
  if (!fiche) throw new Error(`Fiche introuvable : ${opts.slug}`);
  if (fiche.chambre === opts.chambre) {
    throw new Error(`${opts.slug} est déjà une fiche ${opts.chambre} : son identifiant est source_id`);
  }
  const ailleurs = await prisma.parlementaire.findFirst({
    where: {
      id: { not: fiche.id },
      OR: [
        { chambre: opts.chambre, sourceId: opts.sourceId },
        { identifiants: { some: { chambre: opts.chambre, sourceId: opts.sourceId } } },
      ],
    },
    select: { slug: true },
  });
  if (ailleurs) throw new Error(`${opts.sourceId} est déjà porté par ${ailleurs.slug}`);

  const deja = await prisma.parlementaireIdentifiant.findFirst({
    where: { personneId: fiche.id, chambre: opts.chambre, sourceId: opts.sourceId },
    select: { id: true },
  });
  const result: LiaisonResult = { fiche: fiche.slug, chambre: opts.chambre, sourceId: opts.sourceId, deja: !!deja, appliquee: false };
  if (deja || !opts.appliquer) return result;
  await prisma.parlementaireIdentifiant.create({
    data: { personneId: fiche.id, chambre: opts.chambre, sourceId: opts.sourceId },
  });
  result.appliquee = true;
  return result;
}

export interface FicheAFusionner {
  id: string;
  slug: string;
  chambre: string;
  sourceId: string | null;
  prenom: string;
  nom: string;
  dateNaissance: Date | null;
  actif: boolean;
}

const jourDe = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Pourquoi `absorbee` ne peut pas être fondue dans `garder`, ou `null`. Les deux
 * fiches doivent être la même personne, avec les règles du rapprochement
 * (`ficheDeLAutreChambre`) : chambres différentes, même prénom, même nom, même
 * date de naissance. La fiche absorbée ne doit pas être active : la synchro de
 * sa chambre possède sa bio et son groupe, et la fiche gardée est celle de la
 * chambre où la personne siège ou a siégé en dernier.
 */
export function refusFusion(garder: FicheAFusionner, absorbee: FicheAFusionner): string | null {
  if (garder.id === absorbee.id) return 'une fiche ne se fond pas dans elle-même';
  if (garder.chambre === absorbee.chambre) return `deux fiches ${garder.chambre} : séparer ou comparer d'abord, pas fusionner`;
  if (normaliserNom(garder.prenom) !== normaliserNom(absorbee.prenom) || normaliserNom(garder.nom) !== normaliserNom(absorbee.nom)) {
    return `noms différents (${garder.prenom} ${garder.nom}, ${absorbee.prenom} ${absorbee.nom})`;
  }
  const naissance = jourDe(garder.dateNaissance);
  if (!naissance || naissance !== jourDe(absorbee.dateNaissance)) return 'dates de naissance absentes ou différentes';
  if (absorbee.actif) return `${absorbee.slug} est active : garder la fiche de la chambre où la personne siège`;
  if (!absorbee.sourceId) return `${absorbee.slug} n'a pas d'identifiant source à ranger`;
  return null;
}

/**
 * Tables où une ligne de l'absorbée peut répéter un fait déjà porté par la
 * fiche gardée (même scrutin, même réunion, même amendement, même
 * déclaration) : elle est retirée plutôt que déplacée, qui violerait
 * l'unicité. Égalité stricte, comme l'index unique : des clés nulles ne se
 * heurtent pas, les deux lignes restent. Toute autre collision annule la
 * fusion entière.
 */
const MEME_FAIT: Record<string, string[]> = {
  votes: ['scrutin_id'],
  reunion_participants: ['reunion_id'],
  '"_AmendementCosignataires"': ['"A"'],
  declarations_hatvp: ['type_document', 'date_depot'],
};

export interface FusionResult {
  garder: string;
  absorbee: string;
  /** « table.colonne » → lignes rattachées à la fiche gardée. */
  deplaces: Record<string, number>;
  /** table → lignes de l'absorbée retirées : le même fait était déjà sur la fiche gardée. */
  doublons: Record<string, number>;
  identifiant: string;
  appliquee: boolean;
}

class Simulation extends Error {
  constructor(readonly result: FusionResult) {
    super('simulation');
  }
}

/**
 * Fond la fiche `absorbee` dans la fiche `garder` (slugs), puis la supprime.
 *
 * Toutes les colonnes qui désignent une fiche sont lues dans le catalogue
 * (clés étrangères vers `parlementaires`) : une table ajoutée plus tard est
 * fusionnée sans qu'on y pense, et rien ne part avec la suppression par
 * cascade. L'identifiant source de l'absorbée est rangé dans
 * `parlementaires_identifiants` : les synchros de sa chambre retrouvent la
 * fiche gardée. Les champs vides de la fiche gardée (sexe, lieu de naissance,
 * profession, photo) sont complétés, jamais réécrits.
 *
 * Une seule transaction. Sans `appliquer`, la même transaction est jouée puis
 * annulée : la simulation compte exactement ce que la fusion ferait, et
 * échoue là où elle échouerait.
 */
export async function fusionnerFiches(opts: { garder: string; absorbee: string; appliquer: boolean }): Promise<FusionResult> {
  const select = { id: true, slug: true, chambre: true, sourceId: true, prenom: true, nom: true, dateNaissance: true, actif: true } as const;
  const [garder, absorbee] = await Promise.all([
    prisma.parlementaire.findUnique({ where: { slug: opts.garder }, select }),
    prisma.parlementaire.findUnique({ where: { slug: opts.absorbee }, select }),
  ]);
  if (!garder) throw new Error(`Fiche introuvable : ${opts.garder}`);
  if (!absorbee) throw new Error(`Fiche introuvable : ${opts.absorbee}`);
  const refus = refusFusion(garder, absorbee);
  if (refus) throw new Error(`Fusion refusée : ${refus}`);

  const result: FusionResult = {
    garder: garder.slug,
    absorbee: absorbee.slug,
    deplaces: {},
    doublons: {},
    identifiant: `${absorbee.chambre}:${absorbee.sourceId}`,
    appliquee: false,
  };

  try {
    await prisma.$transaction(
      async (tx) => {
        const range = await tx.parlementaireIdentifiant.findUnique({
          where: { chambre_sourceId: { chambre: absorbee.chambre, sourceId: absorbee.sourceId! } },
          select: { personneId: true },
        });
        if (range && range.personneId !== garder.id && range.personneId !== absorbee.id) {
          throw new Error(`${result.identifiant} est déjà rangé sur une troisième fiche`);
        }

        // Noms tirés du catalogue, jamais d'une saisie : déjà cités par regclass et quote_ident.
        const colonnes = await tx.$queryRaw<{ tab: string; col: string }[]>`
          SELECT c.conrelid::regclass::text AS tab, quote_ident(a.attname) AS col
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
          WHERE c.contype = 'f' AND c.confrelid = 'parlementaires'::regclass AND cardinality(c.conkey) = 1
          ORDER BY 1, 2`;

        for (const { tab, col } of colonnes) {
          const memeFait = MEME_FAIT[tab];
          if (memeFait) {
            const egal = memeFait.map((k) => `y.${k} = x.${k}`).join(' AND ');
            const retirees = await tx.$executeRawUnsafe(
              `DELETE FROM ${tab} x WHERE x.${col} = $1 AND EXISTS (SELECT 1 FROM ${tab} y WHERE y.${col} = $2 AND ${egal})`,
              absorbee.id,
              garder.id,
            );
            if (retirees > 0) result.doublons[tab] = retirees;
          }
          const deplacees = await tx.$executeRawUnsafe(`UPDATE ${tab} SET ${col} = $1 WHERE ${col} = $2`, garder.id, absorbee.id);
          if (deplacees > 0) result.deplaces[`${tab}.${col}`] = deplacees;
        }

        await tx.$executeRaw`
          UPDATE parlementaires g SET
            sexe = COALESCE(g.sexe, a.sexe),
            lieu_naissance = COALESCE(g.lieu_naissance, a.lieu_naissance),
            profession = COALESCE(g.profession, a.profession),
            photo_url = COALESCE(g.photo_url, a.photo_url)
          FROM parlementaires a
          WHERE g.id = ${garder.id} AND a.id = ${absorbee.id}`;
        await tx.parlementaire.delete({ where: { id: absorbee.id } });
        await tx.parlementaireIdentifiant.upsert({
          where: { chambre_sourceId: { chambre: absorbee.chambre, sourceId: absorbee.sourceId! } },
          create: { personneId: garder.id, chambre: absorbee.chambre, sourceId: absorbee.sourceId! },
          update: { personneId: garder.id },
        });

        if (!opts.appliquer) throw new Simulation(result);
      },
      { timeout: 300_000 },
    );
  } catch (e) {
    if (e instanceof Simulation) return e.result;
    throw e;
  }
  result.appliquee = true;
  logger.info(result, 'Fiches fusionnées');
  return result;
}

export async function deconnecter(): Promise<void> {
  await prisma.$disconnect();
}

