import { Prisma, PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { BilanGouvernements, SOURCE_BILAN, compterProjets, couvertureBilan } from './gouvernements-bilan';
import { photoMembre, selectionPhotoMembre, type PhotoMembreLue } from './photo-membre';
import { QuestionsStats, SOURCE_QUESTIONS, statsQuestions } from '../questions/questions-stats';
import {
  aDesDonnees,
  couverture,
  couvertures,
  joursCouverts,
  joursExercice,
  tableCouvertures,
  type Indicateur,
  type Intervalle,
} from './couverture';
import {
  ComparaisonRequetes,
  nombreDeChangements,
  parMois,
  part,
  questionsComparees,
  type Heritees,
} from './gouvernements-comparaison';
import { ApplicationLoisService } from '../application-lois/application-lois.service';
import { statsApplication } from '../application-lois/application-lois-stats';
import { jourAParis } from '../../utils/jour-paris';

// =============================================================================
// Gouvernements depuis 1959, postes ministériels et présidences de la
// République. Source : l'archive AMO30 de l'Assemblée nationale (organes
// GOUVERNEMENT, MINISTERE, PRESREP), relue chaque nuit, depuis Fillon I ; avant,
// le relevé des décrets de composition (data.gouv.fr, corrigé par CLAIR),
// chargé une fois. Chaque objet porte l'identifiant de la source (PO… pour un
// gouvernement ou une présidence, PM… pour un poste, PA… pour une personne ;
// HIST-… avant 2007) et les dates telles qu'elle les publie.
// =============================================================================

export const SOURCE_GOUVERNEMENTS = {
  // Le fichier porte aussi l'historique des députés : le nom dit ce qu'on y lit.
  nom: 'open data de l’Assemblée nationale, fichier « acteurs, mandats et organes » (AMO30)',
  url: 'https://data.assemblee-nationale.fr/acteurs/historique-des-deputes',
} as const;

/**
 * Source des gouvernements de 1959 à 2007 (G6, #171), chargés une fois : le
 * relevé des décrets publié sur data.gouv.fr, recoupé et corrigé par CLAIR.
 * Leurs identifiants commencent par `HIST-`.
 */
export const SOURCE_HISTORIQUE = {
  nom: 'relevé des décrets de composition du Gouvernement (« Historique des Gouvernements de la Vème République »), data.gouv.fr, corrigé par CLAIR',
  url: 'https://www.data.gouv.fr/datasets/historique-des-gouvernements-de-la-veme-republique',
} as const;

/** Un gouvernement, un poste ou un membre de l'historique d'avant 2007. */
const estHistorique = (uid: string): boolean => uid.startsWith('HIST-');

/** Une date civile de la source, sans heure ni fuseau. */
const jour = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * La chambre d'une réunion : celle de son organe, sinon celle de son
 * identifiant (`RUAN…` à l'Assemblée, `SENAT_…` et `RUSN…` au Sénat).
 */
export function chambreDeReunion(uid: string, chambreOrgane?: string | null): 'assemblee' | 'senat' {
  if (chambreOrgane === 'assemblee' || chambreOrgane === 'senat') return chambreOrgane;
  return uid.startsWith('RUAN') ? 'assemblee' : 'senat';
}
const jourOuNull = (d: Date | null): string | null => (d ? jour(d) : null);

const ROMAINS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const sansAccents = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Les mots d'une recherche, sans accents ni casse. */
const motsDeRecherche = (terme: string): string[] => sansAccents(terme).split(/[\s'’-]+/).filter(Boolean);

/**
 * Un mot de la recherche retrouvé dans un nom : en préfixe (« lec » trouve
 * « Lecornu »), sauf un numéro, qui doit être exact quand il suit un autre mot
 * (« lecornu i » ne trouve pas « Lecornu II », « valls 2 » pas un « 12 »).
 */
function motRetrouve(mot: string, mots: readonly string[], botte: readonly string[]): boolean {
  const numero = /^\d+$/.test(mot) || (mots.length > 1 && /^[ivx]+$/.test(mot));
  return botte.some((b) => (numero ? b === mot : b.startsWith(mot)));
}

/**
 * Les domaines des portefeuilles, dans l'ordre où l'on présente un
 * gouvernement. Les clés sont celles qu'écrit l'ingestion dans
 * `postes_ministeriels.domaine` (services/ingestion/…/domaines-ministeriels.ts,
 * où se trouve la règle de classement) : les deux listes vont ensemble.
 */
export const DOMAINES = [
  { cle: 'premier-ministre', libelle: 'Premier ministre' },
  { cle: 'institutions', libelle: 'Institutions et action publique' },
  { cle: 'international', libelle: 'Europe et affaires étrangères' },
  { cle: 'defense', libelle: 'Armées et anciens combattants' },
  { cle: 'interieur', libelle: 'Intérieur et sécurité' },
  { cle: 'justice', libelle: 'Justice' },
  { cle: 'economie', libelle: 'Économie, finances et entreprises' },
  { cle: 'travail', libelle: 'Travail et emploi' },
  { cle: 'solidarites', libelle: 'Solidarités, familles et égalité' },
  { cle: 'sante', libelle: 'Santé' },
  { cle: 'education', libelle: 'Éducation et jeunesse' },
  { cle: 'recherche', libelle: 'Enseignement supérieur et recherche' },
  { cle: 'culture', libelle: 'Culture' },
  { cle: 'sports', libelle: 'Sports' },
  { cle: 'ecologie', libelle: 'Écologie et énergie' },
  { cle: 'transports', libelle: 'Transports' },
  { cle: 'agriculture', libelle: 'Agriculture et alimentation' },
  { cle: 'territoires', libelle: 'Territoires, logement et ville' },
  { cle: 'outre-mer', libelle: 'Outre-mer' },
] as const;

export const selectionPersonne = {
  slug: true,
  acteurUid: true,
  civilite: true,
  prenom: true,
  nom: true,
  ...selectionPhotoMembre,
  parlementaire: { select: { slug: true, chambre: true, photoUrl: true } },
} as const;

export interface PersonneLue extends PhotoMembreLue {
  slug: string;
  acteurUid: string;
  civilite: string | null;
  prenom: string;
  nom: string;
  parlementaire: { slug: string; chambre: string; photoUrl: string | null } | null;
}

/**
 * Une personne : son slug de membre (`/gouvernements/membres/:slug`), et sa
 * fiche (avec sa photo) quand elle en a une ; sinon la photo de Wikidata et
 * son crédit, s'il y en a une (`photo`).
 */
export function personne(p: PersonneLue) {
  return {
    slug: p.slug,
    acteurUid: p.acteurUid,
    civilite: p.civilite,
    prenom: p.prenom,
    nom: p.nom,
    parlementaire: p.parlementaire
      ? { slug: p.parlementaire.slug, chambre: p.parlementaire.chambre, photoUrl: p.parlementaire.photoUrl }
      : null,
    photo: photoMembre(p, p.parlementaire !== null),
  };
}

/**
 * Le nom usuel de chaque gouvernement : celui de son Premier ministre, suivi
 * d'un chiffre romain quand ce Premier ministre en a dirigé plusieurs
 * (« Valls I », « Valls II », « Borne »). Le libellé de la source est
 * incohérent (« VALLS » puis « VALLS 2 », « LECORNU II ») et ne sert qu'au slug.
 */
export function nommerGouvernements<G extends { numero: number; premierMinistre: { acteurUid: string; nom: string } | null }>(
  gouvernements: readonly G[],
): Array<G & { nom: string }> {
  const parPremierMinistre = new Map<string, number>();
  for (const g of gouvernements) {
    if (g.premierMinistre) parPremierMinistre.set(g.premierMinistre.acteurUid, (parPremierMinistre.get(g.premierMinistre.acteurUid) ?? 0) + 1);
  }
  return gouvernements.map((g) => {
    const pm = g.premierMinistre;
    if (!pm) return { ...g, nom: '' };
    const plusieurs = (parPremierMinistre.get(pm.acteurUid) ?? 0) > 1;
    return { ...g, nom: plusieurs ? `${pm.nom} ${ROMAINS[g.numero] ?? g.numero}` : pm.nom };
  });
}

/**
 * La présidence pendant laquelle commence un gouvernement. Un gouvernement
 * peut enjamber une passation (Cazeneuve, nommé sous Hollande, finit sous
 * Macron) : seul le début compte.
 */
export function presidenceAuDebut<P extends { dateDebut: Date; dateFin: Date | null }>(
  presidences: readonly P[],
  debut: Date,
): P | null {
  const candidates = presidences.filter((p) => p.dateDebut <= debut && (p.dateFin === null || debut <= p.dateFin));
  return candidates.sort((a, b) => b.dateDebut.getTime() - a.dateDebut.getTime())[0] ?? null;
}

/**
 * Les gouvernements dont le nom usuel ou le Premier ministre répond à la
 * recherche (« Borne », « gouvernement Lecornu II », « lecornu 2 ») : chaque
 * mot doit s'y retrouver, sans accents ni casse. Ordre d'entrée conservé.
 */
export function gouvernementsRecherches<
  G extends { nom: string; slug: string; premierMinistre: { prenom: string; nom: string } | null },
>(gouvernements: readonly G[], terme: string): G[] {
  const mots = motsDeRecherche(terme).filter((m) => m !== 'gouvernement' && m !== 'gouvernements');
  if (mots.length === 0) return [];
  return gouvernements.filter((g) => {
    const pm = g.premierMinistre;
    // Le slug porte le numéro en chiffres (« lecornu-2 »), le nom en romains.
    const botte = motsDeRecherche([g.nom, g.slug, pm ? `${pm.prenom} ${pm.nom}` : ''].join(' '));
    return mots.every((m) => motRetrouve(m, mots, botte));
  });
}

export class GouvernementsService {
  // Données relues une fois par nuit.
  private readonly CACHE_TTL = 3600;
  private readonly bilan: BilanGouvernements;
  private readonly questions: QuestionsStats;
  private readonly application: ApplicationLoisService;
  private readonly comparaison: ComparaisonRequetes;

  constructor(
    private prisma: PrismaClient,
    private redis: Redis,
  ) {
    this.bilan = new BilanGouvernements(prisma);
    this.questions = new QuestionsStats(prisma);
    this.application = new ApplicationLoisService(prisma);
    this.comparaison = new ComparaisonRequetes(prisma);
  }

  /** Les gouvernements nommés (48 en décembre 2026), du plus ancien au plus récent : base de toutes les réponses. */
  private async gouvernementsNommes() {
    const [gouvernements, presidences] = await Promise.all([
      this.prisma.gouvernement.findMany({
        orderBy: [{ dateDebut: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          uid: true,
          slug: true,
          numero: true,
          dateDebut: true,
          dateFin: true,
          postes: {
            select: { rangProtocolaire: true, dateDebut: true, uid: true, membreId: true, membre: { select: selectionPersonne } },
          },
        },
      }),
      this.prisma.presidence.findMany({
        orderBy: [{ dateDebut: 'asc' }, { id: 'asc' }],
        select: {
          uid: true,
          civilite: true,
          prenom: true,
          nom: true,
          dateDebut: true,
          dateFin: true,
          acteurUid: true,
          parlementaire: { select: { slug: true, chambre: true, photoUrl: true } },
        },
      }),
    ]);
    // La page d'un président : sa fiche (François Hollande, député), sinon sa
    // page de membre du Gouvernement (Emmanuel Macron, ministre de 2014 à 2016),
    // par l'acteur de la source ; aucune pour Nicolas Sarkozy, publié sans.
    const acteurs = presidences.flatMap((p) => (p.acteurUid ? [p.acteurUid] : []));
    const membresPresidents = acteurs.length
      ? await this.prisma.membreGouvernement.findMany({
          where: { acteurUid: { in: acteurs } },
          select: { acteurUid: true, slug: true, ...selectionPhotoMembre },
        })
      : [];
    const membrePresident = new Map(membresPresidents.map((m) => [m.acteurUid, m]));

    return nommerGouvernements(
      gouvernements.map((g) => {
        // Le Premier ministre : le poste de rang 1 ouvert le premier jour du
        // gouvernement (check-quality garantit qu'il existe).
        const pm =
          g.postes
            .filter((p) => p.rangProtocolaire === 1)
            .sort(
              (a, b) =>
                Number(b.dateDebut.getTime() === g.dateDebut.getTime()) - Number(a.dateDebut.getTime() === g.dateDebut.getTime()) ||
                a.dateDebut.getTime() - b.dateDebut.getTime() ||
                a.uid.localeCompare(b.uid),
            )[0]?.membre ?? null;
        const presidence = presidenceAuDebut(presidences, g.dateDebut);
        return {
          id: g.id,
          uid: g.uid,
          slug: g.slug,
          numero: g.numero,
          dateDebut: jour(g.dateDebut),
          dateFin: jourOuNull(g.dateFin),
          enCours: g.dateFin === null,
          premierMinistre: pm ? personne(pm) : null,
          presidence: presidence
            ? {
                uid: presidence.uid,
                civilite: presidence.civilite,
                prenom: presidence.prenom,
                nom: presidence.nom,
                // Slug de membre et fiche, comme pour une personne du Gouvernement : null sans page.
                slug: (presidence.acteurUid && membrePresident.get(presidence.acteurUid)?.slug) ?? null,
                parlementaire: presidence.parlementaire
                  ? {
                      slug: presidence.parlementaire.slug,
                      chambre: presidence.parlementaire.chambre,
                      photoUrl: presidence.parlementaire.photoUrl,
                    }
                  : null,
                photo: (() => {
                  const m = presidence.acteurUid ? membrePresident.get(presidence.acteurUid) : undefined;
                  return m ? photoMembre(m, presidence.parlementaire !== null) : null;
                })(),
              }
            : null,
          nbPostes: g.postes.length,
          nbMembres: new Set(g.postes.map((p) => p.membreId)).size,
          // La civilité de la source : « Mme » ou « M. ».
          nbFemmes: new Set(g.postes.filter((p) => p.membre.civilite === 'Mme').map((p) => p.membreId)).size,
        };
      }),
    );
  }

  async getGouvernements() {
    const cacheKey = 'gouvernements:list';
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const [gouvernements, comptes] = await Promise.all([this.gouvernementsNommes(), this.bilan.comptesParGouvernement()]);
    // Le plus récent d'abord, comme on les lit.
    const result = {
      data: gouvernements.reverse().map(({ id, ...g }) => ({
        ...g,
        couverture: couvertureBilan(g.dateDebut, g.dateFin),
        // Indicateur par indicateur, d'après la table de couverture (couverture.ts).
        couvertures: couvertures([{ debut: g.dateDebut, fin: g.dateFin }]),
        // Recours au 49.3 et motions de censure ; null sans données.
        bilan: aDesDonnees('censure', g.dateDebut, g.dateFin) ? comptes.get(id) ?? { engagements: 0, motions: 0 } : null,
      })),
      source: SOURCE_GOUVERNEMENTS,
      sourceHistorique: SOURCE_HISTORIQUE,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  async getGouvernementBySlug(slug: string) {
    const cacheKey = `gouvernement:${slug}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const gouvernements = await this.gouvernementsNommes();
    const index = gouvernements.findIndex((g) => g.slug === slug);
    if (index === -1) return null;
    const { id, ...gouvernement } = gouvernements[index]!;

    const postes = await this.prisma.posteMinisteriel.findMany({
      where: { gouvernementId: id },
      // Ordre protocolaire, puis chronologique : un remaniement fait suivre
      // l'ancien titulaire du nouveau.
      orderBy: [{ rangProtocolaire: 'asc' }, { dateDebut: 'asc' }, { uid: 'asc' }],
      select: {
        uid: true,
        organeUid: true,
        qualite: true,
        qualiteAccordee: true,
        rangProtocolaire: true,
        intitule: true,
        intituleCourt: true,
        intituleComplement: true,
        domaine: true,
        dateDebut: true,
        dateFin: true,
        datePublication: true,
        membre: { select: selectionPersonne },
      },
    });

    const couverture = couvertureBilan(gouvernement.dateDebut, gouvernement.dateFin);
    // Le bilan réunit les textes et la censure : chacun se lit avec sa couverture (`couvertures`).
    const avecCensure = aDesDonnees('censure', gouvernement.dateDebut, gouvernement.dateFin);
    const avecTextes = aDesDonnees('textes', gouvernement.dateDebut, gouvernement.dateFin);
    // Chacun null hors de sa couverture (D17.7) : avant octobre 1977, la censure seule (étape 5).
    const bilan = avecCensure || avecTextes ? await this.bilan.duGouvernement(id, { censure: avecCensure, textes: avecTextes }) : null;

    const voisin = (g: (typeof gouvernements)[number] | undefined) => (g ? { slug: g.slug, nom: g.nom } : null);
    const result = {
      data: {
        ...gouvernement,
        couverture,
        couvertures: couvertures([{ debut: gouvernement.dateDebut, fin: gouvernement.dateFin }]),
        bilan,
        precedent: voisin(gouvernements[index - 1]),
        suivant: voisin(gouvernements[index + 1]),
        postes: postes.map((p) => ({
          uid: p.uid,
          organeUid: p.organeUid,
          // La qualité accordée au titulaire (« Ministre déléguée »), à défaut la qualité.
          qualite: p.qualiteAccordee ?? p.qualite,
          rangProtocolaire: p.rangProtocolaire,
          intitule: p.intitule,
          intituleCourt: p.intituleCourt,
          intituleComplement: p.intituleComplement,
          domaine: p.domaine,
          dateDebut: jour(p.dateDebut),
          dateFin: jourOuNull(p.dateFin),
          datePublication: jourOuNull(p.datePublication),
          membre: personne(p.membre),
        })),
      },
      domaines: DOMAINES,
      // La source de sa composition : le relevé des décrets avant 2007, l'AMO30 ensuite.
      source: estHistorique(gouvernement.uid) ? SOURCE_HISTORIQUE : SOURCE_GOUVERNEMENTS,
      sourceBilan: SOURCE_BILAN,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * Tous les membres du Gouvernement depuis 1959, par ordre alphabétique : leur
   * fiche quand ils en ont une, sinon leur page de membre, et leurs postes du
   * plus récent au plus ancien : la liste des ministres les filtre par domaine
   * et par gouvernement sans autre appel. Sert aussi au sitemap et aux
   * réutilisateurs qui veulent la liste sans parcourir chaque gouvernement.
   */
  async getMembres() {
    // `v2` : la forme a changé (G5) ; une réponse en cache sans `postes` ne doit pas être resservie.
    const cacheKey = 'gouvernement:membres:v2';
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const [membres, reperes] = await Promise.all([
      this.prisma.membreGouvernement.findMany({
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { slug: 'asc' }],
        select: {
          ...selectionPersonne,
          postes: {
            // Le plus récent d'abord.
            orderBy: [{ dateDebut: 'desc' }, { rangProtocolaire: 'asc' }, { uid: 'asc' }],
            select: {
              dateDebut: true,
              dateFin: true,
              domaine: true,
              qualite: true,
              qualiteAccordee: true,
              intitule: true,
              intituleCourt: true,
              gouvernementId: true,
            },
          },
        },
      }),
      this.reperesGouvernements(),
    ]);
    const result = {
      data: membres.map(({ postes, ...identite }) => {
        const enFonction = postes.some((p) => p.dateFin === null);
        const debuts = postes.map((p) => jour(p.dateDebut)).sort();
        const fins = postes.flatMap((p) => (p.dateFin ? [jour(p.dateFin)] : [])).sort();
        return {
          ...personne(identite),
          nbPostes: postes.length,
          enFonction,
          dateDebut: debuts[0] ?? null,
          // null tant qu'un poste est en cours.
          dateFin: enFonction ? null : fins.at(-1) ?? null,
          postes: postes.map((p) => ({
            qualite: p.qualiteAccordee ?? p.qualite,
            intitule: p.intitule,
            intituleCourt: p.intituleCourt,
            domaine: p.domaine,
            gouvernement: reperes.get(p.gouvernementId) ?? null,
            dateDebut: jour(p.dateDebut),
            dateFin: jourOuNull(p.dateFin),
          })),
        };
      }),
      domaines: DOMAINES,
      source: SOURCE_GOUVERNEMENTS,
      sourceHistorique: SOURCE_HISTORIQUE,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * Un membre du Gouvernement, fiche parlementaire ou non : ses postes et le
   * bilan de chacun (textes signés, réponses en séance ; 49.3 et motions pour
   * un Premier ministre). Donne une API aux membres sans fiche.
   */
  async getMembreBySlug(slug: string) {
    const cacheKey = `gouvernement:membre:${slug}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const membre = await this.prisma.membreGouvernement.findUnique({
      where: { slug },
      select: {
        ...selectionPersonne,
        dateNaissance: true,
        postes: {
          orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
          select: {
            id: true,
            uid: true,
            qualite: true,
            qualiteAccordee: true,
            rangProtocolaire: true,
            intitule: true,
            intituleCourt: true,
            domaine: true,
            dateDebut: true,
            dateFin: true,
            gouvernementId: true,
          },
        },
      },
    });
    if (!membre) return null;

    const [gouvernements, bilans, presidences] = await Promise.all([
      this.gouvernementsNommes(),
      this.bilan.desPostes(membre.postes.map((p) => p.id), true),
      // La présidence de la République, rattachée par l'acteur de la source
      // (Emmanuel Macron, ministre puis président, n'a pas de fiche).
      this.prisma.presidence.findMany({
        where: { acteurUid: membre.acteurUid },
        orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
        select: { uid: true, dateDebut: true, dateFin: true, interim: true },
      }),
    ]);
    const parId = new Map(gouvernements.map((g) => [g.id, g]));
    const { postes, dateNaissance, ...identite } = membre;
    const result = {
      data: {
        ...personne(identite),
        dateNaissance: jourOuNull(dateNaissance),
        presidences: presidences.map((p) => ({ uid: p.uid, dateDebut: jour(p.dateDebut), dateFin: jourOuNull(p.dateFin), interim: p.interim })),
        postes: postes.map((p) => {
          const g = parId.get(p.gouvernementId);
          return {
            uid: p.uid,
            qualite: p.qualiteAccordee ?? p.qualite,
            rangProtocolaire: p.rangProtocolaire,
            intitule: p.intitule,
            intituleCourt: p.intituleCourt,
            domaine: p.domaine,
            dateDebut: jour(p.dateDebut),
            dateFin: jourOuNull(p.dateFin),
            gouvernement: g ? { uid: g.uid, slug: g.slug, nom: g.nom } : null,
            // null : poste fini avant juin 2017, sans données de bilan.
            bilan: bilans.get(p.id) ?? null,
          };
        }),
      },
      // Ses postes depuis 2007 viennent de l'AMO30, ceux d'avant du relevé des décrets.
      source: postes.some((p) => !estHistorique(p.uid)) ? SOURCE_GOUVERNEMENTS : SOURCE_HISTORIQUE,
      sourceHistorique: postes.some((p) => estHistorique(p.uid)) ? SOURCE_HISTORIQUE : null,
      sourceBilan: SOURCE_BILAN,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * Les questions écrites, orales et au Gouvernement reçues par un
   * gouvernement et par chacun de ses postes (cf. questions-stats.ts). Un
   * gouvernement fini avant juin 2017 n'a pas de données : `total` et les
   * `questions` de ses postes valent null.
   */
  async getQuestionsDuGouvernement(slug: string) {
    // Le jour compte : il fait passer une question en attente « hors délai »,
    // comme dans la liste (`QuestionsService.recues`), qui doit dire la même chose.
    const dateCalcul = jourAParis(new Date());
    const cacheKey = `gouvernement:${slug}:questions:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const g = (await this.gouvernementsNommes()).find((x) => x.slug === slug);
    if (!g) return null;
    const postes = await this.prisma.posteMinisteriel.findMany({
      where: { gouvernementId: g.id },
      orderBy: [{ rangProtocolaire: 'asc' }, { dateDebut: 'asc' }, { uid: 'asc' }],
      select: {
        id: true,
        uid: true,
        qualite: true,
        qualiteAccordee: true,
        rangProtocolaire: true,
        intitule: true,
        intituleCourt: true,
        domaine: true,
        dateDebut: true,
        dateFin: true,
        membre: { select: selectionPersonne },
      },
    });
    const couverture = couvertureBilan(g.dateDebut, g.dateFin);
    const couvertureQuestions = couvertures([{ debut: g.dateDebut, fin: g.dateFin }], dateCalcul).questions;
    // Rangés par domaine, comme les textes portés : un domaine connu, sinon
    // « autres ». Chaque domaine a ses statistiques (sa médiane comprise).
    const connus = new Set<string>(DOMAINES.map((d) => d.cle));
    const domaineDe = (d: string | null) => (d && connus.has(d) ? d : 'autres');
    const stats =
      couvertureQuestions.etat === 'aucune'
        ? null
        : await this.questions.desGroupes(
            postes.map((p) => ({ posteId: p.id, groupe: domaineDe(p.domaine) })),
            dateCalcul,
            { parPoste: true },
          );
    const presents = new Set(postes.map((p) => domaineDe(p.domaine)));
    const result = {
      data: {
        gouvernement: { uid: g.uid, slug: g.slug, nom: g.nom, dateDebut: g.dateDebut, dateFin: g.dateFin, enCours: g.enCours },
        couverture,
        // Ce que couvrent les questions de ce gouvernement (couverture.ts).
        couvertureQuestions,
        total: stats?.total ?? null,
        // Dans l'ordre de présentation d'un gouvernement ; postes : leurs `uid`.
        domaines: [...DOMAINES, { cle: 'autres', libelle: 'Autres portefeuilles' }]
          .filter((d) => presents.has(d.cle))
          .map((d) => ({
            cle: d.cle,
            libelle: d.libelle,
            questions: stats?.parGroupe.get(d.cle) ?? null,
            postes: postes.filter((p) => domaineDe(p.domaine) === d.cle).map((p) => p.uid),
          })),
        postes: postes.map((p) => ({
          uid: p.uid,
          qualite: p.qualiteAccordee ?? p.qualite,
          rangProtocolaire: p.rangProtocolaire,
          intitule: p.intitule,
          intituleCourt: p.intituleCourt,
          domaine: p.domaine,
          dateDebut: jour(p.dateDebut),
          dateFin: jourOuNull(p.dateFin),
          membre: personne(p.membre),
          questions: stats?.parPoste.get(p.id) ?? null,
        })),
      },
      // Le jour qui fait passer une question en attente « hors délai ».
      dateCalcul,
      source: SOURCE_QUESTIONS,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * L'application des lois promulguées sous chaque gouvernement (G3), du plus
   * récent au plus ancien, en une requête : le comparatif de G5.
   */
  async getApplicationDesGouvernements() {
    const dateCalcul = jourAParis(new Date());
    const cacheKey = `gouvernements:application-lois:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const gouvernements = await this.gouvernementsNommes();
    const stats = await this.application.desGouvernements(gouvernements, dateCalcul);
    const result = {
      data: [...gouvernements].reverse().map((g) => ({
        gouvernement: { uid: g.uid, slug: g.slug, nom: g.nom, dateDebut: g.dateDebut, dateFin: g.dateFin, enCours: g.enCours },
        application: stats.get(g.slug) ?? statsApplication(undefined),
      })),
      dateCalcul,
      source: await this.application.source(),
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /** L'application des lois promulguées sous un gouvernement, et chacune de ces lois (G3). */
  async getApplicationDuGouvernement(slug: string) {
    const dateCalcul = jourAParis(new Date());
    const cacheKey = `gouvernement:${slug}:application-lois:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const g = (await this.gouvernementsNommes()).find((x) => x.slug === slug);
    if (!g) return null;
    const [stats, lois] = await Promise.all([
      this.application.desGouvernements([g], dateCalcul),
      this.application.loisDuGouvernement(g.id, dateCalcul),
    ]);
    const result = {
      data: {
        gouvernement: { uid: g.uid, slug: g.slug, nom: g.nom, dateDebut: g.dateDebut, dateFin: g.dateFin, enCours: g.enCours },
        application: stats.get(g.slug) ?? statsApplication(undefined),
        lois: lois.lois,
      },
      dateCalcul,
      source: lois.source,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * L'application des lois issues des projets d'un membre du Gouvernement
   * (G3, D3) : chef de file, puis cosignataire. Depuis juin 2017 seulement,
   * faute de signataires avant.
   */
  async getApplicationDuMembre(slug: string) {
    const dateCalcul = jourAParis(new Date());
    const cacheKey = `gouvernement:membre:${slug}:application-lois:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const membre = await this.prisma.membreGouvernement.findUnique({ where: { slug }, select: { id: true, ...selectionPersonne } });
    if (!membre) return null;
    const { id, ...identite } = membre;
    const application = await this.application.duMembre(id, dateCalcul);
    const result = {
      data: {
        membre: personne(identite),
        chefDeFile: application.chefDeFile,
        cosignataire: application.cosignataire,
        lois: application.lois,
      },
      dateCalcul,
      source: application.source,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * Les réunions d'organes parlementaires où un membre du Gouvernement a été
   * entendu (`auditions_gouvernement`, rapprochées d'après l'ordre du jour),
   * les plus récentes d'abord. Toutes : un ministre en compte quelques
   * dizaines au plus (45 pour le plus entendu, mesuré le 13/12/2026).
   * `depuis` : la plus ancienne réunion en base, avant laquelle on ne sait
   * rien.
   */
  async getAuditionsDuMembre(slug: string) {
    const cacheKey = `gouvernement:membre:${slug}:auditions`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const membre = await this.prisma.membreGouvernement.findUnique({ where: { slug }, select: { id: true, ...selectionPersonne } });
    if (!membre) return null;
    const { id, ...identite } = membre;
    const [auditions, premiere] = await Promise.all([
      this.prisma.auditionGouvernement.findMany({
        where: { membreId: id },
        orderBy: [{ reunion: { dateDebut: 'desc' } }, { reunion: { uid: 'asc' } }],
        select: {
          poste: { select: { qualite: true, qualiteAccordee: true, intitule: true, intituleCourt: true } },
          reunion: {
            select: {
              uid: true, type: true, dateDebut: true, dateFin: true, etat: true, odjResume: true,
              commission: { select: { slug: true, nom: true, nomCourt: true, chambre: true, type: true } },
            },
          },
        },
      }),
      this.prisma.reunion.findFirst({ where: { type: { not: 'seance' } }, orderBy: { dateDebut: 'asc' }, select: { dateDebut: true } }),
    ]);
    const result = {
      data: {
        membre: personne(identite),
        total: auditions.length,
        auditions: auditions.map(({ poste, reunion }) => ({
          reunion: {
            uid: reunion.uid,
            type: reunion.type,
            dateDebut: reunion.dateDebut,
            dateFin: reunion.dateFin,
            etat: reunion.etat,
            odjResume: reunion.odjResume,
            chambre: chambreDeReunion(reunion.uid, reunion.commission?.chambre),
            organe: reunion.commission,
          },
          poste: { qualite: poste.qualiteAccordee ?? poste.qualite, intitule: poste.intitule, intituleCourt: poste.intituleCourt },
        })),
      },
      depuis: premiere ? jourAParis(premiere.dateDebut) : null,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * Les actes du Gouvernement d'une période, pour l'agenda : nomination et fin
   * d'un gouvernement, dépôt d'un projet de loi, engagement de responsabilité
   * (49.3) et vote d'une motion de censure. Lus dans les tables du bilan, rien
   * n'est recopié. `chambre` garde aussi les actes qui ne relèvent d'aucune
   * chambre (nomination, fin). Bornes en jours, comprises.
   *
   * La date d'un projet de loi est celle de son DÉPÔT, pas celle du Conseil
   * des ministres qui l'a délibéré : depuis juin 2022, 225 dépôts sur 313
   * tombent un mercredi (mesuré le 13/12/2026), les autres non.
   */
  async actesSurPeriode(du: string, au: string, chambre?: 'assemblee' | 'senat') {
    const debut = new Date(`${du}T00:00:00.000Z`);
    const fin = new Date(`${au}T00:00:00.000Z`);
    const dansLaPeriode = { gte: debut, lte: fin };
    const [reperes, gouvernements, projets, engagements, motions] = await Promise.all([
      this.reperesGouvernements(),
      this.prisma.gouvernement.findMany({
        where: { OR: [{ dateDebut: dansLaPeriode }, { dateFin: dansLaPeriode }] },
        select: { id: true, dateDebut: true, dateFin: true },
      }),
      this.prisma.projetLoi.findMany({
        where: { dateDepot: dansLaPeriode, ...(chambre ? { chambreDepot: chambre } : {}) },
        select: {
          id: true, dateDepot: true, chambreDepot: true, nature: true, gouvernementId: true,
          dossier: { select: { uid: true, titre: true, titreCourt: true } },
        },
      }),
      chambre === 'senat'
        ? Promise.resolve([])
        : this.prisma.engagementResponsabilite.findMany({
          // Les recours de la nuit seulement : l'agenda d'avant 2017 est le ticket #179.
          where: { date: dansLaPeriode, dossierId: { not: null } },
          select: {
            id: true, date: true,
            poste: { select: { gouvernementId: true } },
            dossier: { select: { uid: true, titre: true, titreCourt: true } },
            dossierTexte: { select: { uid: true, titre: true, titreCourt: true } },
          },
        }),
      chambre === 'senat'
        ? Promise.resolve([])
        : this.prisma.motionCensure.findMany({
          // Le scrutin est daté à l'heure près : bornes élargies au lendemain.
          // Les motions de la nuit seulement (sans clé), comme les recours :
          // celles de la 14e ont aussi un scrutin, l'agenda d'avant 2017 est #179.
          where: { cle: null, scrutin: { date: { gte: debut, lt: new Date(fin.getTime() + 86_400_000) } } },
          select: {
            id: true, alinea: true, gouvernementId: true, premierSignataire: true,
            scrutin: { select: { numero: true, chambre: true, session: true, legislature: true, sort: true, date: true, titre: true } },
          },
        }),
    ]);

    const gouv = (id: string) => reperes.get(id) ?? null;
    const actes = [
      ...gouvernements.flatMap((g) => [
        ...(g.dateDebut >= debut && g.dateDebut <= fin
          ? [{ id: `nomination:${g.id}`, type: 'nomination' as const, date: jour(g.dateDebut), chambre: null, gouvernement: gouv(g.id) }]
          : []),
        ...(g.dateFin && g.dateFin >= debut && g.dateFin <= fin
          ? [{ id: `fin:${g.id}`, type: 'fin' as const, date: jour(g.dateFin), chambre: null, gouvernement: gouv(g.id) }]
          : []),
      ]),
      ...projets.map((p) => ({
        id: `projet:${p.id}`, type: 'projet' as const, date: jour(p.dateDepot), chambre: p.chambreDepot,
        gouvernement: gouv(p.gouvernementId), nature: p.nature, dossier: p.dossier,
      })),
      ...engagements.map((e) => ({
        id: `engagement:${e.id}`, type: 'engagement' as const, date: jour(e.date), chambre: 'assemblee',
        gouvernement: gouv(e.poste.gouvernementId), dossier: e.dossierTexte ?? e.dossier,
      })),
      // Les motions d'avant 2017 sont écartées par `cle: null` (#179).
      ...motions
        .flatMap((m) => (m.scrutin ? [{ ...m, scrutin: m.scrutin }] : []))
        .filter((m) => jourAParis(m.scrutin.date) >= du && jourAParis(m.scrutin.date) <= au)
        .map((m) => ({
          id: `motion:${m.id}`, type: 'motion' as const, date: jourAParis(m.scrutin.date), chambre: 'assemblee',
          gouvernement: gouv(m.gouvernementId), alinea: m.alinea, premierSignataire: m.premierSignataire, scrutin: m.scrutin,
        })),
    ];
    // Ordre stable : par jour, puis nomination et fin d'abord, puis l'identifiant.
    const RANG = { nomination: 0, fin: 1, engagement: 2, motion: 3, projet: 4 } as const;
    return actes.sort((a, b) => a.date.localeCompare(b.date) || RANG[a.type] - RANG[b.type] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  /**
   * Les questions reçues par un membre du Gouvernement, poste par poste, et
   * sur l'ensemble de ses postes (`total`). Postes finis avant juin 2017 :
   * `questions` null, hors du total.
   */
  async getQuestionsDuMembre(slug: string) {
    const dateCalcul = jourAParis(new Date());
    const cacheKey = `gouvernement:membre:${slug}:questions:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const membre = await this.prisma.membreGouvernement.findUnique({
      where: { slug },
      select: {
        ...selectionPersonne,
        postes: {
          orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
          select: {
            id: true,
            uid: true,
            qualite: true,
            qualiteAccordee: true,
            intitule: true,
            intituleCourt: true,
            domaine: true,
            dateDebut: true,
            dateFin: true,
            gouvernementId: true,
          },
        },
      },
    });
    if (!membre) return null;

    const { postes, ...identite } = membre;
    const couverts = postes.filter((p) => aDesDonnees('questions', jour(p.dateDebut), jourOuNull(p.dateFin), dateCalcul));
    const [reperes, stats] = await Promise.all([
      this.reperesGouvernements(),
      // Une personne : les questions au ministre déduit à part (D16.5).
      couverts.length > 0 ? this.questions.desPostes(couverts.map((p) => p.id), dateCalcul, { deduites: 'a_part' }) : Promise.resolve(null),
    ]);
    const result = {
      data: {
        membre: personne(identite),
        // Ce que couvrent ses questions, sur tous ses postes (couverture.ts) : le Sénat seul avant juin 2017.
        couvertureQuestions: couvertures(
          postes.map((p) => ({ debut: jour(p.dateDebut), fin: jourOuNull(p.dateFin) })),
          dateCalcul,
        ).questions,
        total: stats?.total ?? null,
        postes: postes.map((p) => ({
          uid: p.uid,
          qualite: p.qualiteAccordee ?? p.qualite,
          intitule: p.intitule,
          intituleCourt: p.intituleCourt,
          domaine: p.domaine,
          dateDebut: jour(p.dateDebut),
          dateFin: jourOuNull(p.dateFin),
          gouvernement: reperes.get(p.gouvernementId) ?? null,
          questions: stats?.parPoste.get(p.id) ?? null,
        })),
      },
      dateCalcul,
      source: SOURCE_QUESTIONS,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  // ===========================================================================
  // Comparer (G5, #157) : gouvernements, membres. Chaque bloc
  // porte sa couverture (couverture.ts) ; `valeurs` vaut null quand elle est
  // « aucune » : pas de données, et non zéro.
  // ===========================================================================

  /**
   * Les chiffres de 2 à 4 gouvernements, côte à côte, dans l'ordre demandé.
   * `{ inconnus }` quand un slug ne désigne aucun gouvernement.
   */
  async comparerGouvernements(slugs: readonly string[]) {
    const dateCalcul = jourAParis(new Date());
    const demandes = [...new Set(slugs)];
    const cacheKey = `gouvernements:comparer:${[...demandes].sort().join(',')}:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    let calcul: { parSlug: Record<string, unknown>; sources: unknown } | { inconnus: string[] };
    if (cached) {
      calcul = JSON.parse(cached);
    } else {
      calcul = await this.calculerComparaisonGouvernements(demandes, dateCalcul);
      if (!('inconnus' in calcul)) await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(calcul));
    }
    if ('inconnus' in calcul) return calcul;
    const { parSlug, sources } = calcul;
    return { data: demandes.map((s) => parSlug[s]), dateCalcul, couvertures: tableCouvertures(), sources };
  }

  private async calculerComparaisonGouvernements(slugs: readonly string[], dateCalcul: string) {
    const tous = await this.gouvernementsNommes();
    const inconnus = slugs.filter((s) => !tous.some((g) => g.slug === s));
    if (inconnus.length > 0) return { inconnus };
    const choisis = slugs.map((s) => tous.find((g) => g.slug === s)!);

    const intervalle = (g: (typeof choisis)[number]): Intervalle[] => [{ debut: g.dateDebut, fin: g.dateFin }];
    const couvre = (ind: Indicateur, g: (typeof choisis)[number]) => couverture(ind, intervalle(g), dateCalcul);
    const avec = (ind: Indicateur) => choisis.filter((g) => couvre(ind, g).etat !== 'aucune');

    const postes = await this.prisma.posteMinisteriel.findMany({
      where: { gouvernementId: { in: choisis.map((g) => g.id) } },
      select: {
        id: true,
        gouvernementId: true,
        dateDebut: true,
        dateFin: true,
        membreId: true,
        membre: { select: { parlementaireId: true } },
      },
    });
    const postesDe = (ids: ReadonlyArray<{ id: string }>) => {
      const voulus = new Set(ids.map((g) => g.id));
      return postes.filter((p) => voulus.has(p.gouvernementId));
    };
    const debutDe = new Map(choisis.map((g) => [g.id, g.dateDebut]));
    const questionsCouvertes = postesDe(avec('questions'));

    const [textes, censure, reponses, questions, heritees, application, sourceApplication] = await Promise.all([
      this.comparaison.textesDesGouvernements(avec('textes').map((g) => g.id)),
      this.comparaison.censureDesGouvernements(avec('censure').map((g) => g.id)),
      this.comparaison.reponsesEnSeance(postesDe(avec('reponsesSeance')).map((p) => ({ posteId: p.id, groupe: p.gouvernementId }))),
      this.questions.desGroupes(questionsCouvertes.map((p) => ({ posteId: p.id, groupe: p.gouvernementId })), dateCalcul),
      this.comparaison.questionsHeritees(
        questionsCouvertes.map((p) => ({ posteId: p.id, groupe: p.gouvernementId, debut: debutDe.get(p.gouvernementId)! })),
      ),
      this.application.desGouvernements(avec('application'), dateCalcul),
      this.application.source(),
    ]);

    const parSlug: Record<string, unknown> = {};
    for (const g of choisis) {
      const jours = joursExercice(intervalle(g), dateCalcul);
      const siens = postes.filter((p) => p.gouvernementId === g.id);
      // `valeurs` reçoit les jours couverts par l'indicateur : la base de ses rapports au mois.
      const bloc = <T>(ind: Indicateur, valeurs: (jours: number) => T) => {
        const c = couvre(ind, g);
        return { couverture: c, valeurs: c.etat === 'aucune' ? null : valeurs(joursCouverts(ind, intervalle(g), dateCalcul)) };
      };
      parSlug[g.slug] = {
        gouvernement: {
          uid: g.uid,
          slug: g.slug,
          nom: g.nom,
          dateDebut: g.dateDebut,
          dateFin: g.dateFin,
          enCours: g.enCours,
          premierMinistre: g.premierMinistre,
          presidence: g.presidence,
        },
        /** Jours d'exercice, premier et dernier compris (jusqu'à `dateCalcul` pour un gouvernement en fonction) */
        jours,
        composition: bloc('composition', () => ({
          membres: g.nbMembres,
          femmes: g.nbFemmes,
          partFemmes: part(g.nbFemmes, g.nbMembres),
          postes: g.nbPostes,
          changements: nombreDeChangements(
            g,
            siens.map((p) => ({ dateDebut: jour(p.dateDebut), dateFin: jourOuNull(p.dateFin) })),
          ),
          membresAvecFiche: new Set(siens.filter((p) => p.membre.parlementaireId !== null).map((p) => p.membreId)).size,
        })),
        textes: bloc('textes', (j) => {
          const t = textes.get(g.id) ?? compterProjets([]);
          return { ...t, portesParMois: parMois(t.portes, j) };
        }),
        censure: bloc('censure', (j) => {
          const c = censure.get(g.id) ?? { engagements: 0, motions: 0, motionsAdoptees: 0 };
          return { ...c, engagementsParMois: parMois(c.engagements, j) };
        }),
        questions: bloc('questions', (j) =>
          questionsComparees(questions.parGroupe.get(g.id) ?? statsQuestions([]), heritees.get(g.id) ?? {}, j),
        ),
        reponsesSeance: bloc('reponsesSeance', (j) => {
          const total = reponses.get(g.id) ?? 0;
          return { total, parMois: parMois(total, j) };
        }),
        application: bloc('application', () => application.get(g.slug) ?? statsApplication(undefined)),
      };
    }
    return {
      parSlug,
      sources: {
        composition: SOURCE_GOUVERNEMENTS,
        compositionHistorique: SOURCE_HISTORIQUE,
        bilan: SOURCE_BILAN,
        questions: SOURCE_QUESTIONS,
        application: sourceApplication,
      },
    };
  }

  /**
   * Les chiffres de 2 à 4 membres du Gouvernement, sur l'ensemble de leurs
   * postes et poste par poste, dans l'ordre demandé. Seuls les postes au
   * Gouvernement : le bilan d'un parlementaire se compare sur sa fiche (D6).
   * `{ inconnus }` quand un slug ne désigne aucun membre.
   */
  async comparerMembres(slugs: readonly string[]) {
    const dateCalcul = jourAParis(new Date());
    const demandes = [...new Set(slugs)];
    const cacheKey = `gouvernements:membres:comparer:${[...demandes].sort().join(',')}:${dateCalcul}`;
    const cached = await this.redis.get(cacheKey);
    let calcul: { parSlug: Record<string, unknown>; sources: unknown } | { inconnus: string[] };
    if (cached) {
      calcul = JSON.parse(cached);
    } else {
      calcul = await this.calculerComparaisonMembres(demandes, dateCalcul);
      if (!('inconnus' in calcul)) await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(calcul));
    }
    if ('inconnus' in calcul) return calcul;
    const { parSlug, sources } = calcul;
    return { data: demandes.map((s) => parSlug[s]), dateCalcul, couvertures: tableCouvertures(), sources };
  }

  private async calculerComparaisonMembres(slugs: readonly string[], dateCalcul: string) {
    const membres = await this.prisma.membreGouvernement.findMany({
      where: { slug: { in: [...slugs] } },
      select: {
        id: true,
        ...selectionPersonne,
        postes: {
          orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
          select: {
            id: true,
            uid: true,
            qualite: true,
            qualiteAccordee: true,
            rangProtocolaire: true,
            intitule: true,
            intituleCourt: true,
            domaine: true,
            dateDebut: true,
            dateFin: true,
            gouvernementId: true,
          },
        },
      },
    });
    const inconnus = slugs.filter((s) => !membres.some((m) => m.slug === s));
    if (inconnus.length > 0) return { inconnus };

    type Poste = (typeof membres)[number]['postes'][number];
    const intervalle = (p: Poste): Intervalle => ({ debut: jour(p.dateDebut), fin: jourOuNull(p.dateFin) });
    const couvert = (ind: Indicateur, p: Poste) => couverture(ind, [intervalle(p)], dateCalcul).etat !== 'aucune';
    const tousPostes = membres.flatMap((m) => m.postes.map((p) => ({ ...p, membreId: m.id })));
    const questionsCouvertes = tousPostes.filter((p) => couvert('questions', p));
    const postesPM = tousPostes.filter((p) => p.rangProtocolaire === 1 && couvert('censure', p));
    const ids = membres.map((m) => m.id);

    const [reperes, textes, reponses, questions, heritees, application, bilansPM, sourceApplication] = await Promise.all([
      this.reperesGouvernements(),
      this.comparaison.textesDesMembres(ids),
      this.comparaison.reponsesEnSeance(
        tousPostes.filter((p) => couvert('reponsesSeance', p)).map((p) => ({ posteId: p.id, groupe: p.membreId })),
      ),
      this.questions.desGroupes(questionsCouvertes.map((p) => ({ posteId: p.id, groupe: p.membreId })), dateCalcul, {
        parPoste: true,
        deduites: 'a_part',
      }),
      // Par poste : une question est héritée si elle précède le début du poste.
      this.comparaison.questionsHeritees(
        questionsCouvertes.map((p) => ({ posteId: p.id, groupe: p.id, debut: jour(p.dateDebut) })),
        { sansDeduites: true },
      ),
      this.application.desMembres(ids, dateCalcul),
      this.bilan.desPostes(postesPM.map((p) => p.id), false),
      this.application.source(),
    ]);

    const somme = (liste: ReadonlyArray<{ ecrite?: Heritees; orale?: Heritees } | undefined>) => {
      const total = (nature: 'ecrite' | 'orale'): Heritees => ({
        recues: liste.reduce((n, h) => n + (h?.[nature]?.recues ?? 0), 0),
        caduques: liste.reduce((n, h) => n + (h?.[nature]?.caduques ?? 0), 0),
      });
      return { ecrite: total('ecrite'), orale: total('orale') };
    };

    const parSlug: Record<string, unknown> = {};
    for (const m of membres) {
      const { id, postes, ...identite } = m;
      const intervalles = postes.map(intervalle);
      const jours = joursExercice(intervalles, dateCalcul);
      const bloc = <T>(ind: Indicateur, valeurs: (jours: number) => T, sur: readonly Intervalle[] = intervalles) => {
        const c = couverture(ind, sur, dateCalcul);
        return { couverture: c, valeurs: c.etat === 'aucune' ? null : valeurs(joursCouverts(ind, sur, dateCalcul)) };
      };
      const siensPM = postes.filter((p) => p.rangProtocolaire === 1);
      parSlug[m.slug] = {
        membre: personne(identite),
        /** Jours au Gouvernement, sans compter deux fois des postes simultanés */
        jours,
        postes: postes.map((p) => ({
          uid: p.uid,
          qualite: p.qualiteAccordee ?? p.qualite,
          rangProtocolaire: p.rangProtocolaire,
          intitule: p.intitule,
          intituleCourt: p.intituleCourt,
          domaine: p.domaine,
          dateDebut: jour(p.dateDebut),
          dateFin: jourOuNull(p.dateFin),
          gouvernement: reperes.get(p.gouvernementId) ?? null,
          questions: couvert('questions', p)
            ? questionsComparees(
                questions.parPoste.get(p.id) ?? statsQuestions([]),
                heritees.get(p.id) ?? {},
                joursCouverts('questions', [intervalle(p)], dateCalcul),
              )
            : null,
        })),
        textes: bloc('textes', (j) => {
          const t = textes.get(id) ?? { chefDeFile: compterProjets([]), cosignataire: 0 };
          return { ...t, portesParMois: parMois(t.chefDeFile.portes, j) };
        }),
        reponsesSeance: bloc('reponsesSeance', (j) => {
          const total = reponses.get(id) ?? 0;
          return { total, parMois: parMois(total, j) };
        }),
        questions: bloc('questions', (j) =>
          questionsComparees(
            questions.parGroupe.get(id) ?? statsQuestions([]),
            somme(postes.map((p) => heritees.get(p.id))),
            j,
          ),
        ),
        // Les lois issues de ses projets : couvertes comme ses textes.
        application: bloc('textes', () => application.get(id) ?? { chefDeFile: null, cosignataire: null }),
        // null s'il n'a jamais été Premier ministre.
        premierMinistre:
          siensPM.length === 0
            ? null
            : bloc(
                'censure',
                () => {
                  const bilans = siensPM.flatMap((p) => {
                    const pm = bilansPM.get(p.id)?.premierMinistre;
                    return pm ? [pm] : [];
                  });
                  return {
                    engagements: bilans.reduce((n, b) => n + b.engagements, 0),
                    motions: bilans.reduce((n, b) => n + b.motions, 0),
                    motionsAdoptees: bilans.reduce((n, b) => n + b.motionsAdoptees, 0),
                  };
                },
                siensPM.map(intervalle),
              ),
      };
    }
    return {
      parSlug,
      sources: {
        composition: SOURCE_GOUVERNEMENTS,
        compositionHistorique: SOURCE_HISTORIQUE,
        bilan: SOURCE_BILAN,
        questions: SOURCE_QUESTIONS,
        application: sourceApplication,
      },
    };
  }

  /** Les gouvernements qui répondent à la recherche (cf. `gouvernementsRecherches`), le plus récent d'abord. */
  async rechercherGouvernements(terme: string) {
    return gouvernementsRecherches(await this.gouvernementsNommes(), terme)
      .reverse()
      .map(({ id: _id, nbPostes: _p, nbMembres: _m, nbFemmes: _f, ...g }) => g);
  }

  /**
   * Les membres du Gouvernement, depuis 1959, dont le nom répond à la
   * recherche, avec leur poste le plus récent : les membres en fonction
   * d'abord, puis du départ le plus récent au plus ancien. Un membre sans
   * fiche parlementaire (166 sur 311) n'a pas d'autre accès dans la
   * recherche.
   */
  async rechercherMembres(where: Prisma.MembreGouvernementWhereInput) {
    const [membres, gouvernements] = await Promise.all([
      this.prisma.membreGouvernement.findMany({
        where,
        select: {
          ...selectionPersonne,
          postes: {
            orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
            take: 1,
            select: {
              qualite: true,
              qualiteAccordee: true,
              intitule: true,
              intituleCourt: true,
              dateDebut: true,
              dateFin: true,
              gouvernementId: true,
            },
          },
        },
      }),
      this.reperesGouvernements(),
    ]);
    return membres
      .map(({ postes, ...identite }) => {
        const p = postes[0];
        return {
          ...personne(identite),
          dernierPoste: p
            ? {
                qualite: p.qualiteAccordee ?? p.qualite,
                intitule: p.intitule,
                intituleCourt: p.intituleCourt,
                dateDebut: jour(p.dateDebut),
                dateFin: jourOuNull(p.dateFin),
                gouvernement: gouvernements.get(p.gouvernementId) ?? null,
              }
            : null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.dernierPoste?.dateFin === null) - Number(a.dernierPoste?.dateFin === null) ||
          (b.dernierPoste?.dateFin ?? '').localeCompare(a.dernierPoste?.dateFin ?? '') ||
          a.nom.localeCompare(b.nom, 'fr') ||
          a.prenom.localeCompare(b.prenom, 'fr'),
      );
  }

  /** Le nom usuel et le slug de chaque gouvernement, par id. */
  private async reperesGouvernements(): Promise<Map<string, { slug: string; nom: string }>> {
    return new Map((await this.gouvernementsNommes()).map((g) => [g.id, { slug: g.slug, nom: g.nom }]));
  }

  /**
   * Le contexte gouvernemental de dossiers législatifs (la page d'un dossier,
   * ou les dossiers d'un sujet) : le projet de loi et ses signataires, les
   * recours au 49.3 sur ces textes et les motions qu'ils ont suscitées. Sur un
   * dossier « Engagement de la responsabilité », le texte visé. `null` si aucun
   * de ces dossiers n'en a.
   */
  async contexteDesDossiers(dossierIds: readonly string[]) {
    if (dossierIds.length === 0) return null;
    const brut = await this.bilan.desDossiers(dossierIds);
    if (brut.projets.length === 0 && brut.engagements.length === 0) return null;
    const reperes = await this.reperesGouvernements();
    return {
      projets: brut.projets.map(({ gouvernementId, ...p }) => ({ ...p, gouvernement: reperes.get(gouvernementId) ?? null })),
      engagements: brut.engagements.map(({ gouvernementId, ...e }) => ({ ...e, gouvernement: reperes.get(gouvernementId) ?? null })),
    };
  }

  /** La motion de censure qu'est ce scrutin, avec le gouvernement visé et le 49.3 auquel elle répond. */
  async motionDuScrutin(scrutinId: string) {
    const m = await this.bilan.motionDuScrutin(scrutinId);
    if (!m) return null;
    const reperes = await this.reperesGouvernements();
    const { gouvernementId, ...motion } = m;
    return { ...motion, gouvernement: reperes.get(gouvernementId) ?? null };
  }

  /**
   * Les fonctions gouvernementales et présidentielles d'un parlementaire, pour
   * sa fiche : chacune est une entrée de la frise de ses mandats, et non une
   * fonction rangée sous un mandat (un député nommé ministre cède son siège).
   */
  async getFonctionsGouvernementales(parlementaireId: string) {
    const [postes, presidences] = await Promise.all([
      this.prisma.posteMinisteriel.findMany({
        where: { membre: { parlementaireId } },
        orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
        select: {
          id: true,
          membre: { select: { slug: true } },
          uid: true,
          qualite: true,
          qualiteAccordee: true,
          rangProtocolaire: true,
          intitule: true,
          intituleCourt: true,
          domaine: true,
          dateDebut: true,
          dateFin: true,
          gouvernementId: true,
        },
      }),
      this.prisma.presidence.findMany({
        where: { parlementaireId },
        orderBy: [{ dateDebut: 'desc' }, { uid: 'asc' }],
        select: { uid: true, dateDebut: true, dateFin: true, interim: true },
      }),
    ]);
    if (postes.length === 0 && presidences.length === 0) return [];

    const couverts = postes.filter((p) => aDesDonnees('questions', jour(p.dateDebut), jourOuNull(p.dateFin))).map((p) => p.id);
    const [gouvernementsNommes, bilans, questions] = await Promise.all([
      postes.length > 0 ? this.gouvernementsNommes() : Promise.resolve([]),
      this.bilan.desPostes(postes.map((p) => p.id), false),
      couverts.length > 0 ? this.questions.desPostes(couverts, undefined, { deduites: 'a_part' }) : Promise.resolve(null),
    ]);
    const gouvernements = new Map(gouvernementsNommes.map((g) => [g.id, g]));
    return [
      ...presidences.map((p) => ({
        type: 'presidence' as const,
        uid: p.uid,
        // Alain Poher, président du Sénat, en 1969 et 1974.
        qualite: p.interim ? 'Président de la République par intérim' : 'Président de la République',
        intitule: 'Présidence de la République',
        intituleCourt: null,
        rangProtocolaire: null,
        domaine: null,
        dateDebut: jour(p.dateDebut),
        dateFin: jourOuNull(p.dateFin),
        gouvernement: null,
        membreSlug: null,
        bilan: null,
        questions: null,
      })),
      ...postes.map((p) => {
        const g = gouvernements.get(p.gouvernementId);
        return {
          type: 'poste_ministeriel' as const,
          uid: p.uid,
          qualite: p.qualiteAccordee ?? p.qualite,
          intitule: p.intitule,
          intituleCourt: p.intituleCourt,
          // Rang et domaine : la fiche regroupe les postes reconduits d'un
          // gouvernement à l'autre (même domaine, même rang, sans interruption).
          rangProtocolaire: p.rangProtocolaire,
          domaine: p.domaine,
          dateDebut: jour(p.dateDebut),
          dateFin: jourOuNull(p.dateFin),
          gouvernement: g ? { uid: g.uid, slug: g.slug, nom: g.nom } : null,
          // Page API du membre (`/gouvernements/membres/:slug`), qui donne les listes.
          membreSlug: p.membre.slug,
          // Comptes seulement ; null pour un poste fini avant juin 2017.
          bilan: bilans.get(p.id) ?? null,
          // Questions reçues (cf. questions-stats.ts) ; null pour un poste fini avant 1978.
          questions: questions?.parPoste.get(p.id) ?? null,
        };
      }),
    ].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut) || a.uid.localeCompare(b.uid));
  }
}
