// =============================================================================
// Groupe d'époque — résolution du groupe politique d'un parlementaire À LA DATE
// D'UN SCRUTIN, et non aujourd'hui.
// Voir SPEC-MULTI-LEGISLATURES.md (ticket #13).
// =============================================================================
//
// `parlementaires.groupe_id` porte le groupe COURANT de la personne. Tant que la
// base ne contenait qu'une législature, courant == d'époque, et joindre ce champ
// donnait la bonne réponse. Ce n'est plus vrai : un député réélu siège dans un
// autre groupe (ou le même sous un autre uid d'organe), si bien que 70 % des
// votes de la 16e législature étaient attribués au mauvais groupe.
//
// Le groupe est un attribut du MANDAT, pas de la personne. On le résout donc via
// `mandats_parlementaires`, en sélectionnant le mandat qui couvre le scrutin :
//   - Assemblée : le mandat de la MÊME LÉGISLATURE que le scrutin ;
//   - Sénat : le mandat dont l'intervalle contient la DATE du scrutin (le Sénat
//     n'a pas de législature ; il se renouvelle par moitié).
//
// Un député parti au Gouvernement puis revenu a PLUSIEURS périodes dans la même
// législature (une ligne par mandat source, cf. ingestion workers/mandats.ts) :
// celle d'un vote est la dernière commencée à sa date, à défaut la première
// (`periodeALaDate`, `MANDATS_AN_FENETRES_SQL`). Joindre par la seule
// législature comptait chacun de ses votes deux fois.
//
// Repli : si aucun mandat ne correspond (scrutin AN sans `legislature` — donnée
// legacy —, ou personne sans mandat), on retombe sur le groupe courant. La
// dégradation est donc gracieuse : jamais pire que le comportement précédent.

import { Prisma, type PrismaClient } from '@prisma/client';

/** Ce qu'il faut connaître d'un scrutin pour situer un mandat dans le temps. */
export interface ScrutinPeriode {
  chambre: string;
  legislature?: number | null;
  date: Date;
}

export interface GroupeEpoque {
  id: string;
  slug: string;
  nom: string;
  couleur: string | null;
}

/**
 * Filtre Prisma isolant le mandat qui couvre ce scrutin.
 *
 * Renvoie `null` quand la période n'est pas déterminable (scrutin AN sans
 * `legislature`) : l'appelant doit alors s'en tenir au groupe courant.
 */
export function mandatPeriodeWhere(
  scrutin: ScrutinPeriode
): Prisma.MandatParlementaireWhereInput | null {
  if (scrutin.chambre === 'senat') {
    return {
      chambre: 'senat',
      dateDebut: { lte: scrutin.date },
      OR: [{ dateFin: null }, { dateFin: { gte: scrutin.date } }],
    };
  }

  if (scrutin.legislature == null) return null;

  return { chambre: 'assemblee', legislature: scrutin.legislature };
}

/**
 * Charge, pour un ensemble de parlementaires, le groupe qu'ils avaient au moment
 * du scrutin. Une seule requête, quel que soit le nombre de votants (pas de N+1).
 *
 * Les parlementaires absents de la Map n'ont pas de mandat sur la période :
 * l'appelant conserve alors le groupe courant.
 */
export async function chargerGroupesEpoque(
  prisma: PrismaClient,
  scrutin: ScrutinPeriode,
  parlementaireIds: string[]
): Promise<Map<string, GroupeEpoque>> {
  const periode = mandatPeriodeWhere(scrutin);
  if (!periode || parlementaireIds.length === 0) return new Map();

  const mandats = await prisma.mandatParlementaire.findMany({
    where: { ...periode, personneId: { in: parlementaireIds }, groupeId: { not: null } },
    select: {
      id: true,
      personneId: true,
      dateDebut: true,
      groupe: { select: { id: true, slug: true, nom: true, couleur: true } },
    },
  });

  const parPersonne = new Map<string, typeof mandats>();
  for (const mandat of mandats) parPersonne.set(mandat.personneId, [...(parPersonne.get(mandat.personneId) ?? []), mandat]);
  const groupes = new Map<string, GroupeEpoque>();
  for (const [personneId, siens] of parPersonne) {
    const groupe = periodeALaDate(siens, scrutin.date)?.groupe;
    if (groupe) groupes.set(personneId, groupe);
  }
  return groupes;
}

