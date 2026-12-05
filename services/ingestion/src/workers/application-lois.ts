// =============================================================================
// Application des lois (G3, #126) : ingestion du baromètre et rattachement
// =============================================================================
//
// Deux étapes, chacune une commande et une étape du smart-sync :
//
//  1. `syncApplicationLois()` : les deux fichiers du baromètre (lois, mesures),
//     écrits par différence. Rien n'est écrit si l'en-tête d'un fichier change,
//     si trop de lignes sont illisibles, ou si trop de lois disparaissent d'un
//     coup (fichier tronqué) : la base garde alors l'état de la veille.
//
//  2. `lierApplicationLois()` : le dossier AN, le dossier Sénat et le
//     gouvernement de chaque loi, recalculés à chaque passage (une loi parue la
//     veille n'a pas encore son dossier chez nous ; un dossier peut changer
//     d'uid). Réécrit, ne se contente pas de combler.
//
// Voir `sources/application-lois/` pour ce que la source dit et ne dit pas.
// =============================================================================

import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';

import { logger } from '../utils/logger';
import { downloadWithRetry } from '../utils/download';
import { differencier, tranches } from '../utils/synchro-differentielle';
import { lireFichierLois, lireFichierMesures, URL_LOIS, URL_MESURES } from '../sources/application-lois/client';
import {
  jorftextLoi,
  LigneInvalide,
  normaliserLoi,
  normaliserMesure,
  type LoiNormalisee,
  type MesureNormalisee,
} from '../sources/application-lois/normalisation';
import {
  gouvernementALaDate,
  rattacher,
  type IndexDossiers,
} from '../sources/application-lois/rattachement';

// Créé au premier usage : `sync.ts` importe ce module, et les tests qui
// importent `sync.ts` n'ont pas à démarrer un moteur Prisma de plus.
let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

/** Part des lignes illisibles tolérée avant d'arrêter (une source qui change de forme). */
const INVALIDES_MAX = 0.01;

/**
 * Part des lois qui peuvent disparaître d'un fichier à l'autre. Une loi
 * promulguée ne sort pas du baromètre : au-delà, le fichier est tronqué.
 */
const DISPARITIONS_MAX = 0.02;

const TAILLE_LOT = 1000;

const USER_AGENT = 'CLAIR-Bot/1.0 (https://github.com/clair)';

export const FICHIER_LOIS = 'barometre_application_lois_assemblee.csv';
export const FICHIER_MESURES = 'barometre_application_mesures_assemblee.csv';

// =============================================================================
// 1. Ingestion
// =============================================================================

interface CompteEcriture {
  crees: number;
  modifiees: number;
  inchangees: number;
  supprimees: number;
}

export interface RapportApplicationLois {
  lois: CompteEcriture & { lignes: number; nbInvalides: number; invalides: string[] };
  mesures: CompteEcriture & {
    lignes: number;
    nbInvalides: number;
    invalides: string[];
    /** Mesures d'une loi absente du fichier des lois : jamais écrites */
    orphelines: number;
    /** États inconnus, tels que publiés (écrits `inconnu`) */
    etatsInconnus: string[];
  };
}

const CHAMPS_LOI = [
  'numero', 'titre', 'dateLoi', 'legislature', 'dossierLegifrance', 'anDossierUid', 'senatSignet',
  'gouvernementSource', 'commissionOrganeUid', 'commissionLibelle', 'applicationDirecte', 'sansEcheancier',
  'ratificationAccord', 'habilitation', 'ratificationOrdonnances', 'mesuresAttendues', 'mesuresAppliquees', 'motsCles',
] as const satisfies readonly (keyof LoiNormalisee)[];

const CHAMPS_MESURE = [
  'articles', 'baseLegale', 'objet', 'observation', 'texteCid', 'datePrevue', 'datePrevueSource', 'etat', 'delaiJours',
] as const satisfies readonly (keyof MesureNormalisee)[];

type DonneesLoi = Pick<LoiNormalisee, (typeof CHAMPS_LOI)[number]>;
type DonneesMesure = Pick<MesureNormalisee, (typeof CHAMPS_MESURE)[number]>;

const SELECT_LOI = Object.fromEntries(CHAMPS_LOI.map((c) => [c, true])) as Record<(typeof CHAMPS_LOI)[number], true>;
const SELECT_MESURE = Object.fromEntries(CHAMPS_MESURE.map((c) => [c, true])) as Record<(typeof CHAMPS_MESURE)[number], true>;

const donneesLoi = (l: LoiNormalisee): DonneesLoi => {
  const r = {} as Record<string, unknown>;
  for (const c of CHAMPS_LOI) r[c] = l[c];
  return r as DonneesLoi;
};
const donneesMesure = (m: MesureNormalisee): DonneesMesure => {
  const r = {} as Record<string, unknown>;
  for (const c of CHAMPS_MESURE) r[c] = m[c];
  return r as DonneesMesure;
};

