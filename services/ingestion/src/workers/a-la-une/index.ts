// =============================================================================
// À la une au Parlement (U2, #172) : un passage du calcul
// =============================================================================
//
// Les sujets à la une sont servis par `GET /a-la-une` (apps/api, module
// a-la-une) et affichés sur l'accueil. Chaque passage
// (`sync-intraday`, fin du batch de nuit, ou la commande `a-la-une`) :
//
// 1. lit les textes de CLAIR (dossiers regroupés par sujet ou signet Sénat,
//    comme le rapprochement des pétitions) : ce sont les ancres possibles ;
// 2. collecte les signaux du Parlement et de la presse (`signaux.ts`) ;
// 3. rattache les signaux en texte libre à un texte : un modèle juge parmi des
//    candidats proposés par embedding et parmi les textes dont le Parlement
//    s'occupe en ce moment (`juge.ts`), un titre une seule fois ; à défaut,
//    le plus proche voisin net, comme au lot 0 ;
// 4. calcule la chaleur de chaque sujet sur les signaux de la fenêtre, et
//    décide de son état (`regles.ts`) ;
// 5. écrit les sujets, leurs entités, les signaux et l'instantané du passage
//    (`une_passages.classement`), de quoi suivre le classement ;
// 6. fait écrire un titre et un chapô aux sujets à la une, sur les seuls faits
//    de la base, contrôlés avant d'être gardés (`redaction.ts`).
//
// `--dry-run` et les passages rejoués dans le passé (`--maintenant`) n'écrivent
// rien dans les tables de la une. Les vecteurs calculés restent en cache
// (`embeddings`), et les appels aux modèles (embeddings, juge, rédaction) sont
// journalisés (`llm_appels`) : ce sont des dépenses réelles.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import { logger } from '../../utils/logger';
import { errorMessage } from '../../utils/errors';
import { isEmbeddingAvailable } from '../../sources/mistral/embeddings';
import { fermerRapprochement, lireTextes, texteAEmbarquer } from '../petitions-textes';
import {
  FAMILLES_PARLEMENT,
  RATTACHEMENT,
  cosinus,
  REGLES_FOND,
  SEUILS,
  chaleur,
  chaleurFond,
  decider,
  eligibleFond,
  plusProches,
  regrouperHistoires,
  retenir,
  slugifier,
  type DetailChaleur,
  type Etat,
  type Famille,
  type Piste,
  type SignalNote,
  type SujetEnLice,
  type Voisin,
} from './regles';
import { idEmbedding, signauxDePresse, signauxDuParlement, type PresseDuPassage, type SignalBrut } from './signaux';
import { Vecteurs } from './vecteurs';
import { Journal } from './journal';
import { JUGE, Juge, assemblerCandidats, soumettreAuJuge, type BilanJuge, type FicheCandidat, type LotAJuger, type NatureTitre } from './juge';
import { REDACTION, Redacteur, type BilanRedaction, type TexteDuPassage } from './redaction';
import { PassageEnCours, sousVerrou } from './verrou';
import type { TexteCandidat } from '../petitions-textes';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

const H = 3_600_000;
/** Un passage plus éloigné de l'heure réelle est un passage rejoué : pas de presse, rien d'écrit. */
const ECART_REJEU_MS = 6 * H;
const PURGE_MS = 30 * 24 * H;

export type Declencheur = 'intraday' | 'nightly' | 'manuel';

interface EntiteAncre {
  cle: string;
  role: 'principal' | 'lie';
  dossierId?: string;
  sujetId?: string;
  scrutinId?: string;
}

interface Ancre {
  cle: string;
  intitule: string;
  entites: EntiteAncre[];
  /** Anciennes clés possibles : un dossier qui a rejoint un sujet change de clé */
  alias: string[];
}

type Candidat = { cle: string; intitule: string; similarite: number | null };

/**
 * Comment un signal a trouvé son texte : par identifiant (vote, 49.3…), par le
 * juge ('juge', ou 'aucun' quand il n'en a retenu aucun), par le plus proche
 * voisin net faute de juge ('embedding'), ou pas (null).
 */
type ModeRattachement = 'identifiant' | 'juge' | 'aucun' | 'embedding' | null;

interface Rattachement {
  ancre?: string;
  rattachement: ModeRattachement;
  similarite: number | null;
  candidats: Candidat[] | null;
  histoire: string | null;
}

interface SignalCourant extends SignalBrut, Rattachement {}

export interface LigneSujet {
  cle: string;
  intitule: string;
  etat: Etat;
  piste: Piste | null;
  chaleur: number;
  chaleurFond: number;
  detail: DetailChaleur;
  entreeUne: string | null;
}

export interface LigneRapprochement {
  libelle: string;
  articles?: number;
  medias?: number;
  /** Le texte retenu (le plus fréquent parmi les articles d'une histoire) */
  ancre: string | null;
  intitule: string | null;
  /** Articles de l'histoire rattachés à un texte */
  rattaches?: number;
  mode: ModeRattachement;
  candidats: Candidat[];
}

