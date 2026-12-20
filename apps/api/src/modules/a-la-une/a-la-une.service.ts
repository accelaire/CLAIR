// =============================================================================
// « À la une au Parlement » : lecture des sujets désignés par l'ingestion
// =============================================================================
//
// L'ingestion (`services/ingestion/src/workers/a-la-une/`) choisit les sujets à
// la une par un score déterministe et fait rédiger un titre et un chapô. Ce
// service ne choisit rien : il lit ce qui est à la une et y ajoute les chiffres
// de la base (dernier vote, prochaine séance, presse), jamais écrits par l'IA.
// =============================================================================

import { Prisma, type PrismaClient } from '@prisma/client';
import { debutDuJourAParis } from '../../utils/jour-paris';

const JOUR = 24 * 3600 * 1000;

export const A_LA_UNE = {
  /** Fenêtre du dernier vote affiché */
  joursVote: 30,
  /** Fenêtre de la presse comptée et listée */
  joursPresse: 3,
  /** Articles listés par sujet, un par média */
  articlesMax: 5,
} as const;

/** Les modes de rattachement d'un article de presse qu'on affiche : vu par le juge, ou par identifiant. */
export const RATTACHEMENTS_AFFICHES = ['juge', 'identifiant'] as const;

export interface DossierDuSujet {
  uid: string;
  titre: string;
  chambre: 'assemblee' | 'senat';
}

export interface DernierVote {
  numero: number;
  chambre: string;
  session: string;
  date: string;
  titre: string;
  sort: string;
  pour: number;
  contre: number;
  abstention: number;
  /** Motion de censure (seuls les votes « pour » comptent) ; sinon vote sur l'ensemble du texte */
  censure: boolean;
}

export interface ProchaineSeance {
  date: string;
  libelle: string;
  chambre: 'assemblee' | 'senat';
}

export interface ArticleDePresse {
  titre: string;
  media: string | null;
  url: string;
  date: string;
}

export interface SujetALaUne {
  slug: string;
  piste: 'chaud' | 'fond';
  epingle: boolean;
  /** Intitulé déterministe du sujet (celui du sujet ou du dossier de CLAIR) */
  intitule: string;
  /** Titre et chapô rédigés par IA ; null si le texte a été refusé ou pas encore écrit */
  titre: string | null;
  chapo: string | null;
  ia: { modele: string; genereLe: string } | null;
  entreeUne: string | null;
  sujets: { slug: string; titre: string }[];
  dossiers: DossierDuSujet[];
  dernierVote: DernierVote | null;
  prochaineSeance: ProchaineSeance | null;
  presse: { medias: number; articles: ArticleDePresse[] };
}

export interface ALaUneReponse {
  /** Fin du dernier passage de l'ingestion */
  misAJour: string | null;
  /** La presse a-t-elle pu être lue au dernier passage ? */
  presseDisponible: boolean;
  aChaud: SujetALaUne[];
  deFond: SujetALaUne | null;
}

/**
 * Le titre d'un dossier du Sénat (DOSLEG `loitit`) ne porte pas sa nature :
 * « pour 2027 » est le « Projet de loi de finances pour 2027 ».
 */
export function titreDuDossier(d: { titre: string; procedureLibelle: string | null }): string {
  return /^\p{Ll}/u.test(d.titre) && d.procedureLibelle ? `${d.procedureLibelle} ${d.titre}` : d.titre;
}

/**
 * La clé d'un texte : son titre sans casse, espaces ni variante d'apostrophe
 * (l'Assemblée écrit « l’antisémitisme », le Sénat « l'antisémitisme »).
 */
export function cleDuTexte(titre: string): string {
  return titre.toLocaleLowerCase('fr').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim();
}

const jourAParis = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d);

/** Le vote qui clôt l'examen d'un texte par une chambre : l'ensemble du texte, pas d'une de ses parties. */
const VOTE_FINAL = /\bensemble d(?:u|e la) (?:projet|proposition|texte)\b/iu;

/**
 * Les points de séance « Suite… » d'un texte qu'une chambre a déjà voté en
 * entier un jour d'avant (quatre jours au plus) : l'agenda, publié des semaines
 * plus tôt, garde parfois une suite devenue sans objet. Même règle que les faits
 * de la rédaction (`seancesDepassees`, services/ingestion, redaction.ts).
 */
export function seancesDepassees(
  points: { cle: string; date: Date; libelle: string }[],
  finals: { chambre: string; date: Date; titre: string }[],
): Set<string> {
  const votes = finals.filter((v) => VOTE_FINAL.test(v.titre));
  const depassees = new Set<string>();
  for (const p of points) {
    if (!/^suite\b/iu.test(p.libelle.trim())) continue;
    const chambre = chambreDuPoint(p.cle);
    const jour = jourAParis(p.date);
    if (votes.some((v) => v.chambre === chambre && jourAParis(v.date) < jour && p.date.getTime() - v.date.getTime() <= 4 * JOUR)) {
      depassees.add(p.cle);
    }
  }
  return depassees;
}

