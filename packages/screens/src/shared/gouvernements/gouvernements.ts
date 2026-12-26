import type {
  BilanPoste,
  ComptesProjets,
  CouvertureChiffres,
  DomaineMinisteriel,
  FonctionGouvernementale,
  MembreGouvernement,
  PersonneGouvernement,
  PhotoCommons,
  PosteMinisteriel,
  StadeProjet,
} from "@clair/data";
import { parlementaireHref } from "../scrutins.ts";

/**
 * Règles d'affichage des gouvernements, postes ministériels et présidences (reprise de
 * `apps/web/lib/gouvernements.ts`, master 4cb005d et suivants). Les dates sont des dates civiles
 * de la source (`YYYY-MM-DD`), lues à midi UTC pour ne jamais changer de jour avec le fuseau.
 */

export const LIBELLES_STADE: Record<StadeProjet, string> = {
  promulgue: "promulgué",
  adopte: "adopté, pas encore promulgué",
  examine: "examiné, sans adoption définitive",
  depose: "déposé, jamais examiné en séance",
};

/** Pluriel simple : « 1 texte », « 3 textes ». */
export const nombre = (n: number, singulier: string, pluriel = `${singulier}s`): string =>
  `${n.toLocaleString("fr-FR")} ${n > 1 ? pluriel : singulier}`;

/** Une date civile de la source, à midi UTC. */
const dateCivile = (jour: string): Date => new Date(`${jour.slice(0, 10)}T12:00:00Z`);

/** « 27 février 2026 ». */
export const dateLongue = (jour: string): string =>
  dateCivile(jour).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** « 27 févr. 2026 » : assez court pour une frise. */
export const dateCourte = (jour: string): string =>
  dateCivile(jour).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** « févr. 2026 ». */
export const moisAnnee = (jour: string): string =>
  dateCivile(jour).toLocaleDateString("fr-FR", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * L'intitulé court d'un portefeuille, sans les précisions que l'AN ajoute pour distinguer deux
 * organes de même nom (« Fonction publique (II) », « Justice (garde des sceaux) »). Une parenthèse
 * qui complète le titre (« affaires étrangères (et européennes) ») est gardée.
 */
export const intituleAffiche = (intituleCourt: string | null, intitule: string): string => {
  const brut = intituleCourt ?? intitule;
  const sansPrecision = brut.replace(/\s*\((?!et\s)[^)]*\)\s*$/, "").trim();
  const texte = sansPrecision || brut;
  return texte.charAt(0).toUpperCase() + texte.slice(1);
};

const normaliser = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * « Ministre · Armées », « Premier ministre » : la qualité, suivie du portefeuille sauf quand
 * elle le nomme déjà.
 */
export const libellePoste = (
  qualite: string,
  intituleCourt: string | null,
  intitule: string,
): string => {
  const portefeuille = intituleAffiche(intituleCourt, intitule);
  return normaliser(qualite).includes(normaliser(portefeuille))
    ? qualite
    : `${qualite} · ${portefeuille}`;
};

/** Les rangs protocolaires de la source, regroupés comme on présente un gouvernement. */
export const RANGS: readonly { titre: string; rangs: readonly number[] }[] = [
  { titre: "Premier ministre", rangs: [1] },
  { titre: "Ministres d’État", rangs: [10] },
  { titre: "Ministres", rangs: [20, 25, 30] },
  { titre: "Ministres délégués", rangs: [40] },
  { titre: "Secrétaires d’État", rangs: [50] },
];

export const titreDuRang = (rang: number): string =>
  RANGS.find((r) => r.rangs.includes(rang))?.titre ?? "Autres membres";

/** « de » élidé devant une voyelle : « présidence d’Emmanuel Macron ». */
export const de = (mot: string): string =>
  /^[aeiouyhàâéèêëîïôûü]/i.test(mot) ? `d’${mot}` : `de ${mot}`;

export const nomPersonne = (p: { prenom: string; nom: string }): string => `${p.prenom} ${p.nom}`;

/** Ce qu'il faut pour trouver la page d'une personne : sa fiche, sinon son slug de membre. */
type AvecPage = {
  parlementaire?: PersonneGouvernement["parlementaire"];
  slug?: string | null;
};