export interface BilanALaUne {
  maintenant: string;
  declencheur: Declencheur;
  ecrit: boolean;
  presse: 'ok' | 'indisponible' | 'sautee';
  /** Articles écartés : sources qui ne sont pas de la presse, titres hors écriture latine */
  presseEcartee: PresseDuPassage['ecartes'];
  textesActifs: number;
  signaux: Record<Famille, number>;
  nouveaux: number;
  histoires: number;
  rattaches: {
    identifiant: number; juge: number; aucun: number; embedding: number; nonRattaches: number;
    /** Titres de presse de ce passage laissés hors du juge (`soumettreAuJuge`) */
    isolesNonJuges: number;
  };
  juge: BilanJuge | null;
  /** Titre et chapô des sujets à la une (`redaction.ts`) ; null si rien à rédiger */
  redaction: BilanRedaction | null;
  textes: TexteDuPassage[];
  appelsLlm: number;
  jetons: number;
  coutEstime: number;
  aLaUne: LigneSujet[];
  candidats: LigneSujet[];
  transitions: { cle: string; intitule: string; de: string; vers: string }[];
  rapprochements: { presse: LigneRapprochement[]; seance: LigneRapprochement[]; qag: LigneRapprochement[] };
  /** Les verdicts rendus par le juge pendant ce passage (banc d'essai, relecture) ; pas gardés dans `une_passages` */
  jugements: { famille: Famille; titre: string; histoire: string | null; intitule: string | null; candidats: number }[];
  erreurs: string[];
}

const cleSignal = (famille: string, cle: string) => `${famille}|${cle}`;

