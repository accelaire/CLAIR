// =============================================================================
// Sénateurs historiques (« anciens sénateurs ») — ingestion open data ODSEN
//
// Complète `senateurs.json` (qui n'expose que les sénateurs EN COURS, sans dates)
// avec la couche HISTORIQUE nécessaire aux sessions Sénat passées : identités des
// anciens, intervalles de mandat réels, groupe d'époque.
//
// Division du travail (voir mémoire « source anciens sénateurs ») :
//   - `senateurs.json` (sync.ts) reste propriétaire des mandats COURANTS/ouverts ;
//   - ce worker n'ingère QUE les mandats CLOS (dateFin non nulle) chevauchant le
//     périmètre. Un mandat ouvert de l'export ELUSEN — figé avant sept. 2023 — est
//     soit déjà en base via le sync (série 2, 2020), soit en réalité clos et corrigé
//     par `deriveMandatContextSenatOdsen`. On ne réécrit donc jamais un mandat courant.
//
// Périmètre par défaut : première session couverte (`SENAT_SESSION_MIN`) → présent.
// =============================================================================

import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { ficheDeLAutreChambre } from './changement-chambre';
import {
  SenatHistoClient,
  type OdsenAppartenanceGroupe,
  type OdsenMandatRow,
} from '../sources/senat/senat-histo-client';
import {
  deriveMandatContextSenatOdsen,
  inferSerieSenatDepuisDate,
  upsertMandatParlementaire,
  SENAT_SESSION_MIN,
  type MandatContext,
} from './mandats';

const prisma = new PrismaClient();

/** Ouverture de la première session couverte (1er octobre) : plancher du périmètre.
 *  Aligné sur `SENAT_SESSION_MIN`, qui borne aussi l'ingestion des scrutins — les
 *  deux doivent avancer ensemble, sinon on ingère des votes dont les sénateurs sont
 *  absents de la base (votes orphelins). */
const PERIMETRE_DEBUT_DEFAUT = new Date(Date.UTC(SENAT_SESSION_MIN, 9, 1));

const MAX_DATE = new Date(8640000000000000);