/** Ordre d'affichage, total : chaleur décroissante, puis entrée à la une, puis clé (comme l'ingestion). */
export function comparerSujets(
  a: { chaleur: number; entreeUne: Date | null; cle: string },
  b: { chaleur: number; entreeUne: Date | null; cle: string },
): number {
  return (
    b.chaleur - a.chaleur ||
    (a.entreeUne?.getTime() ?? Infinity) - (b.entreeUne?.getTime() ?? Infinity) ||
    (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0)
  );
}

/** La chambre d'un point d'ordre du jour, d'après la réunion d'où il vient. */
export function chambreDuPoint(cle: string): 'assemblee' | 'senat' {
  return cle.startsWith('SENAT') ? 'senat' : 'assemblee';
}

/** Un article par média, le plus récent d'abord ; tri total. */
export function articlesParMedia(
  signaux: { libelle: string; media: string | null; url: string | null; date: Date; cle: string }[],
  max: number,
): ArticleDePresse[] {
  const tries = [...signaux]
    .filter((s) => s.url)
    .sort((a, b) => b.date.getTime() - a.date.getTime() || (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0));
  const vus = new Set<string>();
  const articles: ArticleDePresse[] = [];
  for (const s of tries) {
    const media = (s.media ?? '').trim().toLowerCase();
    if (media && vus.has(media)) continue;
    if (media) vus.add(media);
    articles.push({ titre: s.libelle, media: s.media, url: s.url!, date: s.date.toISOString() });
    if (articles.length >= max) break;
  }
  return articles;
}

export class ALaUneService {
  constructor(private readonly prisma: PrismaClient) {}

  async lire(maintenant = new Date()): Promise<ALaUneReponse> {
    const [passage, sujets] = await Promise.all([
      this.prisma.unePassage.findFirst({
        where: { fin: { not: null } },
        orderBy: [{ debut: 'desc' }, { id: 'asc' }],
        select: { fin: true, presse: true },
      }),
      this.prisma.uneSujet.findMany({
        where: { etat: 'a_la_une', masque: false, piste: { in: ['chaud', 'fond'] } },
        select: {
          id: true, cle: true, slug: true, intitule: true, piste: true, epingle: true, chaleur: true, chaleurFond: true,
          entreeUne: true, titreIA: true, chapoIA: true, iaModele: true, iaGeneratedAt: true,
          entites: {
            select: {
              role: true,
              sujet: { select: { slug: true, label: true } },
              dossier: { select: { id: true, uid: true, titre: true, procedureLibelle: true } },
            },
          },
        },
      }),
    ]);

    const complets = await Promise.all(sujets.map((s) => this.completer(s, maintenant)));
    const chaud = sujets
      .map((s, i) => ({ s, sortie: complets[i]! }))
      .filter((x) => x.s.piste === 'chaud')
      .sort((a, b) => comparerSujets(a.s, b.s))
      .map((x) => x.sortie);
    const fond = sujets
      .map((s, i) => ({ s: { ...s, chaleur: s.chaleurFond }, sortie: complets[i]! }))
      .filter((x) => x.s.piste === 'fond')
      .sort((a, b) => comparerSujets(a.s, b.s))
      .map((x) => x.sortie);

    return {
      misAJour: passage?.fin?.toISOString() ?? null,
      presseDisponible: passage ? passage.presse === 'ok' : false,
      aChaud: chaud,
      deFond: fond[0] ?? null,
    };
  }

