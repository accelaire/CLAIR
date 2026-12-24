// =============================================================================
// Mot pour mot : la règle, sans base ni réseau
// =============================================================================
//
// Quels passages d'une déclaration HATVP (`objet`, `observation`) se retrouvent
// dans un amendement (dispositif, exposé) déposé pendant l'exercice déclaré ?
// Pas d'IA : des suites de 8 mots identiques, réunies en passages.
//
// La longueur ne prouve rien si le passage est banal : « au 31 décembre 2025 au
// sens de l'article L. 233-3 du code de commerce » fait seize mots et ne désigne
// personne. On compte donc les mots hors titres de lois, renvois et dates, et
// combien d'organisations et de dossiers emploient le passage.
//
// La règle ne donne que des CANDIDATS. Un passage commun ne dit ni le sens ni la
// mesure : seule la relecture publie (`relecture-concordances.ts`).
//
// L'idée vient de Wiki-Lobby (lobby.lexmachine.net). Portée du script qui a donné
// la livraison du 24/12/2026 (v1) : avec sa liste de titres, 1 434 de ses 1 436
// couples, les 2 autres étant à cheval sur deux champs. La v2 s'en écarte deux
// fois : tous les passages d'un couple sont jugés, et non le seul plus long,
// souvent un titre de loi ; et un titre se reconnaît à 6 mots de suite, non 4.
//
// Toute modification change les candidats : incrémenter METHODE_CONCORDANCES.
// =============================================================================

/** Version de la règle, écrite sur chaque candidat. */
export const METHODE_CONCORDANCES = 'mots8-hatvp-v2';

const N = 8;
/** Une suite plus fréquente que cela dans les amendements est une formule. */
const OCCURRENCES_MAX = 400;
/** Seuils de candidature : l'un ou l'autre suffit. */
const SEUILS = [
  { motsPropres: 16, organisations: 8, dossiers: 8 },
  { motsPropres: 14, organisations: 3, dossiers: 3 },
] as const;
const MOTS_MIN = Math.min(...SEUILS.map((s) => s.motsPropres));

// -----------------------------------------------------------------------------
// Mots
// -----------------------------------------------------------------------------

const MOT = /[\p{L}\p{N}]+/gu;
const plies = new Map<string, string>();

/**
 * Minuscules sans accents, à longueur constante : une position dans le texte
 * plié est la même dans le texte d'origine, dont on cite le passage exact.
 */
export function plier(texte: string): string {
  return texte
    .replace(/[\u0080-\uffff]/g, (c) => {
      let p = plies.get(c);
      if (p === undefined) {
        const minuscule = c.normalize('NFD').charAt(0).toLowerCase();
        plies.set(c, (p = minuscule.length === 1 ? minuscule : c));
      }
      return p;
    })
    .toLowerCase();
}

/** Le passage qui va du mot `debut` au mot `debut + nb - 1`, tel qu'écrit, espaces réduites. */
export function extraire(texte: string, debut: number, nb: number): string {
  let rang = 0;
  let de = 0;
  for (const m of plier(texte).matchAll(MOT)) {
    if (rang === debut) de = m.index;
    if (rang === debut + nb - 1) return texte.slice(de, m.index + m[0].length).split(/\s+/).join(' ');
    rang++;
  }
  throw new Error(`Passage hors du texte (mots ${debut} à ${debut + nb - 1} sur ${rang})`);
}

/** Titre de loi, renvoi d'article ou de code, date : ce qui se recopie sans rien dire de la mesure. */
const REFERENCE = new RegExp(
  [
    String.raw`(?:projet de loi|proposition de loi|loi|ordonnance|decret|directive|reglement)(?: organique| constitutionnelle)?(?: \(?[a-z]{2,4}\)?)?(?: n[o°]? ?[\d\- /]+)?(?: du \d+(?:er)? [a-z]+ \d{4})?,? (?:portant|relatif|relative|visant|pour|de finances|de financement|tendant)[^.;:»\n]*`,
    String.raw`^portant [^.;:»\n]*`,
    String.raw`(?:articles?|l\.|r\.|d\.) ?[lrd]?\.? ?[\d\-]+(?: (?:a|et|ou) [lrd\. \d\-]+)?`,
    String.raw`(?:du|le|au) (?:meme )?code (?:general )?(?:des|du|de la|de l.)?[^,.;:]{0,45}`,
    String.raw`\d+(?:er)? (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre) \d{4}`,
  ].join('|'),
  'g',
);