function slugifySenateur(prenom: string, nom: string): string {
  return `${prenom} ${nom}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Code de groupe ODSEN → slug de groupe Sénat en base. Identité en minuscules,
 *  sauf « AUCUN » (aucun groupe) rattaché à la réunion administrative NI. */
function groupeSlugFromOdsen(code: string): string {
  const c = code.trim().toLowerCase();
  return c === 'aucun' ? 'ni' : c;
}

/** Chevauchement (ms) entre deux intervalles ; bornes nulles = ouvertes (±∞). */
function overlapMs(aDeb: Date, aFin: Date | null, bDeb: Date, bFin: Date): number {
  const start = Math.max(aDeb.getTime(), bDeb.getTime());
  const end = Math.min((aFin ?? MAX_DATE).getTime(), bFin.getTime());
  return Math.max(0, end - start);
}

/** Série d'un sénateur, inférée du 1er mandat plein rencontré (tous partagent le siège). */
function inferSerie(mandats: OdsenMandatRow[]): string | null {
  for (const m of mandats) {
    if (!m.dateDebut) continue;
    const s = inferSerieSenatDepuisDate(m.dateDebut);
    if (s) return s;
  }
  return null;
}

/** Groupe (id en base) dominant sur l'intervalle d'un mandat : appartenance au plus
 *  grand chevauchement, mappée code→slug. `null` si aucune ou groupe absent en base. */
function groupeDominant(
  appartenances: OdsenAppartenanceGroupe[],
  ctx: MandatContext,
  groupeIdBySlug: Map<string, string>,
): string | null {
  let meilleur: { id: string; ms: number } | null = null;
  for (const a of appartenances) {
    if (!a.dateDebut) continue;
    const ms = overlapMs(a.dateDebut, a.dateFin, ctx.dateDebut, ctx.dateFin ?? MAX_DATE);
    if (ms <= 0) continue;
    const id = groupeIdBySlug.get(groupeSlugFromOdsen(a.groupeCode));
    if (!id) continue;
    if (!meilleur || ms > meilleur.ms) meilleur = { id, ms };
  }
  return meilleur?.id ?? null;
}

export interface SyncSenateursHistoriquesResult {
  personnesCreees: number;
  personnesEnrichies: number;
  mandatsCrees: number;
  mandatsMisAJour: number;
  /** Mandats OUVERTS (roster courant, propriété du sync) dont la `dateDebut` a été
   *  corrigée avec la vraie date d'entrée ELUSEN (remplaçants, retours de ministre). */
  mandatsRaffines: number;
  senateursIgnores: number;
  /** Anciens sénateurs devenus députés : matricule rangé sur leur fiche de l'Assemblée. */
  matriculesRanges: number;
}

/** Forme comparable d'un libellé : sans accents, sans casse, espaces normalisés. */
function sansAccents(valeur: string): string {
  return valeur
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Nombre de caractères accentués d'un libellé. */
function compteAccents(valeur: string): number {
  return (valeur.normalize('NFD').match(/[\u0300-\u036f]/g) ?? []).length;
}

export async function syncSenateursHistoriques(
  options: { perimetreDebut?: Date } = {},
): Promise<SyncSenateursHistoriquesResult> {
  const perimetreDebut = options.perimetreDebut ?? PERIMETRE_DEBUT_DEFAUT;
  const now = new Date();
  logger.info({ perimetreDebut }, 'Sync sénateurs historiques (ODSEN) — start');

  const data = await new SenatHistoClient().getData();

  // Référentiels en base ---------------------------------------------------
  const groupes = await prisma.groupePolitique.findMany({
    where: { chambre: 'senat' },
    select: { id: true, slug: true },
  });
  const groupeIdBySlug = new Map(groupes.map((g) => [g.slug, g.id]));

  const circos = await prisma.circonscription.findMany({
    where: { type: 'senatoriale' },
    select: { id: true, nom: true },
  });
  const circoIdByNom = new Map(circos.map((c) => [c.nom, c.id]));
  // ODSEN écrit « Français établis hors de France » ; nous avons une
  // circonscription par série, nommée « … (Série 1) » et « … (Série 2) ».
  const circoIdPour = (libelle: string, serie: string | null): string | null =>
    circoIdByNom.get(libelle) ?? (serie ? circoIdByNom.get(`${libelle} (Série ${serie})`) ?? null : null);

  const existants = await prisma.parlementaire.findMany({
    where: { chambre: 'senat' },
    select: { id: true, sourceId: true, serie: true, dateNaissance: true, profession: true },
  });
  const existantBySource = new Map(
    existants.filter((e) => e.sourceId).map((e) => [e.sourceId!, e]),
  );
  // Un ancien sénateur devenu député a une fiche Assemblée : son matricule y est
  // rangé dans les identifiants. Sans cette table, il recevait une seconde fiche
  // (Mélenchon, Carvounas, Villiers le 01/11/2026).
  const conserves = await prisma.parlementaireIdentifiant.findMany({
    where: { chambre: 'senat' },
    select: {
      sourceId: true,
      personne: { select: { id: true, sourceId: true, serie: true, dateNaissance: true, profession: true } },
    },
  });
  for (const c of conserves) {
    if (!existantBySource.has(c.sourceId)) existantBySource.set(c.sourceId, c.personne);
  }

  // Regroupements par matricule -------------------------------------------
  const appartByMat = new Map<string, OdsenAppartenanceGroupe[]>();
  for (const a of data.appartenances) {
    const arr = appartByMat.get(a.matricule) ?? [];
    arr.push(a);
    appartByMat.set(a.matricule, arr);
  }
  const mandatsByMat = new Map<string, OdsenMandatRow[]>();
  for (const m of data.mandats) {
    const arr = mandatsByMat.get(m.matricule) ?? [];
    arr.push(m);
    mandatsByMat.set(m.matricule, arr);
  }

  const result: SyncSenateursHistoriquesResult = {
    personnesCreees: 0,
    personnesEnrichies: 0,
    mandatsCrees: 0,
    mandatsMisAJour: 0,
    mandatsRaffines: 0,
    senateursIgnores: 0,
    matriculesRanges: 0,
  };

  for (const [matricule, identite] of data.identites) {
    const mandatsRaw = mandatsByMat.get(matricule) ?? [];
    const existant = existantBySource.get(matricule);
    // La série ne pilote PAS la mandature (clé stable série-indépendante) : elle sert
    // seulement à décider la clôture des mandats périmés et à afficher la série.
    const serie = existant?.serie ?? inferSerie(mandatsRaw);

    const ctxDerives = mandatsRaw
      .filter((m) => m.dateDebut !== null)
      .map((m) => deriveMandatContextSenatOdsen({ dateDebut: m.dateDebut!, dateFin: m.dateFin, serie }, now));

    // Mandats CLOS chevauchant le périmètre : importés (les ouverts sont au sync courant).
    const mandatsAImporter = ctxDerives.filter(
      (ctx) => ctx.dateFin !== null && overlapMs(ctx.dateDebut, ctx.dateFin, perimetreDebut, now) > 0,
    );

    // Mandat COURANT réel selon la source (dateFin null = vraie date d'entrée) : ne sert
    // pas à créer une ligne (le roster courant appartient au sync) mais à RAFFINER la
    // dateDebut du mandat ouvert existant, souvent posée au début de cohorte par le sync
    // faute de date (remplaçants, retours de ministre entrés en cours de mandature).
    const mandatCourantSource = ctxDerives.find((ctx) => ctx.dateFin === null) ?? null;

    // Enrichissement bio non destructif, AVANT tout arbitrage sur les mandats.
    //
    // Les deux fichiers ODSEN n'ont pas la même fraîcheur : GENERAL suit le roster
    // courant (les 348 sénateurs en exercice y figurent en ACTIF, date de naissance
    // comprise) alors que ELUSEN est figé avant le renouvellement de septembre 2023.
    // Un sénateur entré depuis — un remplaçant, typiquement — n'a donc aucune ligne
    // de mandat dans la source, et l'arbitrage ci-dessous l'écartait avec elle : sa
    // date de naissance, pourtant présente dans GENERAL, n'était jamais écrite.
    // Neuf des 178 sortants de la série 2 étaient dans ce cas.
    //
    // L'identité ne dépend d'aucun mandat : on l'écrit dès qu'on tient la personne.
    if (existant) {
      const corrections: { dateNaissance?: Date; profession?: string } = {};

      if (!existant.dateNaissance && identite.dateNaissance) {
        corrections.dateNaissance = identite.dateNaissance;
      }

      // Réparation des accents perdus par l'autre source.
      //
      // `senateurs.json` publie « Salaries (Cadres divers) » et « Sans profession
      // declarée » là où le CSV ODSEN écrit les mêmes libellés correctement. Les
      // deux sources officielles se contredisent sur l'orthographe d'une même
      // nomenclature, et c'est la version fautive qui s'affiche sur les fiches.
      //
      // L'écrasement est strictement borné : il n'a lieu que si les deux
      // libellés sont identiques une fois les accents retirés, et si celui
      // d'ODSEN en porte davantage. Une catégorie réellement différente n'est
      // donc jamais remplacée — on ne corrige que la graphie.
      if (
        existant.profession &&
        identite.profession &&
        existant.profession !== identite.profession &&
        sansAccents(existant.profession) === sansAccents(identite.profession) &&
        compteAccents(identite.profession) > compteAccents(existant.profession)
      ) {
        corrections.profession = identite.profession;
      }

      if (Object.keys(corrections).length > 0) {
        await prisma.parlementaire.update({ where: { id: existant.id }, data: corrections });
        result.personnesEnrichies++;
      }
    }

    // Rien à importer et rien à raffiner (personne absente = pas de mandat ouvert) → ignore.
    if (mandatsAImporter.length === 0 && !(existant && mandatCourantSource)) {
      result.senateursIgnores++;
      continue;
    }

    const circoId = identite.circonscription ? circoIdPour(identite.circonscription, serie) : null;

    // 1) Résoudre la personne -------------------------------------------
    let personneId: string;
    // Ancien sénateur devenu député sans son matricule rangé : sa fiche de
    // l'Assemblée, à nom, prénom et date de naissance identiques (une seule).
    const autreChambre = existant
      ? null
      : await ficheDeLAutreChambre(prisma, { chambre: 'senat', prenom: identite.prenom, nom: identite.nom, dateNaissance: identite.dateNaissance });
    if (existant) {
      // L'enrichissement bio a déjà eu lieu plus haut, avant l'arbitrage des mandats.
      personneId = existant.id;
    } else if (autreChambre) {
      // La fiche appartient à l'Assemblée : ni sa bio ni sa chambre ne changent.
      // Le matricule rangé, les synchros du Sénat la retrouvent ensuite.
      personneId = autreChambre.id;
      await prisma.parlementaireIdentifiant.upsert({
        where: { chambre_sourceId: { chambre: 'senat', sourceId: matricule } },
        create: { personneId, chambre: 'senat', sourceId: matricule },
        update: {},
      });
      result.matriculesRanges++;
      logger.info({ fiche: autreChambre.slug, matricule }, "Matricule rangé sur la fiche de l'Assemblée");
    } else {
      // Ancien pur : créer une personne inactive. Groupe = dernier mandat importé.
      const dernier = mandatsAImporter.reduce((a, b) => (a.dateDebut >= b.dateDebut ? a : b));
      const groupeId = groupeDominant(appartByMat.get(matricule) ?? [], dernier, groupeIdBySlug);
      const slug = await slugUnique(slugifySenateur(identite.prenom, identite.nom), matricule);
      const cree = await prisma.parlementaire.create({
        data: {
          slug,
          chambre: 'senat',
          nom: identite.nom,
          prenom: identite.prenom,
          sexe: identite.sexe,
          dateNaissance: identite.dateNaissance,
          profession: identite.profession,
          serie,
          actif: false,
          sourceId: matricule,
          groupeId,
          circonscriptionId: circoId,
        },
        select: { id: true },
      });
      personneId = cree.id;
      result.personnesCreees++;
    }

    // 2) Upsert des mandats historiques ---------------------------------
    for (const ctx of mandatsAImporter) {
      const groupeId = groupeDominant(appartByMat.get(matricule) ?? [], ctx, groupeIdBySlug);
      const { created } = await upsertMandatParlementaire(prisma, {
        personneId,
        chambre: 'senat',
        ctx,
        groupeId,
        circonscriptionId: circoId,
        commissionPermanente: null,
        debutsSource: ctxDerives.map((c) => c.dateDebut),
      });
      if (created) result.mandatsCrees++;
      else result.mandatsMisAJour++;
    }

    // 3) Raffinement de la dateDebut du mandat OUVERT (propriété du sync) ----
    // On corrige uniquement, jamais de création : si aucun mandat ouvert n'existe, la
    // personne n'est pas au roster courant et il n'y a rien à raffiner.
    if (mandatCourantSource) {
      const ouvert = await prisma.mandatParlementaire.findFirst({
        where: { personneId, chambre: 'senat', dateFin: null },
        select: { id: true, dateDebut: true },
      });
      if (ouvert && ouvert.dateDebut.getTime() !== mandatCourantSource.dateDebut.getTime()) {
        await prisma.mandatParlementaire.update({
          where: { id: ouvert.id },
          data: { dateDebut: mandatCourantSource.dateDebut },
        });
        result.mandatsRaffines++;
      }
    }
  }

  logger.info(result, 'Sync sénateurs historiques (ODSEN) — done');
  return result;
}

/** Garantit l'unicité globale du slug : suffixe le matricule si un AUTRE parlementaire
 *  le détient déjà (homonymes ancien/actuel). */
async function slugUnique(base: string, matricule: string): Promise<string> {
  const taken = await prisma.parlementaire.findUnique({ where: { slug: base }, select: { sourceId: true } });
  if (!taken || taken.sourceId === matricule) return base;
  return `${base}-${matricule.toLowerCase()}`;
}
