// =============================================================================
// À la une au Parlement (U2, #172) : un passage du calcul
// =============================================================================
//
// Lot 0, mode fantôme : rien n'est servi par l'API. Chaque passage
// (`sync-intraday`, fin du batch de nuit, ou la commande `a-la-une`) :
//
// 1. lit les textes de CLAIR (dossiers regroupés par sujet ou signet Sénat,
//    comme le rapprochement des pétitions) : ce sont les ancres possibles ;
// 2. collecte les signaux du Parlement et de la presse (`signaux.ts`) ;
// 3. rattache les signaux en texte libre au texte le plus proche par
//    embedding, s'il est net ; les articles de presse le sont par histoire ;
// 4. calcule la chaleur de chaque sujet sur les signaux de la fenêtre, et
//    décide de son état (`regles.ts`) ;
// 5. écrit les sujets, leurs entités, les signaux et l'instantané du passage
//    (`une_passages.classement`), de quoi évaluer le mode fantôme.
//
// `--dry-run` et les passages rejoués dans le passé (`--maintenant`) n'écrivent
// rien dans les tables de la une. Les vecteurs calculés restent en cache
// (`embeddings`) et leurs appels sont journalisés (`llm_appels`) : ce sont des
// dépenses réelles.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import { logger } from '../../utils/logger';
import { errorMessage } from '../../utils/errors';
import { isEmbeddingAvailable } from '../../sources/mistral/embeddings';
import { fermerRapprochement, lireTextes, texteAEmbarquer } from '../petitions-textes';
import {
  FAMILLES_PARLEMENT,
  RATTACHEMENT,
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
import { idEmbedding, signauxDePresse, signauxDuParlement, type SignalBrut } from './signaux';
import { Vecteurs } from './vecteurs';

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

interface SignalCourant extends SignalBrut {
  ancre?: string;
  rattachement: 'identifiant' | 'embedding' | null;
  similarite: number | null;
  candidats: { cle: string; intitule: string; similarite: number }[] | null;
  histoire: string | null;
}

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
  ancre: string | null;
  intitule: string | null;
  candidats: { cle: string; intitule: string; similarite: number }[];
}

export interface BilanALaUne {
  maintenant: string;
  declencheur: Declencheur;
  ecrit: boolean;
  presse: 'ok' | 'indisponible' | 'sautee';
  textesActifs: number;
  signaux: Record<Famille, number>;
  nouveaux: number;
  histoires: number;
  rattaches: { identifiant: number; embedding: number; nonRattaches: number };
  appelsLlm: number;
  jetons: number;
  coutEstime: number;
  aLaUne: LigneSujet[];
  candidats: LigneSujet[];
  transitions: { cle: string; intitule: string; de: string; vers: string }[];
  rapprochements: { presse: LigneRapprochement[]; seance: LigneRapprochement[]; qag: LigneRapprochement[] };
  erreurs: string[];
}

const cleSignal = (famille: string, cle: string) => `${famille}|${cle}`;

