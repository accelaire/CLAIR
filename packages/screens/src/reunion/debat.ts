import type { PriseDeParoleReunion, ScrutinDeSeance } from "@clair/data";

/**
 * Découpage d'un débat comme la séance l'a mené (reprise de `grouperParSujet` de apps/web) :
 * passages consécutifs de même sujet (texte, article, amendement), dans l'ordre de la séance.
 */
export type PassageDuDebat = {
  cle: string;
  /** Intertitre sans le texte (« Article 2 · Amendement n° 512 »), `null` si rien n'est dit. */
  sousTitre: string | null;
  /** Le texte en discussion, ou son numéro de dépôt. */
  texte: { uid: string | null; titre: string } | null;
  prises: PriseDeParoleReunion[];
};

const libelleArticle = (article: string | null) => {
  const propre = article?.trim() ?? "";
  if (propre.length === 0) return null;
  return /^article\b/i.test(propre) ? propre : `Article ${propre}`;
};

const sousTitreDe = (prise: PriseDeParoleReunion) => {
  const parties: string[] = [];
  const article = libelleArticle(prise.articleVise);
  if (article) parties.push(article);
  const amendements = prise.amendementsVises ?? [];
  if (amendements.length > 0) {
    const numeros = amendements.map((numero) => `n° ${numero}`).join(", ");
    parties.push(`${amendements.length > 1 ? "Amendements" : "Amendement"} ${numeros}`);
  }
  return parties.length > 0 ? parties.join(" · ") : null;
};

const texteDe = (prise: PriseDeParoleReunion) => {
  if (prise.dossier) return { uid: prise.dossier.uid, titre: prise.dossier.titre };
  return prise.texteNumero ? { uid: null, titre: `Texte n° ${prise.texteNumero}` } : null;
};

const cleDuSujet = (prise: PriseDeParoleReunion) =>
  `${prise.dossier?.uid ?? prise.texteNumero ?? ""}|${prise.articleVise ?? ""}|${(prise.amendementsVises ?? []).join(",")}`;

export const grouperParSujet = (prises: PriseDeParoleReunion[]): PassageDuDebat[] => {
  const passages: PassageDuDebat[] = [];
  for (const prise of prises) {
    const cle = cleDuSujet(prise);
    const dernier = passages.at(-1);
    if (dernier?.cle.startsWith(`${cle}#`)) {
      dernier.prises.push(prise);
      continue;
    }
    passages.push({
      cle: `${cle}#${passages.length}`,
      sousTitre: sousTitreDe(prise),
      texte: texteDe(prise),
      prises: [prise],
    });
  }
  return passages;
};

/** « Voici le résultat du scrutin », au Sénat précédé des délégations de vote. */
const ANNONCE_DU_RESULTAT = /r[ée]sultat du scrutin/i;

/**
 * Votes à afficher après chaque prise de parole (reprise de `placerLesVotes` de apps/web). Un vote
 * tombe après la DERNIÈRE prise qui le précède, puis descend jusqu'à l'annonce de son résultat par
 * la présidence, sans franchir une prise de fond ni une prise qui porte un autre vote. Plusieurs
 * votes au même endroit vont à leurs annonces successives, dans l'ordre de leurs numéros.
 */
export const votesApres = (prises: PriseDeParoleReunion[], scrutins: ScrutinDeSeance[]) => {
  const parId = new Map(scrutins.map((scrutin) => [scrutin.id, scrutin]));
  const derniere = new Map<string, number>();
  for (const [rang, prise] of prises.entries()) {
    for (const id of prise.scrutinIds) derniere.set(id, rang);
  }
  const parRang = new Map<number, ScrutinDeSeance[]>();
  for (const [scrutinId, rang] of derniere) {
    const scrutin = parId.get(scrutinId);
    if (scrutin) parRang.set(rang, [...(parRang.get(rang) ?? []), scrutin]);
  }
  const parPrise = new Map<string, ScrutinDeSeance[]>();
  for (const [rang, votes] of parRang) {
    votes.sort((a, b) => a.numero - b.numero);
    const annonces = annoncesApres(prises, rang, votes);
    for (const [index, vote] of votes.entries()) {
      const cible = annonces[Math.min(index, annonces.length - 1)] ?? prises[rang]?.id;
      if (cible) parPrise.set(cible, [...(parPrise.get(cible) ?? []), vote]);
    }
  }
  return parPrise;
};

/** Prises de la présidence qui annoncent le résultat de ces votes, juste après la prise `rang`. */
const annoncesApres = (prises: PriseDeParoleReunion[], rang: number, votes: ScrutinDeSeance[]) => {
  const annonces: string[] = [];
  for (const prise of prises.slice(rang + 1)) {
    const mecanique = prise.estPresidence || prise.type === "interruption";
    const autreVote = prise.scrutinIds.some((id) => !votes.some((vote) => vote.id === id));
    if (!mecanique || autreVote || annonces.length === votes.length) break;
    if (prise.estPresidence && ANNONCE_DU_RESULTAT.test(prise.contenu)) annonces.push(prise.id);
  }
  return annonces;
};