/**
 * Mots de suite qu'il faut partager avec un titre pour y voir ce titre. À 4, des
 * suites banales (« pour les entreprises qui ») passaient pour des titres de loi
 * et cachaient de vraies mesures.
 */
const TITRE = 6;
const suiteDeTitre = (m: readonly string[], i: number): string => m.slice(i, i + TITRE).join(' ');

/** Toutes les suites de mots des titres de lois : elles ne comptent pas comme des mots propres. */
export function suitesDesTitres(titres: Iterable<string>): Set<string> {
  const s = new Set<string>();
  for (const t of titres) {
    const m = plier(t).match(MOT) ?? [];
    for (let i = 0; i + TITRE <= m.length; i++) s.add(suiteDeTitre(m, i));
  }
  return s;
}

/** Mots du passage, hors titres de lois, renvois et dates. */
export function compterMotsPropres(passage: string, titres: ReadonlySet<string>): number {
  const m = plier(passage).replace(REFERENCE, ' ¦ ').match(MOT) ?? [];
  const pris = new Set<number>();
  for (let i = 0; i + TITRE <= m.length; i++) if (titres.has(suiteDeTitre(m, i))) for (let j = i; j < i + TITRE; j++) pris.add(j);
  return m.length - pris.size;
}

// -----------------------------------------------------------------------------
// Rapprochement
// -----------------------------------------------------------------------------

export interface Fiche {
  id: string;
  organisation: string;
  objet: string;
  observation: string | null;
  /** Exercice déclaré, AAAA-MM-JJ, bornes comprises. */
  debut: string;
  fin: string;
}

export interface TexteAmendement {
  id: string;
  /** AAAA-MM-JJ */
  dateDepot: string | null;
  dossierId: string | null;
  dispositif: string | null;
  expose: string | null;
}

type ChampHatvp = 'objet' | 'observation';
type ChampAmendement = 'dispositif' | 'expose';
const CHAMPS_HATVP: readonly ChampHatvp[] = ['objet', 'observation'];
const CHAMPS_AMENDEMENT: readonly ChampAmendement[] = ['dispositif', 'expose'];

export interface Candidat {
  activiteId: string;
  amendementId: string;
  champHatvp: ChampHatvp;
  passageHatvp: string;
  champAmendement: ChampAmendement;
  /** Rang du premier mot dans le champ de l'amendement : `extraire(texte, debut, mots)` rend le passage. */
  debut: number;
  mots: number;
  motsPropres: number;
  /** Organisations qui déclarent ce passage, et dossiers où il apparaît (la suite la plus rare fait foi). */
  nbOrganisations: number;
  nbDossiers: number;
}

/** Tableau d'entiers qui grandit : des millions de positions, sans un objet par position. */
class Entiers {
  private t = new Int32Array(1 << 16);
  longueur = 0;
  ajouter(x: number): void {
    if (this.longueur === this.t.length) {
      const plus = new Int32Array(this.t.length * 2);
      plus.set(this.t);
      this.t = plus;
    }
    this.t[this.longueur++] = x;
  }
  lire(i: number): number {
    return this.t[i]!;
  }
}

/** Empreinte de 53 bits de la suite de N mots qui commence à `i`. */
function empreinte(mots: Int32Array, i: number): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let j = i; j < i + N; j++) {
    a = Math.imul(a ^ mots[j]!, 2654435761);
    a ^= a >>> 15;
    b = Math.imul(b ^ mots[j]!, 1597334677);
    b ^= b >>> 13;
  }
  return (b & 0x1fffff) * 4294967296 + (a >>> 0);
}

