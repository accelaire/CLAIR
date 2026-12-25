// =============================================================================
// Client Assemblée Nationale Open Data - Récupération des députés
// =============================================================================

import { LEGISLATURE_AN_COURANTE } from '../../workers/mandats';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../utils/logger';
import { errorMessage } from '../../utils/errors';
import { telechargerArchiveAN } from '../../utils/archives-an';
import { legislatureArchiveAMO30, urlArchiveAMO30 } from './amo30-archive';

// =============================================================================
// TYPES - Structure des données AN
// =============================================================================

export interface ANActeur {
  uid: string | { '#text': string };
  etatCivil: {
    ident: {
      civ: string; // "M." | "Mme"
      prenom: string;
      nom: string;
      alpha: string; // Nom en majuscules
      trigramme: string;
    };
    infoNaissance: {
      dateNais: string;
      villeNais?: string;
      depNais?: string;
      paysNais?: string;
    };
    dateDeces?: { '@xsi:nil'?: string } | null;
  };
  profession?: {
    libelleCourant?: string;
  };
  uri_hatvp?: string;
  adresses?: {
    adresse: ANAdresse[];
  };
  mandats?: {
    mandat: ANMandat[];
  };
}

export interface ANAdresse {
  '@xsi:type': string;
  uid: string;
  type: string;
  typeLibelle: string;
  valElec?: string; // Pour email, twitter, etc.
  numeroRue?: string;
  nomRue?: string;
  codePostal?: string;
  ville?: string;
}

export interface ANMandat {
  '@xsi:type': string;
  uid: string;
  acteurRef: string;
  legislature?: string;
  typeOrgane: string; // "ASSEMBLEE", "GP", "COMPER", etc.
  dateDebut: string;
  dateFin?: string | null;
  infosQualite?: {
    codeQualite: string;
    libQualite: string;
  };
  organes?: {
    organeRef: string;
  };
  election?: {
    lieu: {
      region: string;
      departement: string;
      numDepartement: string;
      numCirco: string;
    };
    causeMandat: string;
    refCirconscription: string;
  };
  /** Mandat de député uniquement. `datePriseFonction` : entrée en fonction réelle. */
  mandature?: {
    datePriseFonction?: string | null;
  };
}

/**
 * Début réel d'un mandat de député : la prise de fonction, pas l'élection.
 *
 * Pour un suppléant, `dateDebut` est le jour de l'élection du titulaire (juillet
 * 2024) et `datePriseFonction` celui où il le remplace. Le 8 octobre 2026, 68
 * députés en exercice étaient datés de l'élection : leur présence se calculait
 * sur des scrutins tenus avant leur arrivée (0 % pour un député entré le
 * 5 août 2026). Pour les autres, la prise de fonction suit l'élection d'un jour.
 */
export function debutReelMandat(dateDebut: Date | null, datePriseFonction: Date | null): Date | null {
  if (!datePriseFonction) return dateDebut;
  if (!dateDebut) return datePriseFonction;
  return datePriseFonction > dateDebut ? datePriseFonction : dateDebut;
}

export interface ANOrgane {
  uid: string;
  codeType: string;
  libelle: string;
  libelleAbrev?: string;
  libelleAbrege?: string;
  viMoDe?: {
    dateDebut: string;
    dateFin?: string;
  };
  couleurAssociee?: string;
  positionPolitique?: string;
}

// =============================================================================
// TYPES TRANSFORMÉS (pour Prisma)
// =============================================================================

export interface TransformedParlementaire {
  uid: string;
  slug: string;
  chambre: 'assemblee' | 'senat';
  nom: string;
  prenom: string;
  sexe: string;
  dateNaissance: Date | null;
  lieuNaissance: string | null;
  profession: string | null;
  email: string | null;
  twitter: string | null;
  facebook: string | null;
  photoUrl: string | null;
  // Relations
  groupeSigle: string | null;
  groupeRef: string | null;
  departement: string | null;
  numCirco: number | null;
  // Sénat spécifique
  serie: string | null;
  commissionPermanente: string | null;
  // Dates réelles du mandat de député (AMO10/AMO30), pour dater le mandat au lieu des
  // bornes de législature. `null` si absentes/nil ; `mandatDateFin` null = mandat en cours.
  mandatDateDebut: Date | null;
  mandatDateFin: Date | null;
  /**
   * Assemblée : toutes les périodes de député de la législature lue, de la plus
   * ancienne à la plus récente (cf. `periodesDepute`). Un député parti au
   * Gouvernement puis revenu en a deux, chacune avec son uid de mandat.
   */
  periodes: PeriodeDepute[];
  // Source
  sourceData: ANActeur;
}