/** Le jour civil (UTC, comme les dates de mandat) d'un instant. */
const jourUTC = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * La période d'une date parmi les mandats d'une personne dans une législature
 * (ou ceux du Sénat qui la couvrent) : la dernière commencée ce jour-là ou
 * avant, à défaut la première. Même règle que `MANDATS_AN_FENETRES_SQL`.
 */
export function periodeALaDate<M extends { id: string; dateDebut: Date }>(mandats: readonly M[], date: Date): M | null {
  const jour = jourUTC(date);
  const tries = [...mandats].sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime() || a.id.localeCompare(b.id));
  return tries.filter((m) => jourUTC(m.dateDebut) <= jour).at(-1) ?? tries[0] ?? null;
}

/**
 * Les votants d'un scrutin rangés dans ce groupe : leur groupe d'époque
 * (`chargerGroupesEpoque`), à défaut leur groupe courant, comme les affiche la
 * liste des votes. Un filtre Prisma « a un mandat de ce groupe dans la
 * législature » rangeait un député revenu, qui avait changé de groupe, dans ses
 * deux groupes.
 */
export async function votantsDuGroupeAuScrutin(
  prisma: PrismaClient,
  scrutin: ScrutinPeriode & { id: string },
  groupeSlug: string,
): Promise<string[]> {
  const votants = await prisma.vote.findMany({
    where: { scrutinId: scrutin.id },
    select: { parlementaireId: true, parlementaire: { select: { groupe: { select: { slug: true } } } } },
  });
  const epoque = await chargerGroupesEpoque(prisma, scrutin, votants.map((v) => v.parlementaireId));
  return votants
    .filter((v) => (epoque.get(v.parlementaireId)?.slug ?? v.parlementaire.groupe?.slug) === groupeSlug)
    .map((v) => v.parlementaireId);
}

/**
 * CTE `group_majority` : position majoritaire, pour chaque scrutin, du groupe où
 * le parlementaire siégeait À CE MOMENT-LÀ.
 *
 * Sert à qualifier un vote de dissident. La référence ne peut pas être un groupe
 * fixe : un député de la 16e comparé à la position de son groupe de la 17e serait
 * déclaré dissident à tort. On résout donc, scrutin par scrutin, son groupe
 * d'époque (`mm`), puis la majorité des membres de CE groupe à CE scrutin (`gm`).
 *
 * ÉGALITÉ → PAS DE MAJORITÉ. Quand deux positions arrivent ex æquo en tête (un
 * groupe qui se partage 3 pour / 3 abstention, soit 2,2 % des couples
 * scrutin×groupe), `majority_position` vaut NULL. Auparavant `ROW_NUMBER` sans
 * départage en désignait une au hasard : le badge « dissident » d'un député
 * pouvait basculer d'un déploiement à l'autre, au gré du plan d'exécution.
 * Sur un site de transparence on n'attribue pas une dissidence à pile ou face —
 * et NULL exclut naturellement ces votes du filtre `dissidentOnly`, qui exige
 * déjà `majority_position IS NOT NULL`.
 *
 * `scrutinIdsSubquery` restreint le calcul à un sous-ensemble de scrutins (en
 * pratique : ceux de la page affichée). L'agrégat étant partitionné par scrutin,
 * le restreindre ne change aucune valeur — seulement le volume balayé. À n'
 * utiliser que si la majorité sert à AFFICHER, jamais à FILTRER : un filtre
 * s'applique avant la pagination, donc hors du périmètre de la page.
 *
 * Les identifiants sont interpolés (et non passés en paramètre) pour ne pas
 * perturber la numérotation `$1..$n` des requêtes appelantes : ce sont des UUID
 * issus de notre propre base, jamais une saisie utilisateur libre.
 */
