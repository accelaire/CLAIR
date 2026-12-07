// =============================================================================
// Déclarations HATVP (G4, #127) : ingestion de la liste et du contenu
// =============================================================================
//
// Miroir de ce que la HATVP publie aujourd'hui (SPEC-DECLARATIONS-HATVP, D1) :
// les personnes et les déclarations absentes de la liste du jour sont
// supprimées. La HATVP retire les déclarations à la fin des fonctions.
//
// Rien n'est écrit si la liste change de forme, si trop de lignes sont
// illisibles, ou si trop de déclarations disparaissent d'un coup (fichier
// tronqué) : la base garde alors l'état de la veille.
//
// Le rattachement aux fiches est recalculé à chaque passage (une fiche créée
// la veille, un ministre nommé) : réécrit, jamais seulement comblé.
// =============================================================================

import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { Prisma, PrismaClient } from '@prisma/client';

import { logger } from '../utils/logger';
import { downloadWithRetry } from '../utils/download';
import { differencier, tranches } from '../utils/synchro-differentielle';
import { lireDeclarationsXml, lireListe, URL_DECLARATIONS, URL_LISTE } from '../sources/hatvp/declarations-client';
import {
  clesSource,
  estInterets,
  joindreContenus,
  LigneInvalide,
  normaliserLigneListe,
  type ContenuInterets,
  type DeclarationListee,
} from '../sources/hatvp/declarations-normalisation';
import { indexRattachement, rattacher, type MembreConnu, type ParlementaireConnu } from '../sources/hatvp/declarations-rattachement';

// Créé au premier usage : `sync.ts` importe ce module, et les tests qui
// importent `sync.ts` n'ont pas à démarrer un moteur Prisma de plus.
let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

export const FICHIER_LISTE = 'liste.csv';
export const FICHIER_DECLARATIONS = 'declarations.xml';

/** Part des lignes illisibles tolérée avant d'arrêter (une source qui change de forme). */
const INVALIDES_MAX = 0.01;

/**
 * Part des déclarations qui peuvent disparaître d'un passage à l'autre. La
 * HATVP en retire à chaque fin de fonctions, par vagues (un remaniement, un
 * renouvellement du Sénat) ; au-delà, le fichier est tronqué.
 */
const DISPARITIONS_MAX = 0.25;

const TAILLE_LOT = 500;
const USER_AGENT = 'CLAIR-Bot/1.0 (transparence parlementaire)';

interface CompteEcriture {
  crees: number;
  modifiees: number;
  inchangees: number;
  supprimees: number;
}

export interface RapportDeclarationsHatvp {
  liste: { lignes: number; dansLePerimetre: number; nbInvalides: number; invalides: string[] };
  xml: { total: number; dansLePerimetre: number; nbInvalides: number; invalides: string[] };
  personnes: {
    total: number;
    parIdentifiant: number;
    parNom: number;
    nonRattachees: number;
    /** Personnes non rattachées ou en partie seulement, et pourquoi (20 premières) */
    conflits: string[];
  };
  declarations: {
    total: number;
    /** Déclarations d'intérêts publiées (document public) */
    interetsPubliees: number;
    /** Dont le contenu a été trouvé dans le XML */
    avecContenu: number;
    /** Déclarations d'intérêts publiées sans contenu (20 premières) */
    sansContenu: string[];
  };
  declarants: CompteEcriture;
  ecritures: CompteEcriture;
  simulation: boolean;
}

/** Le jour à Paris, AAAA-MM-JJ : décide des mandats et postes « récents ». */
const jourAParis = (d: Date): string => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(d);
const jour = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const enDate = (j: string | null): Date | null => (j ? new Date(`${j}T00:00:00Z`) : null);

const CHAMPS_DECLARANT = ['civilite', 'prenom', 'nom', 'parlementaireId', 'membreGouvernementId', 'liaison'] as const;
const CHAMPS_DECLARATION = [
  'typeMandat', 'typeDocument', 'qualite', 'departement', 'dateDepot', 'datePublication', 'statut', 'document', 'contenu', 'uuidXml',
] as const;

interface DeclarantVoulu {
  urlDossier: string;
  civilite: string | null;
  prenom: string;
  nom: string;
  parlementaireId: string | null;
  membreGouvernementId: string | null;
  liaison: string | null;
}

interface DeclarationVoulue {
  urlDossier: string;
  cleSource: string;
  typeMandat: string;
  typeDocument: string;
  qualite: string | null;
  departement: string | null;
  dateDepot: Date | null;
  datePublication: Date | null;
  statut: string;
  document: string | null;
  contenu: ContenuInterets | null;
  uuidXml: string | null;
}