/** Une période de député : un mandat `ASSEMBLEE` de la source. */
export interface PeriodeDepute {
  /** Uid du mandat dans la source (PM…) : la clé de la ligne `mandats_parlementaires`. */
  uid: string;
  /** Prise de fonction réelle (cf. `debutReelMandat`). */
  dateDebut: Date | null;
  /** Null : en cours (ou fin non publiée, pour une législature close). */
  dateFin: Date | null;
  /** Groupe de la période : le dernier mandat GP de la législature commencé avant sa fin. */
  groupeRef: string | null;
  departement: string | null;
  numCirco: number | null;
}

// Alias pour compatibilité
export type TransformedDepute = TransformedParlementaire;

export interface TransformedGroupe {
  uid: string;
  slug: string;
  chambre: 'assemblee' | 'senat';
  nom: string;
  nomComplet: string;
  couleur: string | null;
  position: string | null;
  /**
   * Faux pour un groupe qui n'est celui d'aucune période de mandat (cf.
   * `groupesSansPeriode`) : créé pour être nommé, pas listé. Vrai par défaut.
   */
  actif?: boolean;
}

// =============================================================================
// CLIENT
// =============================================================================

/**
 * Normalise une valeur de champ XML→JSON en string non vide, ou null.
 * Les champs nil XML arrivent sous forme d'objet `{ '@xsi:nil': 'true' }` (truthy) :
 * sans ce garde, ils passeraient `|| null` et casseraient l'écriture Prisma.
 * Fréquent dans l'AMO30 historique (15e/16e) où de nombreux champs sont vides.
 */
function xmlStringOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

