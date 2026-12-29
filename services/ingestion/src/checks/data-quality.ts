// =============================================================================
// Data Quality Checks — Invariants & Threshold-based regression detection
// =============================================================================

import { cleMotion, dossierMotionSansReferences } from '../utils/motions-censure';
import { CATEGORIES_HATVP, cleCategorie } from '../sources/hatvp/categories';
import pLimit from 'p-limit';
import { PrismaClient } from '@prisma/client';
import { LEGISLATURE_AN_COURANTE } from '../workers/mandats';
import { ORGANES_AN_HORS_MANDAT } from '../workers/mandats-an-sortants';
import { VERSION_DETECTION, VERSION_DETECTION_TITRES, VERSION_DETECTION_RESUMES } from '../utils/version-renvois-legi';
import { CTE_LEGISLATURES_DOSSIER_SQL, CTE_TEXTE_DU_DOSSIER_SQL, dossierValantPourSql } from '../utils/legislatures-dossier-sql';
import { QUALITE_GOUVERNEMENT_SQL } from '../utils/interventions';
import {
  AMENDEMENTS_SENAT_AVANT_SESSION_DU_DOSSIER_SQL,
  AMENDEMENTS_SENAT_HORS_DOSSIER_DU_TEXTE_SQL,
  LIENS_SENAT_APRES_LE_VOTE_SQL,
  LIENS_SENAT_HORS_DOSSIER_DU_TEXTE_SQL,
} from '../utils/textes-senat-sql';
import {
  AMENDEMENTS_COMMISSION_SENAT_RECENTS_SQL,
  AMENDEMENTS_SENAT_EN_DOUBLE_SQL,
  AMENDEMENTS_SENAT_UID_INSTABLE_SQL,
} from '../utils/uid-amendement-senat';
import { pairesContredites, type PaireContredite } from '../workers/orateurs-an';

// Les contrôles sont des requêtes texte : les fragments SQL partagés y entrent
// tels quels (legislatures-dossier-sql.ts, sans import de Prisma).
const AVEC_LEGISLATURES = `WITH ${CTE_LEGISLATURES_DOSSIER_SQL}`;
const valantPour = dossierValantPourSql;

// =============================================================================
// Périmètre des taux de liaison
// =============================================================================
//
// Dossiers et amendements ne sont ingérés que pour la législature courante (AN)
// et le Sénat. Les scrutins des législatures historiques (15, 16) existent en
// base sans dossier ni amendement associé : les compter au dénominateur ferait
// mesurer le *périmètre d'ingestion* au lieu de la *qualité de liaison*.
// On restreint donc ces deux taux au périmètre où les sources liées existent.
// Voir SPEC-MULTI-LEGISLATURES.md (ticket #13).
const SCRUTINS_PERIMETRE_LIE = `(s.chambre = 'senat' OR s.legislature = ${LEGISLATURE_AN_COURANTE})`;

// Sessions Sénat pour lesquelles on ingère ET enrichit les amendements (période courante).
// Les scrutins historiques (< cette borne) n'ont AUCUN amendement en base — la source ne
// remonte pas si loin — donc les compter fausserait le taux de liaison. Borne PLANCHER
// stable : contrairement à `LEGISLATURE_AN_COURANTE`, elle ne s'incrémente jamais (les
// sessions futures 2025, 2026… sont toutes >= à ce plancher). Les dossiers, eux, se lient
// sur tout l'historique : scrutins ET dossiers Sénat sont ingérés sur la même fenêtre
// (`SENAT_SESSION_MIN`, cf. workers/mandats), donc leur taux n'a pas besoin de ce
// périmètre — à surveiller au premier run couvrant les sessions antérieures à 2020.
const SENAT_SESSION_AMENDEMENTS_MIN = '2024';

/**
 * Un nom comparé comme le fait `normaliserNom` (gouvernements-client) : sans
 * casse, accents ni ponctuation. Sans l'extension `unaccent`, absente des bases
 * locales : les lettres accentuées sont ramenées à la main.
 */
function normaliserSql(colonne: string): string {
  const accents = 'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝàáâãäåçèéêëìíîïñòóôõöùúûüýÿ';
  const sansAccents = 'AAAAAACEEEEIIIINOOOOOUUUUYaaaaaaceeeeiiiinooooouuuuyy';
  return `btrim(regexp_replace(lower(translate(${colonne}, '${accents}', '${sansAccents}')), '[^a-z0-9]+', ' ', 'g'))`;
}

// Périmètre des vérifications qui comparent les AMENDEMENTS liés à un scrutin.
// Au Sénat, il faut en plus borner aux sessions dont les amendements sont ingérés :
// les scrutins antérieurs n'ont AUCUN amendement en base, donc les compter revient
// à mesurer le périmètre d'ingestion et non la qualité du rattachement.
const SCRUTINS_PERIMETRE_AMENDEMENTS =
  `((s.chambre = 'senat' AND s.session >= '${SENAT_SESSION_AMENDEMENTS_MIN}') OR s.legislature = ${LEGISLATURE_AN_COURANTE})`;

// Catégories HATVP connues, sous la forme que donne `normaliserSql` : apostrophes et
// accents varient d'une ligne à l'autre du registre.
const CATEGORIES_SQL = Object.keys(CATEGORIES_HATVP)
  .map((libelle) => `'${cleCategorie(libelle).replace(/[^a-z0-9]+/g, ' ').trim()}'`)
  .join(', ');

// =============================================================================
// Types
// =============================================================================

export interface ThresholdConfig {
  type: 'invariant' | 'threshold';
  label: string;
  min: number;
  max?: number;
  query: string;
}

export interface CheckResult {
  key: string;
  label: string;
  type: 'invariant' | 'threshold';
  expected: string;
  actual: number;
  passed: boolean;
}

export interface MultiAmendmentMismatch {
  scrutinId: string;
  chambre: string;
  expectedNumeros: string[];
  linkedNumeros: string[];
  missingNumeros: string[];
  extraNumeros: string[];
}

export interface MultiAmendmentChambreStats {
  total: number;
  correct: number;
  incorrect: number;
}

export interface MultiAmendmentReport {
  total: number;
  correct: number;
  incorrect: number;
  byChambre: Record<string, MultiAmendmentChambreStats>;
  mismatches: MultiAmendmentMismatch[];
}

export interface SujetLiensFamilleStats {
  totalLinks: number;
  sujetsCovered: number;
  coverageRate: number; // % de sujets actifs portant ≥1 lien de cette famille
}

export interface SujetLiensDeadLinkSample {
  sampled: number; // liens tirés au sort
  checked: number; // liens ayant renvoyé une réponse HTTP
  dead: number;    // réponses >= 400
  deadUrls: string[];
}

export interface SujetLiensReport {
  available: boolean; // false si la table n'existe pas encore (migration non appliquée)
  sujetsTotal: number;
  construction: SujetLiensFamilleStats;
  contexte: SujetLiensFamilleStats;
  deadLinks: SujetLiensDeadLinkSample | null; // null si le check HTTP n'a pas été demandé
}

export interface MaireEnExercice {
  slug: string;
  chambre: string;
  libelle: string;
  sourceDate: Date;
}

/**
 * Parlementaires en exercice affichés avec une mairie. Le cumul n'est légal que
 * le temps d'un recours : la liste est courte, change, et se relit à l'œil.
 */
async function mairesEnExercice(prisma: PrismaClient): Promise<MaireEnExercice[]> {
  const lignes = await prisma.mandatLocal.findMany({
    where: { famille: 'commune', role: 'maire', disparuLe: null, reserve: null, parlementaire: { actif: true } },
    select: { libelle: true, sourceDate: true, parlementaire: { select: { slug: true, chambre: true } } },
    orderBy: { parlementaire: { slug: 'asc' } },
  });
  return lignes.map((l) => ({ slug: l.parlementaire.slug, chambre: l.parlementaire.chambre, libelle: l.libelle, sourceDate: l.sourceDate }));
}

export interface QualityReport {
  results: CheckResult[];
  multiAmendment: MultiAmendmentReport;
  sujetLiens: SujetLiensReport;
  /** null si la vérification HTTP des photos n'a pas été demandée */
  photos: PhotosHttpReport | null;
  /** Détail de l'invariant interventions_orateur_contredit */
  orateursContredits: PaireContredite[];
  /** Parlementaires en exercice affichés avec une mairie : la liste à relire (#198) */
  mairesEnExercice: MaireEnExercice[];
  passed: boolean;
  invariantsPassed: boolean;
  thresholdsPassed: boolean;
  duration: string;
}

// =============================================================================
// THRESHOLDS — Hardcoded quality checks
// =============================================================================