function noterInvalide(rapport: { nbInvalides: number; invalides: string[] }, message: string): void {
  rapport.nbInvalides++;
  if (rapport.invalides.length < 20) rapport.invalides.push(message);
}

/** Les fichiers du jour, téléchargés dans un dossier temporaire (à supprimer par l'appelant). */
async function telecharger(): Promise<string> {
  const dossier = await fs.promises.mkdtemp(path.join(os.tmpdir(), `application-lois-${randomUUID()}-`));
  for (const [url, nom] of [[URL_LOIS, FICHIER_LOIS], [URL_MESURES, FICHIER_MESURES]] as const) {
    await downloadWithRetry(url, path.join(dossier, nom), { timeoutMs: 5 * 60_000, userAgent: USER_AGENT });
  }
  return dossier;
}

/**
 * Synchronise les lois et leurs mesures depuis les fichiers du jour, ou depuis
 * `options.dossier` (un dossier qui contient les deux fichiers).
 */
export async function syncApplicationLois(options: { dossier?: string } = {}): Promise<RapportApplicationLois> {
  const temporaire = options.dossier ? null : await telecharger();
  const dossier = options.dossier ?? temporaire!;

  try {
    const rapport: RapportApplicationLois = {
      lois: { lignes: 0, nbInvalides: 0, invalides: [], crees: 0, modifiees: 0, inchangees: 0, supprimees: 0 },
      mesures: {
        lignes: 0, nbInvalides: 0, invalides: [], orphelines: 0, etatsInconnus: [],
        crees: 0, modifiees: 0, inchangees: 0, supprimees: 0,
      },
    };

    // --- Lecture et normalisation ---------------------------------------------
    const lignesLois = lireFichierLois(path.join(dossier, FICHIER_LOIS));
    rapport.lois.lignes = lignesLois.length;
    const lois = new Map<string, LoiNormalisee>();
    // Lois présentes mais illisibles : ni réécrites ni supprimées, et leurs
    // mesures restent telles quelles.
    const protegees = new Set<string>();
    for (const ligne of lignesLois) {
      try {
        const loi = normaliserLoi(ligne);
        if (lois.has(loi.jorftext)) {
          noterInvalide(rapport.lois, `${loi.jorftext} : en double dans le fichier`);
          protegees.add(loi.jorftext);
          continue;
        }
        lois.set(loi.jorftext, loi);
      } catch (e) {
        if (!(e instanceof LigneInvalide)) throw e;
        noterInvalide(rapport.lois, e.message);
        const id = jorftextLoi(ligne);
        if (id) protegees.add(id);
      }
    }
    for (const id of protegees) lois.delete(id);

    const lignesMesures = lireFichierMesures(path.join(dossier, FICHIER_MESURES));
    rapport.mesures.lignes = lignesMesures.length;
    const mesures = new Map<string, MesureNormalisee>();
    const etatsInconnus = new Set<string>();
    for (const ligne of lignesMesures) {
      let m: MesureNormalisee;
      try {
        m = normaliserMesure(ligne);
      } catch (e) {
        if (!(e instanceof LigneInvalide)) throw e;
        noterInvalide(rapport.mesures, e.message);
        continue;
      }
      if (protegees.has(m.jorftextLoi)) continue;
      if (!lois.has(m.jorftextLoi)) {
        rapport.mesures.orphelines++;
        continue;
      }
      const cle = `${m.jorftextLoi}|${m.ordre}`;
      if (mesures.has(cle)) {
        noterInvalide(rapport.mesures, `${m.jorftextLoi} n° ${m.ordre} : en double dans le fichier`);
        continue;
      }
      if (m.etat === 'inconnu') etatsInconnus.add(m.etatSource);
      mesures.set(cle, m);
    }
    rapport.mesures.etatsInconnus = [...etatsInconnus];

    // --- Garde-fous, AVANT toute écriture ---------------------------------------
    for (const [nom, r] of [['lois', rapport.lois], ['mesures', rapport.mesures]] as const) {
      if (r.nbInvalides > Math.max(1, r.lignes * INVALIDES_MAX)) {
        throw new Error(`Application des lois : ${r.nbInvalides} ${nom} illisibles sur ${r.lignes}, rien n'est écrit (${r.invalides.slice(0, 3).join(' ; ')})`);
      }
    }

    const existantes = await db().loiApplication.findMany({ select: { id: true, jorftext: true, ...SELECT_LOI } });
    const disparues = existantes.filter((e) => !lois.has(e.jorftext) && !protegees.has(e.jorftext));
    if (disparues.length > Math.max(1, existantes.length * DISPARITIONS_MAX)) {
      throw new Error(
        `Application des lois : ${disparues.length} lois absentes du fichier sur ${existantes.length}, ` +
        "rien n'est écrit (fichier tronqué ?)",
      );
    }

    // --- Écriture, en une transaction : un lecteur ne voit jamais une loi sans ses mesures
    await db().$transaction(async (tx) => {
      const diffLois = differencier(
        existantes.filter((e) => !protegees.has(e.jorftext)),
        [...lois.values()],
        { existant: (e) => e.jorftext, voulu: (v) => v.jorftext },
        CHAMPS_LOI,
      );
      for (const lot of tranches(diffLois.aCreer, TAILLE_LOT)) {
        await tx.loiApplication.createMany({ data: lot.map((l) => ({ jorftext: l.jorftext, ...donneesLoi(l) })) });
      }
      for (const { existant, voulu } of diffLois.aModifier) {
        await tx.loiApplication.update({ where: { id: existant.id }, data: donneesLoi(voulu) });
      }
      if (diffLois.aSupprimer.length > 0) {
        await tx.loiApplication.deleteMany({ where: { id: { in: diffLois.aSupprimer.map((e) => e.id) } } });
        logger.warn({ jorftext: diffLois.aSupprimer.map((e) => e.jorftext) }, 'Application des lois : lois retirées du baromètre, supprimées');
      }
      Object.assign(rapport.lois, {
        crees: diffLois.aCreer.length,
        modifiees: diffLois.aModifier.length,
        inchangees: diffLois.inchanges,
        supprimees: diffLois.aSupprimer.length,
      });

      const idParJorftext = new Map(
        (await tx.loiApplication.findMany({ select: { id: true, jorftext: true } })).map((l) => [l.jorftext, l.id]),
      );
      const idsProtegees = new Set([...protegees].map((j) => idParJorftext.get(j)).filter((id): id is string => !!id));

      const mesuresExistantes = (await tx.mesureApplication.findMany({
        select: { id: true, loiId: true, ordre: true, ...SELECT_MESURE },
      })).filter((m) => !idsProtegees.has(m.loiId));
      const voulues = [...mesures.values()].map((m) => ({ ...m, loiId: idParJorftext.get(m.jorftextLoi)! }));
      const diffMesures = differencier(
        mesuresExistantes,
        voulues,
        { existant: (e) => `${e.loiId}|${e.ordre}`, voulu: (v) => `${v.loiId}|${v.ordre}` },
        CHAMPS_MESURE,
      );
      for (const lot of tranches(diffMesures.aCreer, TAILLE_LOT)) {
        await tx.mesureApplication.createMany({ data: lot.map((m) => ({ loiId: m.loiId, ordre: m.ordre, ...donneesMesure(m) })) });
      }
      for (const { existant, voulu } of diffMesures.aModifier) {
        await tx.mesureApplication.update({ where: { id: existant.id }, data: donneesMesure(voulu) });
      }
      for (const lot of tranches(diffMesures.aSupprimer, TAILLE_LOT)) {
        await tx.mesureApplication.deleteMany({ where: { id: { in: lot.map((e) => e.id) } } });
      }
      Object.assign(rapport.mesures, {
        crees: diffMesures.aCreer.length,
        modifiees: diffMesures.aModifier.length,
        inchangees: diffMesures.inchanges,
        supprimees: diffMesures.aSupprimer.length,
      });
    }, { maxWait: 30_000, timeout: 10 * 60_000 });

    const alerte = rapport.lois.nbInvalides + rapport.mesures.nbInvalides + rapport.mesures.orphelines + etatsInconnus.size > 0;
    logger[alerte ? 'warn' : 'info'](
      { lois: { ...rapport.lois, invalides: rapport.lois.invalides.slice(0, 5) }, mesures: { ...rapport.mesures, invalides: rapport.mesures.invalides.slice(0, 5) } },
      'Application des lois à jour',
    );
    return rapport;
  } finally {
    if (temporaire) await fs.promises.rm(temporaire, { recursive: true, force: true });
  }
}

