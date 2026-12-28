import type {
  Chambre,
  EtapePetition,
  PetitionDetail,
  RenvoiPersonne,
  TypeEtapePetition,
} from "@clair/data";

/** Règles d'affichage des pétitions, reprises de `lib/petitions.ts` de apps/web. */

export type TonEtiquette = "bleu" | "violet" | "vert" | "gris" | "ambre" | "neutre";

/** Seuil de signatures d'une pétition suivie (même règle que l'ingestion). */
export const SEUIL_SUIVIE = 10_000;

export const LIBELLE_CHAMBRE: Record<Chambre, string> = {
  assemblee: "Assemblée nationale",
  senat: "Sénat",
};

/** Intitulé d'une étape, pour un badge ou un filtre. */
export const LIBELLE_ETAPE: Record<TypeEtapePetition, string> = {
  rapporteur: "Rapporteur nommé",
  decision: "Décision en commission",
  examen: "Examen en commission",
  rapport: "Rapport publié",
  classement: "Classée",
  seuil_atteint: "Seuil de 100 000 signatures atteint",
  decision_conference: "Décision de la Conférence des Présidents",
};

/** Ce que dit une étape à venir (agenda d'une réunion qui n'a pas encore eu lieu). */
const LIBELLE_ETAPE_A_VENIR: Partial<Record<TypeEtapePetition, string>> = {
  rapporteur: "Nomination du rapporteur prévue",
  decision: "Décision en commission prévue",
  examen: "Examen en commission prévu",
};

/** Teinte d'une étape : le parcours avance (bleu, violet), aboutit (vert), s'arrête (gris). */
export const TON_ETAPE: Record<TypeEtapePetition, TonEtiquette> = {
  rapporteur: "bleu",
  decision: "bleu",
  examen: "violet",
  rapport: "vert",
  classement: "gris",
  seuil_atteint: "ambre",
  decision_conference: "vert",
};

/** Date civile `YYYY-MM-DD` d'une date ISO de l'API. */
export function jourIso(iso: string): string {
  return iso.slice(0, 10);
}

/** Date du jour à Paris, `YYYY-MM-DD`. */
export function aujourdhuiParis(maintenant: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(maintenant);
}

/** Une étape datée après aujourd'hui (Paris) est annoncée, pas accomplie. */
export function estAVenir(date: string | null, aujourdhui: string = aujourdhuiParis()): boolean {
  return date !== null && jourIso(date) > aujourdhui;
}

/** Intitulé d'une étape, au futur si elle est à venir. */
export function libelleEtape(
  type: TypeEtapePetition,
  date: string | null,
  aujourdhui: string = aujourdhuiParis(),
): string {
  return (estAVenir(date, aujourdhui) && LIBELLE_ETAPE_A_VENIR[type]) || LIBELLE_ETAPE[type];
}

