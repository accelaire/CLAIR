// =============================================================================
// À la une : la collecte des signaux d'un passage
// =============================================================================
//
// Deux sortes de signaux :
// - rattachés par IDENTIFIANT : un vote a son dossier, un 49.3 son texte, une
//   étape de pétition son dossier. Le signal porte directement son ancre ;
// - en TEXTE LIBRE : un point de l'ordre du jour, une question au
//   Gouvernement, un titre de presse. Ils seront rapprochés des textes par
//   embedding (plus proche voisin net, cf. `regles.ts`), jamais par un mot
//   cherché dans le libellé.
// =============================================================================

import { createHash } from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { chercherArticles } from '../../sources/google-actualites/client';
import { logger } from '../../utils/logger';
import { categorieEcartee, ecritureLatine, type CategorieEcartee } from './sources';
import { POIDS, SEUILS, normaliser, pointGenerique, pointsDeLOrdreDuJour, type Famille } from './regles';

export interface SignalBrut {
  famille: Famille;
  cle: string;
  date: Date;
  libelle: string;
  media?: string | null;
  url?: string | null;
  poids: number;
  /** Rattachement par identifiant : la clé d'ancre (texte ou scrutin) */
  ancre?: string;
  /** À rapprocher par embedding (texte embarqué) */
  texteLibre?: string;
}

/** Une ancre de scrutin (motion de censure spontanée), absente des textes. */
export interface AncreScrutin {
  cle: string;
  intitule: string;
  scrutinId: string;
}

const H = 3_600_000;
const JOUR = 24 * H;
/** Un vote ou une question n'est daté qu'au jour : on le place à midi. */
const MIDI = 12 * H;

const court = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 16);

/**
 * Les requêtes de presse, sur les deux derniers jours (opérateur `when:` de
 * Google Actualités). Pas de « Parlement », « Sénat » ni « sénateur » seuls :
 * au premier passage, ils ramenaient surtout les parlements étrangers (Sénat
 * américain, Knesset, parlement indonésien).
 */
export const REQUETES_PRESSE = [
  '"Assemblée nationale"',
  '"au Sénat"',
  '"projet de loi"',
  '"proposition de loi"',
  'député',
  '"49.3"',
  '"motion de censure"',
  '"commission mixte paritaire"',
].map((q) => `${q} when:2d`);

/**
 * Signaux du Parlement autour de `maintenant`. `texteDe` donne la clé d'ancre
 * du texte d'un dossier (uid), ou rien s'il n'est dans aucun texte connu.
 */