/** Fiche de parlementaire d'une personne, quand elle en a une. */
export const lienFiche = (p: AvecPage): string | null =>
  p.parlementaire ? parlementaireHref(p.parlementaire.chambre, p.parlementaire.slug) : null;

/** Page d'une personne : sa fiche de parlementaire, sinon sa page de membre du Gouvernement. */
export const lienPersonne = (p: AvecPage): string | null =>
  lienFiche(p) ?? (p.slug ? `/gouvernements/membres/${p.slug}` : null);

/** Photo de la fiche, sinon celle de Wikimedia Commons. */
export const photoDe = (p: {
  parlementaire?: { photoUrl: string | null } | null;
  photo?: PhotoCommons | null;
}): string | null => p.parlementaire?.photoUrl ?? p.photo?.url ?? null;

/** Crédit d'une photo de Commons : « Photo : Autrice, CC BY-SA 4.0, Wikimedia Commons ». */
export const creditPhoto = (photo: PhotoCommons): string =>
  `Photo : ${photo.auteur ? `${photo.auteur}, ` : ""}${photo.licence}, Wikimedia Commons`;

/** « Premier ministre » ou « Première ministre », selon la civilité publiée. */
export const qualitePremierMinistre = (p: PersonneGouvernement): string =>
  p.civilite === "Mme" ? "Première ministre" : "Premier ministre";

/** « Mme Rachida Dati » → « RD » : l'avatar d'une personne sans photo. */
export const initiales = (p: { prenom: string; nom: string }): string =>
  `${p.prenom.charAt(0)}${p.nom.charAt(0)}`.toUpperCase();

/** La date civile du jour à Paris, pour un instant donné (ms). */
export const jourAParis = (instant: number): string =>
  new Date(instant).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Nombre de jours entre deux dates civiles (au moins 1). */
export const joursEntre = (debut: string, fin: string): number =>
  Math.max(1, Math.round((dateCivile(fin).getTime() - dateCivile(debut).getTime()) / 86_400_000));

/** « 2 ans et 3 mois », « 4 mois », « 27 jours » : la durée entre deux dates civiles. */
export const duree = (debut: string, fin: string): string => {
  const [a1 = 0, m1 = 0, j1 = 0] = debut.slice(0, 10).split("-").map(Number);
  const [a2 = 0, m2 = 0, j2 = 0] = fin.slice(0, 10).split("-").map(Number);
  let mois = (a2 - a1) * 12 + (m2 - m1) - (j2 < j1 ? 1 : 0);
  if (mois < 1) {
    const jours = Math.round(
      (dateCivile(fin).getTime() - dateCivile(debut).getTime()) / 86_400_000,
    );
    return `${jours} jour${jours > 1 ? "s" : ""}`;
  }
  const ans = Math.floor(mois / 12);
  mois -= ans * 12;
  const enAns = ans > 0 ? `${ans} an${ans > 1 ? "s" : ""}` : "";
  const enMois = mois > 0 ? `${mois} mois` : "";
  return [enAns, enMois].filter(Boolean).join(" et ");
};

/** Les postes tenus à une date : commencés ce jour-là ou avant, pas encore finis la veille. */
export const compositionAu = (
  postes: readonly PosteMinisteriel[],
  jour: string,
): PosteMinisteriel[] =>
  postes.filter((p) => p.dateDebut <= jour && (p.dateFin === null || p.dateFin >= jour));

export type Changement = {
  date: string;
  entrees: PosteMinisteriel[];
  sorties: PosteMinisteriel[];
};