/** « 15 avril 2026 », lu comme une date civile. */
export function dateLongue(iso: string): string {
  return new Date(`${jourIso(iso)}T00:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** « 2 131 368 signatures », « 1 signature », « compteur non publié ». */
export function signaturesEnClair(n: number | null): string {
  if (n === null) return "compteur non publié";
  return `${n.toLocaleString("fr-FR")} signature${n > 1 ? "s" : ""}`;
}

/** L'adresse d'une fiche existe : une des deux chambres, un numéro de un à sept chiffres. */
export const adressePetitionValide = (chambre: string, numero: string) =>
  (chambre === "assemblee" || chambre === "senat") && /^[1-9]\d{0,6}$/.test(numero);

export function cheminPetition(p: { chambre: Chambre; numero: number }): string {
  return `/petitions/${p.chambre}/${p.numero}`;
}

/** D'où vient une étape, en clair, et le lien qui la prouve. */
export function sourceEtape(
  e: EtapePetition,
  urlPetition: string,
): { libelle: string; href: string; externe: boolean } {
  if (e.source === "agenda_an" && e.reunion) {
    return {
      libelle: "Ordre du jour de la réunion de commission",
      href: `/reunions/${e.reunion.uid}`,
      externe: false,
    };
  }
  if (e.source === "dossier_an" && e.dossier) {
    return {
      libelle: "Dossier de la procédure « Pétitions »",
      href: `/dossiers/${e.dossier.uid}`,
      externe: false,
    };
  }
  return { libelle: "Page officielle de la pétition", href: urlPetition, externe: true };
}

/** Un morceau de texte, lien ou non ; `interne` : une fiche de CLAIR. */
export type MorceauDeTexte = {
  texte: string;
  href?: string;
  interne?: boolean;
};

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Pose les renvois de noms sur un morceau de texte sans lien. */
function avecNoms(texte: string, noms: Map<string, string>): MorceauDeTexte[] {
  if (noms.size === 0) return [{ texte }];
  const motif = new RegExp(
    `(?<![\\p{L}])(${[...noms.keys()]
      .sort((a, b) => b.length - a.length)
      .map(echapper)
      .join("|")})(?![\\p{L}])`,
    "gu",
  );
  const morceaux: MorceauDeTexte[] = [];
  let fin = 0;
  for (const m of texte.matchAll(motif)) {
    if (m.index > fin) morceaux.push({ texte: texte.slice(fin, m.index) });
    morceaux.push({ texte: m[0], href: noms.get(m[0]), interne: true });
    fin = m.index + m[0].length;
  }
  if (fin < texte.length) morceaux.push({ texte: texte.slice(fin) });
  return morceaux;
}

/**
 * Découpe un texte de la source en morceaux : liens `[texte](url)` (réponse
 * officielle d'une pétition) et adresses nues (« Vidéo : https://… »). Seules
 * les adresses http(s) deviennent des liens.
 */
export function morceauxDeTexte(
  texte: string,
  renvois: readonly RenvoiPersonne[] = [],
): MorceauDeTexte[] {
  const liens = new Map(renvois.filter((r) => r.type === "lien").map((r) => [r.cle, r.chemin]));
  const noms = new Map(renvois.filter((r) => r.type === "nom").map((r) => [r.cle, r.chemin]));
  const lien = (libelle: string, url: string): MorceauDeTexte => {
    const chemin = liens.get(url);
    return chemin ? { texte: libelle, href: chemin, interne: true } : { texte: libelle, href: url };
  };
  const morceaux: MorceauDeTexte[] = [];
  let fin = 0;
  for (const m of texte.matchAll(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+[^\s).,;:!?])/g,
  )) {
    if (m.index > fin) morceaux.push(...avecNoms(texte.slice(fin, m.index), noms));
    // Lien Markdown (libellé et adresse), sinon adresse nue.
    const [entier, libelle = entier, url = entier] = m;
    morceaux.push(lien(libelle, url));
    fin = m.index + m[0].length;
  }
  if (fin < texte.length) morceaux.push(...avecNoms(texte.slice(fin), noms));
  return morceaux;
}

// =============================================================================
// Courbe des signatures
// =============================================================================
//
// Un relevé n'est écrit que lorsque le compteur change d'un fichier au
// suivant : la courbe est donc en marches (la valeur tient jusqu'au relevé
// suivant), jamais une ligne tirée d'un point à l'autre, qui inventerait une
// progression régulière entre deux fichiers.

export type PointCourbe = {
  /** Date du fichier, ou de la fin de la collecte, `YYYY-MM-DD`. */
  date: string;
  /** La même, en millisecondes : l'axe des temps. */
  t: number;
  signatures: number;
  /**
   * `releve` : le compteur a changé dans ce fichier ; `inchange` : dernier
   * fichier lu, même compteur ; `fin_collecte` : la date limite, même compteur.
   */
  type: "releve" | "inchange" | "fin_collecte";
  /** Écart avec le relevé précédent, `null` pour le premier. */
  ecart: number | null;
};

/** Au moins un point. */
export type PointsCourbe = [PointCourbe, ...PointCourbe[]];

export type CourbeSignatures = {
  points: PointsCourbe;
  /**
   * Pourquoi la courbe commence après la mise en ligne : `archives`, la
   * pétition est plus ancienne que le premier fichier archivé (sa date) ;
   * `sansCompteur`, des fichiers parus après sa mise en ligne ne lui donnaient
   * aucun compteur.
   */
  debut: {
    archives: string | null;
    sansCompteur: { du: string; au: string; fichiers: number } | null;
  };
  /** Fin de la collecte, si elle est passée au dernier fichier lu : la courbe s'y arrête. */
  finCollecte: string | null;
  /**
   * Relevés parus plus de `DELAI_FICHIER_CLOTURE` jours après la fin de la
   * collecte : des corrections de la plateforme, hors de la courbe.
   */
  corrections: { nombre: number; ecart: number; derniere: string } | null;
  /** Nombre de relevés tracés où le compteur a baissé. */
  baisses: number;
  /** Le dernier fichier lu ne donne plus de compteur : la courbe s'arrête au dernier relevé. */
  compteurAbsent: boolean;
  /**
   * Rythme récent d'une collecte ouverte dont la courbe dépasse la fenêtre :
   * une pétition ouverte jusqu'à la fin de la législature finit en plateau,
   * qu'il faut dire en chiffres. `gain` : écart du compteur sur la fenêtre ;
   * `inchange` : aucun relevé depuis le début de la fenêtre, le compteur n'a
   * pas bougé depuis le fichier `depuis`.
   */
  rythme: { type: "gain"; gain: number } | { type: "inchange"; depuis: string } | null;
};

/** Fenêtre du rythme récent, en jours : trois mois. */
export const FENETRE_RYTHME = 91;

/**
 * Délai, en jours, dans lequel un fichier paru après la fin de la collecte en
 * donne encore le compteur final : les fichiers sont hebdomadaires, avec des
 * semaines sautées. Mesuré le 5 décembre 2026 sur la base : 603 relevés après
 * une date limite, dont 531 dans les 7 jours (les dernières signatures) ; les
 * 72 suivants, tous au-delà de 14 jours, sont des corrections de 20
 * signatures au plus, presque toutes du fichier du 22 décembre 2025.
 */
export const DELAI_FICHIER_CLOTURE = 14;

const JOUR_MS = 86_400_000;

const tJour = (date: string) => Date.parse(`${jourIso(date)}T00:00:00Z`);
const plusJours = (date: string, jours: number) =>
  new Date(tJour(date) + jours * JOUR_MS).toISOString().slice(0, 10);

/**
 * La courbe d'une pétition, ou `null` si moins de deux relevés à tracer : une
 * marche seule ne montre rien.
 *
 * Une collecte close s'arrête à sa date limite : la courbe aussi. Prolongée
 * jusqu'au dernier fichier lu, elle s'aplatirait d'année en année sur une
 * marche qui ne dit plus rien. Les corrections tardives du compteur sont
 * signalées à part, et restent dans le tableau des relevés.
 */
export function courbeSignatures(
  p: Pick<
    PetitionDetail,
    "releves" | "signatures" | "datePublication" | "dateLimite" | "collecte" | "fichiers"
  >,
): CourbeSignatures | null {
  const f = p.fichiers ?? null;
  const releves = p.releves.map((r) => ({ date: jourIso(r.date), signatures: r.signatures }));
  const finCollecte =
    f && p.collecte === "close" && p.dateLimite && jourIso(p.dateLimite) <= f.dernierFichier
      ? jourIso(p.dateLimite)
      : null;
  const borne = finCollecte ? plusJours(finCollecte, DELAI_FICHIER_CLOTURE) : null;
  const tardifs = borne ? releves.filter((r) => r.date > borne) : [];
  const [premier, ...suivants] = borne ? releves.filter((r) => r.date <= borne) : releves;
  if (!premier || suivants.length === 0) return null;

  let dernier: PointCourbe = { ...premier, t: tJour(premier.date), type: "releve", ecart: null };
  const points: PointsCourbe = [dernier];
  for (const r of suivants) {
    dernier = { ...r, t: tJour(r.date), type: "releve", ecart: r.signatures - dernier.signatures };
    points.push(dernier);
  }
  // Une marche n'est prolongée que si la pétition a encore un compteur : une
  // fois disparu du fichier (`signatures` nul), il ne valait plus rien de connu.
  if (finCollecte) {
    if (finCollecte > dernier.date && p.signatures !== null) {
      points.push({
        date: finCollecte,
        t: tJour(finCollecte),
        signatures: dernier.signatures,
        type: "fin_collecte",
        ecart: 0,
      });
    }
  } else if (f && f.dernierFichier > dernier.date && p.signatures === dernier.signatures) {
    points.push({
      date: f.dernierFichier,
      t: tJour(f.dernierFichier),
      signatures: dernier.signatures,
      type: "inchange",
      ecart: 0,
    });
  }

  const derniereCorrection = tardifs.at(-1);
  return {
    points,
    debut: {
      archives: f && jourIso(p.datePublication) < f.premierFichier ? f.premierFichier : null,
      sansCompteur: f?.sansCompteur ?? null,
    },
    finCollecte,
    corrections: derniereCorrection
      ? {
          nombre: tardifs.length,
          ecart: derniereCorrection.signatures - dernier.signatures,
          derniere: derniereCorrection.date,
        }
      : null,
    baisses: points.filter((pt) => pt.ecart !== null && pt.ecart < 0).length,
    compteurAbsent: !!f && f.dernierFichier > dernier.date && p.signatures === null,
    rythme: p.collecte === "ouverte" && !finCollecte ? rythmeRecent(points) : null,
  };
}

/** Écart du compteur sur les `FENETRE_RYTHME` derniers jours de la courbe, si elle est plus longue. */
function rythmeRecent(points: Readonly<PointsCourbe>): CourbeSignatures["rythme"] {
  const [premier] = points;
  const fin = points.at(-1) ?? premier;
  const debutFenetre = fin.t - FENETRE_RYTHME * JOUR_MS;
  if (premier.t > debutFenetre) return null;
  const releves = points.filter((pt) => pt.type === "releve");
  // Le compteur en début de fenêtre : la marche alors en cours.
  const reference = releves.filter((pt) => pt.t <= debutFenetre).at(-1) ?? premier;
  const dernierReleve = releves.at(-1) ?? premier;
  if (dernierReleve.t <= debutFenetre) return { type: "inchange", depuis: dernierReleve.date };
  return { type: "gain", gain: fin.signatures - reference.signatures };
}

/**
 * Graduations de l'axe des temps, au plus `max` : le 1er du mois sur une
 * longue période, les dates des points sur une courte.
 */
export function graduationsTemps(points: Readonly<PointsCourbe>, max = 6): number[] {
  const debut = points[0].t;
  const fin = (points.at(-1) ?? points[0]).t;
  if (fin - debut < 75 * JOUR_MS) {
    const pas = Math.ceil(points.length / max);
    return points.filter((_, i) => i % pas === 0).map((pt) => pt.t);
  }
  const mois: number[] = [];
  const d = new Date(debut);
  let m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  while (m <= fin) {
    mois.push(m);
    const c = new Date(m);
    m = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1);
  }
  const pas = Math.ceil(mois.length / max);
  return mois.filter((_, i) => i % pas === 0);
}

/**
 * Graduations rondes de l'axe des signatures, de 0 au-dessus du maximum : le
 * plus petit pas de 1, 2, 2,5 ou 5 × 10^n (entier) qui tienne en `intervalles`
 * au plus, pour qu'une étiquette abrégée (« 1,5 M ») dise exactement la valeur
 * de sa ligne.
 */
export function graduationsSignatures(max: number, intervalles = 5): number[] {
  if (max <= 0) return [0, 1];
  const ordre = Math.floor(Math.log10(max));
  const pas =
    [ordre - 2, ordre - 1, ordre]
      .flatMap((k) => [1, 2, 2.5, 5].map((m) => m * 10 ** k))
      .filter((p) => Number.isInteger(p))
      .find((p) => Math.ceil(max / p) <= intervalles) ?? 10 ** (ordre + 1);
  const graduations: number[] = [];
  for (let v = 0; v < max + pas; v += pas) graduations.push(v);
  return graduations;
}
