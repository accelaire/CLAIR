// =============================================================================
// À la une au Parlement (U2, #172) : les règles, sans base ni réseau
// =============================================================================
//
// Tout ce qui décide de ce qui est à la une vit ici, en fonctions pures : la
// chaleur d'un sujet, son cycle de vie, le regroupement des articles en
// histoires et le rattachement d'un texte libre aux textes de CLAIR. Aucune de
// ces décisions n'est confiée à un modèle de langage (D3 de SPEC-A-LA-UNE) : la
// formule se publie sur /methodologie et se rejoue à l'identique.
//
// Les poids, demi-vies et seuils sont des valeurs de départ, à caler sur le
// corpus du mode fantôme (lot 0). Les changer ne demande aucune migration.
// =============================================================================

export type Famille = 'presse' | 'seance' | 'vote' | 'evenement' | 'qag' | 'petition';

/** Les familles qui disent que le Parlement s'est saisi du sujet. */
export const FAMILLES_PARLEMENT: ReadonlySet<Famille> = new Set(['seance', 'vote', 'evenement', 'qag', 'petition']);

interface ReglesFamille {
  /** Temps caractéristique de la décroissance exponentielle, en heures */
  tauHeures: number;
  /** Plafond de la contribution de la famille à la chaleur */
  plafond: number;
}

export const REGLES_FAMILLES: Record<Famille, ReglesFamille> = {
  presse: { tauHeures: 12, plafond: 6 },
  seance: { tauHeures: 12, plafond: 4 },
  vote: { tauHeures: 24, plafond: 6 },
  evenement: { tauHeures: 48, plafond: 8 },
  qag: { tauHeures: 24, plafond: 3 },
  petition: { tauHeures: 48, plafond: 2 },
};

export const POIDS = {
  presseParMedia: 1,
  pointDeSeance: 3,
  /** Un vote pèse son importance (1 à 5), plus ce bonus s'il est solennel */
  bonusSolennel: 2,
  engagement49_3: 6,
  motionCensure: 6,
  promulgation: 4,
  qag: 1,
  etapePetition: 1,
} as const;

export const SEUILS = {
  /** Chaleur pour entrer à la une, « à chaud » */
  entree: 6,
  /** En dessous, un sujet à la une en sort (hystérésis : entree / 2) */
  sortie: 3,
  /** Places à chaud, et pour le fond */
  placesChaud: 3,
  placesFond: 1,
  /** Durée minimale à la une, à chaud puis de fond */
  dureeMinChaudMs: 6 * 3_600_000,
  dureeMinFondMs: 24 * 3_600_000,
  /** Un sujet à chaud sort après ce délai sans nouveau signal du Parlement */
  sansParlementMaxMs: 7 * 86_400_000,
  /** Un entrant ne déloge un sujet à la une que s'il est au moins tant de fois plus chaud */
  facteurEviction: 2,
  /** Archivé après ce délai sans aucun signal */
  archivageMs: 30 * 86_400_000,
  /** Une séance à venir compte dès ce délai avant son début */
  seanceAVenirMs: 36 * 3_600_000,
} as const;

/** Piste « de fond » : sujet latent, longue fenêtre, décroissance lente. */
export const REGLES_FOND = {
  fenetreMs: 14 * 86_400_000,
  tauHeures: 7 * 24,
  /** Multiplicateur des plafonds de famille sur la longue fenêtre */
  facteurPlafond: 3,
  /** Jours distincts (à Paris) d'activité parlementaire sur la fenêtre */
  joursParlementMin: 3,
  /** Articles de presse sur les 7 derniers jours */
  articlesPresseMin: 3,
  fenetrePresseMs: 7 * 86_400_000,
} as const;

/**
 * Rattachement d'un texte libre par embedding : plus proche voisin, s'il est
 * net. PROVISOIRE (lot 0) : le lot B fera juger les candidats par un modèle,
 * en ensemble fermé.
 *
 * Calé sur un premier passage réel (12/12/2026, 274 histoires de presse) : les
 * bons rattachements de `mistral-embed` vont de 0,88 à 0,93, mais des faux
 * montent jusqu'à 0,886 (« Le Sénat américain adopte une loi historique sur
 * la sécurité aérienne »). Le seuil privilégie la précision : mieux vaut un
 * article non rattaché qu'un sujet faux à la une.
 */