/** Les deux fichiers du jour, téléchargés dans un dossier temporaire (à supprimer par l'appelant). */
async function telecharger(): Promise<string> {
  const dossier = await fs.promises.mkdtemp(path.join(os.tmpdir(), `hatvp-declarations-${randomUUID()}-`));
  for (const [url, nom] of [[URL_LISTE, FICHIER_LISTE], [URL_DECLARATIONS, FICHIER_DECLARATIONS]] as const) {
    await downloadWithRetry(url, path.join(dossier, nom), { timeoutMs: 10 * 60_000, userAgent: USER_AGENT });
  }
  return dossier;
}

function noterInvalide(r: { nbInvalides: number; invalides: string[] }, message: string): void {
  r.nbInvalides++;
  if (r.invalides.length < 20) r.invalides.push(message);
}

/** Ce que l'on sait des fiches et des membres du Gouvernement, pour le rattachement. */
async function chargerIndex(aujourdhui: string) {
  const [parlementaires, identifiants, membres] = await Promise.all([
    db().parlementaire.findMany({
      select: {
        id: true, prenom: true, nom: true, sourceId: true,
        mandatsParlementaires: { select: { chambre: true, dateFin: true, circonscription: { select: { departement: true } } } },
      },
    }),
    db().parlementaireIdentifiant.findMany({ select: { sourceId: true, personneId: true } }),
    db().membreGouvernement.findMany({
      select: { id: true, prenom: true, nom: true, parlementaireId: true, postes: { select: { dateFin: true } } },
    }),
  ]);
  return indexRattachement({
    parlementaires: parlementaires.map((p): ParlementaireConnu & { sourceId: string | null } => ({
      id: p.id, prenom: p.prenom, nom: p.nom, sourceId: p.sourceId,
      mandats: p.mandatsParlementaires.map((m) => ({
        chambre: m.chambre, dateFin: jour(m.dateFin), departement: m.circonscription?.departement ?? null,
      })),
    })),
    identifiants: identifiants.map((i) => ({ sourceId: i.sourceId, parlementaireId: i.personneId })),
    membres: membres.map((m): MembreConnu => ({
      id: m.id, prenom: m.prenom, nom: m.nom, parlementaireId: m.parlementaireId, finsPostes: m.postes.map((p) => jour(p.dateFin)),
    })),
    aujourdhui,
  });
}

/**
 * Synchronise les déclarations depuis les fichiers du jour, ou depuis
 * `options.dossier` (un dossier qui contient `liste.csv` et `declarations.xml`).
 * `simulation` : tout est calculé et compté, rien n'est écrit.
 */