export const THRESHOLDS: Record<string, ThresholdConfig> = {
  // ---- Invariants (0 tolérance) ----
  orphan_votes: {
    type: 'invariant',
    label: 'Votes sans scrutin valide',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM votes v LEFT JOIN scrutins s ON v.scrutin_id = s.id WHERE s.id IS NULL`,
  },
  scrutins_without_votes: {
    type: 'invariant',
    label: 'Scrutins sans aucun vote (hors Congrès)',
    min: 0,
    max: 0,
    // Les scrutins du Congrès (députés et sénateurs réunis à Versailles) sont
    // publiés par l'AN sous un uid `VTCG…` avec leurs totaux, mais SANS aucun
    // vote nominatif : la source ne contient pas de liste de votants. Ce n'est
    // ni une perte à l'ingestion ni un scrutin cassé, rien à réparer.
    // Seul cas en base au 2026-10-07 : VTCGR5L16V1, révision constitutionnelle
    // sur l'IVG du 4 mars 2024 (780 pour, 72 contre), ramené par le backfill de
    // la 16e. Il cassait l'invariant depuis le 23/09 et on le redécouvrait à
    // chaque contrôle. Depuis le 16/12/2026, les votes du Congrès ont leur
    // propre chambre (`congres`) : l'exclusion ne peut pas masquer un scrutin de
    // l'AN ni du Sénat, et `scrutins_congres_hors_de_leur_chambre` garantit que
    // seul un uid `VTCG…` y entre.
    //
    // Les scrutins aux votes incomplets (14e, dissidents seuls) n'écrivent
    // aucun vote par construction : `scrutins_votes_incomplets_hors_regle`
    // les contrôle.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE NOT EXISTS (SELECT 1 FROM votes v WHERE v.scrutin_id = s.id)
        AND s.chambre <> 'congres'
        AND s.votes_complets`,
  },
  scrutins_votes_incomplets_hors_regle: {
    type: 'invariant',
    label: 'Scrutins aux votes incomplets hors de la 14e d’avant mars 2014, sans ventilation publiée ou avec des votes écrits',
    min: 0,
    max: 0,
    // De juillet 2012 à février 2014, l'Assemblée ne publiait pour un scrutin
    // ordinaire que la position des groupes et leurs dissidents (710 scrutins,
    // du 17/07/2012 au 26/02/2014). Ces scrutins n'écrivent aucun vote, pour ne
    // pas fausser présence, loyauté et majorités de groupe calculées depuis
    // `votes`, et gardent ce qui est publié dans `ventilation_publiee`.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE (NOT s.votes_complets AND (
              s.chambre <> 'assemblee' OR s.legislature IS DISTINCT FROM 14
              OR s.date >= DATE '2014-03-01'
              OR s.ventilation_publiee IS NULL
              OR EXISTS (SELECT 1 FROM votes v WHERE v.scrutin_id = s.id)))
         OR (s.votes_complets AND s.ventilation_publiee IS NOT NULL)`,
  },
  scrutins_an_14_incomplets: {
    type: 'invariant',
    label: 'Scrutins de la 14e : ni absents ni tous les 1 354 (dont 710 aux votes incomplets)',
    min: 0,
    max: 0,
    // Archive figée en mars 2018 : 1 354 scrutins, du 03/07/2012 au 24/11/2016
    // (l'Assemblée n'en publie aucun après), 710 à dissidents seuls.
    query: `SELECT CASE WHEN (COUNT(*), COUNT(*) FILTER (WHERE NOT votes_complets)) IN ((0, 0), (1354, 710))
      THEN 0 ELSE 1 END AS value
      FROM scrutins WHERE chambre = 'assemblee' AND legislature = 14`,
  },
  ventilation_groupes_inconnus: {
    type: 'invariant',
    label: 'Groupes de la ventilation publiée d’un scrutin sans ligne dans groupes_politiques',
    min: 0,
    max: 0,
    // La page du scrutin affiche la ventilation sous le nom du groupe : un groupe
    // de courte durée (R-UMP, novembre 2012 - janvier 2013) n'a de ligne que si
    // la passe des députés de sa législature l'a créé.
    query: `SELECT COUNT(DISTINCT g->>'organeRef')::int AS value
      FROM scrutins s, jsonb_array_elements(s.ventilation_publiee->'groupes') g
      WHERE NOT s.votes_complets
        AND NOT EXISTS (SELECT 1 FROM groupes_politiques gp
                        WHERE gp.chambre = 'assemblee' AND gp.source_id = g->>'organeRef')`,
  },
  ventilation_votants_sans_fiche: {
    type: 'invariant',
    label: 'Votants nommés par la ventilation publiée d’un scrutin sans fiche',
    min: 0,
    max: 0,
    // Dissidents et non-votants : leur fiche par l'identifiant de l'Assemblée,
    // celui de la fiche ou celui qu'elle a conservé (député devenu sénateur).
    query: `WITH refs AS (
        SELECT DISTINCT r AS ref
        FROM scrutins s, jsonb_array_elements(s.ventilation_publiee->'groupes') g,
          LATERAL (
            SELECT jsonb_array_elements_text(g->'dissidents'->'pour')
            UNION ALL SELECT jsonb_array_elements_text(g->'dissidents'->'contre')
            UNION ALL SELECT jsonb_array_elements_text(g->'dissidents'->'abstention')
            UNION ALL SELECT nv->>'acteurRef' FROM jsonb_array_elements(g->'nonVotants') nv
          ) x(r)
        WHERE NOT s.votes_complets
      )
      SELECT COUNT(*)::int AS value FROM refs
      WHERE NOT EXISTS (SELECT 1 FROM parlementaires p WHERE p.chambre = 'assemblee' AND p.source_id = refs.ref)
        AND NOT EXISTS (SELECT 1 FROM parlementaires_identifiants pi WHERE pi.chambre = 'assemblee' AND pi.source_id = refs.ref)`,
  },
  scrutins_congres_hors_de_leur_chambre: {
    type: 'invariant',
    label: 'Votes du Congrès (uid VTCG) hors de la chambre « congres », ou autre scrutin dans cette chambre',
    min: 0,
    max: 0,
    // L'archive des scrutins de l'AN publie les votes du Congrès avec leur propre
    // numérotation. Rangé sous `assemblee`, le vote du 04/03/2024 (VTCGR5L16V1,
    // n° 1) avait la clé unique du scrutin n° 1 de l'AN en 16e et l'écrasait :
    // une motion de censure de juillet 2022 avait disparu, votes compris.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE (s.source_url LIKE '%/scrutins/VTCG%') <> (s.chambre = 'congres')`,
  },
  scrutins_congres_sans_dossier: {
    type: 'invariant',
    label: 'Votes du Congrès sans dossier (rattachés par la séance de la décision du Congrès)',
    min: 0,
    max: 0,
    // Le dossier ne cite pas le vote du Congrès dans ses `voteRefs` : sans le
    // rattachement par la séance (`relinkScrutinsParVoteRefs`), le vote final
    // d'une révision constitutionnelle n'apparaissait pas sur son dossier.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE s.chambre = 'congres' AND s.dossier_id IS NULL`,
  },
  duplicate_scrutins: {
    type: 'invariant',
    label: 'Doublons scrutins (numero+chambre+session)',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM (SELECT numero, chambre, session FROM scrutins GROUP BY numero, chambre, session HAVING COUNT(*) > 1) sub`,
  },
  duplicate_amendements: {
    type: 'invariant',
    label: 'Doublons amendements (uid)',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM (SELECT uid FROM amendements GROUP BY uid HAVING COUNT(*) > 1) sub`,
  },
  interventions_senat_rang_en_double: {
    type: 'invariant',
    label: 'Prises du Sénat empilées sur un même rang de séance',
    min: 0,
    max: 0,
    // Le Sénat ne numérote pas ses interventions : leur identité est le rang de
    // la prise dans la journée, figé dans `source_uid`. Deux lignes sur un même
    // rang signalent que la clé n'a pas joué — c'est ainsi que la republication
    // des comptes rendus révisés avait empilé 10 454 lignes sur 64 journées,
    // une copie de plus à chaque nuit de relecture.
    query: `SELECT COUNT(*)::int AS value FROM (SELECT seance_id, ordre FROM interventions WHERE chambre = 'senat' AND seance_id IS NOT NULL GROUP BY seance_id, ordre HAVING COUNT(*) > 1) sub`,
  },
  interventions_senat_lien_analytique: {
    type: 'invariant',
    label: 'Prises du Sénat liées au compte rendu analytique au lieu de l’intégral',
    min: 0,
    max: 0,
    // L'ancre `par_N` d'une prise est celle du compte rendu intégral, d'où elle
    // est lue. Le compte rendu analytique (`/cra/`) numérote d'autres
    // paragraphes : le lien y ouvrait un autre débat. Les 318 661 prises en
    // base pointaient l'analytique jusqu'à la migration 20261130000000. ~14 s.
    query: `SELECT COUNT(*)::int AS value FROM interventions WHERE chambre = 'senat' AND source_url LIKE 'https://www.senat.fr/cra/%'`,
  },
  interventions_an_rang_en_double: {
    type: 'invariant',
    label: 'Séances de l’Assemblée où deux prises de parole partagent un rang',
    min: 0,
    max: 0,
    // Le rang d'une prise (`ordre_absolu`) donne l'ordre de lecture de la
    // séance : page de la séance, échange d'une question au Gouvernement,
    // débat d'un scrutin. Dans 980 comptes rendus de la 15e législature et 2 de
    // la 17e, `ordre_absolu_seance` ne suivait pas le document, et dans 613
    // d'entre eux il se répétait ; la lecture prend alors le rang dans le
    // document (`ordreDeLecture`), relue en prod le 30/11/2026. Un rang répété
    // dit qu'une séance a échappé à la correction.
    // 24 s en prod (29/11/2026), deux fois moins qu'un COUNT(DISTINCT) par séance.
    query: `SELECT COUNT(DISTINCT seance_uid)::int AS value FROM (SELECT seance_uid FROM interventions WHERE chambre = 'assemblee' AND seance_uid IS NOT NULL AND ordre_absolu IS NOT NULL GROUP BY seance_uid, ordre_absolu HAVING COUNT(*) > 1) sub`,
  },
  tables_sans_horodatage: {
    type: 'invariant',
    label: 'Tables sans updated_at tenu par la base',
    min: 0,
    max: 0,
    // `updated_at` n'a de sens que si le trigger de `prisma/triggers.sql` le
    // tient : sans lui, la colonne reste à sa date d'insertion et un client qui
    // synchronise par `updated_at` (Data for Good) manque toutes les
    // modifications, sans que rien ne le signale. Deux façons d'y arriver :
    // une table ajoutée au schéma sans son trigger dans une migration, ou une
    // base montée par `prisma db push` sans `db:triggers`. Les tables M:N
    // implicites de Prisma (`_…`) n'ont pas la colonne : leurs changements
    // datent leur parent (invariant suivant).
    query: `SELECT COUNT(*)::int AS value
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = current_schema() AND c.relkind = 'r'
              AND left(c.relname, 1) <> '_'
              AND (
                NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = c.oid AND a.attname = 'updated_at' AND NOT a.attisdropped)
                OR NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                               WHERE t.tgrelid = c.oid AND p.proname = 'clair_set_updated_at' AND t.tgenabled <> 'D')
              )`,
  },
  liaisons_sans_propagation: {
    type: 'invariant',
    label: 'Liaisons qui ne datent pas leur parent',
    min: 0,
    max: 0,
    // Une liaison qui change (cosignataire ajouté, secteur retiré…) doit faire
    // bouger l'`updated_at` de son parent : trois triggers par parent
    // (insertion, mise à jour, suppression), cf. `prisma/triggers.sql`.
    query: `SELECT COUNT(*)::int AS value
            FROM (VALUES ('_AmendementCosignataires', 3), ('_AmendementToScrutin', 6),
                         ('lobbyistes_secteurs', 3), ('reunion_participants', 3)) e(t, n)
            WHERE (SELECT COUNT(*) FROM pg_trigger tg JOIN pg_proc p ON p.oid = tg.tgfoid
                   WHERE tg.tgrelid = to_regclass(quote_ident(e.t)) AND p.proname = 'clair_touch_parent'
                     AND tg.tgenabled <> 'D') < e.n`,
  },
  parlementaires_without_groupe: {
    type: 'invariant',
    label: 'Parlementaires actifs sans groupe',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM parlementaires WHERE actif = true AND groupe_id IS NULL`,
  },
  cross_chamber_links: {
    type: 'invariant',
    label: 'Liens scrutin-dossier inter-chambres',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM scrutins s JOIN dossiers_legislatifs d ON s.dossier_id = d.id WHERE (s.chambre = 'assemblee' AND d.uid LIKE 'SENAT%') OR (s.chambre = 'senat' AND d.uid NOT LIKE 'SENAT%')`,
  },
  cross_legislature_links: {
    type: 'invariant',
    label: 'Liens scrutin-dossier inter-législatures (AN)',
    min: 0,
    max: 0,
    // Un scrutin AN ne peut appartenir qu'à un dossier qui vaut pour sa
    // législature : le sien, ou un dossier poursuivi qui cite ses textes ou
    // ses votes (utils/legislatures-dossier-sql.ts). Non nul = le matching a
    // rattaché des scrutins à un dossier d'une autre législature.
    query: `${AVEC_LEGISLATURES} SELECT COUNT(*)::int AS value FROM scrutins s JOIN dossiers_legislatifs d ON s.dossier_id = d.id WHERE s.chambre = 'assemblee' AND d.uid NOT LIKE 'SENAT%' AND s.session ~ '^[0-9]+$' AND NOT ${valantPour('d', "(CASE WHEN s.session ~ '^[0-9]+$' THEN s.session::int END)")}`,
  },
  scrutins_sur_dossier_sans_vote: {
    type: 'invariant',
    label: 'Scrutins incompatibles avec la procédure de leur dossier (rapport, mission, 49.3)',
    min: 0,
    max: 0,
    // Un rapport ou une mission d'information ne se vote pas, et un 49.3 ne
    // porte que la motion de censure ; leur titre reprend pourtant celui du
    // texte : non nul = un rattacheur leur a donné les scrutins du texte
    // (1 533 + 247 en prod au 2026-10-06). Voir procedureCompatible dans
    // workers/sync.ts.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s JOIN dossiers_legislatifs d ON s.dossier_id = d.id WHERE d.procedure_code IN ('10', '12', '16', '19', '20') OR (d.procedure_code = '13' AND s.titre !~* 'motion de censure')`,
  },
  scrutins_contre_voterefs: {
    type: 'invariant',
    label: "Scrutins AN rattachés ailleurs que le dossier qui les référence",
    min: 0,
    max: 0,
    // Les voteRefs des dossiers AN sont le seul lien publié par la source : un
    // scrutin référencé par un seul dossier votable doit y être. Même requête
    // que `relinkScrutinsParVoteRefs` (workers/sync.ts).
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      JOIN (
        SELECT r.uid, min(d.id) AS dossier_id
        FROM dossiers_legislatifs d
        CROSS JOIN LATERAL jsonb_path_query(d.source_data, 'strict $.**.voteRefs.voteRef') v
        CROSS JOIN LATERAL jsonb_array_elements_text(CASE jsonb_typeof(v) WHEN 'array' THEN v ELSE jsonb_build_array(v) END) AS r(uid)
        WHERE d.uid LIKE 'DL%' AND d.source_data IS NOT NULL
          AND (d.procedure_code IS NULL OR d.procedure_code NOT IN ('10', '12', '16', '19', '20'))
        GROUP BY r.uid HAVING count(DISTINCT d.id) = 1
      ) u ON regexp_replace(s.source_url, '^.*/', '') = u.uid
      WHERE s.chambre = 'assemblee' AND s.dossier_id IS DISTINCT FROM u.dossier_id`,
  },
  deputes_senateurs_simultanes: {
    type: 'invariant',
    label: 'Personnes à la fois député et sénateur en cours de mandat',
    min: 0,
    max: 0,
    // Les deux mandats sont incompatibles. Le 8 octobre 2026, les 8 députés élus
    // sénateurs le 1er gardaient leur mandat de député ouvert (rouvert par
    // l'Assemblée qui les listait encore, voir workers/mandats-an-sortants.ts).
    query: `SELECT COUNT(DISTINCT an.personne_id)::int AS value
      FROM mandats_parlementaires an
      JOIN mandats_parlementaires se ON se.personne_id = an.personne_id
        AND se.chambre = 'senat' AND se.date_fin IS NULL
      WHERE an.chambre = 'assemblee' AND an.date_fin IS NULL`,
  },
  deputes_votants_sans_mandat: {
    type: 'invariant',
    label: "Députés ayant voté dans une législature sans y avoir de mandat",
    min: 0,
    max: 0,
    // L'AMO10 ne liste que les députés en exercice : un député parti avant le
    // chargement de la législature n'y avait aucun mandat (21 en prod pour la
    // 17e le 28/11/2026 : Mathieu Lefèvre, 874 votes). La passe des périodes
    // closes (AMO30, workers/sync.ts) les donne ; ce contrôle voit son échec.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT DISTINCT v.parlementaire_id, s.legislature
      FROM votes v JOIN scrutins s ON s.id = v.scrutin_id
      WHERE s.chambre = 'assemblee' AND s.legislature IS NOT NULL AND v.position <> 'absent'
    ) x
    WHERE NOT EXISTS (
      SELECT 1 FROM mandats_parlementaires m
      WHERE m.personne_id = x.parlementaire_id AND m.chambre = 'assemblee' AND m.legislature = x.legislature
    )`,
  },
  mandats_an_chevauchants: {
    type: 'invariant',
    label: 'Mandats de député qui se chevauchent chez une même personne',
    min: 0,
    max: 0,
    // Une ligne par période de député, clé par l'uid du mandat source : deux
    // lignes qui se recouvrent sont un doublon, et chaque vote de la période
    // serait compté deux fois. Bornes qui se touchent tolérées.
    query: `SELECT COUNT(*)::int AS value
      FROM mandats_parlementaires a
      JOIN mandats_parlementaires b ON b.personne_id = a.personne_id AND b.chambre = 'assemblee' AND b.id > a.id
      WHERE a.chambre = 'assemblee'
        AND a.date_debut < COALESCE(b.date_fin, 'infinity'::timestamp)
        AND b.date_debut < COALESCE(a.date_fin, 'infinity'::timestamp)`,
  },
  mandats_senat_chevauchants: {
    type: 'invariant',
    label: 'Mandats de sénateur qui se chevauchent chez une même personne',
    min: 0,
    max: 0,
    // Une ligne datée du renouvellement, faute de mieux, à côté de la vraie
    // entrée du remplaçant : sa présence se comptait sur les scrutins d'avant
    // son arrivée. 16 sénateurs au 24/12/2026 (cf. `ligneParDefaut`).
    query: `SELECT COUNT(*)::int AS value
      FROM mandats_parlementaires a
      JOIN mandats_parlementaires b ON b.personne_id = a.personne_id AND b.chambre = 'senat' AND b.id > a.id
      WHERE a.chambre = 'senat'
        AND a.date_debut < COALESCE(b.date_fin, 'infinity'::timestamp)
        AND b.date_debut < COALESCE(a.date_fin, 'infinity'::timestamp)`,
  },
  organes_an_au_dela_du_mandat: {
    type: 'invariant',
    label: "Mandats d'organe AN ouverts sans mandat de député ouvert",
    min: 0,
    max: 0,
    // Commissions, groupes d'études et d'amitié d'anciens députés jamais clos :
    // 9 885 au 8 octobre 2026, la commission des finances affichait 134 membres.
    // Même requête que `cloreOrganesANHorsMandat`.
    query: `SELECT COUNT(*)::int AS value FROM (${ORGANES_AN_HORS_MANDAT}) x`,
  },
  motions_censure_non_referencees: {
    type: 'invariant',
    label: 'Motions de censure rattachées à un dossier qui ne les référence pas',
    min: 0,
    max: 0,
    // Le titre d'une motion ne nomme pas le texte : seul voteRefs la rattache.
    // 39 motions empilées sur des dossiers « Motion de censure » au 2026-10-07.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE s.chambre = 'assemblee' AND s.dossier_id IS NOT NULL AND s.titre ~* 'motion de censure'
        AND NOT EXISTS (
          SELECT 1 FROM dossiers_legislatifs d
          CROSS JOIN LATERAL jsonb_path_query(d.source_data, 'strict $.**.voteRefs.voteRef') v
          CROSS JOIN LATERAL jsonb_array_elements_text(CASE jsonb_typeof(v) WHEN 'array' THEN v ELSE jsonb_build_array(v) END) AS r(uid)
          WHERE d.id = s.dossier_id AND r.uid = regexp_replace(s.source_url, '^.*/', ''))
        AND NOT EXISTS (
          SELECT 1 FROM dossiers_legislatifs d
          WHERE d.id = s.dossier_id AND ${dossierMotionSansReferences('d')}
            AND d.legislature = s.legislature AND ${cleMotion('d.titre')} = ${cleMotion('s.titre')})`,
  },
  amendements_uid_canonique_doublons: {
    type: 'invariant',
    label: 'Amendements en double sous une même clé canonique',
    min: 0,
    max: 0,
    // L'index unique sur `uid_canonique` rend ce compte structurellement nul.
    // Il est vérifié malgré tout : l'invariant documente la règle là où on la
    // lit, et signalerait immédiatement un index perdu lors d'une restauration
    // ou d'une migration jouée à la main.
    query: `SELECT COUNT(*)::int AS value FROM (SELECT uid_canonique FROM amendements GROUP BY uid_canonique HAVING COUNT(*) > 1) sub`,
  },
  interventions_date_seance: {
    type: 'invariant',
    label: 'Interventions dont la date contredit leur séance',
    min: 0,
    max: 0,
    // Le client Sénat construisait la date de séance dans le fuseau local :
    // `new Date(2026, 1, 25)` donne minuit à Paris, enregistré 23h00 UTC la
    // veille. Les 91 017 interventions du Sénat dataient du jour précédent —
    // 23h00 en hiver, 22h00 en été. Le décalage était invisible à l'écran mais
    // cassait tout rapprochement par la date : scrutins du jour, regroupement
    // par séance sur la fiche, et la segmentation publiée par le Sénat, qui ne
    // retrouvait que 13,6 % de nos interventions au lieu de 75,9 %.
    //
    // `chambre = 'senat'` : le format `dAAAAMMJJ` de `seance_id` n'existe que
    // côté Sénat (l'AN utilise un autre format, ex. `2026013`) ; la migration
    // qui a corrigé ces lignes portait déjà ce filtre, l'invariant devait le
    // porter aussi.
    query: `SELECT COUNT(*)::int AS value FROM interventions WHERE chambre = 'senat' AND seance_id ~ '^d[0-9]{8}$' AND to_date(substring(seance_id from 2), 'YYYYMMDD') <> date::date`,
  },
  scrutins_date_seance: {
    type: 'invariant',
    label: 'Scrutins du Sénat dont la date porte un décalage de fuseau',
    min: 0,
    max: 0,
    // Bug jumeau du précédent, autre source : `scrutins.date` pour le Sénat
    // vient de `parseTimestamp()` dans `dosleg-client.ts`, qui lisait le champ
    // `scrdat` du dump DOSLEG ("2026-06-10 00:00:00", sans fuseau) avec
    // `new Date(ts)` — interprété dans le fuseau local du process. Les 4 775
    // scrutins du Sénat en production étaient TOUS décalés d'un jour, jamais
    // à minuit (22h00 UTC en été, 23h00 en hiver).
    //
    // Faute de clé indépendante du type `seance_id` pour reconstruire la
    // vraie date (voir la migration `20260908150000_senat_dates_de_seance_et_liens_scrutins`),
    // la signature du bug sert elle-même de garde-fou : un scrutin du Sénat à
    // minuit est correct, un scrutin à 22h ou 23h a de nouveau le bug.
    query: `SELECT COUNT(*)::int AS value FROM scrutins WHERE chambre = 'senat' AND EXTRACT(HOUR FROM date) IN (22, 23)`,
  },

  cross_legislature_interventions_dossiers: {
    type: 'invariant',
    label: "Prises de parole rattachées au dossier d'une autre législature (AN)",
    min: 0,
    max: 0,
    // Même piège, sur le rattachement d'une prise de parole à son texte : le
    // numéro de dépôt repart de 1 à chaque législature. Une version antérieure
    // du linker n'en tenait pas compte, et la passe nocturne ne revoyait que
    // les liens vides : 53 093 prises des 15e et 16e sont restées rattachées à
    // des dossiers de la 17e. La législature du compte rendu se lit sur son
    // uid (`CRSANR5L15…`) ; un dossier vaut pour la sienne et pour celles des
    // textes qu'il cite (dossier poursuivi).
    query: `${AVEC_LEGISLATURES} SELECT COUNT(*)::int AS value
            FROM interventions i
            JOIN dossiers_legislatifs d ON d.id = i.dossier_id
            WHERE i.chambre = 'assemblee'
              AND i.seance_uid LIKE 'CRSANR5L%'
              AND d.uid LIKE 'DLR5L%'
              AND NOT ${valantPour('d', "substring(i.seance_uid from 'CRSANR5L([0-9]+)')::int")}`,
  },

  cross_legislature_amendements_dossiers: {
    type: 'invariant',
    label: "Amendements rattachés au dossier d'une autre législature (AN)",
    min: 0,
    max: 0,
    // Le dossier d'un scrutin, rattaché jadis par son seul numéro, est descendu
    // sur ses amendements puis sur tout leur texte : 518 amendements de la 17e
    // pointaient vers « Bioéthique » (15e) ou un dossier de la 16e. Les passes
    // de propagation ne revoyant que les vides, rien ne les corrigeait. Un
    // dossier poursuivi vaut aussi pour les législatures des textes qu'il cite.
    query: `${AVEC_LEGISLATURES} SELECT COUNT(*)::int AS value
            FROM amendements a
            JOIN dossiers_legislatifs d ON d.id = a.dossier_id
            WHERE a.chambre = 'assemblee'
              AND d.uid LIKE 'DLR5L%'
              AND NOT ${valantPour('d', 'a.legislature')}`,
  },

  amendements_hors_dossier_du_texte: {
    type: 'invariant',
    label: 'Amendements AN rattachés à un autre dossier que celui de leur texte',
    min: 0,
    max: 0,
    // La source range chaque texte dans un dossier ; ses amendements y vont.
    // Les propagations (scrutin → amendement → voisins) posaient des liens de
    // travers que rien ne revoyait : 5 514 amendements de la 17e au 9 octobre
    // 2026, dont les 2 750 de « simplification de la vie économique » sous un
    // dossier sur l'énergie. Même requête que la passe qui les corrige
    // (linkAmendementsToDossiersByTexteRef).
    query: `WITH ${CTE_TEXTE_DU_DOSSIER_SQL}
            SELECT COUNT(*)::int AS value
            FROM amendements a
            JOIN texte_du_dossier t ON t.texte_ref = a.texte_ref
            WHERE a.chambre = 'assemblee'
              AND a.dossier_id IS DISTINCT FROM t.dossier_id`,
  },

  liens_amendement_apres_le_vote: {
    type: 'invariant',
    label: 'Scrutins AN liés à un amendement déposé après le vote',
    min: 0,
    max: 0,
    // Un amendement déposé après le jour du vote est l'homonyme d'une lecture
    // suivante ou d'un autre texte : 835 liens au 10 octobre 2026, la première
    // lecture du PLF 2026 pointant vers les amendements de sa nouvelle lecture.
    // Effacés chaque nuit (effacerLiensAmendementApresLeVote) : non nul =
    // un rattacheur en repose.
    query: `SELECT COUNT(*)::int AS value
            FROM "_AmendementToScrutin" ats
            JOIN scrutins s ON s.id = ats."B"
            JOIN amendements a ON a.id = ats."A"
            WHERE s.chambre = 'assemblee'
              AND a.date_depot IS NOT NULL
              AND a.date_depot::date > s.date::date`,
  },

  amendements_senat_hors_dossier_du_texte: {
    type: 'invariant',
    label: 'Amendements Sénat rattachés à un autre dossier que celui de leur texte',
    min: 0,
    max: 0,
    // AMELI donne le dossier de chaque texte (textes_senat). Le 21/11/2026,
    // 23 998 des 45 359 amendements rattachés l'étaient ailleurs : les 4 696 du
    // PLF 2027 sous « Budget 2014 », le PLFSS 2027 sous « fracture numérique ».
    // Réécrits chaque nuit (rattacherAmendementsSenatAuDossierDuTexte) : non nul
    // = une passe les déplace après elle.
    query: AMENDEMENTS_SENAT_HORS_DOSSIER_DU_TEXTE_SQL,
  },

  amendements_senat_en_double: {
    type: 'invariant',
    label: 'Amendements Sénat en double (même texte, même numéro hors rectification)',
    min: 0,
    max: 0,
    // 22/11/2026 : 17 669 lignes en trop sur 77 785 (ancien import AMELI et
    // CSV sur les mêmes textes, versions rectifiées, lignes sans adresse),
    // dont 15 849 comptées sur la fiche d'un sénateur. Fusionnées chaque nuit
    // avant l'écriture du CSV (fusionnerAmendementsSenat).
    query: AMENDEMENTS_SENAT_EN_DOUBLE_SQL,
  },

  amendements_senat_uid_instable: {
    type: 'invariant',
    label: "Amendements Sénat dont l'uid n'est pas la forme stable (sans rectification)",
    min: 0,
    max: 0,
    // L'uid est `SENAT-AMD-S{session de dépôt}-{texte}-{numéro sans rect.}`,
    // calculé en JavaScript par la synchro et en SQL par la fusion : non nul =
    // les deux calculs divergent, ou un écrivain revient à un autre schéma.
    query: AMENDEMENTS_SENAT_UID_INSTABLE_SQL,
  },

  amendements_senat_avant_session_du_dossier: {
    type: 'invariant',
    label: "Amendements Sénat rattachés au dossier d'une session postérieure à leur dépôt",
    min: 0,
    max: 0,
    // Aucun des 280 000 amendements d'AMELI n'est antérieur à la session de son
    // dossier. Couvre aussi les textes sans dossier dans la source, que seules
    // les propagations rattachent. (La borne haute n'existe pas : une navette
    // amende un texte jusqu'à onze sessions après son dépôt.)
    query: AMENDEMENTS_SENAT_AVANT_SESSION_DU_DOSSIER_SQL,
  },

  liens_amendement_senat_apres_le_vote: {
    type: 'invariant',
    label: 'Scrutins Sénat liés à un amendement déposé après le vote',
    min: 0,
    max: 0,
    // 284 liens sur 1 082 au 21/11/2026 : la session de l'adresse de
    // l'amendement était ignorée, le n° 155 de 2013-2014 (PLF 2014) pris pour
    // celui de 2026-2027 (PLF 2027). Effacés chaque nuit
    // (effacerLiensAmendementApresLeVote).
    query: LIENS_SENAT_APRES_LE_VOTE_SQL,
  },

  liens_amendement_senat_hors_dossier: {
    type: 'invariant',
    label: "Scrutins Sénat liés à un amendement d'un autre dossier",
    min: 0,
    max: 0,
    // Le contrôle de date ne suffit pas : un texte homonyme d'une session
    // antérieure le passe (28 liens le 21/11/2026). Effacés chaque nuit
    // (effacerLiensSenatHorsDossierDuTexte).
    query: LIENS_SENAT_HORS_DOSSIER_DU_TEXTE_SQL,
  },

  cross_legislature_amendements: {
    type: 'invariant',
    label: 'Liens scrutin-amendement inter-législatures (AN)',
    min: 0,
    max: 0,
    // Même piège que ci-dessus, sur l'autre relation. Les textes sont
    // renumérotés à chaque législature : le texte n°3 existe en 15e, en 16e et
    // en 17e. Les deux chemins de rattachement (scraping HTML et CTE) ne
    // gardaient que le numéro de texte, préfixe de législature retiré — 531
    // scrutins de 2017-2024 se sont retrouvés rattachés à un amendement de 2024
    // ou 2026, et leurs résumés publiés décrivaient ce dernier.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s JOIN "_AmendementToScrutin" j ON j."B" = s.id JOIN amendements a ON a.id = j."A" WHERE s.chambre = 'assemblee' AND s.legislature IS NOT NULL AND a.legislature <> s.legislature`,
  },
  resume_contredit_statut: {
    type: 'invariant',
    label: 'Résumés IA contredisant le statut du sujet',
    min: 0,
    max: 0,
    // Un sujet promulgué ou rejeté dont le résumé annonce une procédure encore
    // en cours = résumé figé sur l'état d'avancement du jour de sa génération.
    //
    // La formulation est volontairement étroite : « en cours d'année »,
    // « retiré en cours de route » ou « abandonné en cours de discussion » sont
    // parfaitement valides pour un texte promulgué. Seules sont retenues les
    // assertions portant sur l'inachèvement de la procédure elle-même.
    //
    // Le `.` remplace l'apostrophe : les résumés mélangent ' et ’.
    //
    // `en cours d'examen` est ancré à un sujet grammatical désignant CE texte.
    // Sans cet ancrage, il attrapait « cette motion cherchait à influencer une
    // résolution européenne en cours d'examen » — une phrase juste, sur un
    // AUTRE texte, dans le résumé d'un sujet correctement décrit comme rejeté.
    query: `SELECT COUNT(*)::int AS value FROM sujets
      WHERE actif = true
        AND status IN ('promulgue', 'rejete')
        AND resume IS NOT NULL
        AND resume ~* '(doit encore (être )?(promulgu|examin|adopt|vot|discut|débattu|passer)|n.a pas encore été (promulgu|adopt|examin|vot)|(ce |le |la |cette )?(texte|proposition|projet|loi|résolution) (est |reste |demeure )?(toujours |encore )?en cours d.examen|examen (est |se poursuit)?(encore )?en cours|sera (prochainement )?examiné|en cours de promulgation|doit désormais être examiné)'`,
  },

  evenements_a_revoir: {
    type: 'invariant',
    label: 'Événements à date imprécise dont le mois est passé',
    min: 0,
    max: 0,
    // Les événements institutionnels sont une liste curée à la main : rien ne les
    // rafraîchit tout seul. Quand une échéance porte `date_precise = false`, sa
    // date n'est pas encore fixée par décret et l'UI n'affiche que le mois. Une
    // fois ce mois écoulé, deux cas seulement : le décret est paru et il faut
    // inscrire la vraie date, ou l'échéance a bougé. Dans les deux cas le site
    // ment (« Courant avril 2027 » affiché en mai 2027).
    //
    // Cet invariant remplace la mémoire de quelqu'un par un échec du batch de 5h.
    // Il se résout en éditant `services/ingestion/src/workers/evenements.ts`.
    query: `SELECT COUNT(*)::int AS value FROM evenements_institutionnels
      WHERE date_precise = false
        AND date_debut < date_trunc('month', CURRENT_DATE)`,
  },

  // ---- Candidatures aux élections ----
  //
  // Ces cinq invariants valent zéro tant qu'aucune candidature n'est ingérée :
  // ils comptent des violations, pas des lignes. Ils ne bloquent donc rien
  // avant la publication du fichier du ministère.
  //
  // Trois d'entre eux traduisent le code électoral lui-même, et c'est ce qui
  // en fait de bons contrôles : ils ne dépendent d'aucun seuil arbitraire, et
  // les vérifier sur l'édition 2023 les a tous donnés à zéro.
  candidatures_sans_nom: {
    type: 'invariant',
    label: 'Candidatures sans nom',
    min: 0,
    max: 0,
    // Garde-fou contre les lignes fantômes : la feuille du scrutin majoritaire
    // 2023 se terminait par sept lignes réduites à une cellule vide.
    query: `SELECT COUNT(*)::int AS value FROM candidatures WHERE btrim(nom) = ''`,
  },
  candidatures_taille_liste: {
    type: 'invariant',
    label: 'Circonscriptions aux listes de tailles inégales (art. L. 300)',
    min: 0,
    max: 0,
    // Toutes les listes d'une même circonscription comptent le même nombre de
    // candidats — le nombre de sièges plus deux. Une taille qui diverge veut
    // dire qu'une liste a été tronquée à la lecture, ou dédoublée par une clef
    // de regroupement trop faible.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT scrutin, circonscription_id
      FROM (
        SELECT l.scrutin, l.circonscription_id, l.id, COUNT(c.id) AS taille
        FROM candidatures_listes l
        JOIN candidatures c ON c.liste_id = l.id
        WHERE l.mode_scrutin = 'proportionnel'
        GROUP BY l.scrutin, l.circonscription_id, l.id
      ) tailles
      GROUP BY scrutin, circonscription_id
      HAVING COUNT(DISTINCT taille) > 1
    ) sub`,
  },
  candidatures_alternance: {
    type: 'invariant',
    label: 'Ruptures d\'alternance femme-homme sur les listes (art. L. 300)',
    min: 0,
    max: 0,
    // Les listes sont composées alternativement d'un candidat de chaque sexe.
    // Deux candidats consécutifs de même sexe signalent un ordre de liste mal
    // lu — donc un classement faux, et des « suivants de liste » erronés au
    // moment de l'attribution des sièges.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT c.sexe, LAG(c.sexe) OVER (PARTITION BY c.liste_id ORDER BY c.ordre) AS precedent
      FROM candidatures c
      JOIN candidatures_listes l ON l.id = c.liste_id
      WHERE l.mode_scrutin = 'proportionnel' AND c.role = 'titulaire'
    ) sub WHERE precedent IS NOT NULL AND sexe = precedent`,
  },
  candidatures_suppleant_meme_sexe: {
    type: 'invariant',
    label: 'Binômes titulaire-suppléant de même sexe (art. L. 299)',
    min: 0,
    max: 0,
    // Au scrutin majoritaire, le suppléant est de sexe opposé au titulaire.
    // L'égalité signale des colonnes de suppléant décalées.
    query: `SELECT COUNT(*)::int AS value FROM candidatures t
      JOIN candidatures s ON s.liste_id = t.liste_id AND s.role = 'suppleant'
      WHERE t.role = 'titulaire'
        AND t.sexe IS NOT NULL AND s.sexe IS NOT NULL
        AND t.sexe = s.sexe`,
  },
  candidatures_sortants_non_rattaches: {
    type: 'invariant',
    label: 'Sortants déclarés par le fichier mais non rattachés à une personne',
    min: 0,
    max: 0,
    // Le fichier désigne lui-même les sortants, et un sortant est par
    // définition dans notre corpus. Un écart mesure donc la casse du
    // rapprochement, jamais une réalité politique. Mesuré à 119 sur 119 sur
    // l'édition 2023.
    query: `SELECT COUNT(*)::int AS value FROM candidatures
      WHERE sortant_declare = true AND personne_id IS NULL`,
  },

  // ---- Gouvernements, postes ministériels, présidences (AMO30) ----
  // Les dates sont stockées telles que l'AN les publie ; ces contrôles encodent
  // la sémantique réelle (jour de passation, affaires courantes) plutôt que des
  // tolérances. Voir SPEC-GOUVERNEMENT.md, §2 et §6.
  gouvernements_chevauchement: {
    type: 'invariant',
    label: 'Gouvernements qui se chevauchent au-delà du jour de passation',
    min: 0,
    max: 0,
    // Fillon 1 finit le jour où Fillon 2 commence : permis, jamais plus.
    query: `SELECT COUNT(*)::int AS value FROM gouvernements a JOIN gouvernements b
      ON (a.date_debut, a.id) < (b.date_debut, b.id)
      AND coalesce(a.date_fin, 'infinity'::date) > b.date_debut`,
  },
  gouvernements_en_cours: {
    type: 'invariant',
    label: 'Écart à un seul gouvernement en cours',
    min: 0,
    max: 0,
    query: `SELECT abs(COUNT(*) FILTER (WHERE date_fin IS NULL) - 1)::int AS value FROM gouvernements`,
  },
  postes_hors_gouvernement: {
    type: 'invariant',
    label: 'Postes ministériels hors des dates de leur gouvernement',
    min: 0,
    max: 0,
    // Un poste commence dans son gouvernement. Il peut finir après lui, au plus
    // tard le jour où commence le suivant : les sortants expédient les affaires
    // courantes (31 postes de Valls 1 finissent le 26/08/2014, Valls 1 le 25).
    // Un poste ouvert dans un gouvernement clos est une fin manquante.
    query: `WITH g AS (
        SELECT id, date_debut, date_fin, lead(date_debut) OVER (ORDER BY date_debut, id) AS suivant
        FROM gouvernements)
      SELECT COUNT(*)::int AS value FROM postes_ministeriels p JOIN g ON g.id = p.gouvernement_id
      WHERE p.date_debut < g.date_debut
         OR p.date_debut > coalesce(g.date_fin, 'infinity'::date)
         OR (g.date_fin IS NOT NULL AND (p.date_fin IS NULL OR p.date_fin > greatest(g.date_fin, g.suivant)))`,
  },
  postes_dates_inversees: {
    type: 'invariant',
    label: 'Postes ministériels qui finissent avant de commencer',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM postes_ministeriels WHERE date_fin < date_debut`,
  },
  gouvernements_premier_ministre: {
    type: 'invariant',
    label: 'Gouvernements sans exactement un Premier ministre à leurs dates',
    min: 0,
    max: 0,
    // Le Premier ministre est le poste de rang protocolaire 1 ; la source lui
    // donne exactement les dates du gouvernement (17 sur 17 au 21/10/2026).
    query: `SELECT COUNT(*)::int AS value FROM gouvernements g
      WHERE (SELECT COUNT(*) FROM postes_ministeriels p
             WHERE p.gouvernement_id = g.id AND p.rang_protocolaire = 1
               AND p.date_debut = g.date_debut AND p.date_fin IS NOT DISTINCT FROM g.date_fin) <> 1`,
  },
  membres_sans_poste: {
    type: 'invariant',
    label: 'Membres du gouvernement sans poste',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM membres_gouvernement m
      WHERE NOT EXISTS (SELECT 1 FROM postes_ministeriels p WHERE p.membre_id = m.id)`,
  },
  membres_liaison_incoherente: {
    type: 'invariant',
    label: 'Membres du gouvernement rattachés à une fiche qui ne leur correspond plus',
    min: 0,
    max: 0,
    // Revérifie chaque rattachement selon la règle qui l'a posé : la fiche
    // porte toujours le PA, ou l'identifiant, ou le même état civil (nom et
    // prénom sans casse, accents ni tirets, même date de naissance).
    query: `WITH n AS (
        SELECT m.liaison, m.acteur_uid, p.id AS fiche, p.source_id,
               ${normaliserSql('m.nom')} AS m_nom, ${normaliserSql('m.prenom')} AS m_prenom,
               to_char(m.date_naissance, 'YYYY-MM-DD') AS m_naissance,
               ${normaliserSql('p.nom')} AS p_nom, ${normaliserSql('p.prenom')} AS p_prenom,
               to_char(p.date_naissance, 'YYYY-MM-DD') AS p_naissance
        FROM membres_gouvernement m LEFT JOIN parlementaires p ON p.id = m.parlementaire_id)
      SELECT COUNT(*)::int AS value FROM n
      WHERE (liaison IS NULL) <> (fiche IS NULL)
         OR (liaison = 'source_id' AND source_id IS DISTINCT FROM acteur_uid)
         OR (liaison = 'identifiant' AND NOT EXISTS (
               SELECT 1 FROM parlementaires_identifiants i
               WHERE i.chambre = 'assemblee' AND i.source_id = n.acteur_uid AND i.personne_id = n.fiche))
         OR (liaison = 'etat_civil' AND (m_nom <> p_nom OR m_prenom <> p_prenom
               OR m_naissance IS NULL OR m_naissance IS DISTINCT FROM p_naissance))
         OR liaison NOT IN ('source_id', 'identifiant', 'etat_civil')`,
  },
  mandats_gouvernement_residuels: {
    type: 'invariant',
    label: 'Fonctions gouvernementales encore dans mandats',
    min: 0,
    max: 0,
    // Les fonctions gouvernementales viennent de postes_ministeriels et
    // presidences. Les mandats GOUVERNEMENT et PRESREP de la source sont faux
    // (appartenances jamais closes, présidence sur l'organe d'un
    // prédécesseur) et ne doivent plus être écrits. Les missions confiées à
    // des parlementaires (MINISTERE « en mission ») restent dans mandats.
    query: `SELECT COUNT(*)::int AS value FROM mandats
      WHERE type_organe IN ('GOUVERNEMENT', 'PRESREP')
         OR (type_organe = 'MINISTERE' AND qualite IS DISTINCT FROM 'en mission')`,
  },
  reponses_gouvernement_en_questions: {
    type: 'invariant',
    label: 'Réponses de membres du Gouvernement typées « question »',
    min: 0,
    max: 0,
    // Une question prononcée par un membre du Gouvernement est sa réponse
    // (typeSelonOrateur) ; typée « question », elle entre dans le compteur de
    // questions posées de sa fiche. 12 194 lignes du Sénat en prod le 24/10/2026.
    query: `SELECT COUNT(*)::int AS value FROM interventions
      WHERE type = 'question' AND orateur_qualite ~* '${QUALITE_GOUVERNEMENT_SQL.replace(/'/g, "''")}'`,
  },
  votes_pendant_poste_ministeriel: {
    type: 'invariant',
    label: 'Votes exprimés pendant un poste ministériel',
    min: 0,
    max: 0,
    // Un membre du Gouvernement ne vote pas : le calcul de la présence retire
    // ces scrutins de ses dénominateurs. Un vote ici trahit une fiche mal liée
    // ou des dates de poste fausses (0 sur 43 754 scrutins en prod le 24/10/2026).
    query: `SELECT COUNT(*)::int AS value FROM votes v
      JOIN scrutins s ON s.id = v.scrutin_id
      JOIN membres_gouvernement mg ON mg.parlementaire_id = v.parlementaire_id
      JOIN postes_ministeriels pm ON pm.membre_id = mg.id
      WHERE v.position <> 'absent'
        AND s.date::date >= pm.date_debut
        AND (pm.date_fin IS NULL OR s.date::date <= pm.date_fin)`,
  },
  gouvernements_historique_frontiere: {
    type: 'invariant',
    label: 'Lignes de l’historique (HIST-) et de l’AMO30 du mauvais côté de la frontière du 17/05/2007',
    min: 0,
    max: 0,
    // Deux écrivains, deux périmètres (gouvernements-historiques/frontiere.ts) :
    // l'historique finit le 16/05/2007, l'AMO30 commence le 17 (Fillon I). Un
    // poste historique est dans un gouvernement historique, et réciproquement.
    query: `SELECT (
        (SELECT COUNT(*) FROM gouvernements
          WHERE (uid LIKE 'HIST-%' AND (date_debut > '2007-05-16' OR date_fin IS NULL OR date_fin > '2007-05-16'))
             OR (uid NOT LIKE 'HIST-%' AND date_debut < '2007-05-17'))
      + (SELECT COUNT(*) FROM postes_ministeriels p JOIN gouvernements g ON g.id = p.gouvernement_id
          WHERE (p.uid LIKE 'HIST-%') <> (g.uid LIKE 'HIST-%'))
      + (SELECT COUNT(*) FROM presidences WHERE uid LIKE 'HIST-%' AND (date_fin IS NULL OR date_fin > '2007-05-16'))
      )::int AS value`,
  },
  gouvernements_continuite: {
    type: 'invariant',
    label: 'Jours sans gouvernement entre le 08/01/1959 et Fillon I',
    min: 0,
    max: 0,
    // Chaque gouvernement d'avant 2007 finit le jour où commence le suivant :
    // les affaires courantes d'après une démission lui reviennent (D3). Les
    // questions d'avant 2002, rattachées par la date (G6, étape 2), en dépendent.
    // L'AMO30 a ses propres trous (Fillon III → Ayrault I, mai 2012), hors contrôle.
    query: `SELECT COUNT(*)::int AS value FROM (
        SELECT date_fin, lead(date_debut) OVER (ORDER BY date_debut, id) AS suivant FROM gouvernements) x
      WHERE suivant <= '2007-05-17' AND suivant > date_fin + 1`,
  },
  presidences_chevauchement: {
    type: 'invariant',
    label: 'Présidences qui se chevauchent au-delà du jour de passation',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM presidences a JOIN presidences b
      ON (a.date_debut, a.id) < (b.date_debut, b.id)
      AND coalesce(a.date_fin, 'infinity'::date) > b.date_debut`,
  },
  presidences_en_cours: {
    type: 'invariant',
    label: 'Écart à une seule présidence en cours',
    min: 0,
    max: 0,
    query: `SELECT abs(COUNT(*) FILTER (WHERE date_fin IS NULL) - 1)::int AS value FROM presidences`,
  },
  postes_sans_domaine: {
    type: 'invariant',
    label: 'Postes ministériels sans domaine (intitulé absent de la table)',
    min: 0,
    max: 0,
    // Un remaniement peut créer un intitulé inédit : la synchro l'écrit sans
    // domaine, et il faut l'ajouter à domaines-ministeriels.ts.
    query: `SELECT COUNT(*)::int AS value FROM postes_ministeriels WHERE domaine IS NULL`,
  },
  presidences_chambre_chevauchement: {
    type: 'invariant',
    label: 'Présidences d’une même chambre qui se chevauchent au-delà du jour de passation',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM presidences_chambre a JOIN presidences_chambre b
      ON a.chambre = b.chambre
      AND (a.date_debut, a.id) < (b.date_debut, b.id)
      AND coalesce(a.date_fin, 'infinity'::date) > b.date_debut`,
  },
  presidences_chambre_en_cours: {
    type: 'invariant',
    label: 'Écart à une seule présidence en cours par chambre',
    min: 0,
    max: 0,
    // Entre une dissolution et l'élection du nouveau président (juin-juillet
    // 2024), l'Assemblée n'a pas de président : l'écart vaut alors 1.
    query: `SELECT coalesce(sum(abs(n - 1)), 2)::int AS value FROM (
      SELECT c.chambre, COUNT(pc.id) FILTER (WHERE pc.date_fin IS NULL) AS n
      FROM (VALUES ('assemblee'), ('senat')) c(chambre)
      LEFT JOIN presidences_chambre pc ON pc.chambre = c.chambre
      GROUP BY c.chambre) x`,
  },
  presidences_senat_contre_bureau: {
    type: 'invariant',
    label: 'Présidences du Sénat et lignes du bureau (`mandats`) qui ne concordent pas',
    min: 0,
    max: 0,
    // Les deux viennent de `senbur`, écrites par senat-fonctions dans la même
    // transaction, sous le même uid (`SENBUR-…`) : la table pour les deux
    // chambres, la ligne de bureau pour la fiche. Elles ne divergent que si
    // l'une cesse d'être écrite.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT pc.uid FROM presidences_chambre pc
      WHERE pc.chambre = 'senat' AND pc.parlementaire_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM mandats m
          WHERE m.source_uid = pc.uid AND m.parlementaire_id = pc.parlementaire_id
            AND m.date_debut::date = pc.date_debut
            AND m.date_fin::date IS NOT DISTINCT FROM pc.date_fin)
      UNION ALL
      SELECT m.source_uid FROM mandats m
      WHERE m.source_uid LIKE 'SENBUR-%' AND m.qualite LIKE 'Présid% du Sénat'
        AND NOT EXISTS (
          SELECT 1 FROM presidences_chambre pc
          WHERE pc.uid = m.source_uid AND pc.parlementaire_id = m.parlementaire_id)) x`,
  },
  bureau_age_ouvert: {
    type: 'invariant',
    label: 'Fonctions du bureau d’âge de l’Assemblée sans date de fin',
    min: 0,
    max: 0,
    // Le bureau d'âge ne siège que jusqu'à l'élection du président, le jour
    // même. L'AMO10 a publié celui du 18/07/2024 sans date de fin : Jean-Pierre
    // Gonzalez restait « Président d'âge » en cours deux ans plus tard.
    query: `SELECT COUNT(*)::int AS value FROM mandats
      WHERE type_organe = 'BUREAU' AND qualite ~* 'd''âge' AND date_fin IS NULL`,
  },
  photos_membres_sans_credit: {
    type: 'invariant',
    label: 'Photos de membres du Gouvernement sans crédit (licence, page Commons, personne Wikidata)',
    min: 0,
    max: 0,
    // Les photos de Wikimedia Commons ne s'affichent qu'avec leur crédit : la
    // plupart des licences l'exigent (#136).
    query: `SELECT COUNT(*)::int AS value FROM membres_gouvernement
      WHERE photo_url IS NOT NULL
        AND (photo_licence IS NULL OR photo_source IS NULL OR wikidata_id IS NULL)`,
  },
  interventions_gouvernement_comptees: {
    type: 'invariant',
    label: 'Fiches dont les interventions comptent des prises de parole au banc du Gouvernement',
    min: 0,
    max: 0,
    // stats_interventions ne compte que les prises de parole de parlementaire
    // (PRISE_DE_PAROLE_PARLEMENTAIRE, stats-calculator) : Sébastien Lecornu
    // affichait 167 interventions, toutes de ministre (#129). Recompte limité
    // aux personnes qui ont été au Gouvernement, les seules concernées.
    query: `SELECT COUNT(*)::int AS value
      FROM parlementaires p
      JOIN membres_gouvernement mg ON mg.parlementaire_id = p.id
      WHERE p.stats_calculated_at IS NOT NULL
        AND p.stats_interventions <> (
          SELECT COUNT(*) FROM interventions i
          WHERE i.parlementaire_id = p.id
            AND i.est_presidence = false AND i.type <> 'interruption' AND i.reunion_id IS NULL
            AND i.type <> 'reponse_gouvernement'
            AND NOT EXISTS (
              SELECT 1 FROM postes_ministeriels pm
              WHERE pm.membre_id = mg.id
                AND i.date::date >= pm.date_debut
                AND (pm.date_fin IS NULL OR i.date::date <= pm.date_fin)))`,
  },
  // --- Bilan des gouvernements (SPEC-BILAN-MINISTRE.md, §9) ------------------
  projets_loi_manquants: {
    type: 'invariant',
    label: 'Projets de loi absents du bilan (dossiers AN de la 14e législature, et depuis juin 2017)',
    min: 0,
    max: 0,
    // Procédures qui ne sont que des projets : chacune doit avoir sa ligne,
    // sauf quand un autre dossier AN porte le même texte de dépôt (deux
    // dossiers pour la convention avec le Niger déposée le 04/09/2019). La 14e
    // (G6, étape 4) est chargée par `sync-projets-loi-historique`.
    query: `SELECT COUNT(*)::int AS value FROM dossiers_legislatifs d
      WHERE d.uid LIKE 'DL%'
        AND ((d.legislature >= 15 AND d.date_depot >= '2017-06-21') OR d.legislature = 14)
        AND d.procedure_code IN ('1', '3', '4', '6', '21', '33')
        AND NOT EXISTS (SELECT 1 FROM projets_loi p WHERE p.dossier_id = d.id)
        AND NOT EXISTS (
          SELECT 1 FROM dossiers_legislatifs d2 JOIN projets_loi p2 ON p2.dossier_id = d2.id
          WHERE d2.uid LIKE 'DL%' AND d2.id <> d.id AND EXISTS (
            SELECT 1
            FROM jsonb_path_query(d.source_data, '$.**?(@.codeActe == "SN1-DEPOT" || @.codeActe == "AN1-DEPOT").texteAssocie') t1,
                 jsonb_path_query(d2.source_data, '$.**?(@.codeActe == "SN1-DEPOT" || @.codeActe == "AN1-DEPOT").texteAssocie') t2
            WHERE t1 = t2))`,
  },
  projets_loi_sans_signataire: {
    type: 'invariant',
    label: 'Projets de loi déposés depuis juin 2017 sans aucun signataire rattaché à un poste',
    min: 0,
    max: 0,
    // Avant juin 2017 (G6, étape 3), DOSLEG ne nomme pas toujours le ministre :
    // voir `projets_loi_historiques_avec_ministre`.
    query: `SELECT COUNT(*)::int AS value FROM projets_loi p
      WHERE p.date_depot >= DATE '2017-06-21'
        AND NOT EXISTS (SELECT 1 FROM projets_loi_signataires s WHERE s.projet_id = p.id)`,
  },
  projets_loi_historiques_avec_ministre: {
    type: 'threshold',
    label: '% des projets déposés du 02/06/1997 au 20/06/2017 avec au moins un ministre signataire',
    min: 95,
    // 96,5 % le 14/12/2026. Avant 1997, les textes de dépôt à l'Assemblée ne
    // nomment aucun ministre (SPEC G6, §13.1) : la couverture le dit.
    query: `SELECT COALESCE(FLOOR(100.0 * COUNT(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM projets_loi_signataires s WHERE s.projet_id = p.id)) / NULLIF(COUNT(*), 0)), 0)::int AS value
      FROM projets_loi p WHERE p.date_depot >= DATE '1997-06-02' AND p.date_depot < DATE '2017-06-21'`,
  },
  projets_loi_historiques_sur_dossier_an: {
    type: 'invariant',
    label: 'Projets déposés avant juin 2012 rattachés à un dossier de l’Assemblée',
    min: 0,
    max: 0,
    // Avant la 14e législature, l'historique vient de DOSLEG seul : toujours le
    // dossier du Sénat. Les dossiers AN de la 14e (étape 4) commencent avec
    // Ayrault II (premier dépôt le 22/06/2012).
    query: `SELECT COUNT(*)::int AS value FROM projets_loi p
      JOIN dossiers_legislatifs d ON d.id = p.dossier_id
      WHERE p.date_depot < DATE '2012-06-19' AND d.uid NOT LIKE 'SENAT-%'`,
  },
  projets_loi_meme_depot: {
    type: 'invariant',
    label: 'Projets de loi dont le texte de dépôt porte déjà un autre projet (deux dossiers de l’Assemblée pour un même dépôt)',
    min: 0,
    max: 0,
    // Un dépôt, un projet (SPEC G6, §14) : le 14/12/2026, la convention avec le
    // Niger déposée au Sénat le 04/09/2019 l'était deux fois, sur ses deux
    // dossiers de l'Assemblée. Un texte retiré puis redéposé a un nouveau
    // texte de dépôt : ce sont deux projets.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT t #>> '{}' AS texte
      FROM projets_loi p JOIN dossiers_legislatifs d ON d.id = p.dossier_id,
        jsonb_path_query(d.source_data, '$.**?(@.codeActe == "SN1-DEPOT" || @.codeActe == "AN1-DEPOT").texteAssocie') t
      WHERE d.uid LIKE 'DL%'
      GROUP BY 1 HAVING COUNT(DISTINCT p.id) > 1) x`,
  },
  projets_loi_an_14_sur_dossier_senat: {
    type: 'invariant',
    label: 'Projets déposés à l’Assemblée de juin 2012 à juin 2017 restés sur le dossier du Sénat (dossier de la 14e non retrouvé)',
    min: 0,
    max: 0,
    // L'archive de la 14e a le dossier de chaque projet déposé à l'Assemblée :
    // un projet DOSLEG de cette période qui y reste est compté deux fois. Le
    // 14/12/2026, 5 l'étaient avant le rapprochement par le texte de dépôt
    // à l'Assemblée (`texteDepotAN`), dont la prorogation de l'état d'urgence
    // de juillet 2016.
    query: `SELECT COUNT(*)::int AS value FROM projets_loi p
      JOIN dossiers_legislatifs d ON d.id = p.dossier_id
      WHERE d.uid LIKE 'SENAT-%' AND p.chambre_depot = 'assemblee'
        AND p.date_depot >= DATE '2012-06-19' AND p.date_depot < DATE '2017-06-21'`,
  },
  projets_loi_hors_poste: {
    type: 'invariant',
    label: 'Signataires dont le poste ne couvre pas la date de dépôt, ou projet hors de son gouvernement',
    min: 0,
    max: 0,
    query: `SELECT (
      (SELECT COUNT(*) FROM projets_loi_signataires s
        JOIN projets_loi p ON p.id = s.projet_id
        JOIN postes_ministeriels ps ON ps.id = s.poste_id
        WHERE p.date_depot < ps.date_debut OR (ps.date_fin IS NOT NULL AND p.date_depot > ps.date_fin))
      + (SELECT COUNT(*) FROM projets_loi p JOIN gouvernements g ON g.id = p.gouvernement_id
        WHERE p.date_depot < g.date_debut OR (g.date_fin IS NOT NULL AND p.date_depot > g.date_fin)))::int AS value`,
  },
  projets_loi_doublons_senat: {
    type: 'invariant',
    label: 'Projets déposés au Sénat comptés deux fois (dossier du Sénat et dossier AN)',
    min: 0,
    max: 0,
    // Un dépôt au Sénat n'a son propre projet que si aucun dossier AN ne le
    // cite, par son lien vers le Sénat ou par le texte de son acte SN1-DEPOT
    // (même numéro, même date). Le 05/12/2026, trois projets l'étaient deux
    // fois, dont la loi organique n° 2020-365.
    query: `SELECT COUNT(*)::int AS value FROM projets_loi ps
      JOIN dossiers_legislatifs s ON s.id = ps.dossier_id AND s.uid LIKE 'SENAT-%'
      WHERE EXISTS (
        SELECT 1 FROM projets_loi pa
        JOIN dossiers_legislatifs a ON a.id = pa.dossier_id AND a.uid LIKE 'DL%'
        WHERE pa.chambre_depot = 'senat'
          AND (a.url_senat LIKE '%/' || substr(s.uid, 7) || '.html'
            OR (pa.date_depot = ps.date_depot AND EXISTS (
              SELECT 1 FROM jsonb_path_query(a.source_data, '$.**?(@.codeActe == "SN1-DEPOT").texteAssocie') t
              WHERE t #>> '{}' ~ ('^PRJLSNR5S[0-9]+B0*' || substring(s.uid FROM '-([0-9]+)$') || '$')))))`,
  },
  projets_ordonnance_mal_classes: {
    type: 'invariant',
    label: 'Projets dont le titre ratifie une ordonnance, classés comme textes ordinaires',
    min: 0,
    max: 0,
    // Le titre court ne le dit pas toujours (« Code de la commande publique ») :
    // la nature se lit sur le titre long ou le chemin AN. Un projet classé
    // ordinaire alors que son titre ou son chemin parle de ratifier une
    // ordonnance gonflerait le chiffre de tête du gouvernement qui l'a déposé.
    query: `SELECT COUNT(*)::int AS value FROM projets_loi p
      JOIN dossiers_legislatifs d ON d.id = p.dossier_id
      WHERE p.nature IN ('ordinaire', 'organique', 'constitutionnelle')
        AND coalesce(d.titre, '') || ' ' || coalesce(d.source_data->'titreDossier'->>'titreChemin', '')
            ~* 'ratifi[^.]*ordonnance|ordonnance[^.]*ratifi|ratification_ordonnance'`,
  },
  engagements_hors_premier_ministre: {
    type: 'invariant',
    label: 'Recours au 49.3 sans poste de Premier ministre à leur date',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM engagements_responsabilite e
      JOIN postes_ministeriels p ON p.id = e.poste_id
      WHERE p.rang_protocolaire <> 1 OR e.date < p.date_debut OR (p.date_fin IS NOT NULL AND e.date > p.date_fin)`,
  },
  engagements_sans_texte: {
    type: 'invariant',
    label: 'Recours au 49.3 depuis juin 2017 sans le dossier du texte visé',
    min: 0,
    max: 0,
    // 32 sur 32 le 11/11/2026, la réforme des retraites comprise (sa référence
    // diffère d'un suffixe de document entre les deux dossiers). Les recours
    // de la nuit ; avant 2012, la liste de l'Assemblée ne donne que le titre.
    query: `SELECT COUNT(*)::int AS value FROM engagements_responsabilite WHERE dossier_texte_id IS NULL AND dossier_id IS NOT NULL`,
  },
  engagements_valls_sans_texte: {
    type: 'invariant',
    label: 'Recours au 49.3 de 2012 à 2017 sans le dossier de la 14e législature du texte visé',
    min: 0,
    max: 0,
    // Les 6 recours de Valls (loi Macron, loi Travail), reliés par l'archive de
    // la 14e (`sync-censure-historique --archive-an14`, G6 D19.4).
    query: `SELECT COUNT(*)::int AS value FROM engagements_responsabilite
      WHERE cle IS NOT NULL AND date >= DATE '2012-06-19' AND dossier_texte_id IS NULL`,
  },
  censure_ecrivains_disjoints: {
    type: 'invariant',
    label: 'Recours et motions qui ne sont ni de la nuit (dossier ou scrutin, depuis le 20/06/2017) ni de l’historique (clé, avant ; scrutin de la 14e permis)',
    min: 0,
    max: 0,
    // Deux écrivains disjoints (G6, D19.3) : la nuit écrit les lignes qui ont
    // un dossier AN ou un scrutin, `sync-censure-historique` celles qui ont une clé.
    query: `SELECT ((
        SELECT COUNT(*) FROM engagements_responsabilite
        WHERE (dossier_id IS NULL) = (cle IS NULL)
           OR (cle IS NOT NULL AND date > DATE '2017-06-19')
           OR (dossier_id IS NOT NULL AND date < DATE '2017-06-20')
      ) + (
        -- Une motion historique (clé) peut porter le scrutin de son vote quand il
        -- est en base : ceux de la 14e législature (#188), posés par le chargeur.
        SELECT COUNT(*) FROM motions_censure m
        LEFT JOIN scrutins s ON s.id = m.scrutin_id
        WHERE (m.cle IS NULL AND (m.scrutin_id IS NULL OR m.date < DATE '2017-06-20'))
           OR (m.cle IS NOT NULL AND m.date > DATE '2017-06-19')
           OR (m.cle IS NOT NULL AND m.scrutin_id IS NOT NULL
               AND (s.chambre <> 'assemblee' OR s.legislature IS DISTINCT FROM 14
                    OR s.date::date <> m.date OR s.nombre_pour <> m.pour))
      ))::int AS value`,
  },
  motions_sans_jour_ni_voix: {
    type: 'invariant',
    label: 'Motions de censure sans jour de vote, voix pour ou sort',
    min: 0,
    max: 0,
    // Recopiés du scrutin par la nuit, lus dans la liste de l'Assemblée avant
    // 2017 : l'API ne lit plus le scrutin (G6, D19.2).
    query: `SELECT COUNT(*)::int AS value FROM motions_censure WHERE date IS NULL OR pour IS NULL OR adoptee IS NULL`,
  },
  motions_historiques_49_3_sans_recours: {
    type: 'invariant',
    label: 'Motions d’avant juin 2017 en réponse à un 49.3 sans leur recours',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM motions_censure WHERE cle IS NOT NULL AND alinea = 3 AND engagement_id IS NULL`,
  },
  motions_adoptees_avant_2017: {
    type: 'invariant',
    label: 'Motions de censure adoptées avant juin 2017 autres que celle du 4 octobre 1962 (Pompidou), ou celle-ci absente',
    min: 0,
    max: 0,
    // Une seule motion adoptée de 1959 à 2017 ; une autre trahirait une
    // inversion des voix et de la majorité requise à la lecture de la liste.
    query: `SELECT (
        (SELECT COUNT(*) FROM motions_censure WHERE adoptee AND date < DATE '2017-06-20' AND date <> DATE '1962-10-04')
        + CASE WHEN EXISTS (SELECT 1 FROM motions_censure WHERE adoptee AND date = DATE '1962-10-04') THEN 0 ELSE 1 END
      )::int AS value`,
  },
  motions_censure_manquantes: {
    type: 'invariant',
    label: 'Motions de censure votées à l’Assemblée depuis juin 2017 absentes du bilan',
    min: 0,
    max: 0,
    // Chaque motion tombe dans un gouvernement (61 sur 61 le 10/11/2026) et a
    // un alinéa lisible dans son titre.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE s.chambre = 'assemblee' AND s.titre ~* 'motion de censure' AND s.date >= '2017-06-21'
        AND NOT EXISTS (SELECT 1 FROM motions_censure m WHERE m.scrutin_id = s.id)`,
  },
  motions_censure_14e_sans_scrutin: {
    type: 'invariant',
    label: 'Scrutins de motion de censure de la 14e sans motion historique reliée',
    min: 0,
    max: 0,
    // `sync-censure-historique` relie chaque motion à son scrutin (même jour,
    // mêmes voix) : à relancer après le chargement des scrutins de la 14e.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
      WHERE s.chambre = 'assemblee' AND s.legislature = 14 AND s.titre ~* 'motion de censure'
        AND NOT EXISTS (SELECT 1 FROM motions_censure m WHERE m.scrutin_id = s.id AND m.cle IS NOT NULL)`,
  },
  motions_49_3_orphelines: {
    type: 'invariant',
    label: 'Motions de l’alinéa 3 sans aucun recours au 49.3 dans les 10 jours qui précèdent',
    min: 0,
    max: 0,
    // Les trois motions du 24/10/2022 restent sans engagement (PLF et PLFSS
    // 2023 votés le même jour, sans voteRefs en 16e) mais ont deux candidats :
    // ce contrôle ne compte que les motions qu'aucun engagement n'explique.
    query: `SELECT COUNT(*)::int AS value FROM motions_censure m
      JOIN scrutins s ON s.id = m.scrutin_id
      WHERE m.cle IS NULL AND m.alinea = 3 AND m.engagement_id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM engagements_responsabilite e
          WHERE e.date BETWEEN s.date::date - 10 AND s.date::date)`,
  },
  reponses_gouvernement_non_rattachees: {
    type: 'invariant',
    label: 'Chambres dont plus de 1 % des réponses du Gouvernement n’ont pas de poste',
    min: 0,
    max: 0,
    // Restent non rattachées : les réponses pendant les affaires courantes,
    // après la date de fin publiée du poste (Laurent Saint-Martin le 18/12/2024).
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT i.chambre
      FROM interventions i
      LEFT JOIN reponses_gouvernement r ON r.intervention_id = i.id
      WHERE i.type = 'reponse_gouvernement'
      GROUP BY i.chambre
      HAVING COUNT(*) FILTER (WHERE r.id IS NULL) > 0.01 * COUNT(*)) x`,
  },
  gouvernements_hors_presidence: {
    type: 'invariant',
    label: 'Gouvernements qui ne commencent pendant aucune présidence',
    min: 0,
    max: 0,
    // Seul le début compte : un gouvernement peut enjamber une passation
    // (Cazeneuve finit le 17/05/2017, Macron entre en fonction le 14).
    query: `SELECT COUNT(*)::int AS value FROM gouvernements g
      WHERE NOT EXISTS (SELECT 1 FROM presidences pr
                        WHERE g.date_debut >= pr.date_debut
                          AND g.date_debut <= coalesce(pr.date_fin, 'infinity'::date))`,
  },

  // ---- Questions au Gouvernement (#125, SPEC-QUESTIONS-GOUVERNEMENT.md §7) ----
  questions_valeurs_inconnues: {
    type: 'invariant',
    label: 'Questions de chambre, nature ou statut hors des valeurs prévues',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM questions
      WHERE chambre NOT IN ('assemblee', 'senat')
         OR nature NOT IN ('ecrite', 'orale', 'gouvernement')
         OR statut NOT IN ('en_attente', 'repondue', 'retiree', 'caduque', 'fin_mandat', 'transformee', 'annulee')`,
  },
  questions_dates_hors_bornes: {
    type: 'invariant',
    label: 'Questions datées avant leur source (AN : début de leur législature, 14e ou suivantes ; Sénat : 14/02/1978) ou plus de 14 jours dans le futur (date mal lue)',
    min: 0,
    max: 0,
    // Les deux chambres publient d'avance ce qui paraîtra au prochain JO : le
    // 22/11/2026, des réponses datées du jeudi 26 (Sénat) et des clôtures du
    // mardi 24 (AN). Au-delà de deux semaines, c'est une date mal lue. Le Sénat
    // remonte à la première question de son dump (G6, étape 2).
    query: `SELECT COUNT(*)::int AS value FROM questions
      WHERE (chambre = 'assemblee' AND (legislature IS NULL OR legislature < 14
              OR (legislature = 14 AND date_depot < DATE '2012-06-20')
              OR (legislature >= 15 AND date_depot < DATE '2017-06-01')))
         OR (chambre = 'senat' AND date_depot < DATE '1978-02-14')
         OR date_depot > CURRENT_DATE + 14
         OR date_reponse > CURRENT_DATE + 14 OR date_cloture > CURRENT_DATE + 14`,
  },
  questions_statut_reponse_incoherents: {
    type: 'invariant',
    label: 'Questions répondues sans date de réponse, ou porteuses d’une réponse sans être répondues',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM questions
      WHERE (statut = 'repondue' AND date_reponse IS NULL)
         OR (statut <> 'repondue' AND (date_reponse IS NOT NULL OR reponse_texte IS NOT NULL))`,
  },
  questions_reponse_avant_depot: {
    type: 'invariant',
    label: 'Questions dont la réponse est publiée avant la question (Sénat avant 2017 : au-delà des 34 publiées ainsi)',
    min: 0,
    max: 0,
    // Le dump du Sénat date 34 réponses d'avant 2017 avant leur question
    // (mesuré le 13/12/2026) : gardées telles que publiées, tolérées.
    query: `SELECT (COUNT(*) FILTER (WHERE NOT (chambre = 'senat' AND date_depot < DATE '2017-06-21'))
      + GREATEST(COUNT(*) FILTER (WHERE chambre = 'senat' AND date_depot < DATE '2017-06-21') - 34, 0))::int AS value
      FROM questions WHERE date_reponse < date_depot`,
  },
  questions_sans_attribution: {
    type: 'invariant',
    label: 'Questions sans ministère attributaire',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM questions q
      WHERE NOT EXISTS (SELECT 1 FROM questions_attributions a WHERE a.question_id = q.id)`,
  },
  questions_repondues_sans_poste: {
    type: 'invariant',
    label: 'Chambres dont plus de 0,5 % des questions répondues n’ont pas de poste ministériel (Sénat avant 2017 : 1 %)',
    min: 0,
    max: 0,
    // Mesuré le 22/11/2026 (base locale) : AN 0,23 %, Sénat 0,11 %. Le Sénat
    // d'avant le 21/06/2017, sans nom de ministre jusqu'en 2007 : 0,46 % le
    // 13/12/2026 (thèmes sans portefeuille, égalités de la déduction).
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT chambre, historique FROM (
        SELECT chambre, poste_id, (chambre = 'senat' AND date_depot < DATE '2017-06-21') AS historique
        FROM questions WHERE statut = 'repondue') r
      GROUP BY chambre, historique
      HAVING COUNT(*) FILTER (WHERE poste_id IS NULL) > (CASE WHEN historique THEN 0.01 ELSE 0.005 END) * COUNT(*)) x`,
  },
  questions_poste_hors_periode: {
    type: 'invariant',
    label: 'Questions répondues rattachées à un poste qui ne couvre pas la date de réponse (hors réponse après le départ et séance)',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM questions q
      JOIN postes_ministeriels p ON p.id = q.poste_id
      WHERE q.statut = 'repondue' AND q.liaison NOT IN ('apres_depart', 'seance')
        AND NOT (p.date_debut <= q.date_reponse AND (p.date_fin IS NULL OR q.date_reponse <= p.date_fin))`,
  },
  questions_apres_depart_trop_tard: {
    type: 'invariant',
    label: 'Questions répondues plus de 31 jours après la fin du poste auquel elles sont rattachées',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM questions q
      JOIN postes_ministeriels p ON p.id = q.poste_id
      WHERE q.statut = 'repondue' AND q.liaison = 'apres_depart' AND q.date_reponse - p.date_fin > 31`,
  },
  questions_sans_titre: {
    type: 'invariant',
    label: 'Lots (chambre, législature, nature) dont plus de 1 % des questions n’ont pas de titre',
    // La 15e de l'AN range son titre ailleurs (`ANALYSE.ANA`) : lue au mauvais
    // endroit, elle est restée entière sans titre sans qu'aucun contrôle ne le
    // voie (29/11/2026). Le pire lot sain : 17e, QG, 11 sur 1 942 (0,6 %).
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT chambre, legislature, nature FROM questions GROUP BY chambre, legislature, nature
      HAVING COUNT(*) FILTER (WHERE titre IS NULL OR btrim(titre) = '') > 0.01 * COUNT(*)) x`,
  },
  questions_sans_fiche: {
    type: 'invariant',
    label: 'Chambres dont plus de 1 % des questions n’ont pas la fiche de leur auteur (hors Sénat avant 2017 et AN 14e)',
    min: 0,
    max: 0,
    // Les sénateurs partis avant 1998 n'ont pas de fiche : 53,5 % seulement des
    // questions du Sénat d'avant 2017 ont la leur (13/12/2026), hors contrôle.
    // De même les députés de la 14e qui n'ont pas siégé depuis : 37 % des
    // questions de la 14e ont la fiche de leur auteur (14/12/2026).
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT chambre FROM questions
      WHERE NOT (chambre = 'senat' AND date_depot < DATE '2017-06-21')
        AND NOT (chambre = 'assemblee' AND legislature < 15)
      GROUP BY chambre
      HAVING COUNT(*) FILTER (WHERE parlementaire_id IS NULL) > 0.01 * COUNT(*)) x`,
  },
  questions_qg_non_reliees: {
    type: 'invariant',
    label: 'Plus de 5 % des QG de l’Assemblée (15e législature et suivantes) sans leur échange en séance, la séance de la veille étant en base',
    min: 0,
    max: 0,
    // Mesuré en prod le 29/11/2026 : 6,6 % avant la fenêtre de dates du JO
    // (`candidatsQG`) et l'ordre de lecture des séances de la 15e
    // (`ordreDeLecture`), 4,0 % après la seule fenêtre. Restent surtout des
    // séances absentes de l'open data (11 et 18 mars 2026 : 22 QG).
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT 1 FROM questions q
      WHERE q.chambre = 'assemblee' AND q.nature = 'gouvernement' AND q.legislature >= 15
        AND EXISTS (SELECT 1 FROM interventions i
                    WHERE i.chambre = 'assemblee' AND i.type = 'question'
                      AND i.date >= q.date_depot - 1 AND i.date < q.date_depot)
      HAVING COUNT(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM questions_interventions qi WHERE qi.question_id = q.id)) > 0.05 * COUNT(*)) x`,
  },
  questions_qg_senat_non_reliees: {
    type: 'invariant',
    label: 'Plus de 2 % des QG du Sénat sans leur échange en séance, leur texte publié et la séance de la veille étant en base',
    min: 0,
    max: 0,
    // L'échange se retrouve par le texte publié (`relierQGSenat`). Mesuré en
    // prod le 29/11/2026 : 4 368 QG reliées sur 4 404 ; sur les 36 autres, 18
    // n'ont pas encore de texte (séance de la veille) et 18 n'ont aucune prise
    // de leur auteur ce jour-là dans le compte rendu.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT 1 FROM questions q
      WHERE q.chambre = 'senat' AND q.nature = 'gouvernement' AND coalesce(q.texte, '') <> ''
        AND EXISTS (SELECT 1 FROM interventions i
                    WHERE i.chambre = 'senat'
                      AND i.date >= q.date_depot - 1 AND i.date < q.date_depot)
      HAVING COUNT(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM questions_interventions qi WHERE qi.question_id = q.id)) > 0.02 * COUNT(*)) x`,
  },
  questions_theme_date_hors_historique: {
    type: 'invariant',
    label: 'Questions au ministre déduit du thème hors du Sénat d’avant le 21/06/2017',
    min: 0,
    max: 0,
    // La déduction (`theme_date`, G6 D16.4) ne vaut que pour le Sénat sans nom
    // de ministre : ailleurs, la source le nomme ou donne son organe.
    query: `SELECT COUNT(*)::int AS value FROM questions
      WHERE liaison = 'theme_date' AND NOT (chambre = 'senat' AND date_depot < DATE '2017-06-21')`,
  },
  questions_fraicheur: {
    type: 'invariant',
    label: 'Chambres sans question écrite publiée depuis plus de 21 jours',
    min: 0,
    max: 0,
    // Le JO publie des questions chaque semaine, été compris (creux de 14
    // jours au plus, 21 à la formation d'un gouvernement). Une dissolution
    // déclenche l'alerte : elle s'explique.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT chambre FROM questions WHERE nature = 'ecrite'
      GROUP BY chambre HAVING max(date_depot) < CURRENT_DATE - 21) x`,
  },
  questions_fin_mandat_en_masse: {
    type: 'invariant',
    label: 'Jours où plus de 1 000 questions de l’AN sont closes « fin de mandat » (fin de législature non déclarée : FIN_LEGISLATURE_AN)',
    min: 0,
    max: 0,
    // Une fin de législature clôt toutes les questions sans réponse le même
    // jour (10 042 le 21/06/2022) : ce sont des caduques. Les vrais départs
    // sont étalés (274 au plus en un jour, le 01/09/2020).
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT date_cloture FROM questions
      WHERE chambre = 'assemblee' AND statut = 'fin_mandat'
      GROUP BY date_cloture HAVING COUNT(*) > 1000) x`,
  },
  questions_source_incomplete: {
    type: 'invariant',
    label: 'Questions illisibles ou absentes de la source à la dernière synchronisation (AN, Sénat)',
    min: 0,
    max: 0,
    query: `SELECT COALESCE(SUM((l.metadata->>'illisibles')::int + (l.metadata->>'disparues')::int), 0)::int AS value
      FROM (
        SELECT DISTINCT ON (source) source, metadata FROM sync_logs
        WHERE data_type = 'questions' AND statut = 'completed' AND metadata ? 'disparues'
        ORDER BY source, started_at DESC) l`,
  },

  // ---- Seuils quantitatifs (minimums) ----
  questions_assemblee_count: {
    type: 'threshold',
    label: 'Questions de l’Assemblée (15e législature et suivantes)',
    // 96 315 le 22/11/2026 (15e : 52 232, 16e : 21 483, 17e : 22 600). Sans
    // la 14e : elle masquerait une panne de la nuit.
    min: 96_000,
    query: `SELECT COUNT(*)::int AS value FROM questions WHERE chambre = 'assemblee' AND legislature >= 15`,
  },
  questions_assemblee_14_count: {
    type: 'threshold',
    label: 'Questions de l’Assemblée de la 14e législature (2012-2017)',
    // 110 540 lisibles dans les archives figées (G6, étape 4), chargées une
    // fois par `sync-questions-historique --an`.
    min: 105_000,
    query: `SELECT COUNT(*)::int AS value FROM questions WHERE chambre = 'assemblee' AND legislature = 14`,
  },
  questions_assemblee_14_avec_poste: {
    type: 'threshold',
    label: '% des questions de l’Assemblée de la 14e législature rattachées à un poste ministériel',
    // Par le libellé du ministère et la date, comme la 15e : 99,9 % simulé le
    // 14/12/2026.
    min: 99,
    query: `SELECT COALESCE(FLOOR(100.0 * COUNT(poste_id) / NULLIF(COUNT(*), 0)), 0)::int AS value
      FROM questions WHERE chambre = 'assemblee' AND legislature = 14`,
  },
  questions_senat_count: {
    type: 'threshold',
    label: 'Questions du Sénat depuis 1978',
    // 61 282 depuis le 21/06/2017 le 22/11/2026 ; avec l'historique (G6,
    // étape 2) : 294 732 en local le 13/12/2026 (233 065 avant le 21/06/2017).
    min: 290_000,
    query: `SELECT COUNT(*)::int AS value FROM questions WHERE chambre = 'senat'`,
  },
  parlementaires_count: {
    type: 'threshold',
    label: 'Nombre de parlementaires',
    min: 900,
    query: `SELECT COUNT(*)::int AS value FROM parlementaires`,
  },
  membres_gouvernement_photo_rate: {
    type: 'threshold',
    // Membres sans fiche : photo de Wikidata (#136). 149 sur 166 le
    // 15/11/2026 (89 %) ; les autres n'ont pas de rapprochement sûr, pas
    // d'image sur Wikidata, ou une image au crédit inexploitable. Avec les
    // ministres de 1959 à 2007 (G6), 388 sur 575 le 13/12/2026 (67 %) : 111
    // d'entre eux n'ont aucune image sur Wikidata, les photos libres des
    // années 1960 et 1970 sont rares. Les députés de la 14e (#188) rendent leur
    // fiche à 58 ministres de 2012 à 2017, presque tous avec photo : 332 sur 517
    // le 20/12/2026 (64 %), sans aucune photo perdue.
    label: 'Taux de membres du Gouvernement sans fiche avec photo (%)',
    min: 60,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (avec * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(photo_url) AS avec FROM membres_gouvernement WHERE parlementaire_id IS NULL) sub`,
  },
  senat_photo_rate: {
    type: 'threshold',
    // L'annuaire du Sénat ne donne l'avatar que des sénateurs en exercice :
    // 619 anciens sur 692 n'avaient pas de photo le 15/11/2026, Sébastien
    // Lecornu compris. `sync-photos-senat` la prend sur senat.fr (#136) ;
    // il n'en reste que 6, que le Sénat ne publie pas (99 %).
    label: 'Taux de fiches du Sénat avec photo (%)',
    min: 98,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (avec * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(photo_url) AS avec FROM parlementaires WHERE chambre = 'senat') sub`,
  },
  groupes_count: {
    type: 'threshold',
    label: 'Nombre de groupes politiques',
    min: 15,
    query: `SELECT COUNT(*)::int AS value FROM groupes_politiques`,
  },
  scrutins_count: {
    type: 'threshold',
    label: 'Nombre de scrutins',
    min: 5000,
    query: `SELECT COUNT(*)::int AS value FROM scrutins`,
  },
  votes_count: {
    type: 'threshold',
    label: 'Nombre de votes',
    min: 1000000,
    query: `SELECT COUNT(*)::int AS value FROM votes`,
  },
  amendements_count: {
    type: 'threshold',
    label: "Nombre d'amendements",
    min: 150000,
    query: `SELECT COUNT(*)::int AS value FROM amendements`,
  },
  textes_senat_count: {
    type: 'threshold',
    // Les textes AMELI (9 075 le 21/11/2026) : sans eux, aucun amendement du
    // Sénat ne reçoit son dossier et aucun scrutin du Sénat n'est relié.
    label: 'Nombre de textes du Sénat (AMELI)',
    min: 5000,
    query: `SELECT COUNT(*)::int AS value FROM textes_senat`,
  },
  amendements_commission_senat_recents: {
    type: 'threshold',
    // Le CSV de commission n'était pas lu : aucun amendement de commission du
    // Sénat n'est entré du 11/02 au 22/11/2026 (2 783 publiés dans AMELI depuis
    // mars). 90 jours couvrent la suspension d'août.
    label: 'Amendements de commission du Sénat déposés depuis 90 jours',
    min: 1,
    query: AMENDEMENTS_COMMISSION_SENAT_RECENTS_SQL,
  },

  // ---- Textes repris (#165) ----
  textes_repris_count: {
    type: 'threshold',
    // 1 184 « reprend » + 2 300 « en partie » sur les dépôts des 15e à 17e
    // législatures, mesurés le 23/12/2026. Recalculés chaque nuit en entier :
    // une chute veut dire des textes déposés qu'on ne lit plus (gabarit de
    // l'AN changé), ou une table jamais remplie (`sync-textes-deposes --tous`).
    label: 'Liens de reprise entre textes déposés',
    min: 3000,
    query: `SELECT COUNT(*)::int AS value FROM dossiers_reprises`,
  },
  textes_repris_sens: {
    type: 'invariant',
    label: 'Liens de reprise dont le texte repris est déposé après le texte qui le reprend',
    min: 0,
    max: 0,
    // Le lien va du plus récent au plus ancien. Une ligne ici : une date de
    // dépôt corrigée par la source depuis le calcul, ou un calcul faux.
    query: `SELECT COUNT(*)::int AS value FROM dossiers_reprises r
      JOIN dossiers_legislatifs d ON d.id = r.dossier_id
      JOIN dossiers_legislatifs a ON a.id = r.dossier_repris_id
      WHERE (d.date_depot AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date < (a.date_depot AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date OR r.dossier_id = r.dossier_repris_id`,
  },

  // ---- Fiches des parlementaires : textes déposés et parcours ----
  textes_auteurs_an: {
    type: 'threshold',
    // Recalculés chaque nuit en entier : une chute veut dire un `initiateur` qui
    // a changé de forme dans les dossiers AN, ou une table jamais remplie
    // (`sync-auteurs-textes`).
    label: 'Auteurs de propositions déposées à l’Assemblée',
    // 8 960 et 4 093 le 29/12/2026, en local.
    min: 8000,
    query: `SELECT COUNT(*)::int AS value FROM dossiers_auteurs a JOIN dossiers_legislatifs d ON d.id = a.dossier_id WHERE d.uid NOT LIKE 'SENAT-%'`,
  },
  textes_auteurs_senat: {
    type: 'threshold',
    label: 'Auteurs de propositions déposées au Sénat',
    min: 1500,
    query: `SELECT COUNT(*)::int AS value FROM dossiers_auteurs a JOIN dossiers_legislatifs d ON d.id = a.dossier_id WHERE d.uid LIKE 'SENAT-%'`,
  },
  parcours_sans_preuve: {
    type: 'invariant',
    label: 'Faits de parcours publiés sans phrase de preuve',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM parcours_parlementaires p, jsonb_array_elements(p.faits) f
      WHERE COALESCE(jsonb_array_length(f -> 'preuves'), 0) = 0`,
  },

  // ---- Pétitions citoyennes (#84) ----
  petitions_an_count: {
    type: 'threshold',
    // 5 235 dans le fichier du 18/11/2026. La synchronisation refuse de
    // supprimer plus de 1 % des pétitions d'un coup : une chute ici vient donc
    // d'une base qui n'a jamais été remplie.
    label: "Nombre de pétitions de l'Assemblée nationale",
    min: 5000,
    query: `SELECT COUNT(*)::int AS value FROM petitions WHERE chambre = 'assemblee'`,
  },
  petitions_senat_count: {
    type: 'threshold',
    label: 'Nombre de pétitions du Sénat',
    min: 850,
    query: `SELECT COUNT(*)::int AS value FROM petitions WHERE chambre = 'senat'`,
  },
  petitions_commission_non_rattachee: {
    type: 'invariant',
    label: 'Pétitions AN dont le libellé de commission ne mène à aucune commission permanente',
    min: 0,
    max: 0,
    // Les 8 libellés du fichier correspondent aux 8 commissions permanentes,
    // apostrophes typographiques mises à part. Un libellé nouveau (une
    // commission renommée, une neuvième) laisse la pétition hors des pages de
    // commission et de la garde des étapes d'agenda : à rattacher.
    query: `SELECT COUNT(*)::int AS value FROM petitions
      WHERE chambre = 'assemblee' AND commission_source IS NOT NULL AND commission_id IS NULL`,
  },
  petitions_dossier_sans_petition: {
    type: 'invariant',
    label: 'Dossiers AN de la procédure « Pétitions » rattachés à aucune pétition',
    min: 0,
    max: 0,
    // Un rapport sur une pétition est LE fait que la page de la pétition doit
    // montrer. Un dossier sans pétition : titre sans numéro, numéro inconnu ou
    // d'une autre législature (voir les rejets de `petitions-parcours --dry-run`).
    query: `SELECT COUNT(*)::int AS value FROM dossiers_legislatifs d
      WHERE d.procedure_code = '16' AND d.uid LIKE 'DLR5%'
        AND NOT EXISTS (SELECT 1 FROM petitions_etapes e WHERE e.dossier_id = d.id AND e.type = 'rapport')`,
  },
  petitions_etape_agenda_hors_commission: {
    type: 'invariant',
    label: "Étapes d'agenda rattachées à une pétition d'une autre commission que la réunion",
    min: 0,
    max: 0,
    // La garde de commission est ce qui écarte un « n° » appartenant à un autre
    // texte du même point de l'ordre du jour (2 faux positifs sur 14 mesurés le
    // 22/11/2026 sans elle). Une ligne ici veut dire qu'elle a sauté.
    query: `SELECT COUNT(*)::int AS value FROM petitions_etapes e
      JOIN petitions p ON p.id = e.petition_id
      JOIN reunions r ON r.id = e.reunion_id
      WHERE e.source = 'agenda_an' AND r.commission_id IS DISTINCT FROM p.commission_id`,
  },
  petitions_compteur_sans_releve: {
    type: 'invariant',
    label: 'Pétitions dont le compteur diffère de leur dernier relevé de signatures',
    min: 0,
    max: 0,
    // Chaque synchronisation relève les compteurs qui ont changé : un écart
    // veut dire une courbe de signatures fausse.
    query: `SELECT COUNT(*)::int AS value FROM petitions p
      LEFT JOIN LATERAL (
        SELECT r.signatures FROM petitions_releves r
        WHERE r.petition_id = p.id ORDER BY r.date DESC LIMIT 1
      ) d ON true
      WHERE p.signatures IS NOT NULL AND p.signatures IS DISTINCT FROM d.signatures`,
  },
  petitions_fichier_perime: {
    type: 'invariant',
    label: 'Fichiers de pétitions data.gouv.fr inchangés depuis plus de 15 jours',
    min: 0,
    max: 0,
    // Republiés chaque semaine. De novembre 2025 à avril 2026, le fichier AN
    // est resté figé sans que rien ne le signale : on le veut voir.
    query: `SELECT COUNT(*)::int AS value FROM source_states
      WHERE source = 'datagouv' AND data_type LIKE 'petitions%'
        AND last_modified < now() - interval '15 days'`,
  },

  // ---- Auditions du Gouvernement (agenda, workers/auditions-gouvernement.ts) ----
  auditions_gouvernement_count: {
    type: 'threshold',
    // 675 auditions sur les réunions en base (depuis mai 2024), mesuré le
    // 13/12/2026 sur la prod. L'étape refuse d'en supprimer plus de 20 % d'un
    // coup : une chute ici vient d'une base jamais remplie.
    label: 'Auditions de membres du Gouvernement rapprochées des réunions',
    min: 600,
    query: `SELECT COUNT(*)::int AS value FROM auditions_gouvernement`,
  },
  auditions_gouvernement_hors_fonction: {
    type: 'invariant',
    label: "Auditions rattachées à un poste que le membre n'occupait pas le jour de la réunion",
    min: 0,
    max: 0,
    // Jour à Paris, bornes du poste comprises, comme le rapprochement
    // (`date_debut` est un timestamp sans fuseau, en UTC : d'où les deux
    // conversions). Un
    // poste réécrit par AMO30 (dates corrigées) sans nouveau passage de
    // l'étape se verrait ici.
    query: `SELECT COUNT(*)::int AS value FROM auditions_gouvernement a
      JOIN reunions r ON r.id = a.reunion_id
      JOIN postes_ministeriels p ON p.id = a.poste_id
      WHERE p.membre_id <> a.membre_id
         OR (r.date_debut AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date < p.date_debut
         OR (r.date_debut AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date > COALESCE(p.date_fin, 'infinity'::date)`,
  },
  auditions_gouvernement_seance: {
    type: 'invariant',
    label: 'Auditions rattachées à une séance publique',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM auditions_gouvernement a
      JOIN reunions r ON r.id = a.reunion_id
      WHERE r.type = 'seance'`,
  },

  // ---- Application des lois (G3, #126) ----
  application_lois_count: {
    type: 'threshold',
    // 2 072 lois dans le fichier du 04/12/2026. La synchronisation refuse de
    // supprimer plus de 2 % des lois d'un coup : une chute ici vient d'une base
    // jamais remplie.
    label: "Lois suivies par le baromètre de l'application des lois",
    min: 2000,
    query: `SELECT COUNT(*)::int AS value FROM lois_application`,
  },
  application_lois_sans_dossier: {
    type: 'invariant',
    label: 'Lois promulguées depuis juin 2017, parues depuis plus de 7 jours, sans aucun dossier',
    min: 0,
    max: 0,
    // Trois clés (uid AN, signet Sénat, numéro de loi) retrouvaient 649 lois
    // sur 650 le 05/12/2026 ; la dernière était parue l'avant-veille.
    query: `SELECT COUNT(*)::int AS value FROM lois_application
      WHERE legislature >= 15 AND date_loi < current_date - 7
        AND dossier_an_id IS NULL AND dossier_senat_id IS NULL`,
  },
  application_lois_conflits: {
    type: 'invariant',
    label: 'Lois dont deux clés désignent deux dossiers différents de la même chambre',
    min: 0,
    max: 0,
    // La loi n'est alors rattachée à aucun dossier de cette chambre
    // (sources/application-lois/rattachement.ts) : mieux vaut le voir.
    query: `WITH n AS (
        SELECT loi_numero, uid LIKE 'SENAT-%' AS senat, array_agg(id) AS ids
        FROM dossiers_legislatifs WHERE loi_numero IS NOT NULL GROUP BY 1, 2)
      SELECT COUNT(*)::int AS value FROM lois_application l
      LEFT JOIN dossiers_legislatifs ua ON ua.uid = l.an_dossier_uid AND ua.uid NOT LIKE 'SENAT-%'
      LEFT JOIN dossiers_legislatifs us ON us.uid = 'SENAT-' || l.senat_signet
      LEFT JOIN n na ON na.loi_numero = l.numero AND NOT na.senat
      LEFT JOIN n ns ON ns.loi_numero = l.numero AND ns.senat
      WHERE (ua.id IS NOT NULL AND na.ids IS NOT NULL AND NOT ua.id = ANY(na.ids))
         OR (ua.id IS NULL AND cardinality(na.ids) > 1)
         OR (us.id IS NOT NULL AND ns.ids IS NOT NULL AND NOT us.id = ANY(ns.ids))
         OR (us.id IS NULL AND cardinality(ns.ids) > 1)`,
  },
  application_lois_comptes: {
    type: 'invariant',
    label: 'Lois dont les comptes publiés diffèrent du recompte de leurs mesures',
    min: 0,
    max: 0,
    // Mesures attendues = mesures hors « sans objet » ; appliquées = « appliqué ».
    // Vrai pour les 2 072 lois le 04/12/2026 : un écart dit qu'une mesure n'a
    // pas été écrite, ou que la source a changé de définition.
    query: `SELECT COUNT(*)::int AS value FROM lois_application l
      LEFT JOIN (
        SELECT loi_id, COUNT(*) FILTER (WHERE etat <> 'sans_objet') AS attendues,
               COUNT(*) FILTER (WHERE etat = 'appliquee') AS appliquees
        FROM mesures_application GROUP BY loi_id) m ON m.loi_id = l.id
      WHERE l.mesures_attendues <> COALESCE(m.attendues, 0) OR l.mesures_appliquees <> COALESCE(m.appliquees, 0)`,
  },
  application_lois_gouvernement: {
    type: 'invariant',
    label: 'Lois dont le gouvernement publié par la source diffère du gouvernement en fonction à leur date',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM lois_application l
      LEFT JOIN gouvernements g ON g.id = l.gouvernement_id
      WHERE l.gouvernement_source IS NOT NULL
        AND upper(g.libelle_source) IS DISTINCT FROM upper(l.gouvernement_source)`,
  },
  application_lois_etats_inconnus: {
    type: 'invariant',
    label: "Mesures d'application dont l'état n'est pas appliqué, en attente ou sans objet",
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM mesures_application
      WHERE etat NOT IN ('appliquee', 'en_attente', 'sans_objet')`,
  },
  application_lois_textes_legi: {
    type: 'threshold',
    label: "Textes d'application trouvés dans l'index LEGI (%)",
    // 98,9 % le 05/12/2026 (7 573 textes sur 7 659). Le titre et la date d'un
    // décret viennent de l'index : une chute dit que l'index ou le baromètre
    // a changé d'identifiants.
    min: 98,
    query: `SELECT COALESCE(FLOOR(100.0 * COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM legi_textes t WHERE t.cid = c.cid))
              / NULLIF(COUNT(*), 0)), 0)::int AS value
      FROM (SELECT DISTINCT texte_cid AS cid FROM mesures_application WHERE texte_cid IS NOT NULL) c`,
  },
  application_lois_fichier_perime: {
    type: 'invariant',
    label: "Baromètre de l'application des lois inchangé depuis plus de 3 jours",
    min: 0,
    max: 0,
    // Régénéré chaque jour vers 05:05 UTC.
    query: `SELECT COUNT(*)::int AS value FROM source_states
      WHERE source = 'leximpact' AND data_type = 'application_lois'
        AND last_modified < now() - interval '3 days'`,
  },

  // ---- Déclarations HATVP (G4, #127) ----
  declarations_hatvp_count: {
    type: 'threshold',
    // 3 861 déclarations de 985 personnes dans la liste du 02/12/2026. La
    // synchronisation refuse d'en supprimer plus d'un quart d'un coup : une
    // chute ici vient d'une base jamais remplie.
    label: 'Déclarations HATVP des parlementaires et des membres du Gouvernement',
    min: 3000,
    query: `SELECT COUNT(*)::int AS value FROM hatvp_declarations`,
  },
  declarations_hatvp_parlementaires_non_rattaches: {
    type: 'invariant',
    label: 'Personnes listées par la HATVP comme député ou sénateur, sans fiche rattachée',
    min: 0,
    max: 0,
    // L'identifiant AN ou Sénat de la liste retrouvait 3 692 lignes sur 3 734 le
    // 06/12/2026 (0 désaccord avec le nom), le nom unique les autres. Un écart :
    // une fiche absente, un identifiant inconnu, ou un homonyme écarté.
    query: `SELECT COUNT(*)::int AS value FROM hatvp_declarants d
      WHERE d.parlementaire_id IS NULL
        AND EXISTS (SELECT 1 FROM hatvp_declarations x WHERE x.declarant_id = d.id AND x.type_mandat IN ('depute', 'senateur'))`,
  },
  declarations_hatvp_gouvernement_non_rattaches: {
    type: 'invariant',
    label: 'Personnes listées par la HATVP comme membre du Gouvernement, sans membre rattaché',
    min: 0,
    max: 0,
    // Par le nom, seul parmi les membres en fonction ou partis depuis moins de
    // deux ans : 37 sur 37 en prod le 06/12/2026.
    query: `SELECT COUNT(*)::int AS value FROM hatvp_declarants d
      WHERE d.membre_gouvernement_id IS NULL
        AND EXISTS (SELECT 1 FROM hatvp_declarations x WHERE x.declarant_id = d.id AND x.type_mandat = 'gouvernement')`,
  },
  declarations_hatvp_contenu: {
    type: 'threshold',
    label: "Déclarations d'intérêts publiées dont le contenu a été retrouvé dans le XML de la HATVP (%)",
    // 99,4 % le 06/12/2026 (1 629 sur 1 638) : les autres ont une date de dépôt
    // ou un nom saisis autrement dans les deux fichiers.
    min: 98,
    query: `SELECT COALESCE(FLOOR(100.0 * COUNT(*) FILTER (WHERE contenu IS NOT NULL) / NULLIF(COUNT(*), 0)), 0)::int AS value
      FROM hatvp_declarations
      WHERE document IS NOT NULL AND type_document IN ('dia', 'diam', 'di', 'dim')`,
  },
  declarations_hatvp_patrimoine_parlementaire: {
    type: 'invariant',
    label: "Patrimoines de parlementaires avec un document ou un contenu (consultables en préfecture seulement)",
    min: 0,
    max: 0,
    // Code électoral, art. LO 135-2 : la loi n'en permet pas la publication.
    query: `SELECT COUNT(*)::int AS value FROM hatvp_declarations
      WHERE type_mandat IN ('depute', 'senateur') AND type_document LIKE 'dsp%'
        AND (document IS NOT NULL OR contenu IS NOT NULL)`,
  },
  declarations_hatvp_contenu_hors_interets: {
    type: 'invariant',
    label: "Déclarations HATVP avec un contenu qui ne sont pas des déclarations d'intérêts",
    min: 0,
    max: 0,
    // Le patrimoine d'un ministre est publié, mais la loi n'en prévoit la
    // réutilisation que pour les déclarations d'intérêts (loi 2013-907, art. 5 IV).
    query: `SELECT COUNT(*)::int AS value FROM hatvp_declarations
      WHERE contenu IS NOT NULL AND type_document NOT IN ('dia', 'diam', 'di', 'dim')`,
  },
  declarations_hatvp_nom_conjoint: {
    type: 'invariant',
    label: 'Déclarations HATVP dont le contenu reprend le nom du conjoint',
    min: 0,
    max: 0,
    // La loi exclut ce nom de la publication (LO 135-2 III, loi 2013-907 art. 5 III).
    query: `SELECT COUNT(*)::int AS value FROM hatvp_declarations WHERE contenu::text LIKE '%nomConjoint%'`,
  },
  declarations_hatvp_fichier_perime: {
    type: 'invariant',
    label: 'Liste des déclarations de la HATVP inchangée depuis plus de 30 jours',
    min: 0,
    max: 0,
    // La HATVP publie par vagues (fichier du 02/12/2026 le 06/12) : le seuil
    // ne vise qu'une source arrêtée. À resserrer quand le rythme sera mesuré.
    query: `SELECT COUNT(*)::int AS value FROM source_states
      WHERE source = 'hatvp' AND data_type = 'declarations'
        AND last_modified < now() - interval '30 days'`,
  },
  // ---- Mandats locaux des parlementaires (#198) ----
  mandats_locaux_count: {
    type: 'threshold',
    // 1 691 mandats publiables pour 1 061 fiches avec le répertoire du
    // 20/11/2026. Une chute vient d'un rapprochement cassé ou d'un fichier vide.
    label: 'Mandats locaux en cours de parlementaires, en exercice et anciens',
    min: 1400,
    query: `SELECT COUNT(*)::int AS value FROM mandats_locaux WHERE disparu_le IS NULL AND reserve IS NULL`,
  },
  mandats_locaux_maires: {
    type: 'threshold',
    // 181 le 23/12/2026, dont 171 anciens parlementaires.
    label: 'Parlementaires, en exercice et anciens, maires aujourd’hui',
    min: 140,
    query: `SELECT COUNT(*)::int AS value FROM mandats_locaux
      WHERE famille = 'commune' AND role = 'maire' AND disparu_le IS NULL AND reserve IS NULL`,
  },
  mandats_locaux_deux_maires: {
    type: 'invariant',
    label: 'Communes dont deux fiches seraient maires en même temps',
    min: 0,
    max: 0,
    // Une commune n'a qu'un maire : deux fiches, c'est un homonyme rattaché à tort.
    query: `SELECT COUNT(*)::int AS value FROM (
      SELECT code_collectivite FROM mandats_locaux
      WHERE famille = 'commune' AND role = 'maire' AND disparu_le IS NULL AND reserve IS NULL
      GROUP BY code_collectivite HAVING COUNT(*) > 1) x`,
  },
  mandats_locaux_repertoire_perime: {
    type: 'invariant',
    label: 'Répertoire national des élus : fichier des maires vieux de plus de 6 mois',
    min: 0,
    max: 0,
    // Publié chaque trimestre. Au-delà, des mairies quittées resteraient affichées.
    query: `SELECT COUNT(*)::int AS value FROM source_states
      WHERE source = 'interieur' AND data_type = 'mandats_locaux'
        AND last_modified < now() - interval '6 months'`,
  },
  interventions_count: {
    type: 'threshold',
    // Relevé de 70 000 au passage des débats AN à syceron. Ramené de 600 000
    // à 500 000 quand on a cessé de compter des paragraphes de compte rendu
    // pour compter des tours de parole : recoller les propos que le chahut
    // coupait a retiré un cinquième des lignes sans retirer un mot de texte.
    // Test de fumée sur le volume brut — il compte donc aussi la mécanique de
    // séance et les interruptions.
    label: "Nombre d'interventions",
    min: 500000,
    query: `SELECT COUNT(*)::int AS value FROM interventions`,
  },
  debats_rattaches_par_scrutin: {
    type: 'threshold',
    // Le rattachement grossier — une intervention prend le scrutin de sa
    // journée quand il n'y en a qu'un — ne couvrait que 120 journées sur
    // 1 115 : partout ailleurs la page d'un scrutin montrait le débat du jour
    // entier, et trois scrutins du même jour affichaient les mêmes
    // interventions. Ce seuil garde la trace du rattachement fin, celui qui
    // lit les mises aux voix du compte rendu.
    //
    // 144 546 liens aujourd'hui, pour 12 292 mises aux voix rapprochées d'un
    // scrutin sur 12 471. Le compte a bondi quand le relevé des mises aux voix
    // a cessé de dépendre du seul code de grammaire : les votes sur l'ensemble
    // d'un texte et les motions y sont entrés.
    //
    // La chambre est filtrée depuis que le Sénat écrit dans la même table :
    // sans cela le compte mêlait les deux, et l'effondrement du rattachement
    // d'une chambre pouvait être masqué par le volume de l'autre.
    label: 'Liens débat-scrutin (Assemblée)',
    min: 130000,
    query: `SELECT COUNT(*)::int AS value
            FROM intervention_scrutin isc
            JOIN scrutins s ON s.id = isc.scrutin_id
            WHERE s.chambre = 'assemblee'`,
  },
  scrutins_avec_debat_an: {
    type: 'threshold',
    // Le seuil précédent compte des lignes ; celui-ci compte ce que le lecteur
    // constate — le nombre de votes dont la page montre le débat qui les a
    // précédés. Un rattachement qui se replierait sur quelques gros scrutins
    // garderait le volume de liens sans que la couverture suive : il faut donc
    // les deux.
    //
    // 12 265 scrutins sur 12 539, soit 98 % de la 17e et 96 % de la 16e.
    label: 'Scrutins de l\'Assemblée dont on montre le débat',
    min: 11500,
    query: `SELECT COUNT(DISTINCT isc.scrutin_id)::int AS value
            FROM intervention_scrutin isc
            JOIN scrutins s ON s.id = isc.scrutin_id
            WHERE s.chambre = 'assemblee'`,
  },
  scrutins_avec_debat_senat: {
    type: 'threshold',
    // Le Sénat se rattache par le sujet examiné et non par les chiffres
    // proclamés, que son compte rendu ne publie pas : le libellé du scrutin
    // d'un côté, la section de discussion de l'autre, bornées au même texte.
    //
    // Le périmètre atteignable est celui de nos comptes rendus, du 16/01/2024
    // au 21/07/2026 : 812 scrutins sur les 4 775 du Sénat, le reste précédant
    // le corpus. 759 d'entre eux ont un débat effectif — 43 autres ont bien
    // trouvé leur section, mais l'article y a été voté sans discussion.
    //
    // Le plancher est volontairement bas devant les 759 constatés : il garde
    // contre une panne franche du rattachement, pas contre la variation de
    // quelques scrutins au fil des séances nouvelles.
    label: 'Scrutins du Sénat dont on montre le débat',
    min: 700,
    query: `SELECT COUNT(DISTINCT isc.scrutin_id)::int AS value
            FROM intervention_scrutin isc
            JOIN scrutins s ON s.id = isc.scrutin_id
            WHERE s.chambre = 'senat'`,
  },
  interventions_explication_vote_an: {
    type: 'threshold',
    // L'Assemblée ne code pas ses explications de vote : `EXPL_VOTE`
    // n'apparaît que 7 fois sur les 601 séances de la 17e législature, et les
    // orateurs qui s'y succèdent portent un code générique. On ne les tenait
    // donc que par l'annonce faite au perchoir — et tant qu'on ne la lisait
    // pas, le corpus n'en comptait que 7 au lieu de 2 220, sans que rien ne le
    // signale. Ce seuil est là pour que la panne se voie si la lecture de
    // cette annonce cesse de fonctionner.
    label: "Explications de vote de l'Assemblée",
    min: 1800,
    query: `SELECT COUNT(*)::int AS value FROM interventions
            WHERE chambre = 'assemblee' AND type = 'explication_vote'`,
  },
  interventions_amendement_an: {
    type: 'threshold',
    // Même logique : le numéro d'amendement se lit sur l'attribut `adt` du
    // paragraphe. Il avait d'abord été cherché sur `valeur`, qui porte tout
    // autre chose : le champ est resté vide sur 276 137 lignes et faux sur les
    // 4 autres, pendant des semaines, sans qu'aucun contrôle ne s'en émeuve.
    label: "Interventions rattachées à un amendement (Assemblée)",
    min: 40000,
    query: `SELECT COUNT(*)::int AS value FROM interventions
            WHERE chambre = 'assemblee' AND cardinality(amendements_vises) > 0`,
  },
  lobbyistes_count: {
    type: 'threshold',
    label: 'Nombre de lobbyistes',
    min: 3500,
    query: `SELECT COUNT(*)::int AS value FROM lobbyistes WHERE sorti_du_registre_le IS NULL`,
  },
  lobbyistes_categorie_inconnue: {
    type: 'invariant',
    // Une catégorie absente de `sources/hatvp/categories.ts` tombe en « autre » :
    // 1 080 syndicats et fédérations sont restés rangés en « entreprise » par défaut.
    label: 'Lobbyistes inscrits sans catégorie HATVP connue',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM lobbyistes
            WHERE sorti_du_registre_le IS NULL
              AND (categorie_libelle IS NULL
                OR ${normaliserSql('categorie_libelle')} NOT IN (${CATEGORIES_SQL}))`,
  },
  lobbyistes_budget_sans_tranche: {
    type: 'invariant',
    // La HATVP publie une tranche par exercice, jamais un montant.
    label: 'Lobbyistes inscrits avec un budget sans tranche ni exercice',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM lobbyistes
            WHERE sorti_du_registre_le IS NULL
              AND num_nulls(budget_annuel, budget_libelle, exercice_debut, exercice_fin, effectif_declare) NOT IN (0, 5)`,
  },
  lobbyistes_budget_pas_du_dernier_exercice: {
    type: 'invariant',
    // La synchro gardait le maximum de tous les exercices : la LPO affichait
    // les 10 millions d'euros d'une saisie de 2019 (932 budgets surestimés).
    label: 'Lobbyistes inscrits dont le budget n\'est pas celui de leur dernier exercice déclaré',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM lobbyistes l
            LEFT JOIN LATERAL (
              SELECT * FROM exercices_lobby e
              WHERE e.lobbyiste_id = l.id AND e.montant_libelle IS NOT NULL AND e.retire_le IS NULL
              ORDER BY e.date_fin DESC, e.date_debut DESC, e.id DESC LIMIT 1
            ) d ON true
            WHERE l.sorti_du_registre_le IS NULL
              AND (l.budget_annuel, l.budget_libelle, l.exercice_debut, l.exercice_fin, l.effectif_declare)
                IS DISTINCT FROM (d.montant_min::float8, d.montant_libelle, d.date_debut, d.date_fin, d.effectif)`,
  },
  exercices_lobby_tranche_illisible: {
    type: 'invariant',
    // « < 10 000 euros » a une borne basse de 0 : une tranche, pas une absence.
    label: 'Exercices de lobbying dont la tranche et les bornes se contredisent',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM exercices_lobby
            WHERE (montant_libelle IS NULL) <> (montant_min IS NULL) OR montant_max <= montant_min`,
  },
  activites_lobby_exercice_d_un_autre: {
    type: 'invariant',
    label: 'Activités de lobbying rattachées à l\'exercice d\'une autre organisation',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM activites_lobby a JOIN exercices_lobby e ON e.id = a.exercice_id
            WHERE e.lobbyiste_id <> a.lobbyiste_id`,
  },
  activites_lobby_cible_inconnue: {
    type: 'invariant',
    // Un libellé absent de `sources/hatvp/cibles.ts` tombe en « autre ».
    label: 'Activités de lobbying dont un responsable public visé est inconnu',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM activites_lobby
            WHERE 'autre' = ANY(cibles_types) OR cardinality(cibles_types) = 0`,
  },
  activites_lobby_count: {
    type: 'threshold',
    label: 'Nombre d\'activités de lobbying',
    min: 100000,
    query: `SELECT COUNT(*)::int AS value FROM activites_lobby WHERE retiree_le IS NULL`,
  },
  lobbyistes_compteur_activites: {
    type: 'invariant',
    label: 'Lobbyistes dont le nombre d\'activités affiché n\'est pas celui de leurs fiches au répertoire',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM lobbyistes l
            WHERE l.nb_activites <> (SELECT COUNT(*) FROM activites_lobby a WHERE a.lobbyiste_id = l.id AND a.retiree_le IS NULL)`,
  },
  activites_lobby_sorties_non_datees: {
    type: 'invariant',
    // Une fiche retirée ne doit jamais passer pour publiée.
    label: 'Activités d\'organisations sorties du répertoire, non datées comme retirées',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM activites_lobby a JOIN lobbyistes l ON l.id = a.lobbyiste_id
            WHERE l.sorti_du_registre_le IS NOT NULL AND a.retiree_le IS NULL`,
  },
  concordances_publiees_sens: {
    type: 'invariant',
    // Ce que l'API sert : un sens autre que « même mesure » ne se publie pas.
    label: 'Passages communs publiés sans avoir été relus comme la même mesure',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM concordances
            WHERE sens = 'meme' AND relecture IS NULL OR sens NOT IN ('meme', 'voisin', 'oppose', 'bruit')`,
  },
  concordances_hors_exercice: {
    type: 'invariant',
    label: 'Passages communs dont l\'amendement n\'a pas été déposé pendant l\'exercice déclaré',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM concordances c
            JOIN activites_lobby a ON a.id = c.activite_id JOIN exercices_lobby e ON e.id = a.exercice_id JOIN amendements m ON m.id = c.amendement_id
            WHERE c.sens = 'meme' AND c.retire_le IS NULL AND (m.date_depot::date BETWEEN e.date_debut AND e.date_fin) IS NOT TRUE`,
  },
  acteurs_cites_fiche_d_un_autre: {
    type: 'invariant',
    // « MEDEF » et « FNSEA » ont des homonymes : le lien se fait par identifiant.
    label: 'Acteurs cités reliés à la fiche d\'une autre organisation, ou inscrits sans lien',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM acteurs_cites a LEFT JOIN lobbyistes l ON l.id = a.lobbyiste_id
            WHERE a.identifiant_national IS DISTINCT FROM l.identifiant_national`,
  },
  amendements_jumeaux_qui_ne_citent_rien: {
    type: 'invariant',
    label: 'Amendements jumeaux dont le jumeau ne cite aucune source',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM amendements_jumeaux j
            WHERE j.retire_le IS NULL AND NOT EXISTS (SELECT 1 FROM amendements_sources s WHERE s.amendement_id = j.citant_id)`,
  },
  amendements_jumeaux_qui_citent: {
    type: 'invariant',
    // Il a sa propre source : celle d'un autre n'a pas à s'afficher à côté.
    label: 'Amendements jumeaux qui citent eux-mêmes une source',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM amendements_jumeaux j
            WHERE j.retire_le IS NULL AND EXISTS (SELECT 1 FROM amendements_sources s WHERE s.amendement_id = j.amendement_id AND s.retire_le IS NULL)`,
  },
  citations_a_verifier_en_souffrance: {
    type: 'invariant',
    // Mistral passe tous les trois jours : au-delà de dix, le garde-fou ne tourne plus.
    label: 'Citations à risque qui attendent la vérification depuis plus de 10 jours',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM amendements_sources
            WHERE motif_retrait = 'a_verifier' AND updated_at < now() - interval '10 days'`,
  },
  citations_en_attente_publiees: {
    type: 'invariant',
    label: 'Citations à vérifier ou à relire pourtant publiées',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM amendements_sources WHERE motif_retrait IN ('a_verifier', 'a_relire') AND retire_le IS NULL`,
  },
  amendements_sources_count: {
    type: 'threshold',
    label: 'Citations d\'organisations publiées',
    min: 14000,
    query: `SELECT COUNT(*)::int AS value FROM amendements_sources WHERE retire_le IS NULL`,
  },
  ecritures_en_attente_au_dictionnaire: {
    type: 'invariant',
    label: 'Noms à relire déjà au dictionnaire, ou au statut inconnu',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM ecritures_en_attente e
            WHERE e.statut NOT IN ('a_relire', 'ajoutee', 'refusee')
               OR e.statut = 'a_relire' AND EXISTS (SELECT 1 FROM ecritures_acteurs d WHERE d.texte = e.mention)`,
  },
  amendements_jumeaux_d_un_autre_dossier: {
    type: 'invariant',
    label: 'Amendements jumeaux de dossiers différents',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM amendements_jumeaux j
            JOIN amendements a ON a.id = j.amendement_id JOIN amendements b ON b.id = j.citant_id
            WHERE a.dossier_id IS DISTINCT FROM b.dossier_id`,
  },
  preuves_lobbying_texte_change: {
    type: 'invariant',
    // Un texte modifié est normal ; beaucoup d'un coup, c'est une source cassée.
    label: 'Plus de 5 % des citations ou passages communs retirés parce que le texte a changé',
    min: 0,
    max: 0,
    query: `SELECT COALESCE(COUNT(*) FILTER (WHERE motif_retrait = 'texte_change') > 0.05 * COUNT(*), false)::int AS value
            FROM (SELECT motif_retrait FROM amendements_sources UNION ALL SELECT motif_retrait FROM concordances WHERE sens = 'meme') p`,
  },
  dossiers_count: {
    type: 'threshold',
    label: 'Nombre de dossiers législatifs',
    min: 6000,
    query: `SELECT COUNT(*)::int AS value FROM dossiers_legislatifs`,
  },
  amendement_scrutin_links: {
    type: 'threshold',
    label: 'Liens amendement-scrutin',
    min: 4000,
    query: `SELECT COUNT(*)::int AS value FROM "_AmendementToScrutin"`,
  },
  an_amendment_link_rate: {
    type: 'threshold',
    label: 'Taux de liaison scrutins-amendements AN (%)',
    min: 80,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (linked * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "_AmendementToScrutin" ast WHERE ast."B" = s.id)) AS linked FROM scrutins s WHERE s.chambre = 'assemblee' AND s.legislature = ${LEGISLATURE_AN_COURANTE} AND s.titre ILIKE '%amendement%') sub`,
  },
  senat_amendment_link_rate: {
    type: 'threshold',
    label: 'Taux de liaison scrutins-amendements Sénat (%)',
    min: 45,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (linked * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "_AmendementToScrutin" ast WHERE ast."B" = s.id)) AS linked FROM scrutins s WHERE s.chambre = 'senat' AND s.session >= '${SENAT_SESSION_AMENDEMENTS_MIN}' AND s.titre ILIKE '%amendement%') sub`,
  },
  scrutin_dossier_link_rate: {
    type: 'threshold',
    label: 'Taux de liaison scrutins-dossiers (%)',
    min: 90,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (linked * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE s.dossier_id IS NOT NULL) AS linked FROM scrutins s WHERE ${SCRUTINS_PERIMETRE_LIE}) sub`,
  },
  amendement_dossier_link_rate: {
    type: 'threshold',
    label: 'Taux de liaison amendements-dossiers (%)',
    min: 40,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (linked * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE dossier_id IS NOT NULL) AS linked FROM amendements) sub`,
  },
  senat_amendement_dossier_link_rate: {
    type: 'threshold',
    // Le dossier d'un amendement du Sénat vient de son texte (AMELI) : 100 %
    // attendus, hors amendements d'un texte dont le dossier n'est pas encore
    // en base (ceux du PLF 2027 ont précédé son dossier de 8 jours). 59 % le
    // 21/11/2026, et plus de la moitié de ceux-là au mauvais dossier.
    label: 'Taux d’amendements Sénat rattachés à un dossier (%)',
    min: 90,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (linked * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE dossier_id IS NOT NULL) AS linked FROM amendements WHERE chambre = 'senat') sub`,
  },
  senat_amendement_article_vise_rate: {
    type: 'threshold',
    // Le chemin AMELI ne renseignait pas l'article visé : 25 % des amendements
    // du Sénat en avaient un le 14/10/2026, contre 100 % à l'Assemblée. Comblé
    // depuis `amd.subid` → `sub` : 61 427 sur 66 950 au passage à blanc du
    // 18/10/2026, soit 91 %. Le reste : des amendements absents du dump actuel
    // ou sans subdivision.
    label: 'Taux d\'amendements Sénat avec article visé (%)',
    min: 90,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (avec * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(article_vise) AS avec FROM amendements WHERE chambre = 'senat') sub`,
  },
  an_amendements_chronotag_rate: {
    type: 'threshold',
    // L'archive AN date chaque amendement (`chronotag`) : une ligne AN sans
    // date est une ligne que la synchro n'a pas relue depuis l'ajout des
    // métadonnées de séance (tickets #95 et #96). L'archive de la 14e, à
    // l'ancien schéma, n'en publie aucun.
    label: 'Taux d\'amendements AN datés par la source, hors 14e (chronotag, %)',
    min: 99,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (avec * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(chronotag) AS avec FROM amendements WHERE chambre = 'assemblee' AND legislature >= 15) sub`,
  },
  sous_amendements_an_parent_resolu_rate: {
    type: 'threshold',
    // L'AN cite le parent par son uid ; il se retrouve par uid ou uid canonique
    // (resoudreParentsAmendementsAN). Un parent absent est un amendement que
    // l'archive cite sans le publier.
    label: 'Sous-amendements AN dont le parent est retrouvé (%)',
    min: 99,
    query: `SELECT CASE WHEN total = 0 THEN 100 ELSE (resolus * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(amendement_parent_id) AS resolus FROM amendements WHERE chambre = 'assemblee' AND amendement_parent_ref IS NOT NULL) sub`,
  },
  sous_amendements_an_autre_texte: {
    type: 'invariant',
    // Un sous-amendement modifie un amendement du même texte. Comparé sur le
    // texte canonique : l'AN republie le texte de la commission sous un `BTC`
    // (cf. uidCanoniqueAmendement), et parent et enfant peuvent avoir été lus
    // chacun sous l'une des deux formes.
    label: 'Sous-amendements AN rattachés à un amendement d\'un autre texte',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value
            FROM amendements e JOIN amendements p ON p.id = e.amendement_parent_id
            WHERE e.chambre = 'assemblee'
              AND regexp_replace(e.texte_ref, 'BTC', 'B') IS DISTINCT FROM regexp_replace(p.texte_ref, 'BTC', 'B')`,
  },
  positions_discussion_sans_discussion: {
    type: 'invariant',
    label: 'Amendements placés dans une discussion sans identifiant de discussion',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM amendements
            WHERE (position_discussion_commune IS NOT NULL AND id_discussion_commune IS NULL)
               OR (position_discussion_identique IS NOT NULL AND id_discussion_identique IS NULL)`,
  },

  // ---- Commissions & Agenda ----
  commissions_count: {
    type: 'threshold',
    label: 'Nombre de commissions et organes',
    min: 2900,
    query: `SELECT COUNT(*)::int AS value FROM commissions`,
  },
  commissions_an_count: {
    type: 'threshold',
    label: 'Commissions AN',
    min: 2800,
    query: `SELECT COUNT(*)::int AS value FROM commissions WHERE chambre = 'assemblee'`,
  },
  commissions_senat_count: {
    type: 'threshold',
    label: 'Commissions Sénat',
    min: 35,
    query: `SELECT COUNT(*)::int AS value FROM commissions WHERE chambre = 'senat'`,
  },
  fiches_en_double_deux_chambres: {
    type: 'invariant',
    label: 'Personnes avec une fiche dans chaque chambre (même nom, même date de naissance)',
    min: 0,
    max: 0,
    // Une personne a UNE fiche, qui porte ses mandats des deux chambres. L'import
    // des anciens sénateurs (ODSEN) a donné le 22/07/2026 une seconde fiche à
    // cinq anciens sénateurs devenus députés, leurs votes du Sénat avec elle ;
    // l'ingestion range désormais l'identifiant sur la fiche existante
    // (ficheDeLAutreChambre). Un doublon se répare par fusionner-fiches.
    query: `SELECT COUNT(*)::int AS value
      FROM parlementaires a
      JOIN parlementaires b ON b.chambre <> a.chambre AND a.chambre = 'assemblee'
        AND lower(b.nom) = lower(a.nom) AND lower(b.prenom) = lower(a.prenom)
        AND b.date_naissance::date = a.date_naissance::date`,
  },
  fiches_deux_chambres_sans_identifiant: {
    type: 'invariant',
    label: "Fiches portant des mandats de l'autre chambre sans son identifiant (homonymes fusionnés)",
    min: 0,
    max: 0,
    // Un élu passé d'une chambre à l'autre garde l'identifiant de celle qu'il a
    // quittée (parlementaires_identifiants). Une fiche qui porte des mandats de
    // l'autre chambre SANS cet identifiant est suspecte : avant le rapprochement
    // borné à la chambre, deux homonymes y étaient fusionnés (Jean-Louis Masson,
    // député du Var, portait les mandats et votes du sénateur de Moselle).
    // Séparer (separer-homonyme) ou lier (lier-identifiant).
    query: `SELECT COUNT(DISTINCT p.id)::int AS value
      FROM parlementaires p
      JOIN mandats_parlementaires m ON m.personne_id = p.id AND m.chambre <> p.chambre
      WHERE NOT EXISTS (
        SELECT 1 FROM parlementaires_identifiants i
        WHERE i.personne_id = p.id AND i.chambre = m.chambre)`,
  },
  senat_president_en_fonction: {
    type: 'threshold',
    label: 'Président du Sénat en fonction (bureau, export_sens)',
    min: 1,
    max: 1,
    // Avant les fonctions datées (ticket #118), la présidence n'apparaissait
    // nulle part : un seul titulaire, jamais zéro, jamais deux.
    query: `SELECT COUNT(*)::int AS value FROM mandats
      WHERE source_uid LIKE 'SENBUR-%' AND date_fin IS NULL AND qualite LIKE 'Présid% du Sénat'`,
  },
  senat_scrutins_solennels: {
    type: 'threshold',
    label: 'Scrutins solennels du Sénat (votes personnels, déduits des délégations)',
    // DOSLEG ne publie pas le type d'un scrutin : un scrutin avec des délégations
    // personnelles est un vote personnel (solennel ou à la tribune), à partir de
    // 2014-2015. 36 sur les sessions 2021 à 2025 le 01/11/2026. Zéro voudrait
    // dire que la lecture des délégations a cassé, et la présence des sénateurs
    // avec elle (#108).
    min: 30,
    query: `SELECT COUNT(*)::int AS value FROM scrutins WHERE chambre = 'senat' AND type_vote = 'solennel'`,
  },
  senat_commissions_contre_annuaire: {
    type: 'threshold',
    label: "Concordance des commissions Sénat en cours avec l'annuaire du jour (%)",
    // Les commissions viennent du dump export_sens ; l'annuaire du jour
    // (senateurs.json, gardé dans source_data) en est le contrôle. Part des
    // appartenances présentes des deux côtés : 100 % le 31/10/2026. Au-delà de
    // `ECART_ANNUAIRE_MAX` écarts (~97 % sur 388), `senat-fonctions.ts` gèle les
    // commissions : ce contrôle le signale, et attrape aussi un dump qui ne
    // serait plus mis à jour.
    min: 97,
    query: `WITH annuaire AS (
        SELECT p.id AS pid, o->>'code' AS ref
        FROM parlementaires p, jsonb_array_elements(p.source_data->'organismes') o
        WHERE p.chambre = 'senat' AND p.actif
          AND o->>'type' = 'COMMISSION' AND o->>'code' ~ '^(COM|COMEUR)-'
      ), base AS (
        SELECT m.parlementaire_id AS pid, m.organe_ref AS ref
        FROM mandats m JOIN parlementaires p ON p.id = m.parlementaire_id
        WHERE p.chambre = 'senat' AND m.type_organe = 'COMMISSION' AND m.date_fin IS NULL
          AND m.organe_ref ~ '^(COM|COMEUR)-'
      )
      SELECT COALESCE(FLOOR(100.0 * (SELECT COUNT(*) FROM (SELECT * FROM annuaire INTERSECT SELECT * FROM base) i)
        / NULLIF((SELECT COUNT(*) FROM (SELECT * FROM annuaire UNION SELECT * FROM base) u), 0)), 0)::int AS value`,
  },
  reunions_count: {
    type: 'threshold',
    label: 'Nombre de réunions',
    min: 6000,
    query: `SELECT COUNT(*)::int AS value FROM reunions`,
  },
  reunions_commission_link_rate: {
    type: 'threshold',
    label: 'Taux de liaison réunions-commissions AN (%)',
    min: 85,
    query: `SELECT CASE WHEN total = 0 THEN 0 ELSE (linked * 100 / total)::int END AS value FROM (SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE commission_id IS NOT NULL) AS linked FROM reunions) sub`,
  },

  // ---------------------------------------------------------------------------
  // Index de la base LEGI (workers/index-legi.ts)
  // ---------------------------------------------------------------------------
  index_legi_en_retard: {
    type: 'invariant',
    label: 'Index LEGI ni chargé, ni vérifié contre la DILA depuis plus de 2 jours',
    min: 0,
    max: 0,
    // Le batch de nuit lit la liste des archives de la DILA et applique les
    // incréments nouveaux ; il date `last_check_at` même quand il n'y en a
    // pas. Une date qui vieillit dit que l'étape échoue chaque nuit (index
    // décroché des archives publiées, DILA injoignable) : les liens vers
    // Légifrance pointeraient de plus en plus souvent vers une version
    // périmée. Pas de ligne : l'index n'a jamais été chargé.
    query: `SELECT CASE WHEN max(last_check_at) >= now() - interval '2 days' THEN 0 ELSE 1 END AS value
            FROM source_states WHERE source = 'dila' AND data_type = 'legi'`,
  },
  legi_textes_count: {
    type: 'threshold',
    label: 'Index LEGI : versions de textes',
    // 154 276 au chargement du 26/10/2026 ; la base ne fait que grossir.
    min: 140000,
    query: `SELECT COUNT(*)::int AS value FROM legi_textes`,
  },
  legi_articles_count: {
    type: 'threshold',
    label: "Index LEGI : versions d'articles",
    // 734 257 au chargement du 26/10/2026.
    min: 680000,
    query: `SELECT COUNT(*)::int AS value FROM legi_articles`,
  },

  // ---------------------------------------------------------------------------
  // Renvois des amendements à l'index LEGI (workers/renvois-legi.ts)
  // ---------------------------------------------------------------------------
  renvois_legi_non_calcules: {
    type: 'invariant',
    label: 'Amendements avec dispositif, en base depuis 2 jours, sans renvois calculés par la détection en cours',
    min: 0,
    max: 0,
    // Le batch de nuit calcule les amendements nouveaux ou modifiés. Il en
    // reste : l'étape échoue, ou VERSION_DETECTION a augmenté sans que le
    // recalcul complet ait été lancé (`sync-renvois-legi --tout`). Sans lui,
    // chaque nuit en reprend 60 000 (RATTRAPAGE_PAR_PASSAGE).
    query: `SELECT COUNT(*)::int AS value FROM amendements a
            LEFT JOIN amendements_renvois r ON r.amendement_id = a.id
            WHERE a.dispositif IS NOT NULL AND a.date_depot IS NOT NULL
              AND a.created_at < now() - interval '2 days'
              AND (r.amendement_id IS NULL OR r.version < ${VERSION_DETECTION})`,
  },
  renvois_legi_titres_non_calcules: {
    type: 'invariant',
    label: 'Scrutins en base depuis 2 jours dont le titre actuel n\'a pas été lu par la version en cours',
    min: 0,
    max: 0,
    // Chaque nuit relit les titres nouveaux ou changés. Il en reste : l'étape
    // échoue, ou VERSION_DETECTION_TITRES a augmenté et la nuit n'est pas
    // encore passée (`sync-renvois-legi --seulement scrutins`). L'API ne sert
    // pas les renvois d'un titre qui a changé depuis.
    query: `SELECT COUNT(*)::int AS value FROM scrutins s
            LEFT JOIN scrutins_renvois r ON r.scrutin_id = s.id
            WHERE s.created_at < now() - interval '2 days'
              AND (r.scrutin_id IS NULL OR r.version < ${VERSION_DETECTION_TITRES}
                OR r.empreinte_titre <> md5(s.titre))`,
  },
  renvois_legi_titres_constitution: {
    type: 'threshold',
    label: 'Titres de scrutins reliés à un article de la Constitution',
    // 708 titres citent la Constitution en prod le 06/12/2026, presque tous
    // pour un article (49.3, 47-1, 34-1…). Une chute dit qu'une montée de
    // tisseuse ou un index vide a cassé la lecture des titres.
    min: 500,
    query: `SELECT COUNT(*)::int AS value FROM scrutins_renvois r
            WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(r.renvois) e
              WHERE e->>'type' = 'article' AND e->>'nature' = 'CONSTITUTION')`,
  },
  renvois_legi_resumes_non_calcules: {
    type: 'invariant',
    label: 'Résumés IA générés depuis plus d\'un jour dont le texte actuel n\'a pas été lu par la version en cours',
    min: 0,
    max: 0,
    // La nuit relit les résumés juste après les avoir écrits. Il en reste :
    // l'étape échoue, ou VERSION_DETECTION_RESUMES a augmenté et la nuit n'est
    // pas encore passée (`sync-renvois-legi --seulement resumes`). L'API ne sert
    // pas les renvois d'un résumé réécrit depuis leur calcul.
    query: `SELECT COUNT(*)::int AS value FROM (
              SELECT 'scrutin' AS entite, id, 'resume' AS champ, resume_ia AS texte, ia_generated_at FROM scrutins
              UNION ALL SELECT 'dossier', id, 'resume', resume_ia, ia_generated_at FROM dossiers_legislatifs
              UNION ALL SELECT 'sujet', id, 'resume', resume, ia_generated_at FROM sujets
              UNION ALL SELECT 'sujet', id, 'enjeux', enjeux, ia_generated_at FROM sujets
            ) x
            LEFT JOIN resumes_renvois r ON r.entite = x.entite AND r.entite_id = x.id AND r.champ = x.champ
            WHERE x.texte IS NOT NULL AND coalesce(x.ia_generated_at, now()) < now() - interval '1 day'
              AND (r.entite_id IS NULL OR r.version < ${VERSION_DETECTION_RESUMES} OR r.empreinte <> md5(x.texte))`,
  },
  renvois_legi_resumes_lies: {
    type: 'threshold',
    label: 'Résumés IA (scrutins, dossiers, sujets) avec au moins un lien Légifrance',
    // 2 193 en production au premier calcul (13/12/2026). Une chute dit
    // qu'une montée de tisseuse, un index vide ou la source cassée a coupé les liens.
    min: 1800,
    query: `SELECT COUNT(*)::int AS value FROM resumes_renvois WHERE jsonb_array_length(renvois) > 0`,
  },
  renvois_legi_resumes_part_confirmees: {
    type: 'threshold',
    label: 'Résumés IA : % des références reconnues que leur source confirme (les autres ne sont pas liées)',
    // 99 % en production au premier calcul (13/12/2026 : 14 écartées sur
    // 2 283). Une baisse dit que la source d'un
    // résumé n'est plus lue (renvois des amendements ou des titres absents) :
    // les liens disparaissent sans erreur. Ou que le modèle invente davantage.
    min: 85,
    query: `SELECT COALESCE(ROUND(100.0 * SUM(jsonb_array_length(renvois))
              / NULLIF(SUM(jsonb_array_length(renvois) + jsonb_array_length(ecartes)), 0)), 100)::int AS value
            FROM resumes_renvois`,
  },
  renvois_legi_part_avec_lien: {
    type: 'threshold',
    label: 'Renvois LEGI : % des amendements calculés avec au moins un lien',
    // 31 % en production au premier calcul, le 01/11/2026 (AN 15e 30 %, 16e
    // 32 %, 17e 29 %, Sénat 36 %). Une chute
    // dit qu'une montée de tisseuse ou un index vide a cassé la détection.
    min: 25,
    query: `SELECT COALESCE(ROUND(100.0 * COUNT(*) FILTER (WHERE jsonb_array_length(renvois) > 0)
              / NULLIF(COUNT(*), 0)), 0)::int AS value FROM amendements_renvois`,
  },

  // ---------------------------------------------------------------------------
  // Gouvernements (workers/gouvernements.ts, AMO30, depuis 2007 ; et
  // workers/gouvernements-historique.ts, 1959-2007, chargés une fois). Seuils :
  // ceux de l'AMO30 plus l'historique (31 gouvernements, 1 402 postes, 460
  // membres dont 48 rattachés à une fiche, 7 présidences), mesurés le 13/12/2026.
  // ---------------------------------------------------------------------------
  gouvernements_count: {
    type: 'threshold',
    label: 'Gouvernements (depuis 1959)',
    min: 48,
    query: `SELECT COUNT(*)::int AS value FROM gouvernements`,
  },
  postes_ministeriels_count: {
    type: 'threshold',
    label: 'Postes ministériels',
    min: 2168,
    query: `SELECT COUNT(*)::int AS value FROM postes_ministeriels`,
  },
  membres_gouvernement_count: {
    type: 'threshold',
    label: 'Membres du gouvernement',
    min: 771,
    query: `SELECT COUNT(*)::int AS value FROM membres_gouvernement`,
  },
  membres_gouvernement_lies: {
    type: 'threshold',
    label: 'Membres du gouvernement rattachés à leur fiche',
    min: 193,
    query: `SELECT COUNT(*)::int AS value FROM membres_gouvernement WHERE parlementaire_id IS NOT NULL`,
  },
  presidences_count: {
    type: 'threshold',
    label: 'Présidences de la République (depuis 1959)',
    min: 10,
    query: `SELECT COUNT(*)::int AS value FROM presidences`,
  },
  projets_loi_count: {
    type: 'threshold',
    label: 'Projets de loi du Gouvernement depuis juin 2017',
    min: 780,
    query: `SELECT COUNT(*)::int AS value FROM projets_loi WHERE date_depot >= DATE '2017-06-21'`,
  },
  projets_loi_historiques_count: {
    type: 'threshold',
    label: 'Projets de loi déposés d’octobre 1977 à juin 2017 (DOSLEG et dossiers AN de la 14e)',
    min: 3_400,
    // 3 640 le 14/12/2026 avec DOSLEG seul, 3 751 avec la 14e, chargés une
    // fois (`sync-projets-loi-historique`).
    query: `SELECT COUNT(*)::int AS value FROM projets_loi WHERE date_depot < DATE '2017-06-21'`,
  },
  projets_loi_an_14_count: {
    type: 'threshold',
    label: 'Projets de loi sur un dossier de l’Assemblée de la 14e législature',
    // 572 le 14/12/2026 (G6, étape 4).
    min: 550,
    query: `SELECT COUNT(*)::int AS value FROM projets_loi p
      JOIN dossiers_legislatifs d ON d.id = p.dossier_id
      WHERE d.uid LIKE 'DL%' AND d.legislature = 14`,
  },
  projets_loi_signataires_senat: {
    type: 'threshold',
    label: 'Signataires de projets lus dans DOSLEG (projets déposés au Sénat depuis juin 2017)',
    min: 450,
    // Sans eux, les projets déposés au Sénat ne seraient portés que par le PM.
    // Depuis juin 2017 seulement : les signataires de l'historique (G6, étape 3)
    // masqueraient une panne de la nuit.
    query: `SELECT COUNT(*)::int AS value FROM projets_loi_signataires s JOIN projets_loi p ON p.id = s.projet_id
      WHERE s.source = 'senat' AND p.date_depot >= DATE '2017-06-21'`,
  },
  engagements_responsabilite_count: {
    type: 'threshold',
    label: 'Recours au 49.3 depuis juin 2017',
    min: 32,
    query: `SELECT COUNT(*)::int AS value FROM engagements_responsabilite WHERE dossier_id IS NOT NULL`,
  },
  engagements_historiques_count: {
    type: 'threshold',
    label: 'Recours au 49.3 de 1959 à juin 2017 (liste de l’Assemblée nationale)',
    min: 88,
    query: `SELECT COUNT(*)::int AS value FROM engagements_responsabilite WHERE cle IS NOT NULL`,
  },
  motions_censure_count: {
    type: 'threshold',
    label: 'Motions de censure votées depuis juin 2017',
    min: 56,
    // Sans clé : une motion historique de la 14e porte aussi son scrutin.
    query: `SELECT COUNT(*)::int AS value FROM motions_censure WHERE scrutin_id IS NOT NULL AND cle IS NULL`,
  },
  motions_historiques_count: {
    type: 'threshold',
    label: 'Motions de censure votées de 1959 à juin 2017 (liste de l’Assemblée nationale)',
    min: 106,
    query: `SELECT COUNT(*)::int AS value FROM motions_censure WHERE cle IS NOT NULL`,
  },
  presidences_assemblee_count: {
    type: 'threshold',
    label: 'Présidences de l’Assemblée (depuis 2007)',
    min: 7,
    query: `SELECT COUNT(*)::int AS value FROM presidences_chambre WHERE chambre = 'assemblee'`,
  },
  presidences_senat_count: {
    type: 'threshold',
    label: 'Présidences du Sénat (depuis 1959)',
    min: 10,
    query: `SELECT COUNT(*)::int AS value FROM presidences_chambre WHERE chambre = 'senat'`,
  },
  // À la une (U2, #172). Les places sont comptées par le calcul (`regles.ts`) :
  // plus de trois sujets à chaud (hors épinglés) ou plus d'un sujet de fond
  // dirait que deux passages se sont croisés ou que la règle a dérivé.
  a_la_une_places: {
    type: 'invariant',
    label: 'À la une : sujets au-delà des places (3 à chaud hors épinglés, 1 de fond)',
    min: 0,
    max: 0,
    query: `SELECT (GREATEST(COUNT(*) FILTER (WHERE piste = 'chaud' AND NOT epingle) - 3, 0)
                  + GREATEST(COUNT(*) FILTER (WHERE piste = 'fond') - 1, 0))::int AS value
            FROM une_sujets WHERE etat = 'a_la_une'`,
  },
  // Un sujet à la une est ancré dans le Parlement (D4) : il pointe au moins un
  // dossier, un sujet ou un scrutin de CLAIR, et il n'est pas masqué.
  a_la_une_sans_ancrage: {
    type: 'invariant',
    label: 'À la une : sujets sans entité de CLAIR, masqués, ou sans piste',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM une_sujets u
            WHERE u.etat = 'a_la_une'
              AND (u.masque OR u.piste IS NULL
                   OR NOT EXISTS (SELECT 1 FROM une_entites e WHERE e.une_sujet_id = u.id))`,
  },
  // Le mode de rattachement d'un signal dit s'il a un sujet : « aucun » (refusé
  // par le juge) n'en a pas, un rattachement par identifiant, par le juge ou
  // par similarité en a un. Un écart : verdict mal écrit ou sujet supprimé.
  a_la_une_signaux_rattachement: {
    type: 'invariant',
    label: 'À la une : signaux dont le mode de rattachement contredit le sujet',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM une_signaux
            WHERE (rattachement = 'aucun' AND une_sujet_id IS NOT NULL)
               OR (rattachement IN ('identifiant', 'juge', 'embedding') AND une_sujet_id IS NULL)
               OR (rattachement IS NOT NULL AND rattachement NOT IN ('identifiant', 'juge', 'aucun', 'embedding'))`,
  },
  // Titre et chapô s'écrivent ensemble, avec le modèle, le hash des faits et la
  // date (`workers/a-la-une/redaction.ts`) ; un texte refusé ne laisse ni l'un
  // ni l'autre, mais garde le reste.
  a_la_une_redaction_coherente: {
    type: 'invariant',
    label: 'À la une : titre sans chapô (ou l’inverse), ou texte sans modèle, hash ni date',
    min: 0,
    max: 0,
    query: `SELECT COUNT(*)::int AS value FROM une_sujets
            WHERE (titre_ia IS NULL) <> (chapo_ia IS NULL)
               OR (titre_ia IS NOT NULL AND (ia_modele IS NULL OR ia_content_hash IS NULL OR ia_generated_at IS NULL))`,
  },
};

// =============================================================================
// Multi-amendment integrity check
// =============================================================================

/**
 * Extrait les numéros d'amendements du titre d'un scrutin.
 * Ex: "sur les amendements identiques n° I-77 rectifié, ... n° I-444 rectifié bis"
 * → ["I-77", "I-444"]
 */
export function extractAmendmentNumbers(titre: string): string[] {
  const matches: string[] = [];
  const regex = /n°\s+([A-Za-z]*-?\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(titre)) !== null) {
    if (match[1]) matches.push(match[1]);
  }
  return matches;
}

/**
 * Normalise un numéro d'amendement en strippant le suffixe rectificatif.
 * Ex: "2816 (Rect)" → "2816", "10 (2ème Rect)" → "10", "I-77" → "I-77"
 */
export function normalizeNumero(numero: string): string {
  return numero.replace(/\s*\(.*\)$/, '');
}

/**
 * Vérifie que chaque scrutin portant sur plusieurs amendements (titre "amendements identiques")
 * est bien linké à EXACTEMENT les bons amendements — tous présents, aucun en trop.
 */
export async function runMultiAmendmentCheck(prisma: PrismaClient): Promise<MultiAmendmentReport> {
  // Récupère tous les scrutins "amendements identiques" avec leurs amendements linkés
  const rows: Array<{
    id: string;
    titre: string;
    chambre: string;
    linked_numeros: string[] | null;
  }> = await prisma.$queryRawUnsafe(`
    SELECT s.id, s.titre, s.chambre,
           array_agg(a.numero ORDER BY a.numero) FILTER (WHERE a.numero IS NOT NULL) AS linked_numeros
    FROM scrutins s
    LEFT JOIN "_AmendementToScrutin" ast ON ast."B" = s.id
    LEFT JOIN amendements a ON a.id = ast."A"
    WHERE s.titre ILIKE '%amendements identiques%'
      AND ${SCRUTINS_PERIMETRE_AMENDEMENTS}
    GROUP BY s.id, s.titre, s.chambre
  `);

  const mismatches: MultiAmendmentMismatch[] = [];
  let correct = 0;
  let skipped = 0;

  for (const row of rows) {
    const expectedNumeros = extractAmendmentNumbers(row.titre).sort();

    // Ignore les scrutins avec un seul n° explicite (pattern AN "n° X et les amendements identiques suivants")
    if (expectedNumeros.length < 2) {
      skipped++;
      continue;
    }

    // Normalise les numeros DB: "2816 (Rect)" → "2816"
    const linkedNumerosRaw = row.linked_numeros ?? [];
    const linkedNumeros = linkedNumerosRaw.map(normalizeNumero).sort();

    const expectedSet = new Set(expectedNumeros);
    const linkedSet = new Set(linkedNumeros);

    const missingNumeros = expectedNumeros.filter((n) => !linkedSet.has(n));
    const extraNumeros = linkedNumeros.filter((n) => !expectedSet.has(n));

    if (missingNumeros.length === 0 && extraNumeros.length === 0) {
      correct++;
    } else {
      mismatches.push({
        scrutinId: row.id,
        chambre: row.chambre,
        expectedNumeros,
        linkedNumeros: linkedNumerosRaw, // raw pour le rapport
        missingNumeros,
        extraNumeros,
      });
    }
  }

  const checked = rows.length - skipped;

  // Stats par chambre
  const byChambre: Record<string, MultiAmendmentChambreStats> = {};
  for (const row of rows) {
    const nums = extractAmendmentNumbers(row.titre);
    if (nums.length < 2) continue;
    const stats = byChambre[row.chambre] ?? { total: 0, correct: 0, incorrect: 0 };
    stats.total++;
    byChambre[row.chambre] = stats;
  }
  for (const m of mismatches) {
    const stats = byChambre[m.chambre];
    if (stats) stats.incorrect++;
  }
  for (const stats of Object.values(byChambre)) {
    stats.correct = stats.total - stats.incorrect;
  }

  return {
    total: checked,
    correct,
    incorrect: mismatches.length,
    byChambre,
    mismatches,
  };
}

// =============================================================================
// Liens sortants Sujets — rapport informatif (non bloquant)
//
// La couverture est volontairement partielle (Wikipédia haute précision,
// construction dépendante des actesLegislatifs disponibles) et la table peut
// être absente avant la migration : ce check est donc informatif, table-guardé,
// et ne participe pas au pass/fail.
// =============================================================================

const SUJET_LIENS_SAMPLE_SIZE = 10;
const DEAD_LINK_TIMEOUT_MS = 5000;

export async function runSujetLiensCheck(
  prisma: PrismaClient,
  opts: { checkDeadLinks?: boolean } = {},
): Promise<SujetLiensReport> {
  const empty: SujetLiensReport = {
    available: false,
    sujetsTotal: 0,
    construction: { totalLinks: 0, sujetsCovered: 0, coverageRate: 0 },
    contexte: { totalLinks: 0, sujetsCovered: 0, coverageRate: 0 },
    deadLinks: null,
  };

  // Table absente (migration non appliquée) → rapport "non disponible".
  const existsRows: Array<{ exists: boolean }> = await prisma.$queryRawUnsafe(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'sujet_liens') AS exists`,
  );
  if (!existsRows[0]?.exists) return empty;

  const aggRows: Array<{
    sujets_total: number;
    c_links: number;
    c_sujets: number;
    x_links: number;
    x_sujets: number;
  }> = await prisma.$queryRawUnsafe(`
    SELECT
      (SELECT COUNT(*) FROM sujets WHERE actif = true)::int AS sujets_total,
      (SELECT COUNT(*) FROM sujet_liens WHERE famille = 'construction')::int AS c_links,
      (SELECT COUNT(DISTINCT sujet_id) FROM sujet_liens WHERE famille = 'construction')::int AS c_sujets,
      (SELECT COUNT(*) FROM sujet_liens WHERE famille = 'contexte')::int AS x_links,
      (SELECT COUNT(DISTINCT sujet_id) FROM sujet_liens WHERE famille = 'contexte')::int AS x_sujets
  `);

  const agg = aggRows[0];
  const sujetsTotal = Number(agg?.sujets_total ?? 0);
  const rate = (covered: number) =>
    sujetsTotal > 0 ? Math.round((covered / sujetsTotal) * 100) : 0;

  // Échantillon de liens non-morts (best-effort, jamais bloquant).
  // Une erreur réseau (timeout, offline) compte comme "non vérifié", pas "mort" :
  // seuls les statuts HTTP >= 400 sont considérés comme morts.
  let deadLinks: SujetLiensDeadLinkSample | null = null;
  if (opts.checkDeadLinks) {
    const sample: Array<{ url: string }> = await prisma.$queryRawUnsafe(
      `SELECT url FROM sujet_liens ORDER BY random() LIMIT ${SUJET_LIENS_SAMPLE_SIZE}`,
    );
    let checked = 0;
    let dead = 0;
    const deadUrls: string[] = [];

    await Promise.all(
      sample.map(async ({ url }) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), DEAD_LINK_TIMEOUT_MS);
        try {
          const res = await fetch(url, {
            method: 'HEAD',
            signal: controller.signal,
            redirect: 'follow',
          });
          checked++;
          if (res.status >= 400) {
            dead++;
            deadUrls.push(url);
          }
        } catch {
          // réseau indisponible → non vérifié
        } finally {
          clearTimeout(timer);
        }
      }),
    );

    deadLinks = { sampled: sample.length, checked, dead, deadUrls };
  }

  return {
    available: true,
    sujetsTotal,
    construction: {
      totalLinks: Number(agg?.c_links ?? 0),
      sujetsCovered: Number(agg?.c_sujets ?? 0),
      coverageRate: rate(Number(agg?.c_sujets ?? 0)),
    },
    contexte: {
      totalLinks: Number(agg?.x_links ?? 0),
      sujetsCovered: Number(agg?.x_sujets ?? 0),
      coverageRate: rate(Number(agg?.x_sujets ?? 0)),
    },
    deadLinks,
  };
}