export const RATTACHEMENT = {
  voisins: 5,
  /** Similarité cosinus minimale du plus proche texte, par famille */
  seuil: { presse: 0.88, seance: 0.84, qag: 0.86 } as Record<'presse' | 'seance' | 'qag', number>,
  /** Écart minimal avec le deuxième, sinon on ne tranche pas */
  marge: 0.008,
  /** Deux articles dont les titres sont au moins aussi proches racontent la même histoire */
  seuilHistoire: 0.86,
} as const;

// -----------------------------------------------------------------------------
// Chaleur
// -----------------------------------------------------------------------------

export interface SignalNote {
  famille: Famille;
  /** Identité dans la famille (URL, id…) */
  cle: string;
  date: Date;
  poids: number;
  /** Presse : le média, pour ne compter chacun qu'une fois */
  media?: string | null;
}

export type DetailChaleur = Partial<Record<Famille, number>> & { medias?: number };

/**
 * Contribution d'un signal à l'instant `maintenant`. Une séance à venir compte
 * plein si elle est assez proche ; tout autre signal daté après `maintenant`
 * (un passage rejoué dans le passé) ne compte pas.
 */
export function contribution(s: SignalNote, maintenant: Date, tauHeures: number): number {
  const ecart = maintenant.getTime() - s.date.getTime();
  if (ecart < 0) return s.famille === 'seance' && -ecart <= SEUILS.seanceAVenirMs ? s.poids : 0;
  return s.poids * Math.exp(-ecart / (tauHeures * 3_600_000));
}

function sommeParFamille(
  signaux: SignalNote[],
  maintenant: Date,
  tau: (f: Famille) => number,
  plafond: (f: Famille) => number,
): { total: number; detail: DetailChaleur } {
  const detail: DetailChaleur = {};
  const parFamille = new Map<Famille, SignalNote[]>();
  for (const s of signaux) parFamille.set(s.famille, [...(parFamille.get(s.famille) ?? []), s]);

  let total = 0;
  for (const [famille, liste] of parFamille) {
    let brut = 0;
    if (famille === 'presse') {
      // Un média compte une fois : son article le plus frais.
      const parMedia = new Map<string, number>();
      for (const s of liste) {
        const media = s.media ?? s.cle;
        parMedia.set(media, Math.max(parMedia.get(media) ?? 0, contribution(s, maintenant, tau(famille))));
      }
      brut = [...parMedia.values()].reduce((a, b) => a + b, 0);
      detail.medias = parMedia.size;
    } else {
      brut = liste.reduce((a, s) => a + contribution(s, maintenant, tau(famille)), 0);
    }
    const valeur = Math.min(plafond(famille), brut);
    if (valeur > 0) {
      detail[famille] = Math.round(valeur * 1000) / 1000;
      total += valeur;
    }
  }
  return { total: Math.round(total * 1000) / 1000, detail };
}

/** Chaleur « à chaud » : décroissance rapide, plafonds par famille. */
export function chaleur(signaux: SignalNote[], maintenant: Date): { total: number; detail: DetailChaleur } {
  return sommeParFamille(
    signaux,
    maintenant,
    (f) => REGLES_FAMILLES[f].tauHeures,
    (f) => REGLES_FAMILLES[f].plafond,
  );
}

/** Chaleur « de fond » : 14 jours, décroissance lente. */
export function chaleurFond(signaux: SignalNote[], maintenant: Date): number {
  const debut = maintenant.getTime() - REGLES_FOND.fenetreMs;
  return sommeParFamille(
    signaux.filter((s) => s.date.getTime() >= debut),
    maintenant,
    () => REGLES_FOND.tauHeures,
    (f) => REGLES_FAMILLES[f].plafond * REGLES_FOND.facteurPlafond,
  ).total;
}

