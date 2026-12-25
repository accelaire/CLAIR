// =============================================================================
// Le texte dont on parle : rattacher les prises de parole à leur dossier
// =============================================================================
//
// Le compte rendu de l'Assemblée déclare, sur chaque prise de parole, l'article
// discuté, l'amendement défendu, et le texte — mais le texte n'est qu'un numéro
// de dépôt : « 1364 ». Sur la fiche d'un député, le lecteur voyait donc
// « ARTICLE 2 · AMENDEMENT N° 512 » sans savoir de quelle loi il s'agit. C'était
// « Fin de vie ».
//
// POURQUOI À L'INGESTION ET PAS À LA LECTURE. Rien ne relie directement un
// numéro de texte à un dossier : la seule table qui porte les deux est
// `amendements`, dont le `texte_ref` (`PIONANR5L17BTC1364`) contient le numéro.
// Le résoudre à la volée oblige à balayer les 189 734 amendements au motif
// qu'aucun index ne peut servir une comparaison par la fin — mesuré à 5,8 s par
// requête. On le pose donc une fois, en base.
//
// DEUX SOURCES, PARCE QUE LES AMENDEMENTS NE COUVRENT QUE LA 17e. La table
// `amendements` ne porte de `texte_ref` de l'Assemblée que pour la législature
// en cours : les comptes rendus des 15e et 16e citent 703 numéros de texte dont
// aucun n'y figure, et le rattachement n'en résolvait donc pas un seul. Le
// `source_data` des dossiers, lui, contient l'arbre des actes législatifs et
// ses références de documents — 3 102 sur 2 417 dossiers de la 15e, 1 803 sur
// 1 384 de la 16e. C'est la même correspondance, disponible sans rien
// retélécharger.
//
// LA CLÉ EST (LÉGISLATURE, NUMÉRO), JAMAIS LE NUMÉRO SEUL. Les numéros de dépôt
// repartent de 1 à chaque législature : le texte n° 1364 existe en 15e, en 16e
// et en 17e. Chercher sur le numéro nu, c'est le piège qui avait déjà rattaché
// 531 scrutins des 15e et 16e à des amendements de la 17e. La législature se lit
// sur la référence elle-même (`PIONANR5L15B1234`) et, côté prise de parole, sur
// l'identifiant de son compte rendu (`CRSANR5L15S2018O1N001`).
//
// CE QUE ÇA NE COUVRE PAS. Les textes dont aucun document n'est référencé :
// textes du Sénat, textes anciens. Le compte rendu garde alors son numéro et la
// page l'affiche tel quel plutôt que d'inventer un titre.
// =============================================================================

import { PrismaClient, Prisma } from '@prisma/client';
import { logger } from '../utils/logger';
import { CTE_LEGISLATURES_DOSSIER, dossierValantPour } from '../utils/legislatures-dossier';
import { lierParOrdreDuJour, type ResultatOrdreDuJour } from './link-interventions-ordre-du-jour';

const prisma = new PrismaClient();

export interface OptionsLienInterventionsDossiers {
  /** Ne rien écrire ; dire ce qui serait posé. */
  dryRun?: boolean;
}

export interface ResultatLienInterventionsDossiers {
  /** Numéros de texte distincts que les comptes rendus mentionnent. */
  numerosVus: number;
  /** Numéros pour lesquels un dossier a pu être nommé. */
  numerosResolus: number;
  /** Prises de parole qui ont reçu leur dossier, ou un autre que le leur. */
  interventions: number;
  /** Parmi elles, celles qui portaient déjà un dossier — et le mauvais. */
  corrigees: number;
  /** Liens vers le dossier d'une autre législature, effacés faute de mieux. */
  effaces: number;
  /**
   * Les prises de parole SANS numéro de texte, rattachées par le point
   * d'ordre du jour où elles tombent (link-interventions-ordre-du-jour.ts).
   */
  ordreDuJour?: ResultatOrdreDuJour;
}