/** Une date de la source, ou null (absente, nil XML, illisible). */
function dateSource(v: unknown): Date | null {
  const s = xmlStringOrNull(v);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Les périodes de député d'un acteur dans une législature, de la plus ancienne
 * à la plus récente : un mandat `ASSEMBLEE` par période. L'Assemblée ouvre un
 * nouveau mandat quand un député revient siéger dans la même législature
 * (sortie du Gouvernement, élection partielle) : Jean-Louis Thiériot, député
 * jusqu'au 27 octobre 2024, ministre, de nouveau député le 24 janvier 2025. Ne
 * garder qu'un mandat par législature perdait l'une des deux périodes (58 en
 * prod le 28/11/2026, sur la 15e, la 16e et la 17e).
 *
 * Le groupe d'une période est celui du dernier mandat GP de la législature
 * commencé avant la fin de la période : le groupe qu'elle a quitté si le
 * député en change pendant la période, comme le fait l'affichage courant.
 */
/** Les groupes (`PO…`) des mandats GP d'un acteur dans une législature. */
export function groupesDesMandatsGP(acteur: Pick<ANActeur, 'mandats'>, legislature: number): string[] {
  const mandats = Array.isArray(acteur.mandats?.mandat)
    ? acteur.mandats.mandat
    : acteur.mandats?.mandat ? [acteur.mandats.mandat] : [];
  const leg = String(legislature);
  return [...new Set(
    mandats
      .filter((m) => m.typeOrgane === 'GP' && m.legislature === leg)
      .map((m) => m.organes?.organeRef)
      .filter((r): r is string => typeof r === 'string' && r !== ''),
  )];
}

export function periodesDepute(mandats: readonly ANMandat[], legislature: number): PeriodeDepute[] {
  const leg = String(legislature);
  const groupes = mandats
    .filter((m) => m.typeOrgane === 'GP' && m.legislature === leg && m.organes?.organeRef)
    .map((m) => ({ ref: m.organes!.organeRef, debut: dateSource(m.dateDebut) }))
    .filter((g): g is { ref: string; debut: Date } => g.debut !== null)
    .sort((a, b) => a.debut.getTime() - b.debut.getTime() || a.ref.localeCompare(b.ref));

  return mandats
    .filter((m) => m.typeOrgane === 'ASSEMBLEE' && m.legislature === leg && typeof m.uid === 'string' && m.uid !== '')
    .map((m) => {
      const dateDebut = debutReelMandat(dateSource(m.dateDebut), dateSource(m.mandature?.datePriseFonction));
      const dateFin = dateSource(m.dateFin);
      // Le groupe se forme quelques jours après l'élection : on prend le dernier
      // commencé avant la fin de la période, pas avant son début.
      const groupe = groupes.filter((g) => dateFin === null || g.debut.getTime() <= dateFin.getTime()).at(-1);
      const numCirco = m.election?.lieu?.numCirco ? Number.parseInt(m.election.lieu.numCirco, 10) : NaN;
      return {
        uid: m.uid,
        dateDebut,
        dateFin,
        groupeRef: groupe?.ref ?? null,
        departement: xmlStringOrNull(m.election?.lieu?.numDepartement),
        numCirco: Number.isFinite(numCirco) ? numCirco : null,
      };
    })
    .sort(
      (a, b) =>
        (a.dateDebut?.getTime() ?? 0) - (b.dateDebut?.getTime() ?? 0) || a.uid.localeCompare(b.uid),
    );
}

/**
 * Couleur et position des groupes que l'AMO30 publie sans couleur : les dix
 * groupes de la 14e législature (`couleurAssociee` absente, vérifié le
 * 20/12/2026). Couleurs reprises du groupe qui leur succède en base (LR, SOC,
 * GDR, UDI_I de la 15e, ECOLO de la 16e), positions comme celles de ces mêmes
 * groupes. `guessPosition` lirait « Union pour un Mouvement Populaire » au
 * centre. N'écrit qu'à la création du groupe (`creerGroupesAN`).
 */
export const GROUPES_AN_SANS_COULEUR_SOURCE: Readonly<Record<string, { couleur: string; position: string }>> = {
  PO656006: { couleur: '#1C2EFA', position: 'droite' }, // UMP, 2012-2015
  PO707869: { couleur: '#1C2EFA', position: 'droite' }, // LES-REP, 2015-2017
  PO684957: { couleur: '#4565AD', position: 'droite' }, // R-UMP, nov. 2012 - janv. 2013
  PO656002: { couleur: '#D46CA9', position: 'centre_gauche' }, // SRC, 2012-2016
  PO713077: { couleur: '#D46CA9', position: 'centre_gauche' }, // SER, 2016-2017
  PO656014: { couleur: '#77AA79', position: 'centre_gauche' }, // ECOLO, 2012-2016
  PO656022: { couleur: '#F8D434', position: 'centre_gauche' }, // RRDP
  PO656018: { couleur: '#A41914', position: 'gauche' }, // GDR
  PO656010: { couleur: '#94B7E1', position: 'centre' }, // UDI
  PO645633: { couleur: '#8D949A', position: 'centre' }, // NI
};

export class AssembleeNationaleDeputesClient {
  private legislature: number;
  private baseUrl: string;
  private historical: boolean;
  private groupesSansPeriode: boolean;

  /**
   * @param legislature Numéro de législature (15, 16, 17…).
   * @param options.historical Législature close : utilise le dataset AMO30
   *   « tous acteurs/mandats » (l'AMO10 figé d'une législature close ne contient
   *   plus d'acteurs) et accepte les mandats terminés (sinon 0 député parsé).
   * @param options.groupesSansPeriode Rend aussi, inactifs, les groupes de la
   *   législature qui ne sont le groupe d'aucune période : un groupe de quelques
   *   semaines (R-UMP, du 27/11/2012 au 15/01/2013) n'est le dernier groupe
   *   d'aucun mandat, mais la ventilation des scrutins de la 14e le cite. Pour la
   *   passe d'une législature révolue seulement, jamais la nuit.
   */
  constructor(
    legislature: number = LEGISLATURE_AN_COURANTE,
    options: { historical?: boolean; groupesSansPeriode?: boolean } = {},
  ) {
    this.legislature = legislature;
    this.historical = options.historical ?? false;
    this.groupesSansPeriode = options.groupesSansPeriode ?? false;
    this.baseUrl = 'https://data.assemblee-nationale.fr/static/openData/repository';
    logger.info({ legislature, historical: this.historical }, 'AssembleeNationaleDeputesClient initialized');
  }

  // ===========================================================================
  // DOWNLOAD & EXTRACT HELPERS
  // ===========================================================================

  /**
   * Toutes les archives AN viennent du même CDN, qui throttle sévèrement les
   * tirages répétés (mesuré le 2026-07-26 : 45x plus lent au 2e tirage
   * consécutif de la même archive). Un run télécharge plusieurs de ces archives
   * d'affilée, d'où des coupures dont le message « aborted » ne disait rien.
   * `telechargerArchiveAN` ne tire qu'une fois une version donnée, reprend avec
   * backoff et journalise le contexte réel.
   */
  private async downloadFile(url: string, destPath: string): Promise<void> {
    await telechargerArchiveAN(url, destPath, { accept: 'application/zip' });
  }

  private async extractZip(zipPath: string, extractDir: string): Promise<void> {
    logger.debug({ zipPath, extractDir }, 'Extracting zip...');

    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    await fs.promises.mkdir(extractDir, { recursive: true });

    try {
      await execAsync(`unzip -q -o "${zipPath}" -d "${extractDir}"`, {
        maxBuffer: 1024 * 1024 * 100,
      });
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'unzip failed');
      throw new Error(`Zip extraction failed: ${errorMessage(error)}`);
    }
  }

  // ===========================================================================
  // FETCH ORGANES (pour les groupes politiques)
  // ===========================================================================

  /**
   * Download AMO10 once, extract both organes and mandate→organe refs.
   * Avoids the double download that getOrganes() + getMandateOrganeRefs() would cause.
   */
  async getOrganesAndMandateRefs(): Promise<{
    organes: Map<string, ANOrgane>;
    mandateRefs: Map<string, string>;
  }> {
    const zipUrl = `${this.baseUrl}/${this.legislature}/amo/deputes_actifs_mandats_actifs_organes/AMO10_deputes_actifs_mandats_actifs_organes.json.zip`;
    const tempDir = path.join(os.tmpdir(), 'clair-amo10-combined');
    const zipPath = path.join(tempDir, 'amo10.zip');
    const extractDir = path.join(tempDir, 'extracted');

    const COMMISSION_TYPES = ['COMPER', 'CNPE', 'CNPS', 'CMP', 'COMNL', 'COMSENAT', 'COMSPSENAT', 'DELEGSENAT'];

    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
      await fs.promises.mkdir(tempDir, { recursive: true });

      await this.downloadFile(zipUrl, zipPath);
      await this.extractZip(zipPath, extractDir);

      // 1. Parse organes
      const organeDir = path.join(extractDir, 'json', 'organe');
      const organes = new Map<string, ANOrgane>();

      if (await fs.promises.access(organeDir).then(() => true).catch(() => false)) {
        const files = await fs.promises.readdir(organeDir);
        for (const file of files) {
          if (!file.endsWith('.json')) continue;
          try {
            const content = await fs.promises.readFile(path.join(organeDir, file), 'utf-8');
            const data = JSON.parse(content);
            if (data.organe) {
              const organe = data.organe;
              organes.set(organe.uid, {
                uid: organe.uid,
                codeType: organe.codeType,
                libelle: organe.libelle,
                libelleAbrev: organe.libelleAbrev,
                libelleAbrege: organe.libelleAbrege,
                viMoDe: organe.viMoDe,
                couleurAssociee: organe.couleurAssociee,
                positionPolitique: organe.positionPolitique,
              });
            }
          } catch {
            // Skip invalid files
          }
        }
      }
      logger.info({ count: organes.size }, 'Organes loaded');

      // 2. Parse mandate refs (PM→PO mapping)
      const mandateRefs = new Map<string, string>();
      const acteurDir = path.join(extractDir, 'json', 'acteur');

      if (await fs.promises.access(acteurDir).then(() => true).catch(() => false)) {
        const files = await fs.promises.readdir(acteurDir);
        for (const file of files) {
          if (!file.endsWith('.json')) continue;
          try {
            const content = await fs.promises.readFile(path.join(acteurDir, file), 'utf-8');
            const acteur = JSON.parse(content).acteur;
            if (!acteur) continue;

            const mandats = Array.isArray(acteur.mandats?.mandat)
              ? acteur.mandats.mandat
              : acteur.mandats?.mandat ? [acteur.mandats.mandat] : [];

            for (const m of mandats) {
              if (!m?.uid || !m?.typeOrgane) continue;
              if (!COMMISSION_TYPES.includes(m.typeOrgane)) continue;
              if (m.organes?.organeRef) {
                mandateRefs.set(m.uid, m.organes.organeRef);
              }
            }
          } catch {
            // Skip invalid files
          }
        }
      }
      logger.info({ pmToPoSize: mandateRefs.size }, 'Mandate→Organe mapping built');

      return { organes, mandateRefs };
    } finally {
      await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async getOrganes(): Promise<Map<string, ANOrgane>> {
    const { organes } = await this.getOrganesAndMandateRefs();
    return organes;
  }

  // ===========================================================================
  // FETCH DÉPUTÉS
  // ===========================================================================

  async getDeputes(): Promise<{ deputes: TransformedParlementaire[]; groupes: TransformedGroupe[] }> {
    // Législature courante : AMO10 (députés actifs). Législature close : AMO30
    // (tous acteurs/mandats/organes), car l'AMO10 figé ne contient plus d'acteurs.
    const zipUrl = this.historical
      ? urlArchiveAMO30(legislatureArchiveAMO30(this.legislature))
      : `${this.baseUrl}/${this.legislature}/amo/deputes_actifs_mandats_actifs_organes/AMO10_deputes_actifs_mandats_actifs_organes.json.zip`;
    const tempDir = path.join(os.tmpdir(), 'clair-deputes-an');
    const zipPath = path.join(tempDir, 'deputes.zip');
    const extractDir = path.join(tempDir, 'extracted');

    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
      await fs.promises.mkdir(tempDir, { recursive: true });

      logger.info({ url: zipUrl }, 'Downloading députés archive...');
      await this.downloadFile(zipUrl, zipPath);

      const stats = await fs.promises.stat(zipPath);
      logger.info({ sizeMB: (stats.size / 1024 / 1024).toFixed(2) }, 'Archive downloaded');

      logger.info('Extracting archive...');
      await this.extractZip(zipPath, extractDir);

      // Charger les organes pour les groupes
      const organeDir = path.join(extractDir, 'json', 'organe');
      const organeMap = new Map<string, ANOrgane>();

      if (await fs.promises.access(organeDir).then(() => true).catch(() => false)) {
        const organeFiles = await fs.promises.readdir(organeDir);
        for (const file of organeFiles) {
          if (!file.endsWith('.json')) continue;
          try {
            const content = await fs.promises.readFile(path.join(organeDir, file), 'utf-8');
            const data = JSON.parse(content);
            if (data.organe) {
              organeMap.set(data.organe.uid, data.organe);
            }
          } catch {
            // Fichier organe illisible ou JSON invalide → on ignore cet organe
          }
        }
      }

      // Charger les députés
      const acteurDir = path.join(extractDir, 'json', 'acteur');
      const acteurFiles = await fs.promises.readdir(acteurDir);

      logger.info({ count: acteurFiles.length }, 'Parsing acteurs...');

      const deputes: TransformedDepute[] = [];
      const groupesMap = new Map<string, TransformedGroupe>();
      const groupesDesMandats = new Set<string>();

      for (const file of acteurFiles) {
        if (!file.endsWith('.json')) continue;

        try {
          const content = await fs.promises.readFile(path.join(acteurDir, file), 'utf-8');
          const data = JSON.parse(content);

          if (!data.acteur) continue;

          const acteur: ANActeur = data.acteur;
          const transformed = this.transformActeur(acteur, organeMap);

          if (transformed) {
            deputes.push(transformed);

            // Les groupes de toutes les périodes, pas seulement le dernier de la
            // fiche : un groupe dissous en cours de législature (Écologiste de
            // la 14e, dissous en mai 2016) peut être celui d'une période close
            // avant sa dissolution, et n'aurait pas de ligne en base.
            for (const ref of new Set([transformed.groupeRef, ...transformed.periodes.map((p) => p.groupeRef)])) {
              const organe = ref ? organeMap.get(ref) : undefined;
              if (organe && !groupesMap.has(organe.uid)) {
                groupesMap.set(organe.uid, this.transformOrganeToGroupe(organe));
              }
            }
            if (this.groupesSansPeriode) {
              for (const ref of groupesDesMandatsGP(acteur, this.legislature)) groupesDesMandats.add(ref);
            }
          }
        } catch (e) {
          logger.warn({ file, error: errorMessage(e) }, 'Error parsing acteur');
        }
      }

      for (const ref of groupesDesMandats) {
        const organe = organeMap.get(ref);
        if (organe && !groupesMap.has(ref)) {
          groupesMap.set(ref, { ...this.transformOrganeToGroupe(organe), actif: false });
        }
      }

      logger.info({ deputes: deputes.length, groupes: groupesMap.size }, 'Parsing completed');

      return {
        deputes,
        groupes: Array.from(groupesMap.values()),
      };

    } finally {
      await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  // ===========================================================================
  // TRANSFORMERS
  // ===========================================================================

  private transformActeur(acteur: ANActeur, organeMap: Map<string, ANOrgane>): TransformedParlementaire | null {
    const ident = acteur.etatCivil?.ident;
    if (!ident) return null;

    // Extraire l'UID (peut être string ou objet avec #text)
    const uid = typeof acteur.uid === 'string' ? acteur.uid : acteur.uid['#text'];

    // Trouver le mandat de député actif
    const mandats = Array.isArray(acteur.mandats?.mandat)
      ? acteur.mandats.mandat
      : acteur.mandats?.mandat ? [acteur.mandats.mandat] : [];

    // En courant : on exige un mandat ACTIF (sans dateFin). En historique (législature
    // close), tous les mandats sont terminés → on accepte un mandat terminé de cette
    // législature, sinon aucun député ne serait parsé.
    const legStr = String(this.legislature);
    const isAssembleeLeg = (m: ANMandat) => m.typeOrgane === 'ASSEMBLEE' && m.legislature === legStr;
    const isGpLeg = (m: ANMandat) => m.typeOrgane === 'GP' && m.legislature === legStr;

    // En historique, la DERNIÈRE période de la législature donne la fiche
    // (circonscription, groupe affiché) ; toutes sont rendues dans `periodes`.
    const periodesLeg = mandats.filter(isAssembleeLeg).sort((a, b) => String(a.dateDebut || '').localeCompare(String(b.dateDebut || '')));
    const mandatDepute = this.historical
      ? periodesLeg.at(-1)
      : mandats.find((m) => isAssembleeLeg(m) && !m.dateFin);

    if (!mandatDepute) return null; // Pas de mandat (actif en courant / dans la législature en historique)

    // Groupe politique : actif en courant ; en historique, le dernier groupe de la
    // législature (mandat GP au dateDebut le plus récent).
    const mandatGroupe = this.historical
      ? mandats
          .filter(isGpLeg)
          .sort((a, b) => String(b.dateDebut || '').localeCompare(String(a.dateDebut || '')))[0]
      : mandats.find((m) => isGpLeg(m) && !m.dateFin);

    let groupeSigle: string | null = null;
    let groupeRef: string | null = null;

    if (mandatGroupe?.organes?.organeRef) {
      groupeRef = mandatGroupe.organes.organeRef;
      const organe = organeMap.get(groupeRef);
      if (organe) {
        groupeSigle = organe.libelleAbrev || organe.libelleAbrege || null;
      }
    }

    // Extraire les adresses
    const adresses = Array.isArray(acteur.adresses?.adresse)
      ? acteur.adresses.adresse
      : acteur.adresses?.adresse ? [acteur.adresses.adresse] : [];

    const emailAddr = adresses.find((a) => a.typeLibelle === 'Mèl' || a.type === '15');
    const twitterAddr = adresses.find((a) => a.typeLibelle === 'Twitter' || a.type === '24');

    // Construire le slug
    const slug = this.buildSlug(ident.prenom, ident.nom);

    // Dates réelles du mandat (le nil XML arrive en objet, d'où `xmlStringOrNull`).
    const parseMandatDate = dateSource;
    const mandatDateDebut = debutReelMandat(
      parseMandatDate(mandatDepute.dateDebut),
      parseMandatDate(mandatDepute.mandature?.datePriseFonction),
    );
    const mandatDateFin = parseMandatDate(mandatDepute.dateFin);

    // Extraire la circonscription depuis le mandat
    const election = mandatDepute.election;
    const departement = xmlStringOrNull(election?.lieu?.numDepartement);
    const numCirco = election?.lieu?.numCirco ? parseInt(election.lieu.numCirco, 10) : null;

    // Date de naissance
    let dateNaissance: Date | null = null;
    if (acteur.etatCivil?.infoNaissance?.dateNais) {
      const parsed = new Date(acteur.etatCivil.infoNaissance.dateNais);
      if (!isNaN(parsed.getTime())) {
        dateNaissance = parsed;
      }
    }

    return {
      uid,
      slug,
      chambre: 'assemblee' as const,
      nom: ident.nom,
      prenom: ident.prenom,
      sexe: ident.civ === 'Mme' ? 'F' : 'M',
      dateNaissance,
      lieuNaissance: xmlStringOrNull(acteur.etatCivil?.infoNaissance?.villeNais),
      profession:
        typeof acteur.profession?.libelleCourant === 'string'
          ? acteur.profession.libelleCourant
          : null,
      email: xmlStringOrNull(emailAddr?.valElec),
      twitter: xmlStringOrNull(twitterAddr?.valElec)?.replace('@', '') || null,
      facebook: null, // Non disponible pour AN
      // Format: https://www2.assemblee-nationale.fr/static/tribun/17/photos/793872.jpg
      // L'UID est au format "PA793872", on extrait le numéro
      photoUrl: `https://www2.assemblee-nationale.fr/static/tribun/${this.legislature}/photos/${uid.replace('PA', '')}.jpg`,
      groupeSigle,
      groupeRef,
      departement,
      numCirco,
      serie: null, // Sénateurs uniquement
      commissionPermanente: null, // Sénateurs uniquement
      mandatDateDebut,
      mandatDateFin,
      // En courant (AMO10), la source ne liste que le mandat actif : une seule
      // période. En historique (AMO30), toutes celles de la législature.
      periodes: this.historical
        ? periodesDepute(mandats, this.legislature)
        : periodesDepute([mandatDepute, ...mandats.filter(isGpLeg)], this.legislature),
      sourceData: acteur,
    };
  }

  private transformOrganeToGroupe(organe: ANOrgane): TransformedGroupe {
    const slug = this.buildSlug(organe.libelleAbrev || organe.libelle);

    return {
      uid: organe.uid,
      slug,
      chambre: 'assemblee' as const,
      nom: organe.libelleAbrev || organe.libelleAbrege || organe.libelle,
      nomComplet: organe.libelle,
      couleur: organe.couleurAssociee || GROUPES_AN_SANS_COULEUR_SOURCE[organe.uid]?.couleur || null,
      position: GROUPES_AN_SANS_COULEUR_SOURCE[organe.uid]?.position ?? this.guessPosition(organe.libelle),
    };
  }

  private buildSlug(...parts: (string | null | undefined)[]): string {
    return parts
      .filter(Boolean)
      .join('-')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Enlever les accents
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private guessPosition(nom: string): string {
    const nomLower = nom.toLowerCase();

    if (nomLower.includes('insoumis') || nomLower.includes('gauche démocrate') || nomLower.includes('communiste')) {
      return 'gauche';
    }
    if (nomLower.includes('socialiste') || nomLower.includes('écolog')) {
      return 'centre_gauche';
    }
    if (nomLower.includes('renaissance') || nomLower.includes('modem') || nomLower.includes('horizons') || nomLower.includes('ensemble')) {
      return 'centre';
    }
    if (nomLower.includes('républicains') || nomLower.includes('droite républicaine')) {
      return 'droite';
    }
    if (nomLower.includes('rassemblement national') || nomLower.includes('national')) {
      return 'extreme_droite';
    }

    return 'centre';
  }
}

export default AssembleeNationaleDeputesClient;