export function CTE_GROUP_MAJORITY_EPOQUE(
  parlementaireId: string,
  groupeCourantId: string,
  options: { scrutinIdsSubquery?: string } = {}
): string {
  assertUuid(parlementaireId);
  assertUuid(groupeCourantId);

  const perimetre = options.scrutinIdsSubquery
    ? `AND gv.scrutin_id IN (${options.scrutinIdsSubquery})`
    : '';

  return `group_majority AS (
    SELECT
      scrutin_id,
      -- une seule position en tête : c'est la majorité. Ex æquo : aucune.
      CASE WHEN nb_ex_aequo = 1 THEN position END as majority_position,
      rn
    FROM (
      SELECT
        scrutin_id,
        position,
        ROW_NUMBER() OVER (PARTITION BY scrutin_id ORDER BY nb DESC, position ASC) as rn,
        COUNT(*) FILTER (WHERE nb = nb_max) OVER (PARTITION BY scrutin_id) as nb_ex_aequo
      FROM (
        SELECT
          scrutin_id,
          position,
          nb,
          MAX(nb) OVER (PARTITION BY scrutin_id) as nb_max
        FROM (
          SELECT
            gv.scrutin_id,
            gv.position,
            COUNT(*) as nb
          FROM votes gv
          JOIN scrutins gs ON gs.id = gv.scrutin_id
          JOIN parlementaires gp ON gp.id = gv.parlementaire_id
          ${joinMandatEpoque('gv', 'gs', 'gm')}
          -- le vote du parlementaire étudié sur ce scrutin, et son groupe d'époque
          JOIN votes mv ON mv.scrutin_id = gv.scrutin_id AND mv.parlementaire_id = '${parlementaireId}'
          ${joinMandatEpoque('mv', 'gs', 'mm')}
          WHERE gv.position != 'absent'
            ${perimetre}
            AND COALESCE(gm.groupe_id, gp.groupe_id) = COALESCE(mm.groupe_id, '${groupeCourantId}')
          GROUP BY gv.scrutin_id, gv.position
        ) tallies
      ) avec_max
    ) classe
  )`;
}

/** Les UUID interpolés en SQL viennent de la base ; on le vérifie tout de même. */
function assertUuid(value: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error(`Identifiant non conforme (UUID attendu): ${value}`);
  }
}

/**
 * Périmètre de scrutins d'un parlementaire : ceux des périodes où il siégeait.
 *
 * C'est le dénominateur juste pour toute statistique (présence, loyauté…). Le
 * prendre sur « tous les scrutins en base » pénalisait les députés d'une seule
 * législature dès qu'on a ingéré les scrutins historiques : leur présence
 * tombait de 89 % à 65 % faute d'avoir voté à des scrutins où ils ne siégeaient
 * pas encore. Un parlementaire à plusieurs mandats cumule naturellement ses
 * périodes — aucun cas particulier à coder.
 *
 * Renvoie `null` si la personne n'a aucun mandat connu : l'appelant se rabat
 * alors sur l'ancien comportement (toute la chambre).
 */
export function scrutinsDesMandats(
  chambre: string,
  mandats: { legislature: number | null; dateDebut: Date; dateFin: Date | null }[]
): Prisma.ScrutinWhereInput | null {
  const periodes: Prisma.ScrutinWhereInput[] = [];

  for (const mandat of mandats) {
    if (chambre === 'senat') {
      periodes.push({
        date: { gte: mandat.dateDebut, ...(mandat.dateFin ? { lte: mandat.dateFin } : {}) },
      });
    } else if (mandat.legislature != null) {
      periodes.push({ legislature: mandat.legislature });
    }
  }

  if (periodes.length === 0) return null;
  return { chambre, OR: periodes };
}

/**
 * Fragment SQL joignant le mandat qui couvre le scrutin, pour les agrégats
 * écrits en SQL brut. Les alias sont paramétrables afin de pouvoir joindre deux
 * fois le mandat dans une même requête (le votant et les membres de son groupe).
 *
 * Le `LEFT JOIN` garantit le repli : un votant sans mandat sur la période reste
 * compté, avec son groupe courant — d'où le `COALESCE(<mandat>.groupe_id,
 * <parlementaire>.groupe_id)` attendu côté appelant.
 */