/**
 * Le numéro de dépôt contenu dans une référence de texte de l'Assemblée.
 *
 * `PIONANR5L17BTC1364` → `1364`. Le `TC` marque le texte de la commission,
 * qui porte le même numéro que le texte initial : les deux mènent au même
 * dossier, et le compte rendu ne distingue pas lequel il discute.
 */
export function numeroDuTexte(texteRef: string | null | undefined): string | null {
  if (!texteRef) return null;
  const m = /(?:BTC|B)(\d+)$/u.exec(texteRef);
  return m ? m[1]! : null;
}

/** La clé d'un texte : sa législature et son numéro de dépôt, jamais l'un sans l'autre. */
export function cleDuTexte(legislature: string | number, numero: string): string {
  return `${legislature}/${numero}`;
}

/** Un numéro de dépôt et le seul dossier qu'il désigne dans sa législature. */
export interface TexteVersDossier {
  legislature: string;
  numero: string;
  dossier_id: string;
}

/**
 * `legislatures_dossier` (utils/legislatures-dossier-sql.ts), lu une fois et
 * rejoué tel quel dans les requêtes de la passe. Le calculer balaie le JSON de
 * tous les dossiers, et la passe en a besoin trois fois.
 */
async function chargerLegislaturesDossier(): Promise<Prisma.Sql> {
  const lignes = await prisma.$queryRaw<Array<{ dossier_id: string; legislature: number }>>`
    WITH ${CTE_LEGISLATURES_DOSSIER} SELECT dossier_id, legislature FROM legislatures_dossier
  `;
  return Prisma.sql`legislatures_dossier AS MATERIALIZED (
    SELECT * FROM unnest(${lignes.map((l) => l.dossier_id)}::text[], ${lignes.map((l) => l.legislature)}::int[])
      AS l(dossier_id, legislature)
  )`;
}

/**
 * La correspondance (législature, numéro) → dossier, LUE UNE FOIS. Le
 * dénombrement, la réécriture et la passe par l'ordre du jour la recalculaient
 * chacun, et l'étape prenait sept à huit minutes par nuit en décembre 2026.
 *
 * Deux sources complémentaires : les références de texte portées par les
 * amendements, et celles que l'arbre des actes législatifs de chaque dossier
 * contient — ce sont elles qui rendent les 15e et 16e législatures résolvables.
 * Une clé menant à plusieurs dossiers n'est pas retenue : mieux vaut un numéro
 * nu qu'un titre faux, comme pour les orateurs homonymes.
 */
async function chargerCorrespondance(legislaturesDossier: Prisma.Sql): Promise<TexteVersDossier[]> {
  return prisma.$queryRaw<TexteVersDossier[]>`
  WITH ${legislaturesDossier},
  -- Dédoublonner AVANT les expressions régulières : quelques milliers de
  -- couples au lieu de centaines de milliers d'amendements.
  par_amendement AS (
    SELECT DISTINCT
           substring(a.texte_ref from 'ANR5L([0-9]+)B') AS legislature,
           substring(a.texte_ref from 'B(?:TC)?([0-9]+)$') AS numero,
           a.dossier_id
    FROM (
      SELECT DISTINCT texte_ref, dossier_id
      FROM amendements
      WHERE texte_ref IS NOT NULL AND dossier_id IS NOT NULL
    ) a
    WHERE a.texte_ref ~ 'ANR5L[0-9]+B(?:TC)?[0-9]+$'
  ),
  par_dossier AS (
    SELECT DISTINCT
           substring(r.ref from 'ANR5L([0-9]+)B') AS legislature,
           substring(r.ref from 'B(?:TC)?([0-9]+)$') AS numero,
           d.id AS dossier_id
    FROM dossiers_legislatifs d,
         LATERAL regexp_matches(d.source_data::text, '([A-Z]+ANR5L[0-9]+B(?:TC)?[0-9]+)', 'g') AS m(parts),
         LATERAL (SELECT m.parts[1]) AS r(ref)
    WHERE d.source_data IS NOT NULL
  ),
  candidats AS (
    SELECT * FROM par_amendement
    UNION
    SELECT * FROM par_dossier
  ),
  -- Une référence ne mène qu'à un dossier qui vaut pour sa législature :
  -- celui de son identifiant, ou un dossier poursuivi qui cite des textes de
  -- cette législature (utils/legislatures-dossier.ts). 518 amendements de la
  -- 17e rattachés à « Bioéthique » (15e) faisaient pointer vers ce dossier les
  -- débats de la 17e sur les mêmes numéros ; « Bioéthique » ne cite aucun
  -- texte de la 17e et reste écarté.
  coherents AS (
    SELECT c.*
    FROM candidats c
    JOIN dossiers_legislatifs d ON d.id = c.dossier_id
    WHERE ${dossierValantPour('d', "c.legislature::int")}
  )
  SELECT legislature, numero, min(dossier_id) AS dossier_id
  FROM coherents
  GROUP BY legislature, numero
  HAVING count(DISTINCT dossier_id) = 1
  `;
}