// =============================================================================
// Photos : adresses qui ne répondent plus (#136)
// =============================================================================
//
// Une adresse de photo est écrite une fois puis n'est plus revérifiée : les
// photos des membres du Gouvernement sont figées, celles des anciens
// parlementaires ne sont plus relues par aucun annuaire. Si la source retire
// ou renomme l'image, la page affiche une image cassée sans que rien ne le
// signale. Mesure du 15/11/2026 : 6 adresses mortes sur 2 348 (5 photos de
// députés de la 15e retirées par l'Assemblée, 1 avatar du Sénat).
//
// HEAD sur chaque adresse. Morte : 404 ou 410, ou 200 qui n'est pas une
// image. Une erreur réseau, un 5xx ou un 429 ne prouve rien : l'adresse est
// comptée « non vérifiée », pas morte, pour ne pas lever de fausse alerte.

export interface PhotosHttpReport {
  verifiees: number;
  nonVerifiees: number;
  mortes: Array<{ table: string; url: string; statut: number | string }>;
}

const PHOTO_TIMEOUT_MS = 10_000;
const PHOTO_CONCURRENCE = 6;
const PHOTO_USER_AGENT = 'CLAIR/1.0 (+https://clair.vote)';

/** Verdict d'une réponse à un HEAD sur une adresse de photo. */
export function verdictPhoto(statut: number, contentType: string | null): 'image' | 'morte' | 'inconnue' {
  if (statut === 200) return (contentType ?? '').startsWith('image/') ? 'image' : 'morte';
  if (statut === 404 || statut === 410) return 'morte';
  return 'inconnue';
}

