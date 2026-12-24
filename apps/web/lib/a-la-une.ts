/**
 * « À la une au Parlement » : la réponse de `GET /a-la-une` et sa mise en mots.
 *
 * Tout ce qui est daté s'écrit en date absolue, au fuseau de Paris : l'accueil
 * est mis en cache plusieurs minutes, et un « aujourd'hui » calculé au rendu
 * serveur pourrait ne plus l'être chez le lecteur (et différer à l'hydratation).
 */

export interface ArticleALaUne {
  titre: string;
  media: string | null;
  url: string;
  date: string;
}

export interface DernierVoteALaUne {
  numero: number;
  chambre: string;
  session: string;
  date: string;
  titre: string;
  sort: string;
  pour: number;
  contre: number;
  abstention: number;
  censure: boolean;
}

export interface SujetALaUne {
  slug: string;
  piste: 'chaud' | 'fond';
  epingle: boolean;
  intitule: string;
  titre: string | null;
  chapo: string | null;
  ia: { modele: string; genereLe: string } | null;
  entreeUne: string | null;
  sujets: { slug: string; titre: string }[];
  dossiers: { uid: string; titre: string; chambre: 'assemblee' | 'senat' }[];
  dernierVote: DernierVoteALaUne | null;
  prochaineSeance: { date: string; libelle: string; chambre: 'assemblee' | 'senat' } | null;
  presse: { medias: number; articles: ArticleALaUne[] };
}

export interface ALaUneReponse {
  misAJour: string | null;
  presseDisponible: boolean;
  aChaud: SujetALaUne[];
  deFond: SujetALaUne | null;
}

/** Revalidation de l'accueil : l'API garde la une 5 min, l'ingestion la recalcule toutes les 2 h. */
export const REVALIDATE_A_LA_UNE_S = 300;

const PARIS = 'Europe/Paris';

/** « 14 décembre » (l'année seulement si ce n'est pas celle de `reference`). */
export function jourEnLettres(iso: string, reference: string | null = null): string {
  const d = new Date(iso);
  const annee = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, year: 'numeric' });
  const memeAnnee = reference !== null && annee.format(d) === annee.format(new Date(reference));
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: PARIS,
    day: 'numeric',
    month: 'long',
    ...(memeAnnee ? {} : { year: 'numeric' }),
  })
    .format(d)
    .replace(/^1 /, '1er ');
}

/** « 11 h 05 », heure de Paris. */
export function heureEnLettres(iso: string): string {
  const [h, m] = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(iso))
    .split(':');
  return `${Number(h)} h ${m}`;
}

const nombre = (n: number) => n.toLocaleString('fr-FR');

/**
 * Le résultat d'un vote, en toutes lettres. Une motion de censure ne se compte
 * qu'en voix pour : il en faut la majorité absolue des membres pour l'adopter.
 */
export function resultatDuVote(v: DernierVoteALaUne): string {
  if (v.censure) return `${v.sort === 'adopte' ? 'adoptée' : 'rejetée'}, ${nombre(v.pour)} voix pour`;
  const abst = v.abstention > 0 ? `, ${nombre(v.abstention)} abstention${v.abstention > 1 ? 's' : ''}` : '';
  return `${v.sort === 'adopte' ? 'adopté' : 'rejeté'} par ${nombre(v.pour)} voix pour, ${nombre(v.contre)} contre${abst}`;
}

/** Ce qui a été voté. */
export const objetDuVote = (v: DernierVoteALaUne) => (v.censure ? 'Motion de censure' : 'Dernier vote');

/**
 * L'intitulé du scrutin en phrase : « la deuxième partie du projet… » (AN)
 * devient « Sur la deuxième partie du projet… » ; « sur l'ensemble… » (Sénat)
 * prend sa majuscule.
 */
export function surQuoi(titre: string): string {
  const t = titre.trim();
  return /^sur\s/i.test(t) ? `S${t.slice(1)}` : `Sur ${t}`;
}

export const nomDeChambre = (chambre: string) => (chambre === 'senat' ? 'au Sénat' : "à l'Assemblée nationale");

/** Y a-t-il quelque chose à afficher ? */
export function uneNonVide(r: ALaUneReponse | null | undefined): r is ALaUneReponse {
  return !!r && (r.aChaud.length > 0 || r.deFond !== null);
}