export async function signauxDuParlement(
  prisma: PrismaClient,
  maintenant: Date,
  texteDe: (dossierUid: string) => string | undefined,
): Promise<{ signaux: SignalBrut[]; ancresScrutin: AncreScrutin[] }> {
  const t = maintenant.getTime();
  const depuis = (jours: number) => new Date(t - jours * JOUR);
  const signaux: SignalBrut[] = [];
  const ancresScrutin: AncreScrutin[] = [];

  // Séance publique : les points de l'ordre du jour d'hier à demain soir.
  const seances = await prisma.reunion.findMany({
    where: {
      type: 'seance',
      etat: { notIn: ['annule', 'supprime'] },
      dateDebut: { gte: new Date(t - JOUR), lte: new Date(t + SEUILS.seanceAVenirMs) },
    },
    select: { uid: true, dateDebut: true, odjResume: true, odjComplet: true },
    orderBy: [{ dateDebut: 'asc' }, { uid: 'asc' }],
  });
  for (const s of seances) {
    for (const point of pointsDeLOrdreDuJour(s.odjResume ?? s.odjComplet)) {
      if (pointGenerique(point)) continue;
      signaux.push({
        famille: 'seance',
        cle: `${s.uid}:${court(normaliser(point))}`,
        date: s.dateDebut,
        libelle: point,
        poids: POIDS.pointDeSeance,
        texteLibre: point,
      });
    }
  }

  // Votes des quatre derniers jours rattachés à un dossier.
  const votes = await prisma.scrutin.findMany({
    where: { date: { gte: depuis(4), lte: maintenant }, dossierId: { not: null } },
    select: { id: true, titre: true, date: true, importance: true, typeVote: true, dossier: { select: { uid: true } } },
  });
  for (const v of votes) {
    const ancre = v.dossier ? texteDe(v.dossier.uid) : undefined;
    if (!ancre) continue;
    signaux.push({
      famille: 'vote',
      cle: v.id,
      date: new Date(v.date.getTime() + MIDI),
      libelle: v.titre,
      poids: v.importance + (v.typeVote === 'solennel' ? POIDS.bonusSolennel : 0),
      ancre,
    });
  }

  // 49.3 : le texte sur lequel la responsabilité est engagée.
  const engagements = await prisma.engagementResponsabilite.findMany({
    where: { date: { gte: depuis(4), lte: maintenant }, dossierTexteId: { not: null } },
    select: { id: true, date: true, dossierTexte: { select: { uid: true, titre: true } } },
  });
  for (const e of engagements) {
    const ancre = e.dossierTexte ? texteDe(e.dossierTexte.uid) : undefined;
    if (!ancre || !e.dossierTexte) continue;
    signaux.push({
      famille: 'evenement',
      cle: `49.3:${e.id}`,
      date: new Date(e.date.getTime() + MIDI),
      libelle: `Engagement de la responsabilité du Gouvernement (article 49, alinéa 3) : ${e.dossierTexte.titre}`,
      poids: POIDS.engagement49_3,
      ancre,
    });
  }

  // Motions de censure : en réponse à un 49.3, le texte ; spontanée, le scrutin.
  const motions = await prisma.motionCensure.findMany({
    where: { scrutin: { date: { gte: depuis(4), lte: maintenant } } },
    select: {
      id: true,
      alinea: true,
      scrutin: { select: { id: true, titre: true, date: true } },
      engagement: { select: { dossierTexte: { select: { uid: true } } } },
    },
  });
  for (const { scrutin, ...m } of motions) {
    // Le filtre sur la date du scrutin écarte les motions d'avant 2017, qui n'en ont pas.
    if (!scrutin) continue;
    let ancre = m.engagement?.dossierTexte ? texteDe(m.engagement.dossierTexte.uid) : undefined;
    if (!ancre && m.alinea === 2) {
      ancre = `scrutin:${scrutin.id}`;
      ancresScrutin.push({ cle: ancre, intitule: scrutin.titre, scrutinId: scrutin.id });
    }
    if (!ancre) continue;
    signaux.push({
      famille: 'evenement',
      cle: `censure:${m.id}`,
      date: new Date(scrutin.date.getTime() + MIDI),
      libelle: scrutin.titre,
      poids: POIDS.motionCensure,
      ancre,
    });
  }

  // Promulgations parues au Journal officiel.
  const promulgues = await prisma.dossierLegislatif.findMany({
    where: { loiDateJO: { gte: depuis(4), lte: maintenant } },
    select: { uid: true, loiDateJO: true, loiTitre: true, titre: true },
  });
  for (const d of promulgues) {
    const ancre = texteDe(d.uid);
    if (!ancre || !d.loiDateJO) continue;
    signaux.push({
      famille: 'evenement',
      cle: `promulgation:${d.uid}`,
      date: d.loiDateJO,
      libelle: `Promulgation : ${d.loiTitre ?? d.titre}`,
      poids: POIDS.promulgation,
      ancre,
    });
  }

  // Questions au Gouvernement des trois derniers jours (titre et rubrique).
  const questions = await prisma.question.findMany({
    where: { nature: 'gouvernement', dateDepot: { gte: depuis(3), lte: maintenant }, titre: { not: null } },
    select: { uid: true, titre: true, rubrique: true, dateDepot: true },
  });
  for (const q of questions) {
    signaux.push({
      famille: 'qag',
      cle: q.uid,
      date: new Date(q.dateDepot.getTime() + MIDI),
      libelle: q.titre!,
      poids: POIDS.qag,
      texteLibre: [q.titre, q.rubrique].filter(Boolean).join(' — '),
    });
  }

  // Étapes de pétitions rattachées à un dossier.
  const etapes = await prisma.petitionEtape.findMany({
    where: { date: { gte: depuis(4), lte: maintenant }, dossierId: { not: null } },
    select: { id: true, date: true, libelle: true, dossier: { select: { uid: true } } },
  });
  for (const e of etapes) {
    const ancre = e.dossier ? texteDe(e.dossier.uid) : undefined;
    if (!ancre || !e.date) continue;
    signaux.push({
      famille: 'petition',
      cle: e.id,
      date: new Date(e.date.getTime() + MIDI),
      libelle: e.libelle,
      poids: POIDS.etapePetition,
      ancre,
    });
  }

  return { signaux, ancresScrutin };
}

export interface PresseDuPassage {
  articles: SignalBrut[];
  /** Articles écartés : sources qui ne sont pas de la presse, titres hors écriture latine */
  ecartes: Partial<Record<CategorieEcartee | 'ecriture', number>>;
}

/**
 * Les articles des deux derniers jours, dédoublonnés (même URL, ou même titre
 * chez le même média), sans les sources écartées (`sources.ts`). `null` si
 * aucune requête n'a répondu.
 */
export async function signauxDePresse(maintenant: Date): Promise<PresseDuPassage | null> {
  const t = maintenant.getTime();
  const parUrl = new Map<string, SignalBrut>();
  const titresVus = new Set<string>();
  const ecartes: PresseDuPassage['ecartes'] = {};
  const ecarter = (motif: CategorieEcartee | 'ecriture') => (ecartes[motif] = (ecartes[motif] ?? 0) + 1);
  let reponses = 0;
  for (const requete of REQUETES_PRESSE) {
    const articles = await chercherArticles(requete);
    if (articles === null) {
      logger.warn({ requete }, 'À la une : Google Actualités ne répond pas');
      continue;
    }
    reponses++;
    for (const a of articles) {
      if (!a.date) continue;
      const date = new Date(a.date);
      if (date.getTime() < t - 2 * JOUR || date.getTime() > t + H) continue;
      const cleTitre = `${normaliser(a.media ?? '')}|${normaliser(a.titre)}`;
      if (parUrl.has(a.url) || titresVus.has(cleTitre)) continue;
      titresVus.add(cleTitre);
      const categorie = categorieEcartee(a.domaine);
      if (categorie) {
        ecarter(categorie);
        continue;
      }
      if (!ecritureLatine(a.titre)) {
        ecarter('ecriture');
        continue;
      }
      parUrl.set(a.url, {
        famille: 'presse',
        cle: a.url,
        date,
        libelle: a.titre,
        media: a.media,
        url: a.url,
        poids: POIDS.presseParMedia,
        texteLibre: a.titre,
      });
    }
  }
  return reponses === 0 ? null : { articles: [...parUrl.values()], ecartes };
}

/** Identifiant court d'un signal en texte libre, pour la table `embeddings`. */
export const idEmbedding = (s: SignalBrut) => (s.famille === 'presse' ? court(s.cle) : s.cle);