export async function runPhotosHttpCheck(
  prisma: PrismaClient,
  options: { fetch?: typeof fetch } = {},
): Promise<PhotosHttpReport> {
  const fetcher = options.fetch ?? fetch;
  const adresses: Array<{ table: string; url: string }> = await prisma.$queryRawUnsafe(
    `SELECT 'parlementaires' AS table, photo_url AS url FROM parlementaires WHERE photo_url IS NOT NULL
     UNION ALL
     SELECT 'membres_gouvernement', photo_url FROM membres_gouvernement WHERE photo_url IS NOT NULL`,
  );
  const rapport: PhotosHttpReport = { verifiees: 0, nonVerifiees: 0, mortes: [] };
  const limite = pLimit(PHOTO_CONCURRENCE);
  await Promise.all(
    adresses.map((a) =>
      limite(async () => {
        try {
          const res = await fetcher(a.url, {
            method: 'HEAD',
            redirect: 'follow',
            headers: { 'User-Agent': PHOTO_USER_AGENT },
            signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS),
          });
          const v = verdictPhoto(res.status, res.headers.get('content-type'));
          if (v === 'inconnue') {
            rapport.nonVerifiees++;
            return;
          }
          rapport.verifiees++;
          if (v === 'morte') rapport.mortes.push({ table: a.table, url: a.url, statut: res.status });
        } catch {
          rapport.nonVerifiees++;
        }
      }),
    ),
  );
  rapport.mortes.sort((x, y) => x.url.localeCompare(y.url));
  return rapport;
}