/** Le jour à Paris d'un instant (AAAA-MM-JJ). */
export function jourAParis(d: Date): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(d);
}

/** Un sujet latent : activité parlementaire répétée ET présence dans la presse. */
export function eligibleFond(signaux: SignalNote[], maintenant: Date): boolean {
  const t = maintenant.getTime();
  const jours = new Set(
    signaux
      .filter((s) => FAMILLES_PARLEMENT.has(s.famille) && s.date.getTime() <= t && s.date.getTime() >= t - REGLES_FOND.fenetreMs)
      .map((s) => jourAParis(s.date)),
  );
  const articles = signaux.filter(
    (s) => s.famille === 'presse' && s.date.getTime() <= t && s.date.getTime() >= t - REGLES_FOND.fenetrePresseMs,
  ).length;
  return jours.size >= REGLES_FOND.joursParlementMin && articles >= REGLES_FOND.articlesPresseMin;
}

// -----------------------------------------------------------------------------
// Cycle de vie
// -----------------------------------------------------------------------------

export type Etat = 'candidat' | 'a_la_une' | 'en_retrait' | 'archive';
export type Piste = 'chaud' | 'fond';

export interface SujetEnLice {
  cle: string;
  etat: Etat;
  piste: Piste | null;
  chaleur: number;
  chaleurFond: number;
  /** Familles qui contribuent à la chaleur à chaud */
  familles: ReadonlySet<Famille>;
  eligibleFond: boolean;
  dernierSignal: Date;
  dernierSignalParlement: Date | null;
  entreeUne: Date | null;
  epingle: boolean;
  masque: boolean;
}

export interface Decision {
  etat: Etat;
  piste: Piste | null;
  entreeUne: Date | null;
  sortieUne: Date | null;
}

/** Ordre total : chaleur décroissante, puis le plus ancien à la une, puis la clé. */
export function comparer(a: SujetEnLice, b: SujetEnLice, cleChaleur: 'chaleur' | 'chaleurFond' = 'chaleur'): number {
  return (
    b[cleChaleur] - a[cleChaleur] ||
    (a.entreeUne?.getTime() ?? Infinity) - (b.entreeUne?.getTime() ?? Infinity) ||
    (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0)
  );
}

function entreAChaud(s: SujetEnLice): boolean {
  if (s.chaleur < SEUILS.entree || s.familles.size < 2) return false;
  return [...s.familles].some((f) => FAMILLES_PARLEMENT.has(f));
}

/**
 * Le nouvel état de chaque sujet. Les sujets à la une restent tant qu'ils
 * dépassent le seuil de sortie (ou n'ont pas fait leur durée minimale) ; les
 * places libres vont aux plus chauds des entrants ; un entrant ne déloge un
 * sujet en place que s'il est nettement plus chaud.
 */
