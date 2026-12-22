import { preprocessTitle } from './preprocess-scrutin';
import { cosineSimilarity, TfidfVectorizer } from './tfidf';

/** `procedureParlementaire.code` des projets et propositions de loi organique. */
export const PROCEDURE_LOI_ORGANIQUE = '5';

/** Ressemblance minimale entre le libellé du scrutin et le titre du dossier. */
export const RESSEMBLANCE_MINIMALE = 0.3;

export interface ScrutinSansDossier {
  id: string;
  titre: string;
  /** Jour du vote, `YYYY-MM-DD`. */
  jour: string;
}

export interface DossierEnSeance {
  id: string;
  titre: string;
  procedureCode: string | null;
  /** Jours où l'Assemblée a débattu du dossier ou l'a voté, `YYYY-MM-DD`. */
  jours: ReadonlySet<string>;
}

/**
 * Retire les précisions entre parenthèses : « l'article 4 du projet de loi de
 * finances pour 2013 (abaissement du plafond du quotient familial) » parle du
 * budget, et la précision, absente du titre du dossier, noyait la ressemblance.
 * Une parenthèse jamais refermée (libellé coupé) va jusqu'à la fin.
 */
export function sansPrecisions(titre: string): string {
  return titre.replace(/\s*\([^)]*(?:\)|$)/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Dossier de chaque scrutin parmi ceux que l'Assemblée examinait le jour du vote.
 *
 * Le jour réduit le choix à quelques dossiers, et la ressemblance des titres
 * départage. Une loi organique et la loi ordinaire examinée avec elle portent le
 * même titre : le libellé dit « organique » quand, et seulement quand, le
 * dossier est de cette procédure. À ressemblance égale, le scrutin reste sans
 * dossier. Les poids des mots viennent de tous les `dossiers` donnés, y compris
 * ceux que l'Assemblée n'a jamais examinés.
 */
export function dossiersDuJourDeVote(
  scrutins: readonly ScrutinSansDossier[],
  dossiers: readonly DossierEnSeance[],
): Map<string, string> {
  const vectorizer = new TfidfVectorizer();
  const vecteursDossiers = vectorizer.fitTransform(dossiers.map((d) => preprocessTitle(d.titre)));
  const vecteursScrutins = vectorizer.transform(scrutins.map((s) => preprocessTitle(sansPrecisions(s.titre))));

  const parJour = new Map<string, number[]>();
  for (const [i, dossier] of dossiers.entries()) {
    for (const jour of dossier.jours) {
      const duJour = parJour.get(jour);
      if (duJour) duJour.push(i);
      else parJour.set(jour, [i]);
    }
  }

  const choisis = new Map<string, string>();
  for (const [i, scrutin] of scrutins.entries()) {
    const vecteur = vecteursScrutins[i];
    if (!vecteur) continue;
    const organique = /organique/i.test(scrutin.titre);
    let meilleur: { id: string; score: number; exAequo: boolean } | null = null;
    for (const j of parJour.get(scrutin.jour) ?? []) {
      const dossier = dossiers[j];
      const vecteurDossier = vecteursDossiers[j];
      if (!dossier || !vecteurDossier) continue;
      if ((dossier.procedureCode === PROCEDURE_LOI_ORGANIQUE) !== organique) continue;
      const score = cosineSimilarity(vecteur, vecteurDossier);
      if (score < RESSEMBLANCE_MINIMALE) continue;
      if (!meilleur || score > meilleur.score) meilleur = { id: dossier.id, score, exAequo: false };
      else if (score === meilleur.score) meilleur.exAequo = true;
    }
    if (meilleur && !meilleur.exAequo) choisis.set(scrutin.id, meilleur.id);
  }
  return choisis;
}