// =============================================================================
// Runner
// =============================================================================

export async function runDataQualityChecks(
  prisma: PrismaClient,
  opts: { checkSujetLinksHttp?: boolean; checkPhotosHttp?: boolean } = {},
): Promise<QualityReport> {
  const start = Date.now();
  const results: CheckResult[] = [];

  for (const [key, config] of Object.entries(THRESHOLDS)) {
    const rows: Array<{ value: number }> = await prisma.$queryRawUnsafe(config.query);
    const actual = Number(rows[0]?.value ?? 0);

    let passed: boolean;
    let expected: string;

    if (config.type === 'invariant') {
      passed = actual === 0;
      expected = '= 0';
    } else {
      passed = actual >= config.min;
      expected = `>= ${config.min.toLocaleString('fr-FR')}`;
    }

    results.push({
      key,
      label: config.label,
      type: config.type,
      expected,
      actual,
      passed,
    });
  }

  const multiAmendment = await runMultiAmendmentCheck(prisma);
  const sujetLiens = await runSujetLiensCheck(prisma, {
    checkDeadLinks: opts.checkSujetLinksHttp ?? false,
  });

  // Prises de parole AN sur une fiche que le nom de l'orateur contredit
  // (identifiant d'acteur faux dans la source ; voir workers/orateurs-an.ts).
  const orateursContredits = await pairesContredites(prisma);
  const nContredites = orateursContredits.reduce((s, p) => s + p.interventions, 0);
  results.push({
    key: 'interventions_orateur_contredit',
    label: "Interventions AN rattachées à une fiche que le nom de l'orateur contredit",
    type: 'invariant',
    expected: '= 0',
    actual: nContredites,
    passed: nContredites === 0,
  });

  // Photos : invariant compté avec les autres (une image cassée est visible).
  const photos = opts.checkPhotosHttp ? await runPhotosHttpCheck(prisma) : null;
  if (photos) {
    results.push({
      key: 'photos_adresses_mortes',
      label: 'Adresses de photo qui ne répondent plus (HEAD : 404, 410 ou autre chose qu’une image)',
      type: 'invariant',
      expected: '= 0',
      actual: photos.mortes.length,
      passed: photos.mortes.length === 0,
    });
  }

  const invariantResults = results.filter((r) => r.type === 'invariant');
  const thresholdResults = results.filter((r) => r.type === 'threshold');

  const duration = `${((Date.now() - start) / 1000).toFixed(1)}s`;

  return {
    results,
    multiAmendment,
    sujetLiens,
    photos,
    orateursContredits,
    mairesEnExercice: await mairesEnExercice(prisma),
    passed: results.every((r) => r.passed),
    invariantsPassed: invariantResults.every((r) => r.passed),
    thresholdsPassed: thresholdResults.every((r) => r.passed),
    duration,
  };
}