export function decider(sujets: SujetEnLice[], maintenant: Date): Map<string, Decision> {
  const t = maintenant.getTime();
  const age = (s: SujetEnLice) => (s.entreeUne ? t - s.entreeUne.getTime() : 0);
  const decisions = new Map<string, Decision>();
  const actifs = sujets.filter((s) => !s.masque);

  // 1. Épinglés : à chaud, d'office.
  const chauds: SujetEnLice[] = actifs.filter((s) => s.epingle).sort((a, b) => comparer(a, b));

  // 2. Sortants à chaud qui restent.
  const enPlace = actifs
    .filter((s) => !s.epingle && s.etat === 'a_la_une' && s.piste === 'chaud')
    .filter((s) => {
      const parlementRecent = !!s.dernierSignalParlement && t - s.dernierSignalParlement.getTime() <= SEUILS.sansParlementMaxMs;
      return parlementRecent && (s.chaleur >= SEUILS.sortie || age(s) < SEUILS.dureeMinChaudMs);
    })
    .sort((a, b) => comparer(a, b));
  chauds.push(...enPlace);

  // 3. Entrants, du plus chaud au moins chaud.
  const entrants = actifs
    .filter((s) => !chauds.includes(s) && entreAChaud(s))
    .sort((a, b) => comparer(a, b));
  for (const e of entrants) {
    if (chauds.length < SEUILS.placesChaud) {
      chauds.push(e);
      continue;
    }
    // Places pleines : déloger le plus faible des délogeables.
    const delogeables = chauds
      .filter((s) => !s.epingle && enPlace.includes(s) && age(s) >= SEUILS.dureeMinChaudMs)
      .sort((a, b) => comparer(b, a));
    const faible = delogeables[0];
    if (faible && e.chaleur >= faible.chaleur * SEUILS.facteurEviction) {
      chauds.splice(chauds.indexOf(faible), 1, e);
    }
  }
  // Les épinglés peuvent dépasser le nombre de places ; jamais les autres.
  const retenusChaud = new Set(chauds.slice(0, Math.max(SEUILS.placesChaud, chauds.filter((s) => s.epingle).length)));

  // 4. Le fond : le sortant s'il est encore latent, sinon le plus chaud des latents.
  const fondEnPlace = actifs.find(
    (s) =>
      !retenusChaud.has(s) &&
      s.etat === 'a_la_une' &&
      s.piste === 'fond' &&
      (s.eligibleFond || age(s) < SEUILS.dureeMinFondMs),
  );
  const fond =
    fondEnPlace ??
    actifs
      .filter((s) => !retenusChaud.has(s) && s.eligibleFond)
      .sort((a, b) => comparer(a, b, 'chaleurFond'))[0];

  for (const s of sujets) {
    const aChaud = retenusChaud.has(s);
    const deFond = !aChaud && s === fond;
    if (aChaud || deFond) {
      const piste: Piste = aChaud ? 'chaud' : 'fond';
      // Passer du fond au chaud (ou l'inverse) n'est pas une nouvelle entrée.
      const dejaLa = s.etat === 'a_la_une';
      decisions.set(s.cle, { etat: 'a_la_une', piste, entreeUne: dejaLa && s.entreeUne ? s.entreeUne : maintenant, sortieUne: null });
      continue;
    }
    if (s.etat === 'a_la_une') {
      decisions.set(s.cle, { etat: 'en_retrait', piste: null, entreeUne: s.entreeUne, sortieUne: maintenant });
      continue;
    }
    // Archivé sans signal depuis longtemps ; un archivé qui reçoit de nouveaux
    // signaux redevient candidat.
    const inactif = t - s.dernierSignal.getTime() > SEUILS.archivageMs;
    decisions.set(s.cle, {
      etat: inactif ? 'archive' : s.etat === 'archive' ? 'candidat' : s.etat,
      piste: null,
      entreeUne: s.entreeUne,
      sortieUne: null,
    });
  }
  return decisions;
}

// -----------------------------------------------------------------------------
// Vecteurs : histoires et rattachement
// -----------------------------------------------------------------------------

export function normer(v: ArrayLike<number>): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i]! * v[i]!;
  const k = Math.sqrt(n) || 1;
  return Float32Array.from(v, (x) => x / k);
}