// =============================================================================
// 2. Rattachement aux dossiers et au gouvernement
// =============================================================================

export interface RapportLiaisonApplication {
  lois: number;
  avecDossierAN: number;
  avecDossierSenat: number;
  sansDossier: number;
  avecGouvernement: number;
  /** Lois dont deux clés désignent deux dossiers différents d'une chambre (20 premières) */
  conflits: string[];
  nbConflits: number;
  modifiees: number;
}

/** Les dossiers que les clés des lois peuvent désigner, indexés par clé. */
async function indexDossiers(lois: ReadonlyArray<{ anDossierUid: string | null; senatSignet: string | null; numero: string | null }>): Promise<IndexDossiers> {
  const uidsAN = [...new Set(lois.map((l) => l.anDossierUid).filter((u): u is string => !!u))];
  const uidsSenat = [...new Set(lois.map((l) => l.senatSignet).filter((s): s is string => !!s).map((s) => `SENAT-${s}`))];
  const numeros = [...new Set(lois.map((l) => l.numero).filter((n): n is string => !!n))];

  const parUid = await db().dossierLegislatif.findMany({
    where: { uid: { in: [...uidsAN, ...uidsSenat] } },
    select: { id: true, uid: true },
  });
  const parNumero = await db().dossierLegislatif.findMany({
    where: { loiNumero: { in: numeros } },
    select: { id: true, uid: true, loiNumero: true },
  });

  const ajouter = (m: Map<string, string[]>, k: string, id: string) => m.set(k, [...(m.get(k) ?? []), id]);
  const anParNumero = new Map<string, string[]>();
  const senatParNumero = new Map<string, string[]>();
  for (const d of parNumero) {
    if (d.uid.startsWith('SENAT-')) ajouter(senatParNumero, d.loiNumero!, d.id);
    else ajouter(anParNumero, d.loiNumero!, d.id);
  }
  return {
    anParUid: new Map(parUid.filter((d) => !d.uid.startsWith('SENAT-')).map((d) => [d.uid, d.id])),
    senatParSignet: new Map(parUid.filter((d) => d.uid.startsWith('SENAT-')).map((d) => [d.uid.slice('SENAT-'.length), d.id])),
    anParNumero,
    senatParNumero,
  };
}