/** La correspondance déjà lue, prête à être jointe : le rattachement reste une jointure, pas une boucle. */
function correspondanceEnSql(lignes: readonly TexteVersDossier[]): Prisma.Sql {
  return Prisma.sql`
    SELECT * FROM unnest(
      ${lignes.map((l) => l.legislature)}::text[],
      ${lignes.map((l) => l.numero)}::text[],
      ${lignes.map((l) => l.dossier_id)}::text[]
    ) AS c(legislature, numero, dossier_id)
  `;
}

export async function lierInterventionsAuxDossiers(
  options: OptionsLienInterventionsDossiers = {}
): Promise<ResultatLienInterventionsDossiers> {
  const legislaturesDossier = await chargerLegislaturesDossier();
  const correspondance = await chargerCorrespondance(legislaturesDossier);
  const correspondanceSql = correspondanceEnSql(correspondance);

  // UNE SEULE PASSE, PAS UNE PAR NUMÉRO. La version précédente lançait un
  // `updateMany` par numéro de texte en s'annonçant couverte par « l'index sur
  // texte_numero » — cet index n'existe pas. Chacune des 480 mises à jour
  // balayait donc les 1,4 million de lignes de la table, depuis un poste
  // distant. La correspondance est une jointure : on la joint.
  //
  // La jointure est à GAUCHE, et c'est tout l'intérêt de ce dénombrement. Une
  // jointure interne ne rend que des numéros résolus : compter « vus » et
  // « résolus » dessus donnait deux fois le même nombre, et le rapport
  // annonçait 100 % de couverture quoi qu'il arrive — précisément le chiffre
  // censé signaler une régression du rattachement.
  const aFaire = await prisma.$queryRaw<
    Array<{
      legislature: string | null;
      vus: bigint;
      resolus: bigint;
      interventions: bigint;
      corrigees: bigint;
      effaces: bigint;
    }>
  >`
    WITH ${legislaturesDossier}, correspondance AS (${correspondanceSql})
    SELECT substring(i.seance_uid from 'CRSANR5L([0-9]+)') AS legislature,
           count(DISTINCT i.texte_numero) AS vus,
           count(DISTINCT c.numero) AS resolus,
           count(*) FILTER (WHERE i.dossier_id IS DISTINCT FROM c.dossier_id
                              AND c.numero IS NOT NULL) AS interventions,
           count(*) FILTER (WHERE i.dossier_id <> c.dossier_id) AS corrigees,
           -- Ce que l'effacement final retirera : un lien vers une autre
           -- législature que la correspondance ne remplace pas.
           count(*) FILTER (WHERE c.numero IS NULL
                              AND i.chambre = 'assemblee'
                              AND d.uid LIKE 'DLR5L%'
                              AND NOT ${dossierValantPour('d', "substring(i.seance_uid from 'CRSANR5L([0-9]+)')::int")}) AS effaces
    FROM interventions i
    LEFT JOIN correspondance c
      ON c.numero = i.texte_numero
     AND c.legislature = substring(i.seance_uid from 'CRSANR5L([0-9]+)')
    LEFT JOIN dossiers_legislatifs d ON d.id = i.dossier_id
    WHERE i.texte_numero IS NOT NULL
    GROUP BY 1
  `;

  const resultat: ResultatLienInterventionsDossiers = {
    numerosVus: aFaire.reduce((n, l) => n + Number(l.vus), 0),
    numerosResolus: aFaire.reduce((n, l) => n + Number(l.resolus), 0),
    interventions: aFaire.reduce((n, l) => n + Number(l.interventions), 0),
    corrigees: aFaire.reduce((n, l) => n + Number(l.corrigees), 0),
    effaces: aFaire.reduce((n, l) => n + Number(l.effaces), 0),
  };

  if (options.dryRun) {
    resultat.ordreDuJour = await lierParOrdreDuJour(correspondance, { dryRun: true });
    logger.info(resultat, 'Rattachement des prises de parole à leur dossier (simulation)');
    return resultat;
  }

  // La législature est comparée des deux côtés : les numéros de dépôt repartent
  // de 1 à chaque législature, et le texte n° 1364 existe en 15e, en 16e ET en
  // 17e. C'est le piège qui avait rattaché 531 scrutins des 15e et 16e à des
  // amendements de la 17e.
  //
  // LA PASSE CONVERGE, ELLE NE SE CONTENTE PAS DE COMBLER. Elle n'écrivait que
  // là où le dossier était vide : les liens posés par une version antérieure,
  // sans garde de législature, n'étaient donc jamais revus. 53 093 prises de
  // parole des 15e et 16e restaient rattachées à des dossiers d'une AUTRE
  // législature — « Fin de vie » (17e) portait les débats de 2019 sur
  // l'engagement dans la vie locale. On réécrit donc tout lien qui diffère de
  // la correspondance, et seulement ceux-là.
  //
  // Un lien que la correspondance ne sait plus nommer (numéro devenu ambigu)
  // est laissé tel quel : l'effacer chaque nuit ferait dépendre les fiches d'un
  // `source_data` momentanément incomplet. Sauf s'il mène à une autre
  // législature : celui-là est faux quoi qu'en dise la source (voir plus bas).
  const modifiees = await prisma.$executeRaw`
    WITH correspondance AS (${correspondanceSql})
    UPDATE interventions i
    SET dossier_id = c.dossier_id
    FROM correspondance c
    WHERE c.numero = i.texte_numero
      AND c.legislature = substring(i.seance_uid from 'CRSANR5L([0-9]+)')
      AND i.texte_numero IS NOT NULL
      AND i.dossier_id IS DISTINCT FROM c.dossier_id
  `;
  resultat.interventions = modifiees;

  // Ce qui reste rattaché au dossier d'une autre législature n'a pas de bon
  // dossier connu : un numéro nu vaut mieux qu'un titre faux. La législature
  // du compte rendu se lit sur son uid ; un dossier vaut pour la sienne et pour
  // celles des textes qu'il cite (dossier poursuivi, utils/legislatures-dossier.ts).
  resultat.effaces = await prisma.$executeRaw`
    WITH ${legislaturesDossier}
    UPDATE interventions i
    SET dossier_id = NULL
    FROM dossiers_legislatifs d
    WHERE d.id = i.dossier_id
      AND i.chambre = 'assemblee'
      AND i.seance_uid LIKE 'CRSANR5L%'
      AND d.uid LIKE 'DLR5L%'
      AND NOT ${dossierValantPour('d', "substring(i.seance_uid from 'CRSANR5L([0-9]+)')::int")}
  `;

  // Les prises sans numéro, par le numéro de l'annonce qui ouvre leur point.
  resultat.ordreDuJour = await lierParOrdreDuJour(correspondance);

  logger.info(resultat, 'Rattachement des prises de parole à leur dossier terminé');
  return resultat;
}