export function joinMandatEpoque(
  vote: string,
  scrutin: string,
  mandat: string
): string {
  return `
  LEFT JOIN (${MANDATS_AN_FENETRES_SQL}) ${mandat}
    ON ${mandat}.personne_id = ${vote}.parlementaire_id
   AND ${mandat}.chambre = ${scrutin}.chambre
   AND (
         (${scrutin}.chambre = 'assemblee' AND ${scrutin}.legislature IS NOT NULL
          AND ${mandat}.legislature = ${scrutin}.legislature
          AND ${scrutin}.date >= ${mandat}.fenetre_debut AND ${scrutin}.date < ${mandat}.fenetre_fin)
      OR (${scrutin}.chambre = 'senat' AND ${mandat}.date_debut <= ${scrutin}.date
          AND (${mandat}.date_fin IS NULL OR ${mandat}.date_fin >= ${scrutin}.date))
       )
`;
}

/**
 * Groupe d'époque de l'auteur d'un amendement, à son dépôt. Attend les alias
 * `a` (amendements) et `p` (parlementaires, l'auteur), expose `gp`.
 *
 * Même règle que les votes : le mandat de la même législature à l'Assemblée,
 * celui qui couvre la date de dépôt au Sénat ; à défaut, le groupe courant.
 * Avec les amendements des 15e et 16e législatures, le groupe courant aurait
 * rangé un amendement de 2018 sous le groupe que son auteur occupe en 2026.
 * Même jointure que l'ingestion (workers/ia-enrichment.ts).
 */
export const GROUPE_DE_L_AMENDEMENT = Prisma.sql`
  LEFT JOIN LATERAL (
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
    -- AN : la période du dépôt, la dernière commencée à sa date (cf. periodeALaDate).
    ORDER BY (m.date_debut::date <= a.date_depot::date) DESC NULLS LAST,
             CASE WHEN m.date_debut::date <= a.date_depot::date THEN m.date_debut END DESC NULLS LAST,
             m.date_debut ASC, m.id
    LIMIT 1
  ) groupe_epoque ON TRUE
  JOIN groupes_politiques gp ON gp.id = COALESCE(groupe_epoque.groupe_id, p.groupe_id)
`;

/**
 * `mandats_parlementaires` avec, pour l'Assemblée, la fenêtre de chaque période
 * de député dans sa législature : de son début au début de la suivante, la
 * première depuis toujours, la dernière pour toujours. Les fenêtres se suivent
 * sans trou ni recouvrement : `date >= fenetre_debut AND date < fenetre_fin` rend
 * une seule période par vote. Même SQL que l'ingestion
 * (services/ingestion/src/utils/groupe-epoque.ts). Sénat : fenêtres NULL.
 */
export const MANDATS_AN_FENETRES_SQL = `
  SELECT mf.*,
    CASE WHEN mf.chambre <> 'assemblee' THEN NULL
         WHEN LAG(mf.id) OVER periodes IS NULL THEN '-infinity'::timestamp
         ELSE mf.date_debut::date::timestamp END AS fenetre_debut,
    CASE WHEN mf.chambre <> 'assemblee' THEN NULL
         ELSE COALESCE(LEAD(mf.date_debut::date::timestamp) OVER periodes, 'infinity'::timestamp) END AS fenetre_fin
  FROM mandats_parlementaires mf
  WINDOW periodes AS (PARTITION BY mf.personne_id, mf.chambre, mf.legislature ORDER BY mf.date_debut, mf.id)`;

/** `MANDATS_AN_FENETRES_SQL` pour les requêtes `$queryRaw` en gabarit. */
export const MANDATS_AN_FENETRES = Prisma.raw(MANDATS_AN_FENETRES_SQL);