export async function lierApplicationLois(options: { dryRun?: boolean } = {}): Promise<RapportLiaisonApplication> {
  const lois = await db().loiApplication.findMany({
    select: {
      id: true, jorftext: true, numero: true, anDossierUid: true, senatSignet: true, dateLoi: true,
      dossierAnId: true, dossierSenatId: true, gouvernementId: true,
    },
  });
  const index = await indexDossiers(lois);
  const gouvernements = await db().gouvernement.findMany({ select: { id: true, dateDebut: true } });

  const rapport: RapportLiaisonApplication = {
    lois: lois.length, avecDossierAN: 0, avecDossierSenat: 0, sansDossier: 0, avecGouvernement: 0,
    conflits: [], nbConflits: 0, modifiees: 0,
  };
  const aEcrire: Array<{ id: string; dossierAnId: string | null; dossierSenatId: string | null; gouvernementId: string | null }> = [];

  for (const loi of lois) {
    const r = rattacher(loi, index);
    const gouvernementId = gouvernementALaDate(loi.dateLoi, gouvernements);
    if (r.dossierAnId) rapport.avecDossierAN++;
    if (r.dossierSenatId) rapport.avecDossierSenat++;
    if (!r.dossierAnId && !r.dossierSenatId) rapport.sansDossier++;
    if (gouvernementId) rapport.avecGouvernement++;
    if (r.conflits.length > 0) {
      rapport.nbConflits++;
      if (rapport.conflits.length < 20) {
        rapport.conflits.push(`${loi.jorftext} (n° ${loi.numero ?? '?'}) : ${r.conflits.join(', ')}`);
      }
    }
    if (r.dossierAnId !== loi.dossierAnId || r.dossierSenatId !== loi.dossierSenatId || gouvernementId !== loi.gouvernementId) {
      aEcrire.push({ id: loi.id, dossierAnId: r.dossierAnId, dossierSenatId: r.dossierSenatId, gouvernementId });
    }
  }
  rapport.modifiees = aEcrire.length;

  if (!options.dryRun) {
    for (const lot of tranches(aEcrire, TAILLE_LOT)) {
      // Jamais de null dans les tableaux ('' = pas de lien, rendu null par
      // NULLIF) : une colonne toute à null dans un lot n'est pas encodée comme
      // un tableau de chaînes, et la requête préparée fait échouer le lot
      // suivant (22P03, improper binary format in array element).
      await db().$executeRaw`
        UPDATE lois_application l
        SET dossier_an_id = NULLIF(v.an, ''), dossier_senat_id = NULLIF(v.senat, ''), gouvernement_id = NULLIF(v.gouv, '')
        FROM unnest(
          ${lot.map((x) => x.id)}::text[],
          ${lot.map((x) => x.dossierAnId ?? '')}::text[],
          ${lot.map((x) => x.dossierSenatId ?? '')}::text[],
          ${lot.map((x) => x.gouvernementId ?? '')}::text[]
        ) AS v(id, an, senat, gouv)
        WHERE l.id = v.id
      `;
    }
  }

  logger[rapport.nbConflits > 0 ? 'warn' : 'info'](rapport, 'Application des lois : rattachement recalculé');
  return rapport;
}