/** Les numéros rangés par suite : ceux de la suite `s` vont de `bornes[s]` à `bornes[s + 1]`. */
function ranger(suites: Entiers, nbSuites: number): { bornes: Int32Array; rangs: Int32Array } {
  const bornes = new Int32Array(nbSuites + 1);
  for (let i = 0; i < suites.longueur; i++) bornes[suites.lire(i) + 1]!++;
  for (let s = 0; s < nbSuites; s++) bornes[s + 1]! += bornes[s]!;
  const suivant = bornes.slice();
  const rangs = new Int32Array(suites.longueur);
  for (let i = 0; i < suites.longueur; i++) rangs[suivant[suites.lire(i)]!++] = i;
  return { bornes, rangs };
}

/**
 * Les couples à relire. Les amendements arrivent par lots et ne sont pas gardés
 * en mémoire : seules le sont les positions des suites aussi déclarées à la HATVP.
 */
export async function chercherCandidats(
  fiches: readonly Fiche[],
  amendements: AsyncIterable<readonly TexteAmendement[]>,
  titres: Iterable<string>,
): Promise<{ candidats: Candidat[]; amendementsLus: number; passages: number }> {
  const vocabulaire = new Map<string, number>();
  const numeroDeSuite = new Map<number, number>();
  // Une ligne par suite déclarée : son numéro, sa fiche et son champ, son rang dans le champ.
  const hSuite = new Entiers();
  const hChamp = new Entiers(); // 2 × fiche + champ
  const hRang = new Entiers();
  const debutDuChamp = new Int32Array(fiches.length * 2);
  fiches.forEach((f, i) => {
    CHAMPS_HATVP.forEach((champ, c) => {
      debutDuChamp[2 * i + c] = hSuite.longueur;
      const m = Int32Array.from(plier(f[champ] ?? '').match(MOT) ?? [], (w) => {
        let v = vocabulaire.get(w);
        if (v === undefined) vocabulaire.set(w, (v = vocabulaire.size + 1));
        return v;
      });
      for (let r = 0; r + N <= m.length; r++) {
        const e = empreinte(m, r);
        let s = numeroDeSuite.get(e);
        if (s === undefined) numeroDeSuite.set(e, (s = numeroDeSuite.size));
        hSuite.ajouter(s);
        hChamp.ajouter(2 * i + c);
        hRang.ajouter(r);
      }
    });
  });

  const aSuite = new Entiers();
  const aChamp = new Entiers(); // 2 × amendement + champ
  const aRang = new Entiers();
  const lus: { id: string; date: string; dossier: number }[] = [];
  const dossiers = new Map<string | null, number>();
  for await (const lot of amendements) {
    for (const a of lot) {
      let dossier = dossiers.get(a.dossierId);
      if (dossier === undefined) dossiers.set(a.dossierId, (dossier = dossiers.size));
      const i = lus.push({ id: a.id, date: a.dateDepot ?? '', dossier }) - 1;
      CHAMPS_AMENDEMENT.forEach((champ, c) => {
        // 0 : un mot qu'aucune fiche n'emploie, donc aucune suite commune ne le contient.
        const m = Int32Array.from(plier(a[champ] ?? '').match(MOT) ?? [], (w) => vocabulaire.get(w) ?? 0);
        let connus = 0;
        for (let k = 0; k < m.length; k++) {
          connus = m[k] === 0 ? 0 : connus + 1;
          if (connus < N) continue;
          const s = numeroDeSuite.get(empreinte(m, k - N + 1));
          if (s === undefined) continue;
          aSuite.ajouter(s);
          aChamp.ajouter(2 * i + c);
          aRang.ajouter(k - N + 1);
        }
      });
    }
  }

  const h = ranger(hSuite, numeroDeSuite.size);
  const a = ranger(aSuite, numeroDeSuite.size);
  const distincts = (r: typeof h, valeur: (i: number) => string | number) => {
    const connus = new Map<number, number>();
    return (s: number): number => {
      let n = connus.get(s);
      if (n === undefined) {
        const vus = new Set<string | number>();
        for (let i = r.bornes[s]!; i < r.bornes[s + 1]!; i++) vus.add(valeur(r.rangs[i]!));
        connus.set(s, (n = vus.size));
      }
      return n;
    };
  };
  const organisationsDe = distincts(h, (i) => fiches[hChamp.lire(i) >> 1]!.organisation);
  const dossiersDe = distincts(a, (i) => lus[aChamp.lire(i) >> 1]!.dossier);

  const titresConnus = suitesDesTitres(titres);
  const propres = new Map<string, number>();
  const retenus = new Map<string, Candidat>();
  let passages = 0;

  const juger = (champH: number, rangH: number, champA: number, rangA: number, mots: number) => {
    passages++;
    let nbOrganisations = Infinity;
    let nbDossiers = Infinity;
    const premiere = debutDuChamp[champH]! + rangH;
    for (let i = premiere; i <= premiere + mots - N; i++) {
      nbOrganisations = Math.min(nbOrganisations, organisationsDe(hSuite.lire(i)));
      nbDossiers = Math.min(nbDossiers, dossiersDe(hSuite.lire(i)));
    }
    const assezRare = SEUILS.filter((s) => nbOrganisations <= s.organisations && nbDossiers <= s.dossiers);
    if (assezRare.length === 0) return;
    const fiche = fiches[champH >> 1]!;
    const champHatvp = CHAMPS_HATVP[champH & 1]!;
    const passageHatvp = extraire(fiche[champHatvp]!, rangH, mots);
    let motsPropres = propres.get(passageHatvp);
    if (motsPropres === undefined) propres.set(passageHatvp, (motsPropres = compterMotsPropres(passageHatvp, titresConnus)));
    if (!assezRare.some((s) => motsPropres! >= s.motsPropres)) return;
    const cle = `${champH >> 1}|${champA >> 1}`;
    const deja = retenus.get(cle);
    if (deja && (deja.motsPropres > motsPropres || (deja.motsPropres === motsPropres && deja.mots >= mots))) return;
    retenus.set(cle, {
      activiteId: fiche.id,
      amendementId: lus[champA >> 1]!.id,
      champHatvp,
      passageHatvp,
      champAmendement: CHAMPS_AMENDEMENT[champA & 1]!,
      debut: rangA,
      mots,
      motsPropres,
      nbOrganisations,
      nbDossiers,
    });
  };

  // Champ par champ : des suites qui se suivent au même décalage font un passage.
  // Clé : champ de la fiche et décalage. Valeur : rang de départ et dernier rang vu.
  const enCours = new Map<number, { champH: number; rangH: number; debut: number; fin: number }>();
  const DECALAGE = 2 ** 20;
  const clore = (champA: number) => {
    for (const p of enCours.values()) {
      const mots = p.fin - p.debut + N;
      if (mots >= MOTS_MIN) juger(p.champH, p.rangH, champA, p.debut, mots);
    }
    enCours.clear();
  };
  for (let i = 0; i < aSuite.longueur; i++) {
    const champA = aChamp.lire(i);
    if (i > 0 && champA !== aChamp.lire(i - 1)) clore(aChamp.lire(i - 1));
    const s = aSuite.lire(i);
    if (a.bornes[s + 1]! - a.bornes[s]! > OCCURRENCES_MAX) continue;
    const date = lus[champA >> 1]!.date;
    const rangA = aRang.lire(i);
    for (let j = h.bornes[s]!; j < h.bornes[s + 1]!; j++) {
      const ligne = h.rangs[j]!;
      const champH = hChamp.lire(ligne);
      const fiche = fiches[champH >> 1]!;
      if (date < fiche.debut || date > fiche.fin) continue;
      const rangH = hRang.lire(ligne);
      const cle = champH * DECALAGE + (rangH - rangA + DECALAGE / 2);
      const p = enCours.get(cle);
      if (p && p.fin === rangA - 1) {
        p.fin = rangA;
      } else {
        if (p && p.fin - p.debut + N >= MOTS_MIN) juger(p.champH, p.rangH, champA, p.debut, p.fin - p.debut + N);
        enCours.set(cle, { champH, rangH, debut: rangA, fin: rangA });
      }
    }
  }
  if (aSuite.longueur > 0) clore(aChamp.lire(aSuite.longueur - 1));

  return { candidats: [...retenus.values()], amendementsLus: lus.length, passages };
}