// =============================================================================
// Report printer
// =============================================================================

export function printReport(report: QualityReport): void {
  console.log('\n========================================');
  console.log('  DATA QUALITY REPORT');
  console.log('========================================\n');

  // Invariants
  const invariants = report.results.filter((r) => r.type === 'invariant');
  if (invariants.length > 0) {
    console.log('--- Invariants (zero tolérance) ---\n');
    for (const r of invariants) {
      const icon = r.passed ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m';
      const actualStr = r.passed
        ? `${r.actual}`
        : `\x1b[31m${r.actual}\x1b[0m`;
      console.log(`  ${icon}  ${r.label.padEnd(42)} ${r.expected.padEnd(12)} actual: ${actualStr}`);
    }
    console.log();
  }

  // Thresholds
  const thresholds = report.results.filter((r) => r.type === 'threshold');
  if (thresholds.length > 0) {
    console.log('--- Seuils quantitatifs ---\n');
    for (const r of thresholds) {
      const icon = r.passed ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m';
      const actualStr = r.passed
        ? r.actual.toLocaleString('fr-FR')
        : `\x1b[31m${r.actual.toLocaleString('fr-FR')}\x1b[0m`;
      console.log(`  ${icon}  ${r.label.padEnd(42)} ${r.expected.padEnd(16)} actual: ${actualStr}`);
    }
    console.log();
  }

  // Multi-amendment integrity (informatif — ne bloque pas le pass/fail)
  const ma = report.multiAmendment;
  console.log('--- Intégrité multi-amendements (informatif) ---\n');
  const maRate = ma.total > 0 ? Math.round((ma.correct / ma.total) * 100) : 100;
  const maIcon = ma.incorrect === 0 ? '\x1b[32m✓\x1b[0m' : '\x1b[33m⚠\x1b[0m';
  console.log(`  ${maIcon}  Global: ${ma.correct}/${ma.total} corrects (${maRate}%)`);

  for (const [chambre, stats] of Object.entries(ma.byChambre)) {
    const rate = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 100;
    const icon = stats.incorrect === 0 ? '\x1b[32m✓\x1b[0m' : '\x1b[33m⚠\x1b[0m';
    console.log(`  ${icon}  ${chambre.padEnd(12)} ${stats.correct}/${stats.total} (${rate}%)`);
  }

  if (ma.mismatches.length > 0) {
    console.log();
    const limit = Math.min(ma.mismatches.length, 5);
    for (const m of ma.mismatches.slice(0, limit)) {
      console.log(`    \x1b[33m⚠\x1b[0m  [${m.chambre}] scrutin ${m.scrutinId.slice(0, 8)}...`);
      if (m.missingNumeros.length > 0) {
        console.log(`       Manquants: ${m.missingNumeros.join(', ')}`);
      }
      if (m.extraNumeros.length > 0) {
        console.log(`       En trop:   ${m.extraNumeros.join(', ')}`);
      }
    }
    if (ma.mismatches.length > limit) {
      console.log(`    ... et ${ma.mismatches.length - limit} autres`);
    }
  }
  console.log();

  // Liens sortants Sujets (informatif — ne bloque pas le pass/fail)
  const sl = report.sujetLiens;
  console.log('--- Liens sortants Sujets (informatif) ---\n');
  if (!sl.available) {
    console.log('  \x1b[33m⚠\x1b[0m  Table sujet_liens absente (migration non appliquée)\n');
  } else {
    const fam = (label: string, s: SujetLiensFamilleStats) => {
      const icon = s.totalLinks > 0 ? '\x1b[32m✓\x1b[0m' : '\x1b[33m⚠\x1b[0m';
      console.log(
        `  ${icon}  ${label.padEnd(28)} ${String(s.totalLinks).padStart(5)} liens · ` +
          `${s.sujetsCovered}/${sl.sujetsTotal} sujets (${s.coverageRate}%)`,
      );
    };
    fam('Documents officiels', sl.construction);
    fam('Pour aller plus loin (contexte)', sl.contexte);

    if (sl.deadLinks) {
      const d = sl.deadLinks;
      const icon = d.dead === 0 ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m';
      console.log(
        `  ${icon}  ${'Échantillon liens HTTP'.padEnd(28)} ${d.dead} mort(s) sur ${d.checked} vérifié(s) (échantillon ${d.sampled})`,
      );
      for (const url of d.deadUrls.slice(0, 5)) {
        console.log(`       \x1b[31m✗\x1b[0m ${url}`);
      }
    }
    console.log();
  }

  // Photos : détail de l'invariant photos_adresses_mortes
  if (report.photos) {
    const ph = report.photos;
    console.log('--- Adresses des photos (HEAD) ---\n');
    const icon = ph.mortes.length === 0 ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m';
    console.log(`  ${icon}  ${ph.mortes.length} morte(s) sur ${ph.verifiees} vérifiée(s), ${ph.nonVerifiees} non vérifiée(s) (réseau, 5xx, 429)`);
    for (const m of ph.mortes.slice(0, 20)) {
      console.log(`       \x1b[31m✗\x1b[0m [${m.table}] ${m.statut} ${m.url}`);
    }
    if (ph.mortes.length > 20) console.log(`       ... et ${ph.mortes.length - 20} autres`);
    console.log();
  }

  // Orateurs : détail de l'invariant interventions_orateur_contredit
  if (report.orateursContredits.length > 0) {
    console.log("--- Interventions AN sur une fiche que le nom de l'orateur contredit ---\n");
    for (const p of report.orateursContredits.slice(0, 20)) {
      const orateur = `${p.orateurPrenom ?? ''} ${p.orateurNom ?? ''}`.trim();
      console.log(`       \x1b[31m✗\x1b[0m ${p.interventions} · ${orateur} → ${p.fichePrenom} ${p.ficheNom} (${p.concordance})`);
    }
    if (report.orateursContredits.length > 20) console.log(`       ... et ${report.orateursContredits.length - 20} autres`);
    console.log("       Correction : corriger-orateurs-an\n");
  }

  // Mairies de parlementaires en exercice (informatif, à relire)
  if (report.mairesEnExercice.length > 0) {
    console.log('--- Parlementaires en exercice affichés comme maires (à relire) ---\n');
    for (const m of report.mairesEnExercice) {
      console.log(`       ${m.slug} (${m.chambre}) : ${m.libelle}, répertoire du ${m.sourceDate.toISOString().slice(0, 10)}`);
    }
    console.log();
  }

  // Summary
  console.log('========================================');
  const totalPassed = report.results.filter((r) => r.passed).length;
  const total = report.results.length;

  if (report.passed) {
    console.log(`  \x1b[32m✓ PASSED\x1b[0m  ${totalPassed}/${total} checks  (${report.duration})`);
  } else {
    const failedChecks = report.results.filter((r) => !r.passed);
    console.log(`  \x1b[31m✗ FAILED\x1b[0m  ${totalPassed}/${total} checks  (${report.duration})`);
    console.log(`  Échecs: ${failedChecks.map((r) => r.key).join(', ')}`);
  }
  console.log('========================================\n');
}