export async function calculerALaUne(options: {
  declencheur: Declencheur;
  maintenant?: Date;
  dryRun?: boolean;
  sansPresse?: boolean;
}): Promise<BilanALaUne> {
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
  const { textes, parDossier } = await lireTextes(false);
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
  let etatPresse: BilanALaUne['presse'] = 'sautee';
  if (!options.sansPresse && !rejoue) {
    const articles = await signauxDePresse(maintenant);
    if (articles === null) {
      etatPresse = 'indisponible';
      erreurs.push('Google Actualités indisponible : passage sans presse');
    } else {
      presse = articles;
      etatPresse = 'ok';
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Rattachement des signaux en texte libre
  // ---------------------------------------------------------------------------
  const vecteurs = new Vecteurs(prisma, 'a-la-une:embeddings');
  const libres = [...parlement, ...presse].filter((s) => s.texteLibre);
  const rattachements = new Map<string, Pick<SignalCourant, 'ancre' | 'similarite' | 'candidats' | 'histoire'>>();
  const intituleDe = (cle: string) => ancres.get(cle)?.intitule ?? cle;
  const lisibles = (voisins: Voisin[]) => voisins.map((v) => ({ cle: v.cle, intitule: intituleDe(v.cle), similarite: v.similarite }));
  let nbHistoires = 0;
  const rapprochements: BilanALaUne['rapprochements'] = { presse: [], seance: [], qag: [] };

  if (libres.length > 0 && !isEmbeddingAvailable()) {
    erreurs.push('MISTRAL_API_KEY absente : aucun rattachement par similarité');
  } else if (libres.length > 0) {
    const vTextes = await vecteurs.de('texte', textesActifs.map((tx) => ({ id: tx.id, texte: texteAEmbarquer(tx) })));
    const reference = [...vTextes].map(([cle, vecteur]) => ({ cle, vecteur }));
    const parFamille = (f: Famille) => libres.filter((s) => s.famille === f);
    const vecteursDe = async (f: Famille) =>
      vecteurs.de(f, parFamille(f).map((s) => ({ id: idEmbedding(s), texte: s.texteLibre! })));

    for (const famille of ['seance', 'qag'] as const) {
      const v = await vecteursDe(famille);
      for (const s of parFamille(famille)) {
        const vecteur = v.get(idEmbedding(s));
        if (!vecteur) continue;
        const voisins = plusProches(vecteur, reference);
        const retenu = retenir(voisins, RATTACHEMENT.seuil[famille]);
        rattachements.set(cleSignal(s.famille, s.cle), {
          ancre: retenu?.cle,
          similarite: voisins[0]?.similarite ?? null,
          candidats: lisibles(voisins),
          histoire: null,
        });
        rapprochements[famille].push({ libelle: s.libelle, ancre: retenu?.cle ?? null, intitule: retenu ? intituleDe(retenu.cle) : null, candidats: lisibles(voisins.slice(0, 3)) });
      }
    }

    const vPresse = await vecteursDe('presse');
    const articles = parFamille('presse')
      .map((s) => ({ cle: s.cle, date: s.date, vecteur: vPresse.get(idEmbedding(s)), signal: s }))
      .filter((a): a is { cle: string; date: Date; vecteur: Float32Array; signal: SignalBrut } => !!a.vecteur);
    const histoires = regrouperHistoires(articles);
    nbHistoires = histoires.length;
    for (const h of histoires) {
      const voisins = plusProches(h.centre, reference);
      const retenu = retenir(voisins, RATTACHEMENT.seuil.presse);
      for (const a of h.articles) {
        rattachements.set(cleSignal('presse', a.cle), {
          ancre: retenu?.cle,
          similarite: voisins[0]?.similarite ?? null,
          candidats: lisibles(voisins),
          histoire: h.cle,
        });
      }
      rapprochements.presse.push({
        libelle: h.articles[0]!.signal.libelle,
        articles: h.articles.length,
        medias: new Set(h.articles.map((a) => a.signal.media ?? a.cle)).size,
        ancre: retenu?.cle ?? null,
        intitule: retenu ? intituleDe(retenu.cle) : null,
        candidats: lisibles(voisins.slice(0, 3)),
      });
    }
    rapprochements.presse.sort((a, b) => (b.medias ?? 0) - (a.medias ?? 0) || (b.articles ?? 0) - (a.articles ?? 0) || a.libelle.localeCompare(b.libelle));
    if (vecteurs.incomplet) erreurs.push('Embeddings incomplets : une partie des signaux en texte libre n’est pas rattachée');
  }

  const courants: SignalCourant[] = [...parlement, ...presse].map((s) => {
    const r = rattachements.get(cleSignal(s.famille, s.cle));
    const ancre = s.ancre ?? r?.ancre;
    return {
      ...s,
      ancre,
      rattachement: s.ancre ? 'identifiant' : ancre ? 'embedding' : null,
      similarite: r?.similarite ?? null,
      candidats: r?.candidats ?? null,
      histoire: r?.histoire ?? null,
    };
  });

  // ---------------------------------------------------------------------------
  // 4. Chaleur et cycle de vie
  // ---------------------------------------------------------------------------
  const existants = await prisma.uneSujet.findMany({
    select: {
      id: true, cle: true, slug: true, intitule: true, etat: true, piste: true, chaleur: true, chaleurFond: true,
      dernierSignal: true, dernierSignalParlement: true, entreeUne: true, sortieUne: true, epingle: true, masque: true,
    },
  });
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
  const existantsSignaux = new Map<string, { id: string; uneSujetId: string | null; rattachement: string | null; histoire: string | null; poids: number; libelle: string; similarite: number | null }>();
  for (const famille of new Set(courants.map((s) => s.famille))) {
    const cles = courants.filter((s) => s.famille === famille).map((s) => s.cle);
    for (let i = 0; i < cles.length; i += 5000) {
      const lignes = await prisma.uneSignal.findMany({
        where: { famille, cle: { in: cles.slice(i, i + 5000) } },
        select: { id: true, famille: true, cle: true, uneSujetId: true, rattachement: true, histoire: true, poids: true, libelle: true, similarite: true },
      });
      for (const l of lignes) existantsSignaux.set(cleSignal(l.famille, l.cle), l);
    }
  }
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
  await vecteurs.journaliser();

  const compte = (f: Famille) => courants.filter((s) => s.famille === f).length;
  const bilan: BilanALaUne = {
    maintenant: maintenant.toISOString(),
    declencheur: options.declencheur,
    ecrit: ecrire,
    presse: etatPresse,
    textesActifs: textesActifs.length,
    signaux: { presse: compte('presse'), seance: compte('seance'), vote: compte('vote'), evenement: compte('evenement'), qag: compte('qag'), petition: compte('petition') },
    nouveaux,
    histoires: nbHistoires,
    rattaches: {
      identifiant: courants.filter((s) => s.rattachement === 'identifiant').length,
      embedding: courants.filter((s) => s.rattachement === 'embedding').length,
      nonRattaches: courants.filter((s) => !s.rattachement).length,
    },
    appelsLlm: vecteurs.appels.length,
    jetons: vecteurs.jetons,
    coutEstime: Math.round(vecteurs.cout * 1_000_000) / 1_000_000,
    aLaUne,
    candidats,
    transitions,
    rapprochements: {
      presse: rapprochements.presse.slice(0, 40),
      seance: rapprochements.seance,
      qag: rapprochements.qag,
    },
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
        nbAppelsLlm: vecteurs.appels.length,
        jetons: vecteurs.jetons,
        coutEstime: bilan.coutEstime,
        classement: {
          aLaUne, candidats, transitions, rapprochements: bilan.rapprochements, rattaches: bilan.rattaches, signaux: bilan.signaux,
        } as unknown as Prisma.InputJsonValue,
        erreurs: erreurs.length > 0 ? erreurs : Prisma.DbNull,
      },
    });
  }

  logger.info(
    { declencheur: options.declencheur, ecrit: ecrire, presse: etatPresse, signaux: courants.length, nouveaux, aLaUne: aLaUne.map((s) => s.cle), jetons: vecteurs.jetons },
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
    logger.warn({ error: errorMessage(error) }, 'À la une : passage en échec, la synchronisation continue');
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