const jourCourt = (d: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' }).format(d);

/** Une ligne « Au Parlement ces jours-ci » de la fiche d'un texte, pour le juge. */
function libelleDuMoment(s: SignalBrut): string {
  const nature: Partial<Record<Famille, string>> = { vote: 'vote : ', seance: 'en séance : ', petition: 'pétition : ', qag: 'question au Gouvernement : ' };
  const libelle = s.libelle.length > 110 ? `${s.libelle.slice(0, 110)}…` : s.libelle;
  return `${jourCourt(s.date)} ${nature[s.famille] ?? ''}${libelle}`;
}

type OptionsPassage = {
  declencheur: Declencheur;
  maintenant?: Date;
  dryRun?: boolean;
  sansPresse?: boolean;
  /** Rattachement par le seul plus proche voisin, comme au lot 0 */
  sansJuge?: boolean;
  modeleJuge?: string;
  /** Pas de titre ni de chapô */
  sansRedaction?: boolean;
  modeleRedaction?: string;
  /** Rédige ces sujets (clés), même à faits inchangés ou dans un passage rejoué : banc d'essai */
  rediger?: string[];
};

/**
 * Un passage. Celui qui écrit prend le verrou (`verrou.ts`) : si un autre
 * passage tourne, il lève `PassageEnCours` sans rien faire. Un passage à blanc
 * ou rejoué n'écrit rien et ne le prend pas.
 */
export async function calculerALaUne(options: OptionsPassage): Promise<BilanALaUne> {
  const maintenant = options.maintenant ?? new Date();
  const ecrit = !options.dryRun && Math.abs(Date.now() - maintenant.getTime()) <= ECART_REJEU_MS;
  return ecrit ? sousVerrou(() => passage({ ...options, maintenant })) : passage({ ...options, maintenant });
}

async function passage(options: OptionsPassage): Promise<BilanALaUne> {
  const prisma = db();
  const maintenant = options.maintenant ?? new Date();
  const t = maintenant.getTime();
  const rejoue = Math.abs(Date.now() - t) > ECART_REJEU_MS;
  const ecrire = !options.dryRun && !rejoue;
  const debut = new Date();
  const erreurs: string[] = [];

  // ---------------------------------------------------------------------------
  // 1. Les textes, ancres possibles
  // ---------------------------------------------------------------------------
  const { textes, parDossier } = await lireTextes(true);
  const texteParId = new Map<string, TexteCandidat>(textes.map((tx) => [tx.id, tx]));
  const [dossiers, sujets, actifsLignes] = await Promise.all([
    prisma.dossierLegislatif.findMany({ select: { id: true, uid: true } }),
    prisma.sujet.findMany({ select: { id: true, slug: true } }),
    // Actifs : la législature en cours de l'Assemblée, les dossiers déposés ou
    // adoptés depuis deux ans (Sénat), ceux qui ont eu un vote dans l'année.
    prisma.$queryRaw<{ uid: string }[]>`
      SELECT d.uid FROM dossiers_legislatifs d
      WHERE d.legislature = (SELECT max(legislature) FROM dossiers_legislatifs)
         OR coalesce(d.date_depot, d.date_adoption) >= ${new Date(t - 2 * 365 * 24 * H)}
         OR EXISTS (SELECT 1 FROM scrutins s WHERE s.dossier_id = d.id AND s.date >= ${new Date(t - 365 * 24 * H)})`,
  ]);
  const idDossier = new Map(dossiers.map((d) => [d.uid, d.id]));
  const idSujet = new Map(sujets.map((s) => [s.slug, s.id]));
  const actifs = new Set(actifsLignes.map((l) => l.uid));

  const ancres = new Map<string, Ancre>();
  for (const tx of textes) {
    const entites: EntiteAncre[] = [];
    const sujetId = tx.sujet ? idSujet.get(tx.sujet.slug) : undefined;
    if (sujetId) entites.push({ cle: `sujet:${sujetId}`, role: 'principal', sujetId });
    for (const uid of tx.dossiers) {
      const dossierId = idDossier.get(uid);
      if (dossierId) entites.push({ cle: `dossier:${dossierId}`, role: dossierId === tx.dossierPrincipal ? 'principal' : 'lie', dossierId });
    }
    ancres.set(tx.id, { cle: tx.id, intitule: tx.intitule, entites, alias: tx.dossiers.map((uid) => `dossier:${uid}`) });
  }
  const textesActifs = textes.filter((tx) => tx.dossiers.some((uid) => actifs.has(uid)));

  // ---------------------------------------------------------------------------
  // 2. Les signaux du passage
  // ---------------------------------------------------------------------------
  const { signaux: parlement, ancresScrutin } = await signauxDuParlement(prisma, maintenant, (uid) => parDossier.get(uid));
  for (const a of ancresScrutin) {
    ancres.set(a.cle, { cle: a.cle, intitule: a.intitule, entites: [{ cle: `scrutin:${a.scrutinId}`, role: 'principal', scrutinId: a.scrutinId }], alias: [] });
  }

  let presse: SignalBrut[] = [];
  let presseEcartee: PresseDuPassage['ecartes'] = {};
  let etatPresse: BilanALaUne['presse'] = 'sautee';
  if (!options.sansPresse && !rejoue) {
    const resultat = await signauxDePresse(maintenant);
    if (resultat === null) {
      etatPresse = 'indisponible';
      erreurs.push('Google Actualités indisponible : passage sans presse');
    } else {
      presse = resultat.articles;
      presseEcartee = resultat.ecartes;
      etatPresse = 'ok';
    }
  }
  const bruts = [...parlement, ...presse];

  // Les sujets et les signaux déjà connus : les verdicts du juge se gardent.
  const existants = await prisma.uneSujet.findMany({
    select: {
      id: true, cle: true, slug: true, intitule: true, etat: true, piste: true, chaleur: true, chaleurFond: true,
      dernierSignal: true, dernierSignalParlement: true, entreeUne: true, sortieUne: true, epingle: true, masque: true,
    },
  });
  const cleInitialeDeId = new Map(existants.map((e) => [e.id, e.cle]));
  const existantsSignaux = new Map<string, {
    id: string; uneSujetId: string | null; rattachement: string | null; histoire: string | null; poids: number; libelle: string;
    similarite: number | null; candidats: Prisma.JsonValue;
  }>();
  for (const famille of new Set(bruts.map((s) => s.famille))) {
    const cles = bruts.filter((s) => s.famille === famille).map((s) => s.cle);
    for (let i = 0; i < cles.length; i += 5000) {
      const lignes = await prisma.uneSignal.findMany({
        where: { famille, cle: { in: cles.slice(i, i + 5000) } },
        select: { id: true, famille: true, cle: true, uneSujetId: true, rattachement: true, histoire: true, poids: true, libelle: true, similarite: true, candidats: true },
      });
      for (const l of lignes) existantsSignaux.set(cleSignal(l.famille, l.cle), l);
    }
  }
  /** Le verdict déjà rendu par le juge sur ce signal, s'il y en a un. */
  const verdictConnu = (s: SignalBrut): Rattachement | null => {
    const e = existantsSignaux.get(cleSignal(s.famille, s.cle));
    if (!e) return null;
    const candidats = Array.isArray(e.candidats) ? (e.candidats as unknown as Candidat[]) : null;
    if (e.rattachement === 'aucun') return { rattachement: 'aucun', similarite: e.similarite, candidats, histoire: null };
    const ancre = e.rattachement === 'juge' && e.uneSujetId ? cleInitialeDeId.get(e.uneSujetId) : undefined;
    return ancre ? { ancre, rattachement: 'juge', similarite: e.similarite, candidats, histoire: null } : null;
  };

  // ---------------------------------------------------------------------------
  // 3. Rattachement des signaux en texte libre
  // ---------------------------------------------------------------------------
  const journal = new Journal();
  const vecteurs = new Vecteurs(prisma, 'a-la-une:embeddings', journal);
  const libres = bruts.filter((s) => s.texteLibre);
  const rattachements = new Map<string, Rattachement>();
  const intituleDe = (cle: string) => ancres.get(cle)?.intitule ?? cle;
  const lisibles = (voisins: { cle: string; similarite: number | null }[]): Candidat[] =>
    voisins.map((v) => ({ cle: v.cle, intitule: intituleDe(v.cle), similarite: v.similarite }));
  let nbHistoires = 0;
  let isolesNonJuges = 0;
  const rapprochements: BilanALaUne['rapprochements'] = { presse: [], seance: [], qag: [] };
  let juge: Juge | null = null;
  const jugements: BilanALaUne['jugements'] = [];

  // Ce dont le Parlement s'occupe en ce moment : textes des signaux rattachés
  // par identifiant, et des points de séance déjà jugés.
  const moment = new Map<string, { date: Date; libelle: string; poids: number }[]>();
  const noterMoment = (cle: string | undefined, s: SignalBrut) => {
    if (!cle || !ancres.has(cle) || !FAMILLES_PARLEMENT.has(s.famille)) return;
    moment.set(cle, [...(moment.get(cle) ?? []), { date: s.date, libelle: libelleDuMoment(s), poids: s.poids }]);
  };
  for (const s of parlement) noterMoment(s.ancre ?? verdictConnu(s)?.ancre, s);
  const duMoment = [...moment]
    .map(([cle, liste]) => ({ cle, poids: liste.reduce((a, x) => a + x.poids, 0) }))
    .sort((a, b) => b.poids - a.poids || (a.cle < b.cle ? -1 : 1))
    .slice(0, JUGE.duMoment)
    .map((x) => x.cle);
  const libellesDuMoment = (cle: string) =>
    [...new Map((moment.get(cle) ?? []).sort((a, b) => b.date.getTime() - a.date.getTime()).map((m) => [m.libelle, m.libelle])).values()];

  if (libres.length > 0 && !isEmbeddingAvailable()) {
    erreurs.push('MISTRAL_API_KEY absente : aucun rattachement des signaux en texte libre');
  } else if (libres.length > 0) {
    const vTextes = await vecteurs.de('texte', textesActifs.map((tx) => ({ id: tx.id, texte: texteAEmbarquer(tx) })));
    const reference = [...vTextes].map(([cle, vecteur]) => ({ cle, vecteur }));
    const similariteA = (v: Float32Array) => (cle: string) => {
      const r = vTextes.get(cle);
      return r ? Math.round(cosinus(v, r) * 10_000) / 10_000 : null;
    };
    const fiche = (c: { cle: string; similarite: number | null }): FicheCandidat => {
      const tx = texteParId.get(c.cle);
      return {
        cle: c.cle, intitule: intituleDe(c.cle), similarite: c.similarite,
        titresOfficiels: tx?.titresOfficiels ?? [], auteurs: tx?.auteurs ?? [], depot: tx?.depot ?? null,
        etat: tx?.etat ?? null, resume: tx?.resume ?? null, duMoment: libellesDuMoment(c.cle),
      };
    };
    const parFamille = (f: Famille) => libres.filter((s) => s.famille === f);
    const vecteursDe = async (f: Famille) =>
      vecteurs.de(f, parFamille(f).map((s) => ({ id: idEmbedding(s), texte: s.texteLibre! })));

    // Ce que le juge doit voir, et de quoi se replier s'il ne le voit pas.
    const lots: LotAJuger[] = [];
    const libresParCle = new Map(libres.map((s) => [cleSignal(s.famille, s.cle), s]));
    const enAttente = new Map<string, { voisins: Voisin[]; candidats: Candidat[]; histoire: string | null; seuil: number }>();
    const PRIORITE: Record<NatureTitre, number> = { seance: 1_000_000, qag: 500_000, presse: 0 };

    for (const famille of ['seance', 'qag'] as const) {
      const v = await vecteursDe(famille);
      for (const s of parFamille(famille)) {
        const k = cleSignal(s.famille, s.cle);
        const connu = verdictConnu(s);
        if (connu) {
          rattachements.set(k, connu);
          continue;
        }
        const vecteur = v.get(idEmbedding(s));
        if (!vecteur) continue;
        const voisins = plusProches(vecteur, reference, JUGE.voisins);
        const candidats = assemblerCandidats([voisins], duMoment, similariteA(vecteur)).map(fiche);
        lots.push({ nature: famille, titres: [{ cle: k, texte: s.texteLibre! }], candidats, priorite: PRIORITE[famille] });
        enAttente.set(k, { voisins: voisins.slice(0, RATTACHEMENT.voisins), candidats: lisibles(candidats), histoire: null, seuil: RATTACHEMENT.seuil[famille] });
      }
    }

    const vPresse = await vecteursDe('presse');
    const articles = parFamille('presse')
      .map((s) => ({ cle: s.cle, date: s.date, vecteur: vPresse.get(idEmbedding(s)), signal: s }))
      .filter((a): a is { cle: string; date: Date; vecteur: Float32Array; signal: SignalBrut } => !!a.vecteur);
    const histoires = regrouperHistoires(articles);
    nbHistoires = histoires.length;
    for (const h of histoires) {
      const voisins = plusProches(h.centre, reference, JUGE.voisins);
      const nouveaux = h.articles.filter((a) => {
        const connu = verdictConnu(a.signal);
        if (connu) rattachements.set(cleSignal('presse', a.cle), { ...connu, histoire: h.cle });
        return !connu;
      });
      if (nouveaux.length === 0) continue;
      const listes = [voisins, ...nouveaux.map((a) => plusProches(a.vecteur, reference, JUGE.voisinsParTitre))];
      const candidats = assemblerCandidats(listes, duMoment, similariteA(h.centre)).map(fiche);
      const medias = new Set(h.articles.map((a) => a.signal.media ?? a.cle)).size;
      const soumise = soumettreAuJuge(medias, voisins[0]?.similarite ?? null);
      if (!soumise) isolesNonJuges += nouveaux.length;
      // Hors du juge, l'article passe par le repli ci-dessous comme un titre non jugé.
      if (soumise) lots.push({ nature: 'presse', titres: nouveaux.map((a) => ({ cle: cleSignal('presse', a.cle), texte: a.signal.texteLibre!, media: a.signal.media })), candidats, priorite: medias });
      for (const a of nouveaux) {
        enAttente.set(cleSignal('presse', a.cle), { voisins: voisins.slice(0, RATTACHEMENT.voisins), candidats: lisibles(candidats), histoire: h.cle, seuil: RATTACHEMENT.seuil.presse });
      }
    }

    // Le juge, puis le repli du lot 0 pour ce qu'il n'a pas vu.
    let verdicts = new Map<string, string | null>();
    if (!options.sansJuge && lots.length > 0) {
      juge = new Juge(prisma, journal, options.modeleJuge ?? JUGE.modele);
      verdicts = await juge.juger(lots, maintenant);
      if (juge.bilan.echecs > 0) erreurs.push(`Juge : ${juge.bilan.echecs} appel(s) en échec, titres rattachés au plus proche voisin et rejugés au passage suivant`);
    }
    for (const [k, att] of enAttente) {
      const similarite = att.voisins[0]?.similarite ?? null;
      if (verdicts.has(k)) {
        const ancre = verdicts.get(k) ?? undefined;
        rattachements.set(k, { ancre, rattachement: ancre ? 'juge' : 'aucun', similarite, candidats: att.candidats, histoire: att.histoire });
        const s = libresParCle.get(k)!;
        jugements.push({ famille: s.famille, titre: s.libelle, histoire: att.histoire, intitule: ancre ? intituleDe(ancre) : null, candidats: att.candidats.length });
      } else {
        const retenu = retenir(att.voisins, att.seuil);
        rattachements.set(k, { ancre: retenu?.cle, rattachement: retenu ? 'embedding' : null, similarite, candidats: lisibles(att.voisins), histoire: att.histoire });
      }
    }

    // Ce qu'il faut relire : un point de séance ou une question par ligne, une histoire de presse par ligne.
    for (const famille of ['seance', 'qag'] as const) {
      for (const s of parFamille(famille)) {
        const r = rattachements.get(cleSignal(s.famille, s.cle));
        if (!r) continue;
        rapprochements[famille].push({
          libelle: s.libelle, ancre: r.ancre ?? null, intitule: r.ancre ? intituleDe(r.ancre) : null, mode: r.rattachement,
          candidats: (r.candidats ?? []).slice(0, 3),
        });
      }
    }
    for (const h of histoires) {
      const rs = h.articles.map((a) => rattachements.get(cleSignal('presse', a.cle)));
      const comptes = new Map<string, number>();
      for (const r of rs) if (r?.ancre) comptes.set(r.ancre, (comptes.get(r.ancre) ?? 0) + 1);
      const [ancre] = [...comptes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [null];
      const premier = rs.find((r) => r?.candidats?.length);
      rapprochements.presse.push({
        libelle: h.articles[0]!.signal.libelle,
        articles: h.articles.length,
        medias: new Set(h.articles.map((a) => a.signal.media ?? a.cle)).size,
        ancre,
        intitule: ancre ? intituleDe(ancre) : null,
        rattaches: rs.filter((r) => r?.ancre).length,
        mode: rs.find((r) => r?.ancre)?.rattachement ?? rs[0]?.rattachement ?? null,
        candidats: (premier?.candidats ?? []).slice(0, 3),
      });
    }
    rapprochements.presse.sort((a, b) => (b.medias ?? 0) - (a.medias ?? 0) || (b.articles ?? 0) - (a.articles ?? 0) || a.libelle.localeCompare(b.libelle));
    if (vecteurs.incomplet) erreurs.push('Embeddings incomplets : une partie des signaux en texte libre n’est pas rattachée');
  }

  const courants: SignalCourant[] = bruts.map((s) => {
    const r = rattachements.get(cleSignal(s.famille, s.cle));
    return {
      ...s,
      ancre: s.ancre ?? r?.ancre,
      rattachement: s.ancre ? 'identifiant' : (r?.rattachement ?? null),
      similarite: r?.similarite ?? null,
      candidats: r?.candidats ?? null,
      histoire: r?.histoire ?? null,
    };
  });

  // ---------------------------------------------------------------------------
  // 4. Chaleur et cycle de vie
  // ---------------------------------------------------------------------------
  const parCle = new Map(existants.map((e) => [e.cle, e]));

  // Un texte dont la clé a changé (dossier entré dans un sujet) garde son sujet de la une.
  const renommages: { id: string; de: string; vers: string }[] = [];
  for (const cle of new Set(courants.map((s) => s.ancre).filter((a): a is string => !!a))) {
    if (parCle.has(cle)) continue;
    const ancien = ancres.get(cle)?.alias.map((a) => parCle.get(a)).find((e) => !!e);
    if (!ancien) continue;
    renommages.push({ id: ancien.id, de: ancien.cle, vers: cle });
    parCle.delete(ancien.cle);
    ancien.cle = cle;
    parCle.set(cle, ancien);
  }
  // Un verdict gardé d'un passage précédent désigne le sujet par son ancienne clé.
  const renomme = new Map(renommages.map((r) => [r.de, r.vers]));
  for (const s of courants) if (s.ancre && renomme.has(s.ancre)) s.ancre = renomme.get(s.ancre);
  const cleDeId = new Map([...parCle.values()].map((e) => [e.id, e.cle]));

  const fenetre = await prisma.uneSignal.findMany({
    where: { uneSujetId: { not: null }, date: { gte: new Date(t - REGLES_FOND.fenetreMs), lte: new Date(t + SEUILS.seanceAVenirMs) } },
    select: { famille: true, cle: true, date: true, poids: true, media: true, uneSujetId: true },
  });
  const notes = new Map<string, { ancre: string; note: SignalNote }>();
  for (const s of fenetre) {
    const ancre = cleDeId.get(s.uneSujetId!);
    if (ancre) notes.set(cleSignal(s.famille, s.cle), { ancre, note: { famille: s.famille as Famille, cle: s.cle, date: s.date, poids: s.poids, media: s.media } });
  }
  // Le passage courant prime : un signal re-rattaché ailleurs, ou plus du tout, quitte son ancien sujet.
  for (const s of courants) {
    const k = cleSignal(s.famille, s.cle);
    if (s.ancre) notes.set(k, { ancre: s.ancre, note: { famille: s.famille, cle: s.cle, date: s.date, poids: s.poids, media: s.media } });
    else notes.delete(k);
  }
  const parAncre = new Map<string, SignalNote[]>();
  for (const { ancre, note } of notes.values()) parAncre.set(ancre, [...(parAncre.get(ancre) ?? []), note]);

  const enLice: (SujetEnLice & { intitule: string; detail: DetailChaleur })[] = [];
  const clesEnLice = new Set<string>([
    ...[...parCle.values()].filter((e) => e.etat !== 'archive').map((e) => e.cle),
    ...parAncre.keys(),
  ]);
  for (const cle of clesEnLice) {
    const e = parCle.get(cle);
    const liste = parAncre.get(cle) ?? [];
    const c = chaleur(liste, maintenant);
    const passees = liste.map((s) => Math.min(s.date.getTime(), t));
    const passeesParlement = liste.filter((s) => FAMILLES_PARLEMENT.has(s.famille)).map((s) => Math.min(s.date.getTime(), t));
    const max = (xs: number[], base: Date | null | undefined) => {
      const m = Math.max(base?.getTime() ?? -Infinity, ...xs);
      return Number.isFinite(m) ? new Date(m) : null;
    };
    enLice.push({
      cle,
      intitule: ancres.get(cle)?.intitule ?? e?.intitule ?? cle,
      etat: (e?.etat ?? 'candidat') as Etat,
      piste: (e?.piste ?? null) as Piste | null,
      chaleur: c.total,
      detail: c.detail,
      chaleurFond: Math.round(chaleurFond(liste, maintenant) * 1000) / 1000,
      familles: new Set((Object.keys(c.detail) as (keyof DetailChaleur)[]).filter((k): k is Famille => k !== 'medias')),
      eligibleFond: eligibleFond(liste, maintenant),
      dernierSignal: max(passees, e?.dernierSignal) ?? maintenant,
      dernierSignalParlement: max(passeesParlement, e?.dernierSignalParlement),
      entreeUne: e?.entreeUne ?? null,
      epingle: e?.epingle ?? false,
      masque: e?.masque ?? false,
    });
  }
  const decisions = decider(enLice, maintenant);

  const ligne = (s: (typeof enLice)[number]): LigneSujet => {
    const d = decisions.get(s.cle)!;
    return {
      cle: s.cle, intitule: s.intitule, etat: d.etat, piste: d.piste, chaleur: s.chaleur, chaleurFond: s.chaleurFond,
      detail: s.detail, entreeUne: d.entreeUne?.toISOString() ?? null,
    };
  };
  const ordre = (a: LigneSujet, b: LigneSujet) => b.chaleur - a.chaleur || (a.cle < b.cle ? -1 : 1);
  const aLaUne = enLice.map(ligne).filter((l) => l.etat === 'a_la_une').sort((a, b) => Number(a.piste === 'fond') - Number(b.piste === 'fond') || ordre(a, b));
  const candidats = enLice.map(ligne).filter((l) => l.etat !== 'a_la_une' && l.chaleur > 0).sort(ordre).slice(0, 15);
  const transitions = enLice
    .map((s) => ({ s, d: decisions.get(s.cle)! }))
    .filter(({ s, d }) => s.etat !== d.etat || (d.etat === 'a_la_une' && s.piste !== d.piste))
    .map(({ s, d }) => ({ cle: s.cle, intitule: s.intitule, de: parCle.has(s.cle) ? `${s.etat}${s.piste ? `/${s.piste}` : ''}` : 'nouveau', vers: `${d.etat}${d.piste ? `/${d.piste}` : ''}` }))
    .filter((x) => x.de !== x.vers && !(x.de === 'nouveau' && x.vers === 'candidat'));

  // ---------------------------------------------------------------------------
  // 5. Écriture
  // ---------------------------------------------------------------------------
  const nouveaux = courants.filter((s) => !existantsSignaux.has(cleSignal(s.famille, s.cle))).length;

  if (ecrire) {
    for (const r of renommages) await prisma.uneSujet.update({ where: { id: r.id }, data: { cle: r.vers } });

    // Sujets : création des nouvelles ancres, puis état de chacun.
    const slugs = new Set(existants.map((e) => e.slug));
    const idDe = new Map([...parCle.values()].map((e) => [e.cle, e.id]));
    for (const s of enLice) {
      const d = decisions.get(s.cle)!;
      const donnees = {
        intitule: s.intitule,
        etat: d.etat,
        piste: d.piste,
        chaleur: s.chaleur,
        chaleurFond: s.chaleurFond,
        detail: s.detail as Prisma.InputJsonValue,
        calculeLe: maintenant,
        dernierSignal: s.dernierSignal,
        dernierSignalParlement: s.dernierSignalParlement,
        entreeUne: d.entreeUne,
        sortieUne: d.etat === 'a_la_une' ? null : (d.sortieUne ?? parCle.get(s.cle)?.sortieUne ?? null),
      };
      const id = idDe.get(s.cle);
      if (id) {
        const e = parCle.get(s.cle)!;
        const inchange =
          e.etat === d.etat && e.piste === d.piste && e.chaleur === s.chaleur && e.chaleurFond === s.chaleurFond &&
          e.intitule === s.intitule && e.dernierSignal.getTime() === s.dernierSignal.getTime() &&
          (e.dernierSignalParlement?.getTime() ?? null) === (s.dernierSignalParlement?.getTime() ?? null) &&
          (e.entreeUne?.getTime() ?? null) === (d.entreeUne?.getTime() ?? null);
        if (!inchange) await prisma.uneSujet.update({ where: { id }, data: donnees });
      } else {
        const base = slugifier(s.intitule);
        let slug = base;
        for (let n = 2; slugs.has(slug); n++) slug = `${base}-${n}`;
        slugs.add(slug);
        const cree = await prisma.uneSujet.create({ data: { ...donnees, cle: s.cle, slug, premiereVue: maintenant }, select: { id: true } });
        idDe.set(s.cle, cree.id);
      }
    }

    // Entités des ancres touchées par ce passage (ajout seulement).
    const touchees = [...new Set(courants.map((s) => s.ancre).filter((a): a is string => !!a))];
    const entites = touchees.flatMap((cle) =>
      (ancres.get(cle)?.entites ?? []).map((en) => ({
        uneSujetId: idDe.get(cle)!,
        cle: en.cle,
        role: en.role,
        dossierId: en.dossierId ?? null,
        sujetId: en.sujetId ?? null,
        scrutinId: en.scrutinId ?? null,
      })),
    ).filter((en) => !!en.uneSujetId);
    for (let i = 0; i < entites.length; i += 1000) {
      await prisma.uneEntite.createMany({ data: entites.slice(i, i + 1000), skipDuplicates: true });
    }

    // Signaux : création, mise à jour de ce qui a changé, dernière lecture.
    const aCreer: Prisma.UneSignalCreateManyInput[] = [];
    const vus: string[] = [];
    for (const s of courants) {
      const uneSujetId = s.ancre ? (idDe.get(s.ancre) ?? null) : null;
      const donnees = {
        date: s.date,
        libelle: s.libelle,
        media: s.media ?? null,
        url: s.url ?? null,
        poids: s.poids,
        histoire: s.histoire,
        uneSujetId,
        rattachement: s.rattachement,
        similarite: s.similarite,
        candidats: s.candidats === null ? Prisma.DbNull : (s.candidats as Prisma.InputJsonValue),
      };
      const e = existantsSignaux.get(cleSignal(s.famille, s.cle));
      if (!e) {
        aCreer.push({ ...donnees, famille: s.famille, cle: s.cle, premiereVue: maintenant, derniereVue: maintenant });
        continue;
      }
      vus.push(e.id);
      if (
        e.uneSujetId !== uneSujetId || e.rattachement !== s.rattachement || e.histoire !== s.histoire ||
        e.poids !== s.poids || e.libelle !== s.libelle || e.similarite !== s.similarite
      ) {
        await prisma.uneSignal.update({ where: { id: e.id }, data: donnees });
      }
    }
    for (let i = 0; i < aCreer.length; i += 1000) await prisma.uneSignal.createMany({ data: aCreer.slice(i, i + 1000), skipDuplicates: true });
    for (let i = 0; i < vus.length; i += 5000) {
      await prisma.uneSignal.updateMany({ where: { id: { in: vus.slice(i, i + 5000) } }, data: { derniereVue: maintenant } });
    }

    // Purge : presse jamais rattachée, vecteurs des textes libres.
    const limite = new Date(t - PURGE_MS);
    await prisma.uneSignal.deleteMany({ where: { famille: 'presse', uneSujetId: null, derniereVue: { lt: limite } } });
    await prisma.embedding.deleteMany({ where: { entite: { in: ['presse', 'seance', 'qag'] }, createdAt: { lt: limite } } });
  }
  // ---------------------------------------------------------------------------
  // 6. Titre et chapô des sujets à la une, sur les faits de la base
  // ---------------------------------------------------------------------------
  let redacteur: Redacteur | null = null;
  const forcer = (options.rediger?.length ?? 0) > 0;
  const aRediger = forcer ? options.rediger! : aLaUne.map((l) => l.cle);
  if (!options.sansRedaction && aRediger.length > 0 && (forcer || !rejoue)) {
    const rang = new Map(aRediger.map((cle, i) => [cle, i]));
    const sujetsDb = (await prisma.uneSujet.findMany({
      where: { cle: { in: aRediger }, masque: false },
      select: { id: true, cle: true, intitule: true, iaContentHash: true },
    })).sort((a, b) => rang.get(a.cle)! - rang.get(b.cle)!);
    redacteur = new Redacteur(prisma, journal, options.modeleRedaction ?? REDACTION.modele);
    try {
      await redacteur.rediger(sujetsDb, maintenant, { ecrire, forcer });
    } catch (error) {
      erreurs.push(`Rédaction : ${errorMessage(error)}`);
    }
    if (redacteur.bilan.echecs > 0) erreurs.push(`Rédaction : ${redacteur.bilan.echecs} appel(s) en échec, sujets réécrits au passage suivant`);
  }

  await journal.ecrire(prisma);

  const compte = (f: Famille) => courants.filter((s) => s.famille === f).length;
  const bilan: BilanALaUne = {
    maintenant: maintenant.toISOString(),
    declencheur: options.declencheur,
    ecrit: ecrire,
    presse: etatPresse,
    presseEcartee,
    textesActifs: textesActifs.length,
    signaux: { presse: compte('presse'), seance: compte('seance'), vote: compte('vote'), evenement: compte('evenement'), qag: compte('qag'), petition: compte('petition') },
    nouveaux,
    histoires: nbHistoires,
    rattaches: {
      identifiant: courants.filter((s) => s.rattachement === 'identifiant').length,
      juge: courants.filter((s) => s.rattachement === 'juge').length,
      aucun: courants.filter((s) => s.rattachement === 'aucun').length,
      embedding: courants.filter((s) => s.rattachement === 'embedding').length,
      nonRattaches: courants.filter((s) => !s.rattachement).length,
      isolesNonJuges,
    },
    juge: juge?.bilan ?? null,
    redaction: redacteur?.bilan ?? null,
    textes: redacteur?.textes ?? [],
    appelsLlm: journal.appels.length,
    jetons: journal.jetons,
    coutEstime: Math.round(journal.cout * 1_000_000) / 1_000_000,
    aLaUne,
    candidats,
    transitions,
    rapprochements: {
      presse: rapprochements.presse.slice(0, 40),
      seance: rapprochements.seance,
      qag: rapprochements.qag,
    },
    jugements,
    erreurs,
  };

  if (ecrire) {
    await prisma.unePassage.create({
      data: {
        debut,
        fin: new Date(),
        declencheur: options.declencheur,
        presse: etatPresse,
        nbSignaux: courants.length,
        nbNouveaux: nouveaux,
        nbHistoires,
        nbAppelsLlm: journal.appels.length,
        jetons: journal.jetons,
        coutEstime: bilan.coutEstime,
        classement: {
          aLaUne, candidats, transitions, rapprochements: bilan.rapprochements, rattaches: bilan.rattaches, signaux: bilan.signaux,
          juge: bilan.juge, presseEcartee, redaction: bilan.redaction, textes: bilan.textes,
        } as unknown as Prisma.InputJsonValue,
        erreurs: erreurs.length > 0 ? erreurs : Prisma.DbNull,
      },
    });
  }

  logger.info(
    { declencheur: options.declencheur, ecrit: ecrire, presse: etatPresse, signaux: courants.length, nouveaux, aLaUne: aLaUne.map((s) => s.cle), juge: juge?.bilan, redaction: redacteur?.bilan, jetons: journal.jetons },
    'À la une : passage terminé',
  );
  return bilan;
}

/**
 * Le passage tel que les crons le lancent : jamais d'échec qui remonte (la une
 * ne doit pas faire tomber une synchronisation), et coupé par
 * `A_LA_UNE_DESACTIVEE=1`.
 */
export async function lancerALaUneSansEchec(declencheur: Declencheur): Promise<BilanALaUne | null> {
  if (process.env.A_LA_UNE_DESACTIVEE === '1') {
    logger.info('À la une : désactivée (A_LA_UNE_DESACTIVEE)');
    return null;
  }
  try {
    return await calculerALaUne({ declencheur });
  } catch (error) {
    if (error instanceof PassageEnCours) logger.info(error.message);
    else logger.warn({ error: errorMessage(error) }, 'À la une : passage en échec, la synchronisation continue');
    return null;
  } finally {
    await fermerALaUne();
  }
}

export async function fermerALaUne(): Promise<void> {
  await client?.$disconnect();
  client = undefined;
  await fermerRapprochement();
}