export async function syncDeclarationsHatvp(
  options: { dossier?: string; simulation?: boolean; aujourdhui?: string } = {},
): Promise<RapportDeclarationsHatvp> {
  const temporaire = options.dossier ? null : await telecharger();
  const dossier = options.dossier ?? temporaire!;
  const aujourdhui = options.aujourdhui ?? jourAParis(new Date());
  const zero = (): CompteEcriture => ({ crees: 0, modifiees: 0, inchangees: 0, supprimees: 0 });

  try {
    const rapport: RapportDeclarationsHatvp = {
      liste: { lignes: 0, dansLePerimetre: 0, nbInvalides: 0, invalides: [] },
      xml: { total: 0, dansLePerimetre: 0, nbInvalides: 0, invalides: [] },
      personnes: { total: 0, parIdentifiant: 0, parNom: 0, nonRattachees: 0, conflits: [] },
      declarations: { total: 0, interetsPubliees: 0, avecContenu: 0, sansContenu: [] },
      declarants: zero(),
      ecritures: zero(),
      simulation: !!options.simulation,
    };

    // --- Lecture ---------------------------------------------------------------
    const lignesBrutes = lireListe(path.join(dossier, FICHIER_LISTE));
    rapport.liste.lignes = lignesBrutes.length;
    const lignes: DeclarationListee[] = [];
    // Personnes dont une ligne est illisible : laissées telles quelles en base
    // (ni réécrites, ni supprimées), comme une loi illisible en G3.
    const protegees = new Set<string>();
    for (const brute of lignesBrutes) {
      try {
        const l = normaliserLigneListe(brute);
        if (l) lignes.push(l);
      } catch (e) {
        if (!(e instanceof LigneInvalide)) throw e;
        noterInvalide(rapport.liste, e.message);
        if (brute.url_dossier?.trim()) protegees.add(brute.url_dossier.trim());
      }
    }
    const retenues = lignes.filter((l) => !protegees.has(l.urlDossier));
    rapport.liste.dansLePerimetre = lignes.length;

    const xml = await lireDeclarationsXml(path.join(dossier, FICHIER_DECLARATIONS));
    Object.assign(rapport.xml, {
      total: xml.total, dansLePerimetre: xml.declarations.length, nbInvalides: xml.nbInvalides, invalides: xml.invalides,
    });

    // --- Garde-fous, AVANT toute écriture -------------------------------------------
    if (rapport.liste.nbInvalides > Math.max(1, lignes.length * INVALIDES_MAX)) {
      throw new Error(`Déclarations HATVP : ${rapport.liste.nbInvalides} lignes illisibles, rien n'est écrit (${rapport.liste.invalides.slice(0, 3).join(' ; ')})`);
    }
    if (xml.nbInvalides > Math.max(1, xml.declarations.length * INVALIDES_MAX)) {
      throw new Error(`Déclarations HATVP : ${xml.nbInvalides} déclarations du XML illisibles, rien n'est écrit (${xml.invalides.slice(0, 3).join(' ; ')})`);
    }

    // --- Ce que la base doit contenir ---------------------------------------------
    const cles = clesSource(retenues);
    const contenus = joindreContenus(retenues, xml.declarations);
    const parPersonne = new Map<string, DeclarationListee[]>();
    for (const l of retenues) parPersonne.set(l.urlDossier, [...(parPersonne.get(l.urlDossier) ?? []), l]);

    const index = await chargerIndex(aujourdhui);
    const declarantsVoulus: DeclarantVoulu[] = [];
    for (const [urlDossier, siennes] of parPersonne) {
      const r = rattacher(siennes, index);
      // L'état civil de la ligne la plus récente
      const recente = [...siennes].sort((a, b) => ((a.dateDepot ?? '') < (b.dateDepot ?? '') ? 1 : (a.dateDepot ?? '') > (b.dateDepot ?? '') ? -1 : 0))[0]!;
      declarantsVoulus.push({
        urlDossier, civilite: recente.civilite, prenom: recente.prenom, nom: recente.nom,
        parlementaireId: r.parlementaireId, membreGouvernementId: r.membreGouvernementId, liaison: r.liaison,
      });
      if (r.liaison === 'identifiant') rapport.personnes.parIdentifiant++;
      else if (r.liaison === 'nom_unique') rapport.personnes.parNom++;
      else rapport.personnes.nonRattachees++;
      if (r.conflit && rapport.personnes.conflits.length < 20) rapport.personnes.conflits.push(`${urlDossier} : ${r.conflit}`);
    }
    rapport.personnes.total = declarantsVoulus.length;

    const declarationsVoulues: DeclarationVoulue[] = retenues.map((l, i) => {
      const x = contenus.get(i);
      return {
        urlDossier: l.urlDossier, cleSource: cles[i]!, typeMandat: l.typeMandat, typeDocument: l.typeDocument,
        qualite: l.qualite, departement: l.departement, dateDepot: enDate(l.dateDepot), datePublication: enDate(l.datePublication),
        statut: l.statut, document: l.document, contenu: x?.contenu ?? null, uuidXml: x?.uuid ?? null,
      };
    });
    rapport.declarations.total = declarationsVoulues.length;
    retenues.forEach((l, i) => {
      if (!l.document || !estInterets(l.typeDocument)) return;
      rapport.declarations.interetsPubliees++;
      if (contenus.has(i)) rapport.declarations.avecContenu++;
      else if (rapport.declarations.sansContenu.length < 20) rapport.declarations.sansContenu.push(`${l.urlDossier} ${l.nomFichier}`);
    });

    // --- Écriture, en une transaction : un lecteur ne voit jamais une personne sans ses déclarations
    await db().$transaction(async (tx) => {
      const existants = (await tx.hatvpDeclarant.findMany({
        select: { id: true, urlDossier: true, civilite: true, prenom: true, nom: true, parlementaireId: true, membreGouvernementId: true, liaison: true },
      })).filter((e) => !protegees.has(e.urlDossier));
      const nbExistantes = await tx.hatvpDeclaration.count();
      const diffDeclarants = differencier(existants, declarantsVoulus, { existant: (e) => e.urlDossier, voulu: (v) => v.urlDossier }, CHAMPS_DECLARANT);

      const existantes = (await tx.hatvpDeclaration.findMany({
        select: {
          id: true, cleSource: true, typeMandat: true, typeDocument: true, qualite: true, departement: true, dateDepot: true,
          datePublication: true, statut: true, document: true, contenu: true, uuidXml: true, declarant: { select: { urlDossier: true } },
        },
      })).filter((e) => !protegees.has(e.declarant.urlDossier));
      const cleDecl = (url: string, cle: string) => `${url}|${cle}`;
      const diffDeclarations = differencier(
        existantes.map((e) => ({ ...e, urlDossier: e.declarant.urlDossier })),
        declarationsVoulues,
        { existant: (e) => cleDecl(e.urlDossier, e.cleSource), voulu: (v) => cleDecl(v.urlDossier, v.cleSource) },
        CHAMPS_DECLARATION,
      );
      if (diffDeclarations.aSupprimer.length > Math.max(50, nbExistantes * DISPARITIONS_MAX)) {
        throw new Error(
          `Déclarations HATVP : ${diffDeclarations.aSupprimer.length} déclarations absentes de la liste sur ${nbExistantes}, ` +
          "rien n'est écrit (fichier tronqué ?)",
        );
      }

      Object.assign(rapport.declarants, {
        crees: diffDeclarants.aCreer.length, modifiees: diffDeclarants.aModifier.length,
        inchangees: diffDeclarants.inchanges, supprimees: diffDeclarants.aSupprimer.length,
      });
      Object.assign(rapport.ecritures, {
        crees: diffDeclarations.aCreer.length, modifiees: diffDeclarations.aModifier.length,
        inchangees: diffDeclarations.inchanges, supprimees: diffDeclarations.aSupprimer.length,
      });
      if (options.simulation) return;

      // Personnes : suppression d'abord (cascade sur leurs déclarations)
      for (const lot of tranches(diffDeclarants.aSupprimer, TAILLE_LOT)) {
        await tx.hatvpDeclarant.deleteMany({ where: { id: { in: lot.map((e) => e.id) } } });
      }
      const donneesDeclarant = (v: DeclarantVoulu) => ({
        civilite: v.civilite, prenom: v.prenom, nom: v.nom,
        parlementaireId: v.parlementaireId, membreGouvernementId: v.membreGouvernementId, liaison: v.liaison,
      });
      for (const lot of tranches(diffDeclarants.aCreer, TAILLE_LOT)) {
        await tx.hatvpDeclarant.createMany({ data: lot.map((v) => ({ urlDossier: v.urlDossier, ...donneesDeclarant(v) })) });
      }
      for (const { existant, voulu } of diffDeclarants.aModifier) {
        await tx.hatvpDeclarant.update({ where: { id: existant.id }, data: donneesDeclarant(voulu) });
      }

      const idParUrl = new Map((await tx.hatvpDeclarant.findMany({ select: { id: true, urlDossier: true } })).map((d) => [d.urlDossier, d.id]));
      const declarantsSupprimes = new Set(diffDeclarants.aSupprimer.map((e) => e.urlDossier));
      const donneesDeclaration = (v: DeclarationVoulue) => ({
        typeMandat: v.typeMandat, typeDocument: v.typeDocument, qualite: v.qualite, departement: v.departement,
        dateDepot: v.dateDepot, datePublication: v.datePublication, statut: v.statut, document: v.document,
        contenu: v.contenu === null ? Prisma.DbNull : (v.contenu as unknown as Prisma.InputJsonValue), uuidXml: v.uuidXml,
      });
      // Déjà parties avec leur personne : ne pas les supprimer deux fois
      const aSupprimer = diffDeclarations.aSupprimer.filter((e) => !declarantsSupprimes.has(e.urlDossier));
      for (const lot of tranches(aSupprimer, TAILLE_LOT)) {
        await tx.hatvpDeclaration.deleteMany({ where: { id: { in: lot.map((e) => e.id) } } });
      }
      for (const lot of tranches(diffDeclarations.aCreer, TAILLE_LOT)) {
        await tx.hatvpDeclaration.createMany({
          data: lot.map((v) => ({ declarantId: idParUrl.get(v.urlDossier)!, cleSource: v.cleSource, ...donneesDeclaration(v) })),
        });
      }
      for (const { existant, voulu } of diffDeclarations.aModifier) {
        await tx.hatvpDeclaration.update({ where: { id: existant.id }, data: donneesDeclaration(voulu) });
      }
    }, { maxWait: 30_000, timeout: 10 * 60_000 });

    const alerte = rapport.liste.nbInvalides + rapport.xml.nbInvalides + rapport.personnes.nonRattachees > 0;
    logger[alerte ? 'warn' : 'info'](
      { ...rapport, personnes: { ...rapport.personnes, conflits: rapport.personnes.conflits.slice(0, 5) }, declarations: { ...rapport.declarations, sansContenu: rapport.declarations.sansContenu.slice(0, 5) } },
      rapport.simulation ? 'Déclarations HATVP : simulation' : 'Déclarations HATVP à jour',
    );
    return rapport;
  } finally {
    if (temporaire) await fs.promises.rm(temporaire, { recursive: true, force: true });
  }
}