// =============================================================================
// Le groupe d'un orateur au jour de sa prise de parole
// =============================================================================
//
// POURQUOI. Une prise de parole s'affiche avec le groupe de son orateur. Lu sur
// `parlementaires.groupe_id`, c'était le groupe d'AUJOURD'HUI : un débat de la
// 15e législature montrait ses orateurs sous leur étiquette de 2026. Mesuré en
// local le 29/11/2026 : 13 426 prises sur 309 321 depuis juin 2017 portaient un
// autre groupe que celui de leur mandat du jour.
//
// LE JOUR, PAS LA LÉGISLATURE. Les interventions ne portent pas de législature,
// et une prise a une date exacte : on prend le mandat qui couvre ce jour, dans
// l'une ou l'autre chambre. Quand deux se chevauchent (le jour d'une
// transition), le dernier commencé, comme `periodeALaDate`.
//
// SANS MANDAT CE JOUR-LÀ, PAS DE GROUPE. Ce n'est pas un trou de données : sur
// les 11 083 prises sans mandat couvrant, 10 851 sont celles de ministres, et
// les autres celles d'un garde des Sceaux, d'une secrétaire d'État, de la
// présidente du Haut Conseil des finances publiques. Ils parlent pour le
// Gouvernement ou pour leur institution, pas pour un groupe : leur prêter leur
// groupe courant, comme le repli des votes, serait faux. Leur qualité, elle,
// reste affichée.
//
// LIMITE. À l'Assemblée, un mandat porte un seul groupe par législature : un
// député qui a changé de groupe en cours de législature apparaît sous le
// dernier (#132), comme dans la liste des votes.

/** Un mandat tel qu'il faut le connaître pour dire s'il couvre un jour. */
export interface MandatDate {
  id: string;
  dateDebut: Date;
  dateFin: Date | null;
}

/** Le mandat qui couvre ce jour parmi ceux d'une personne, ou `null`. */
export function mandatDuJour<M extends MandatDate>(mandats: readonly M[], date: Date): M | null {
  const jour = jourUTC(date);
  const couvrants = mandats.filter(
    (m) => jourUTC(m.dateDebut) <= jour && (m.dateFin === null || jourUTC(m.dateFin) >= jour),
  );
  return couvrants.length > 0 ? periodeALaDate(couvrants, date) : null;
}

/** Le groupe tel qu'une prise de parole l'affiche. */
interface GroupeAffiche {
  nom: string;
  couleur: string | null;
}

/** Ce qu'il faut d'une prise de parole pour lui rendre le groupe de son jour. */
interface PriseDatee {
  date: Date;
  parlementaire: { id: string; groupe: GroupeAffiche | null } | null;
}

/**
 * Remplace, sur chaque prise, le groupe courant de l'orateur par celui de son
 * mandat au jour de la prise (`null` s'il n'en avait pas). Une seule requête
 * pour toute la liste.
 */
export async function avecGroupeDuJour<P extends PriseDatee>(
  prisma: PrismaClient,
  prises: P[],
): Promise<P[]> {
  const ids = [...new Set(prises.flatMap((p) => (p.parlementaire ? [p.parlementaire.id] : [])))];
  if (ids.length === 0) return prises;

  const instants = prises.map((p) => p.date.getTime());
  const premierJour = new Date(`${jourUTC(new Date(Math.min(...instants)))}T00:00:00.000Z`);
  const lendemainDuDernier = new Date(`${jourUTC(new Date(Math.max(...instants)))}T00:00:00.000Z`);
  lendemainDuDernier.setUTCDate(lendemainDuDernier.getUTCDate() + 1);

  const mandats = await prisma.mandatParlementaire.findMany({
    where: {
      personneId: { in: ids },
      dateDebut: { lt: lendemainDuDernier },
      OR: [{ dateFin: null }, { dateFin: { gte: premierJour } }],
    },
    select: {
      id: true,
      personneId: true,
      dateDebut: true,
      dateFin: true,
      groupe: { select: { nom: true, couleur: true } },
    },
  });

  const parPersonne = new Map<string, typeof mandats>();
  for (const m of mandats) parPersonne.set(m.personneId, [...(parPersonne.get(m.personneId) ?? []), m]);

  return prises.map((prise) => {
    if (!prise.parlementaire) return prise;
    const mandat = mandatDuJour(parPersonne.get(prise.parlementaire.id) ?? [], prise.date);
    return {
      ...prise,
      parlementaire: { ...prise.parlementaire, groupe: mandat?.groupe ?? null },
    };
  });
}