const lendemain = (jour: string): string => {
  const d = dateCivile(jour);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * La source clôt l'ancien poste la veille du jour où le nouveau commence : une journée de
 * sorties seules suivie d'entrées le lendemain est un seul remaniement, daté du jour des entrées.
 */
const fusionnerLaVeille = (liste: Changement[]): Changement[] => {
  const copie = [...liste];
  const resultat: Changement[] = [];
  copie.forEach((c, i) => {
    const suivant = copie[i + 1];
    if (
      c.entrees.length === 0 &&
      suivant &&
      suivant.entrees.length > 0 &&
      suivant.date === lendemain(c.date)
    ) {
      copie[i + 1] = {
        date: suivant.date,
        entrees: suivant.entrees,
        sorties: [...c.sorties, ...suivant.sorties],
      };
      return;
    }
    resultat.push(c);
  });
  return resultat;
};

/**
 * Les changements de composition en cours de gouvernement, du plus ancien au plus récent : un
 * poste qui commence après la nomination, ou qui finit avant la fin du gouvernement.
 *
 * La nomination des membres n'en est pas un : le gouvernement commence avec son Premier
 * ministre seul, et ses membres sont nommés quelques jours plus tard. Quand le Premier ministre
 * est seul au premier jour, la première vague d'entrées, sans sortie, est la nomination.
 */
export const changements = (
  g: { dateDebut: string; dateFin: string | null },
  postes: readonly PosteMinisteriel[],
): { nomination: Changement | null; changements: Changement[] } => {
  const parDate = new Map<string, Changement>();
  const a = (date: string): Changement => {
    const existant = parDate.get(date);
    if (existant) return existant;
    const nouveau: Changement = { date, entrees: [], sorties: [] };
    parDate.set(date, nouveau);
    return nouveau;
  };
  for (const p of postes) {
    if (p.dateDebut > g.dateDebut) a(p.dateDebut).entrees.push(p);
    if (p.dateFin && (g.dateFin === null || p.dateFin < g.dateFin)) a(p.dateFin).sorties.push(p);
  }
  const tous = fusionnerLaVeille(
    [...parDate.values()].sort((x, y) => x.date.localeCompare(y.date)),
  );
  const premierMinistreSeul = postes.filter((p) => p.dateDebut === g.dateDebut).length <= 1;
  const premier = tous[0];
  if (
    premierMinistreSeul &&
    premier &&
    premier.entrees.length > 0 &&
    premier.sorties.length === 0
  ) {
    return { nomination: premier, changements: tous.slice(1) };
  }
  return { nomination: null, changements: tous };
};

/** Une étape de la vie d'un gouvernement, et sa composition au soir de cette étape. */
export type Etape = {
  date: string;
  nature: "nomination" | "changement";
  /** Personnes qui entrent au gouvernement. */
  entrees: PosteMinisteriel[];
  /** Personnes déjà membres qui changent de poste : leur nouveau poste. */
  mutations: PosteMinisteriel[];
  /** Personnes qui quittent le gouvernement : leur dernier poste. */
  sorties: PosteMinisteriel[];
  composition: PosteMinisteriel[];
};

/**
 * La nomination, puis chaque changement de composition, avec la composition qui en résulte. Un
 * poste qui finit à la date D est encore tenu ce jour-là pour la source, mais il n'est plus de la
 * composition qui suit.
 */
export const etapes = (
  g: { dateDebut: string; dateFin: string | null },
  postes: readonly PosteMinisteriel[],
): [Etape, ...Etape[]] => {
  const { nomination, changements: suite } = changements(g, postes);
  const premiere: Changement = nomination ?? {
    date: g.dateDebut,
    entrees: postes.filter((p) => p.dateDebut === g.dateDebut),
    sorties: [],
  };
  const etapeDe = (c: Changement, i: number): Etape => {
    const sortants = new Set(c.sorties.map((p) => p.uid));
    const personnesSortantes = new Set(c.sorties.map((p) => p.membre.acteurUid));
    const mutations =
      i === 0 ? [] : c.entrees.filter((p) => personnesSortantes.has(p.membre.acteurUid));
    const mutees = new Set(mutations.map((p) => p.membre.acteurUid));
    return {
      date: c.date,
      nature: i === 0 ? "nomination" : "changement",
      entrees: c.entrees.filter((p) => !mutees.has(p.membre.acteurUid)),
      mutations,
      sorties: c.sorties.filter((p) => !mutees.has(p.membre.acteurUid)),
      composition: compositionAu(postes, c.date).filter((p) => !sortants.has(p.uid)),
    };
  };
  return [etapeDe(premiere, 0), ...suite.map((c, i) => etapeDe(c, i + 1))];
};

/** Un remaniement nomme plusieurs personnes ; un départ ou un changement isolé n'en est pas un. */
export const natureEtape = (e: Etape): string => {
  if (e.nature === "nomination") return "Nomination";
  if (e.entrees.length + e.mutations.length >= 3) return "Remaniement";
  if (e.entrees.length === 0 && e.mutations.length === 0) {
    return e.sorties.length > 1 ? "Départs" : "Départ";
  }
  return "Changement";
};

/** Les postes rangés par domaine, dans l'ordre des domaines ; ceux sans domaine à la fin. */
export const parDomaine = (
  postes: readonly PosteMinisteriel[],
  domaines: readonly DomaineMinisteriel[],
): { domaine: DomaineMinisteriel; postes: PosteMinisteriel[] }[] => {
  const ordre = (p: PosteMinisteriel, q: PosteMinisteriel) =>
    p.rangProtocolaire - q.rangProtocolaire ||
    p.dateDebut.localeCompare(q.dateDebut) ||
    p.uid.localeCompare(q.uid);
  const connus = new Set(domaines.map((d) => d.cle));
  const groupes = domaines
    .map((domaine) => ({
      domaine,
      postes: postes.filter((p) => p.domaine === domaine.cle).sort(ordre),
    }))
    .filter((g) => g.postes.length > 0);
  const autres = postes.filter((p) => !p.domaine || !connus.has(p.domaine)).sort(ordre);
  if (autres.length > 0) {
    groupes.push({ domaine: { cle: "autres", libelle: "Autres portefeuilles" }, postes: autres });
  }
  return groupes;
};

/** La fonction gouvernementale en cours, telle que la fiche d'un parlementaire la présente. */
export type FonctionEnCoursGouvernement = {
  /** « Premier ministre », « Ministre · Armées », « Président de la République ». */
  titre: string;
  /** Le même, pour s'insérer dans un `<title>` : « ministre (Armées) ». */
  dansUnTitre: string;
  depuis: string;
  gouvernement: FonctionGouvernementale["gouvernement"];
};

const PREMIER_MINISTRE = /^premi(er|ère) ministre$/i;

/**
 * La fonction gouvernementale ou présidentielle exercée aujourd'hui, la plus haute s'il y en a
 * plusieurs (un Premier ministre chargé d'un ministère par intérim reste Premier ministre). C'est
 * elle que la fiche met en avant : le lecteur qui cherche le Premier ministre doit le reconnaître.
 */
export const fonctionEnCours = (
  fonctions: readonly FonctionGouvernementale[] | null | undefined,
  sexe: string | null | undefined,
): FonctionEnCoursGouvernement | null => {
  const enCours = (fonctions ?? []).filter((f) => f.dateFin === null);
  const rang = (f: FonctionGouvernementale) =>
    f.type === "presidence" ? 0 : PREMIER_MINISTRE.test(f.intituleCourt ?? f.intitule) ? 1 : 2;
  const [f] = [...enCours].sort(
    (a, b) => rang(a) - rang(b) || b.dateDebut.localeCompare(a.dateDebut),
  );
  if (!f) return null;
  if (f.type === "presidence") {
    const titre = sexe === "F" ? "Présidente de la République" : "Président de la République";
    return {
      titre,
      dansUnTitre: titre.charAt(0).toLowerCase() + titre.slice(1),
      depuis: f.dateDebut,
      gouvernement: null,
    };
  }
  if (rang(f) === 1) {
    return {
      titre: f.qualite,
      dansUnTitre: f.qualite,
      depuis: f.dateDebut,
      gouvernement: f.gouvernement,
    };
  }
  const portefeuille = intituleAffiche(f.intituleCourt, f.intitule);
  return {
    titre: libellePoste(f.qualite, f.intituleCourt, f.intitule),
    dansUnTitre: `${f.qualite.charAt(0).toLowerCase()}${f.qualite.slice(1)} (${portefeuille})`,
    depuis: f.dateDebut,
    gouvernement: f.gouvernement,
  };
};

/**
 * Une entrée du parcours d'une personne au Gouvernement : un poste, ou plusieurs postes
 * reconduits d'un gouvernement à l'autre (voir `regrouperPostes`).
 */
export type EntreeGouvernementale = {
  /** Du plus récent au plus ancien ; le premier donne le libellé. */
  postes: [FonctionGouvernementale, ...FonctionGouvernementale[]];
  dateDebut: string;
  dateFin: string | null;
  /** Gouvernements traversés, du plus ancien au plus récent, sans doublon. */
  gouvernements: Array<{ slug: string; nom: string }>;
  /** Somme des bilans des postes ; `null` si aucun n'en a. */
  bilan: BilanPoste | null;
};

/**
 * Écart maximal, en jours, entre un poste et sa reconduction : la source clôt un poste à la
 * démission du gouvernement et date le suivant de la nomination des ministres, des semaines après.
 */
const ECART_RECONDUCTION_JOURS = 45;

/** Le poste `ancien` est reconduit dans `suivant`, qui commence après sa fin. */
const seProlongeDans = (
  ancien: FonctionGouvernementale,
  suivant: FonctionGouvernementale,
): boolean => {
  if (suivant.type !== "poste_ministeriel" || ancien.type !== "poste_ministeriel") return false;
  if (!suivant.domaine || suivant.domaine !== ancien.domaine) return false;
  if (suivant.rangProtocolaire == null || suivant.rangProtocolaire !== ancien.rangProtocolaire) {
    return false;
  }
  if (ancien.dateFin === null) return false;
  const ecart =
    (dateCivile(suivant.dateDebut).getTime() - dateCivile(ancien.dateFin).getTime()) / 86_400_000;
  return ecart >= 0 && ecart <= ECART_RECONDUCTION_JOURS;
};

/**
 * Les fonctions gouvernementales d'une personne, les postes reconduits regroupés : même domaine
 * et même rang protocolaire, sans interruption de plus de 45 jours. Une présidence de la
 * République n'est jamais regroupée. Du plus récent au plus ancien.
 */
export const regrouperPostes = (
  fonctions: readonly FonctionGouvernementale[],
): EntreeGouvernementale[] => {
  const tries = [...fonctions].sort(
    (a, b) => b.dateDebut.localeCompare(a.dateDebut) || a.uid.localeCompare(b.uid),
  );
  const groupes: Array<{
    postes: [FonctionGouvernementale, ...FonctionGouvernementale[]];
    plusAncien: FonctionGouvernementale;
  }> = [];
  for (const f of tries) {
    const groupe = groupes.at(-1);
    if (groupe && seProlongeDans(f, groupe.plusAncien)) {
      groupe.postes.push(f);
      groupe.plusAncien = f;
    } else {
      groupes.push({ postes: [f], plusAncien: f });
    }
  }
  return groupes.map(({ postes, plusAncien }) => {
    const gouvernements = new Map<string, { slug: string; nom: string }>();
    for (const { gouvernement } of [...postes].reverse()) {
      if (gouvernement && !gouvernements.has(gouvernement.slug)) {
        gouvernements.set(gouvernement.slug, { slug: gouvernement.slug, nom: gouvernement.nom });
      }
    }
    return {
      postes,
      dateDebut: plusAncien.dateDebut,
      dateFin: postes[0].dateFin,
      gouvernements: [...gouvernements.values()],
      bilan: cumulerBilans(postes.map((p) => p.bilan)),
    };
  });
};

const cumulerComptes = (a: ComptesProjets, b: ComptesProjets): ComptesProjets => ({
  total: a.total + b.total,
  portes: a.portes + b.portes,
  parNature: {
    ordinaire: a.parNature.ordinaire + b.parNature.ordinaire,
    ratification_ordonnance:
      a.parNature.ratification_ordonnance + b.parNature.ratification_ordonnance,
    convention: a.parNature.convention + b.parNature.convention,
    finances: a.parNature.finances + b.parNature.finances,
    constitutionnelle: a.parNature.constitutionnelle + b.parNature.constitutionnelle,
    organique: a.parNature.organique + b.parNature.organique,
  },
  parStadePortes: {
    promulgue: a.parStadePortes.promulgue + b.parStadePortes.promulgue,
    adopte: a.parStadePortes.adopte + b.parStadePortes.adopte,
    examine: a.parStadePortes.examine + b.parStadePortes.examine,
    depose: a.parStadePortes.depose + b.parStadePortes.depose,
  },
});

/** Couverture de postes réunis : partielle si l'une l'est, chaque périmètre cité une fois. */
export const cumulerCouvertures = (
  a: CouvertureChiffres | undefined,
  b: CouvertureChiffres | undefined,
): CouvertureChiffres | undefined => {
  if (!a || !b) return a ?? b;
  if (a.etat !== "partielle" && b.etat !== "partielle") return a.etat === "complete" ? a : b;
  const morceaux = [a, b].flatMap((c) => c.perimetre?.split(" ; ") ?? []);
  return { etat: "partielle", perimetre: [...new Set(morceaux)].join(" ; ") || null };
};

const concatener = <T>(a: T[] | undefined, b: T[] | undefined): T[] | undefined =>
  a || b ? [...(a ?? []), ...(b ?? [])] : undefined;

/**
 * Somme de bilans de postes : comptes additionnés, listes mises bout à bout. Un projet de loi
 * n'est signé que dans un poste à la fois : la somme ne le compte pas deux fois. `null` si aucun
 * poste n'a de bilan.
 */
export const cumulerBilans = (
  bilans: ReadonlyArray<BilanPoste | null | undefined>,
): BilanPoste | null => {
  const [premier, ...suite] = bilans.filter((b): b is BilanPoste => Boolean(b));
  if (!premier) return null;
  return suite.reduce<BilanPoste>(
    (a, b) => ({
      textes:
        a.textes && b.textes
          ? {
              chefDeFile: cumulerComptes(a.textes.chefDeFile, b.textes.chefDeFile),
              cosignataire: a.textes.cosignataire + b.textes.cosignataire,
              liste: concatener(a.textes.liste, b.textes.liste),
              couverture: cumulerCouvertures(a.textes.couverture, b.textes.couverture),
            }
          : (a.textes ?? b.textes),
      reponses:
        a.reponses && b.reponses
          ? {
              assemblee: a.reponses.assemblee + b.reponses.assemblee,
              senat: a.reponses.senat + b.reponses.senat,
            }
          : (a.reponses ?? b.reponses),
      premierMinistre:
        a.premierMinistre && b.premierMinistre
          ? {
              engagements: a.premierMinistre.engagements + b.premierMinistre.engagements,
              motions: a.premierMinistre.motions + b.premierMinistre.motions,
              motionsAdoptees:
                a.premierMinistre.motionsAdoptees + b.premierMinistre.motionsAdoptees,
              listeEngagements: concatener(
                a.premierMinistre.listeEngagements,
                b.premierMinistre.listeEngagements,
              ),
              listeMotions: concatener(
                a.premierMinistre.listeMotions,
                b.premierMinistre.listeMotions,
              ),
            }
          : (a.premierMinistre ?? b.premierMinistre),
    }),
    premier,
  );
};

const plusRecent = <T extends { dateDebut: string }>(liste: readonly T[]): T | undefined =>
  liste.reduce<T | undefined>(
    (garde, x) => (garde && garde.dateDebut >= x.dateDebut ? garde : x),
    undefined,
  );

/**
 * Où ranger un membre dans le fil d'Ariane de sa page : sous sa fonction la plus récente, un
 * gouvernement ou la présidence de la République (sa section de `/gouvernements`).
 */
export const rattachementDuMembre = (
  m: Pick<MembreGouvernement, "postes" | "presidences">,
): { nom: string; href: string } | null => {
  const poste = plusRecent(m.postes.filter((p) => p.gouvernement !== null));
  const presidence = plusRecent(m.presidences ?? []);
  if (presidence && (!poste || presidence.dateDebut > poste.dateDebut)) {
    return { nom: "Présidence de la République", href: `/gouvernements#${presidence.uid}` };
  }
  return poste?.gouvernement
    ? {
        nom: `Gouvernement ${poste.gouvernement.nom}`,
        href: `/gouvernements/${poste.gouvernement.slug}`,
      }
    : null;
};

/** Postes et présidences d'un membre, sous la forme des fonctions d'une fiche de parlementaire. */
export const fonctionsDuMembre = (m: MembreGouvernement): FonctionGouvernementale[] => [
  ...(m.presidences ?? []).map(
    (p): FonctionGouvernementale => ({
      type: "presidence",
      uid: p.uid,
      qualite: m.civilite === "Mme" ? "Présidente de la République" : "Président de la République",
      intitule: "Présidence de la République",
      intituleCourt: null,
      rangProtocolaire: null,
      domaine: null,
      dateDebut: p.dateDebut,
      dateFin: p.dateFin,
      gouvernement: null,
      membreSlug: m.slug,
      bilan: null,
    }),
  ),
  ...m.postes.map(
    (p): FonctionGouvernementale => ({ ...p, type: "poste_ministeriel", membreSlug: m.slug }),
  ),
];