  private async completer(
    s: {
      id: string; slug: string; intitule: string; piste: string | null; epingle: boolean; entreeUne: Date | null;
      titreIA: string | null; chapoIA: string | null; iaModele: string | null; iaGeneratedAt: Date | null;
      entites: {
        role: string;
        sujet: { slug: string; label: string } | null;
        dossier: { id: string; uid: string; titre: string; procedureLibelle: string | null } | null;
      }[];
    },
    maintenant: Date,
  ): Promise<SujetALaUne> {
    const principalD = (e: { role: string }) => (e.role === 'principal' ? 0 : 1);
    const entites = [...s.entites].sort((a, b) => principalD(a) - principalD(b));
    const dossiers = entites.flatMap((e) => (e.dossier ? [e.dossier] : []));
    const idsDossiers = [...new Set(dossiers.map((d) => d.id))];

    const aujourdhui = debutDuJourAParis(maintenant);
    const [vote, seances, finals, presse] = await Promise.all([
      this.dernierVote(idsDossiers, maintenant),
      this.prisma.uneSignal.findMany({
        where: { uneSujetId: s.id, famille: 'seance', date: { gte: aujourdhui } },
        orderBy: [{ date: 'asc' }, { cle: 'asc' }],
        take: 10,
        select: { cle: true, date: true, libelle: true },
      }),
      idsDossiers.length
        ? this.prisma.scrutin.findMany({
            where: { dossierId: { in: idsDossiers }, natureVote: 'ensemble', date: { gte: new Date(aujourdhui.getTime() - 5 * JOUR) } },
            select: { chambre: true, date: true, titre: true },
          })
        : Promise.resolve([]),
      // Seuls les articles validés par le juge sont montrés (et comptés) : un
      // article rattaché par la seule similarité, faute de budget du juge, peut
      // parler du budget d'un autre pays (Bénin, Turquie, le 20/12/2026). Il
      // compte dans la chaleur et sera jugé au passage suivant.
      this.prisma.uneSignal.findMany({
        where: {
          uneSujetId: s.id, famille: 'presse', rattachement: { in: [...RATTACHEMENTS_AFFICHES] },
          date: { gte: new Date(maintenant.getTime() - A_LA_UNE.joursPresse * JOUR) },
        },
        select: { cle: true, libelle: true, media: true, url: true, date: true },
      }),
    ]);

    const depassees = seancesDepassees(seances, finals);
    const seance = seances.find((p) => !depassees.has(p.cle)) ?? null;

    const titresVus = new Set<string>();
    return {
      slug: s.slug,
      piste: s.piste === 'fond' ? 'fond' : 'chaud',
      epingle: s.epingle,
      intitule: s.intitule,
      titre: s.titreIA && s.chapoIA ? s.titreIA : null,
      chapo: s.titreIA && s.chapoIA ? s.chapoIA : null,
      ia: s.titreIA && s.chapoIA && s.iaModele && s.iaGeneratedAt ? { modele: s.iaModele, genereLe: s.iaGeneratedAt.toISOString() } : null,
      entreeUne: s.entreeUne?.toISOString() ?? null,
      sujets: entites.flatMap((e) => (e.sujet ? [{ slug: e.sujet.slug, titre: e.sujet.label }] : [])),
      // Un même texte a souvent deux dossiers (Assemblée et Sénat) : un lien par texte et par chambre.
      dossiers: dossiers
        .map((d) => ({ uid: d.uid, titre: titreDuDossier(d), chambre: d.uid.startsWith('SENAT-') ? ('senat' as const) : ('assemblee' as const) }))
        .filter((d) => {
          const cle = `${d.chambre}:${cleDuTexte(d.titre)}`;
          return titresVus.has(cle) ? false : (titresVus.add(cle), true);
        }),
      dernierVote: vote,
      prochaineSeance: seance ? { date: seance.date.toISOString(), libelle: seance.libelle, chambre: chambreDuPoint(seance.cle) } : null,
      presse: {
        medias: new Set(presse.map((p) => (p.media ?? p.url ?? p.cle).trim().toLowerCase())).size,
        articles: articlesParMedia(presse, A_LA_UNE.articlesMax),
      },
    };
  }

  /**
   * Le dernier vote qui dit où en est le texte : vote sur l'ensemble, ou motion
   * de censure déposée en réponse à un 49.3 sur le texte. Les votes d'articles,
   * d'amendements et les motions de procédure (renvoi en commission, rejet
   * préalable) n'en sont pas : « rejeté par 99 voix pour » ferait croire au
   * rejet du texte.
   */
  private async dernierVote(idsDossiers: string[], maintenant: Date): Promise<DernierVote | null> {
    if (idsDossiers.length === 0) return null;
    const v = await this.prisma.scrutin.findFirst({
      where: {
        date: { gte: new Date(maintenant.getTime() - A_LA_UNE.joursVote * JOUR), lte: maintenant },
        OR: [
          { dossierId: { in: idsDossiers }, natureVote: 'ensemble' },
          { dossierId: { in: idsDossiers }, motionCensure: { isNot: null } },
          { motionCensure: { engagement: { dossierTexteId: { in: idsDossiers } } } },
        ],
      } satisfies Prisma.ScrutinWhereInput,
      orderBy: [{ date: 'desc' }, { numero: 'desc' }, { id: 'asc' }],
      select: {
        numero: true, chambre: true, session: true, date: true, titre: true, sort: true,
        nombrePour: true, nombreContre: true, nombreAbstention: true, motionCensure: { select: { id: true } },
      },
    });
    if (!v) return null;
    return {
      numero: v.numero,
      chambre: v.chambre,
      session: v.session,
      date: v.date.toISOString(),
      titre: v.titre,
      sort: v.sort,
      pour: v.nombrePour,
      contre: v.nombreContre,
      abstention: v.nombreAbstention,
      censure: v.motionCensure !== null,
    };
  }
}