/** Produit scalaire : le cosinus de deux vecteurs normés. */
export function cosinus(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

/**
 * Regroupe des articles en histoires : chaque article, du plus ancien au plus
 * récent, rejoint l'histoire dont le centre est le plus proche s'il dépasse le
 * seuil, sinon en ouvre une. Déterministe pour un ordre d'entrée donné ; la
 * clé d'une histoire est celle de son premier article.
 */
export function regrouperHistoires<T extends { cle: string; date: Date; vecteur: Float32Array }>(
  articles: T[],
  seuil: number = RATTACHEMENT.seuilHistoire,
): { cle: string; articles: T[]; centre: Float32Array }[] {
  const tries = [...articles].sort((a, b) => a.date.getTime() - b.date.getTime() || (a.cle < b.cle ? -1 : 1));
  const histoires: { cle: string; articles: T[]; somme: Float32Array; centre: Float32Array }[] = [];
  for (const a of tries) {
    let meilleure: (typeof histoires)[number] | null = null;
    let meilleurScore = -Infinity;
    for (const h of histoires) {
      const s = cosinus(a.vecteur, h.centre);
      if (s > meilleurScore) {
        meilleurScore = s;
        meilleure = h;
      }
    }
    if (meilleure && meilleurScore >= seuil) {
      meilleure.articles.push(a);
      for (let i = 0; i < a.vecteur.length; i++) meilleure.somme[i]! += a.vecteur[i]!;
      meilleure.centre = normer(meilleure.somme);
    } else {
      histoires.push({ cle: a.cle, articles: [a], somme: Float32Array.from(a.vecteur), centre: a.vecteur });
    }
  }
  return histoires.map(({ cle, articles: liste, centre }) => ({ cle, articles: liste, centre }));
}

export interface Voisin {
  cle: string;
  similarite: number;
}

/** Les `k` textes les plus proches, du plus proche au moins proche (égalités : par clé). */
export function plusProches(
  vecteur: Float32Array,
  textes: { cle: string; vecteur: Float32Array }[],
  k: number = RATTACHEMENT.voisins,
): Voisin[] {
  const meilleurs: Voisin[] = [];
  for (const t of textes) {
    const s = cosinus(vecteur, t.vecteur);
    if (meilleurs.length < k || s > meilleurs[meilleurs.length - 1]!.similarite) {
      meilleurs.push({ cle: t.cle, similarite: s });
      meilleurs.sort((a, b) => b.similarite - a.similarite || (a.cle < b.cle ? -1 : 1));
      if (meilleurs.length > k) meilleurs.pop();
    }
  }
  return meilleurs.map((v) => ({ cle: v.cle, similarite: Math.round(v.similarite * 10_000) / 10_000 }));
}

/** Le texte retenu : le plus proche, s'il passe le seuil et devance net le deuxième. */
export function retenir(voisins: Voisin[], seuil: number, marge: number = RATTACHEMENT.marge): Voisin | null {
  const [premier, second] = voisins;
  if (!premier || premier.similarite < seuil) return null;
  if (second && premier.similarite - second.similarite < marge) return null;
  return premier;
}

// -----------------------------------------------------------------------------
// Ordre du jour et libellés
// -----------------------------------------------------------------------------

/** Les points d'un ordre du jour (pendant de `pointsDeLOrdreDuJour`, apps/web/lib/agenda.ts). */
export function pointsDeLOrdreDuJour(odj: string | null | undefined): string[] {
  if (!odj) return [];
  const vus = new Set<string>();
  const points: string[] = [];
  for (const brut of odj.split(/\r\n|\r|\n|\s\|\s/)) {
    const p = brut.replace(/^[\s\-–—•·.*]+/, '').replace(/\s+/g, ' ').trim();
    const cle = normaliser(p);
    if (p.length <= 1 || vus.has(cle)) continue;
    vus.add(cle);
    points.push(p);
  }
  return points;
}

/** Minuscules, sans accents ni ponctuation superflue. */
export function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Les points qui ne portent sur aucun texte : on ne les rapproche de rien. Le
 * libellé ENTIER doit correspondre (ancré au début et à la fin) : on ne
 * cherche pas un mot au milieu d'un libellé.
 */
const POINTS_GENERIQUES = [
  /^questions? (au gouvernement|d'actualite au gouvernement|d'actualite|orales sans debat|orales)$/,
  /^(ordre du jour|fixation de l'ordre du jour|suite de l'ordre du jour|eventuellement,? suite de l'ordre du jour)$/,
  /^(explications de vote|explications de vote et vote|vote solennel|scrutin public solennel)$/,
  /^(ouverture|cloture|suspension|reprise) de (la )?(seance|session)$/,
];

export function pointGenerique(point: string): boolean {
  const n = normaliser(point).replace(/[.;:]+$/, '');
  return POINTS_GENERIQUES.some((r) => r.test(n));
}

/** Slug d'URL : minuscules, sans accents, tirets, 80 caractères au plus. */
export function slugifier(texte: string): string {
  const s = normaliser(texte)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return s || 'sujet';
}
