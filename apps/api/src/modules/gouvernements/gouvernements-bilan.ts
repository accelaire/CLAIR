import { Prisma, PrismaClient } from '@prisma/client';
import { photoMembre, selectionPhotoMembre } from './photo-membre';
import { statutLoi } from '../application-lois/application-lois.service';
import { aDesDonnees, couverture, type Couverture } from './couverture';
import { jourAParis } from '../../utils/jour-paris';

// =============================================================================
// Bilan des gouvernements (SPEC-BILAN-MINISTRE.md) : projets de loi et leurs
// signataires, recours au 49.3, motions de censure, réponses en séance. Tables
// calculées chaque nuit par l'ingestion (`sync-bilan-gouvernement`) ; ici, on ne
// fait que les lire et les compter.
// =============================================================================

export const SOURCE_BILAN = {
  nom:
    'open data de l’Assemblée nationale (dossiers législatifs, scrutins, comptes rendus) et du Sénat ' +
    '(base DOSLEG pour les ministres des projets déposés au Sénat, et pour les projets d’octobre 1977 à juin 2012, comptes rendus) ; ' +
    'dossiers de la 14e législature de l’Assemblée pour les projets de juin 2012 à juin 2017',
  url: 'https://data.assemblee-nationale.fr/travaux-parlementaires/dossiers-legislatifs',
} as const;

export const NATURES = ['ordinaire', 'ratification_ordonnance', 'convention', 'finances', 'constitutionnelle', 'organique'] as const;
export const STADES = ['promulgue', 'adopte', 'examine', 'depose'] as const;
type Nature = (typeof NATURES)[number];
type Stade = (typeof STADES)[number];

/**
 * Les textes « portés » au sens du chiffre de tête : hors ratifications
 * d'ordonnances (une formalité de l'article 38, rarement examinée) et hors
 * conventions internationales, comptées à part.
 */
export const NATURES_COMPTEES_A_PART: readonly Nature[] = ['ratification_ordonnance', 'convention'];

const jour = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * Le champ `couverture` des pages d'un gouvernement (API publique depuis G1) :
 * « avant_2017 » quand ses jours n'ont aucune donnée de bilan (les projets de
 * loi), d'après la table de couverture (couverture.ts), seule règle du site. Le
 * nom des valeurs est gardé pour les réutilisateurs ; le détail indicateur par
 * indicateur est dans `couvertures`.
 */
export function couvertureBilan(debut: string, fin: string | null): 'depuis_2017' | 'avant_2017' {
  return aDesDonnees('textes', debut, fin) ? 'depuis_2017' : 'avant_2017';
}

const zeros = <K extends string>(cles: readonly K[]) => Object.fromEntries(cles.map((c) => [c, 0])) as Record<K, number>;

/** Comptes d'une liste de projets : par nature, et par stade pour les textes portés. */
export function compterProjets(projets: ReadonlyArray<{ nature: string; stade: string }>) {
  const parNature = zeros(NATURES);
  const parStade = zeros(STADES);
  for (const p of projets) {
    if ((NATURES as readonly string[]).includes(p.nature)) parNature[p.nature as Nature]++;
    if (!NATURES_COMPTEES_A_PART.includes(p.nature as Nature) && (STADES as readonly string[]).includes(p.stade)) {
      parStade[p.stade as Stade]++;
    }
  }
  const total = projets.length;
  const portes = total - NATURES_COMPTEES_A_PART.reduce((n, k) => n + parNature[k], 0);
  return { total, portes, parNature, parStadePortes: parStade };
}

const selectionPersonne = {
  slug: true,
  acteurUid: true,
  civilite: true,
  prenom: true,
  nom: true,
  ...selectionPhotoMembre,
  parlementaire: { select: { slug: true, chambre: true, photoUrl: true } },
} as const;

type PersonneLue = Prisma.MembreGouvernementGetPayload<{ select: typeof selectionPersonne }>;

function personne(p: PersonneLue) {
  return {
    slug: p.slug,
    acteurUid: p.acteurUid,
    civilite: p.civilite,
    prenom: p.prenom,
    nom: p.nom,
    parlementaire: p.parlementaire ? { slug: p.parlementaire.slug, chambre: p.parlementaire.chambre, photoUrl: p.parlementaire.photoUrl } : null,
    photo: photoMembre(p, p.parlementaire !== null),
  };
}

const selectionApplication = { mesuresAttendues: true, mesuresAppliquees: true, applicationDirecte: true, sansEcheancier: true } as const;

const selectionProjet = {
  nature: true,
  stade: true,
  chambreDepot: true,
  dateDepot: true,
  dossier: {
    select: {
      uid: true,
      titre: true,
      loiNumero: true,
      urlLegifrance: true,
      // La loi issue du texte, suivie par le baromètre de l'application des
      // lois : rattachée au dossier AN, au dossier Sénat, ou aux deux. Jamais
      // deux lois pour un dossier (contrôle `application_lois_conflits`).
      loisApplicationAN: { select: selectionApplication, orderBy: { jorftext: 'asc' }, take: 1 },
      loisApplicationSenat: { select: selectionApplication, orderBy: { jorftext: 'asc' }, take: 1 },
    },
  },
} as const;

type ProjetLu = Prisma.ProjetLoiGetPayload<{ select: typeof selectionProjet }>;

function projet(p: ProjetLu) {
  return {
    dossier: { uid: p.dossier.uid, titre: p.dossier.titre },
    nature: p.nature,
    stade: p.stade,
    chambreDepot: p.chambreDepot,
    dateDepot: jour(p.dateDepot),
    loi: p.dossier.loiNumero ? { numero: p.dossier.loiNumero, urlLegifrance: p.dossier.urlLegifrance } : null,
    application: applicationDuProjet(p.dossier.loisApplicationAN[0] ?? p.dossier.loisApplicationSenat[0] ?? null),
  };
}

/** Où en sont les mesures de la loi issue du texte ; null sans loi suivie. */
function applicationDuProjet(
  l: { mesuresAttendues: number; mesuresAppliquees: number; applicationDirecte: boolean; sansEcheancier: boolean } | null,
) {
  if (!l) return null;
  return { statut: statutLoi(l), mesuresAttendues: l.mesuresAttendues, mesuresAppliquees: l.mesuresAppliquees };
}

/**
 * Une motion telle que lue. Jour, voix, majorité et sort sont ceux de la
 * motion (recopiés du scrutin par la nuit, lus dans la liste de l'Assemblée
 * pour l'historique, G6 D19.2) ; une motion d'avant juin 2017 n'a pas de scrutin.
 */
export interface MotionLue {
  scrutinId: string | null;
  numero: number | null;
  chambre: string | null;
  session: string | null;
  date: Date;
  adoptee: boolean | null;
  nombrePour: number | null;
  majoriteRequise: number | null;
  alinea: number;
  premierSignataire: string | null;
  engagementId: string | null;
  engagementDossierUid: string | null;
  gouvernementId: string;
  engagementDate: Date | null;
  texteUid: string | null;
  texteTitre: string | null;
}

function motion(m: MotionLue) {
  return {
    date: jour(m.date),
    alinea: m.alinea,
    premierSignataire: m.premierSignataire,
    pour: m.nombrePour,
    // Majorité absolue des membres composant l'Assemblée, telle que publiée avec le scrutin
    // (ou par la liste des motions de l'Assemblée, avant juin 2017).
    majoriteRequise: m.majoriteRequise,
    adoptee: m.adoptee === true,
    // Avant juin 2017, CLAIR n'a pas le scrutin : null, et pas de lien.
    scrutin: m.scrutinId && m.numero !== null && m.chambre && m.session ? { numero: m.numero, chambre: m.chambre, session: m.session } : null,
    engagementDossierUid: m.engagementDossierUid,
    // Reliée à un recours au 49.3 : par son dossier depuis 2017, par la liste de l'Assemblée avant.
    engagementIdentifie: m.engagementId !== null,
  };
}

/** Le texte visé par un recours : son dossier, sinon (avant 2012) son titre tel que publié par l'Assemblée. */
function texteEngagement(e: { dossierTexte: { uid: string; titre: string } | null; texteTitre: string | null }) {
  return e.dossierTexte ?? (e.texteTitre ? { uid: null, titre: e.texteTitre } : null);
}

function bilanVide() {
  return {
    textes: null as null | {
      chefDeFile: ReturnType<typeof compterProjets>;
      cosignataire: number;
      liste: Array<{ role: string } & ReturnType<typeof projet>> | undefined;
      /** Couverture des textes sur les jours du poste : partielle avant juin 2012 (couverture.ts) */
      couverture: Couverture;
    },
    /** null hors de la couverture des réponses en séance (avant juin 2017) : jamais 0 faute de données */
    reponses: null as null | { assemblee: number; senat: number },
    premierMinistre: null as null | {
      engagements: number;
      motions: number;
      motionsAdoptees: number;
      /** Recours d'avant juin 2017 : ni dossier, et un texte sans uid (son titre publié). */
      listeEngagements: Array<{ date: string; dossier: { uid: string; titre: string } | null; texte: { uid: string | null; titre: string } | null }> | undefined;
      listeMotions: Array<ReturnType<typeof motion>> | undefined;
    },
  };
}

export type BilanPoste = ReturnType<typeof bilanVide>;

export class BilanGouvernements {
  constructor(private prisma: PrismaClient) {}

  private motions(where: Prisma.Sql) {
    return this.prisma.$queryRaw<MotionLue[]>`
      SELECT m.scrutin_id AS "scrutinId", s.numero, s.chambre, s.session, m.date, m.adoptee,
             m.pour AS "nombrePour", m.majorite_requise AS "majoriteRequise",
             m.alinea, m.premier_signataire AS "premierSignataire",
             m.engagement_id AS "engagementId", ed.uid AS "engagementDossierUid",
             m.gouvernement_id AS "gouvernementId", e.date AS "engagementDate",
             et.uid AS "texteUid", et.titre AS "texteTitre"
      FROM motions_censure m
      LEFT JOIN scrutins s ON s.id = m.scrutin_id
      LEFT JOIN engagements_responsabilite e ON e.id = m.engagement_id
      LEFT JOIN dossiers_legislatifs ed ON ed.id = e.dossier_id
      LEFT JOIN dossiers_legislatifs et ON et.id = e.dossier_texte_id
      WHERE ${where}
      ORDER BY m.date, s.numero, m.cle`;
  }

  /**
   * Le bilan d'un gouvernement, pour sa page. `censure` : ses jours ont des
   * données de 49.3 et de censure ; sinon `engagements` et `motions` sont null.
   * `textes` : ses jours ont des projets de loi (depuis octobre 1977) ; sinon
   * `textes` est null (Debré à Chirac I : la censure seule). Jamais vides faute de données.
   */
  async duGouvernement(gouvernementId: string, couverts: { censure: boolean; textes: boolean } = { censure: true, textes: true }) {
    const [projets, engagements, motions] = await Promise.all([
      this.prisma.projetLoi.findMany({
        where: { gouvernementId },
        orderBy: [{ dateDepot: 'desc' }, { id: 'asc' }],
        select: {
          ...selectionProjet,
          signataires: {
            orderBy: [{ rang: 'asc' }, { id: 'asc' }],
            select: {
              role: true,
              poste: { select: { uid: true, intitule: true, intituleCourt: true, domaine: true, membre: { select: selectionPersonne } } },
            },
          },
        },
      }),
      this.prisma.engagementResponsabilite.findMany({
        where: { poste: { gouvernementId } },
        orderBy: [{ date: 'asc' }, { cle: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          date: true,
          texteTitre: true,
          dossier: { select: { uid: true, titre: true } },
          dossierTexte: { select: { uid: true, titre: true } },
        },
      }),
      this.motions(Prisma.sql`m.gouvernement_id = ${gouvernementId}`),
    ]);

    return {
      textes: !couverts.textes ? null : {
        ...compterProjets(projets),
        liste: projets.map((p) => {
          const chef = p.signataires.find((s) => s.role === 'chef_de_file')?.poste;
          return {
            ...projet(p),
            chefDeFile: chef
              ? { posteUid: chef.uid, intitule: chef.intitule, intituleCourt: chef.intituleCourt, domaine: chef.domaine, membre: personne(chef.membre) }
              : null,
            // Faux pour un projet d'avant 1997 dont la source ne nomme aucun
            // ministre (G6, étape 3) : ni chef de file ni « Premier ministre seul ».
            signatairesConnus: p.signataires.length > 0,
          };
        }),
      },
      engagements: couverts.censure
        ? engagements.map((e) => ({
            date: jour(e.date),
            dossier: e.dossier,
            texte: texteEngagement(e),
            motions: motions.filter((m) => m.engagementId === e.id).map(motion),
          }))
        : null,
      motions: couverts.censure
        ? {
            total: motions.length,
            alinea2: motions.filter((m) => m.alinea === 2).length,
            alinea3: motions.filter((m) => m.alinea === 3).length,
            adoptees: motions.filter((m) => m.adoptee === true).length,
            liste: motions.map(motion),
          }
        : null,
    };
  }

  /**
   * Le projet de loi et les 49.3 de dossiers donnés (un dossier, ou ceux d'un
   * sujet). Un dossier « Engagement de la responsabilité » donne aussi son
   * engagement. Les gouvernements sont rendus par id : le service les nomme.
   */
  async desDossiers(dossierIds: readonly string[]) {
    const ids = [...dossierIds];
    const [projets, engagements] = await Promise.all([
      this.prisma.projetLoi.findMany({
        where: { dossierId: { in: ids } },
        orderBy: [{ dateDepot: 'asc' }, { id: 'asc' }],
        select: {
          ...selectionProjet,
          gouvernementId: true,
          signataires: {
            orderBy: [{ rang: 'asc' }, { id: 'asc' }],
            select: {
              role: true,
              poste: {
                select: {
                  uid: true, qualite: true, qualiteAccordee: true, intitule: true, intituleCourt: true,
                  membre: { select: selectionPersonne },
                },
              },
            },
          },
        },
      }),
      this.prisma.engagementResponsabilite.findMany({
        where: { OR: [{ dossierTexteId: { in: ids } }, { dossierId: { in: ids } }] },
        orderBy: [{ date: 'asc' }, { cle: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          date: true,
          texteTitre: true,
          dossier: { select: { uid: true, titre: true } },
          dossierTexte: { select: { uid: true, titre: true } },
          poste: { select: { gouvernementId: true, membre: { select: selectionPersonne } } },
        },
      }),
    ]);
    const motions = engagements.length
      ? await this.motions(Prisma.sql`m.engagement_id = ANY(${engagements.map((e) => e.id)}::text[])`)
      : [];
    return {
      projets: projets.map((p) => ({
        ...projet(p),
        gouvernementId: p.gouvernementId,
        signataires: p.signataires.map((sg) => ({
          role: sg.role,
          qualite: sg.poste.qualiteAccordee ?? sg.poste.qualite,
          intitule: sg.poste.intitule,
          intituleCourt: sg.poste.intituleCourt,
          membre: personne(sg.poste.membre),
        })),
      })),
      engagements: engagements.map((e) => ({
        date: jour(e.date),
        dossier: e.dossier,
        texte: texteEngagement(e),
        gouvernementId: e.poste.gouvernementId,
        premierMinistre: personne(e.poste.membre),
        motions: motions.filter((m) => m.engagementId === e.id).map(motion),
      })),
    };
  }

  /** La motion de censure qu'est ce scrutin, `null` s'il n'en est pas une. */
  async motionDuScrutin(scrutinId: string) {
    const [m] = await this.motions(Prisma.sql`m.scrutin_id = ${scrutinId}`);
    if (!m) return null;
    return {
      ...motion(m),
      gouvernementId: m.gouvernementId,
      engagement:
        m.engagementDossierUid && m.engagementDate
          ? {
              date: jour(m.engagementDate),
              dossierUid: m.engagementDossierUid,
              texte: m.texteUid ? { uid: m.texteUid, titre: m.texteTitre ?? '' } : null,
            }
          : null,
    };
  }

  /** Nombre de 49.3 et de motions par gouvernement, pour la liste. */
  async comptesParGouvernement(): Promise<Map<string, { engagements: number; motions: number }>> {
    const lignes = await this.prisma.$queryRaw<Array<{ gouvernementId: string; engagements: number; motions: number }>>`
      SELECT g.id AS "gouvernementId",
        (SELECT COUNT(*)::int FROM engagements_responsabilite e JOIN postes_ministeriels p ON p.id = e.poste_id WHERE p.gouvernement_id = g.id) AS engagements,
        (SELECT COUNT(*)::int FROM motions_censure m WHERE m.gouvernement_id = g.id) AS motions
      FROM gouvernements g`;
    return new Map(lignes.map((l) => [l.gouvernementId, { engagements: l.engagements, motions: l.motions }]));
  }

  /**
   * Bilan de chaque poste : textes signés (chef de file, cosignataire) et
   * réponses en séance par chambre ; pour un Premier ministre, ses 49.3 et les
   * motions votées contre son gouvernement pendant qu'il le dirigeait.
   * `details` ajoute les listes (page d'un membre) aux comptes (fiche).
   */
  async desPostes(posteIds: readonly string[], details: boolean) {
    if (posteIds.length === 0) return new Map<string, BilanPoste>();
    const ids = [...posteIds];
    const [postes, signatures, reponses, engagements] = await Promise.all([
      this.prisma.posteMinisteriel.findMany({
        where: { id: { in: ids } },
        select: { id: true, rangProtocolaire: true, gouvernementId: true, dateDebut: true, dateFin: true },
      }),
      this.prisma.projetLoiSignataire.findMany({
        where: { posteId: { in: ids }, role: { in: ['chef_de_file', 'cosignataire'] } },
        orderBy: [{ projet: { dateDepot: 'desc' } }, { id: 'asc' }],
        select: { posteId: true, role: true, projet: { select: selectionProjet } },
      }),
      this.prisma.$queryRaw<Array<{ posteId: string; chambre: string; n: number }>>`
        SELECT r.poste_id AS "posteId", i.chambre, COUNT(*)::int AS n
        FROM reponses_gouvernement r JOIN interventions i ON i.id = r.intervention_id
        WHERE r.poste_id = ANY(${ids}::text[])
        GROUP BY 1, 2`,
      this.prisma.engagementResponsabilite.findMany({
        where: { posteId: { in: ids } },
        orderBy: [{ date: 'asc' }, { cle: 'asc' }, { id: 'asc' }],
        select: {
          posteId: true, date: true, texteTitre: true,
          dossier: { select: { uid: true, titre: true } }, dossierTexte: { select: { uid: true, titre: true } },
        },
      }),
    ]);

    const postesPM = postes.filter((p) => p.rangProtocolaire === 1);
    const motionsPM = new Map<string, MotionLue[]>();
    await Promise.all(
      postesPM.map(async (p) => {
        const fin = p.dateFin ?? new Date('9999-12-31T00:00:00Z');
        motionsPM.set(
          p.id,
          await this.motions(Prisma.sql`m.gouvernement_id = ${p.gouvernementId} AND m.date BETWEEN ${p.dateDebut} AND ${fin}`),
        );
      }),
    );

    const resultat = new Map<string, BilanPoste>();
    const aujourdhui = jourAParis(new Date());
    for (const p of postes) {
      // Rien à compter sur un poste sans aucune donnée de bilan : null, et non
      // zéro. Indicateur par indicateur : un poste de 1990 a des textes
      // (DOSLEG), mais ni réponses en séance ni censure.
      const debut = jour(p.dateDebut);
      const fin = p.dateFin ? jour(p.dateFin) : null;
      const couvre = (ind: 'textes' | 'reponsesSeance' | 'censure') => aDesDonnees(ind, debut, fin, aujourdhui);
      if (!couvre('textes') && !couvre('reponsesSeance') && !couvre('censure')) continue;
      const signes = signatures.filter((s) => s.posteId === p.id);
      const chef = signes.filter((s) => s.role === 'chef_de_file');
      const rep = reponses.filter((r) => r.posteId === p.id);
      const bilan = bilanVide();
      if (couvre('textes')) {
        bilan.textes = {
          chefDeFile: compterProjets(chef.map((s) => s.projet)),
          cosignataire: signes.length - chef.length,
          liste: details ? signes.map((s) => ({ role: s.role, ...projet(s.projet) })) : undefined,
          couverture: couverture('textes', [{ debut, fin }], aujourdhui),
        };
      }
      if (couvre('reponsesSeance')) {
        bilan.reponses = {
          assemblee: rep.find((r) => r.chambre === 'assemblee')?.n ?? 0,
          senat: rep.find((r) => r.chambre === 'senat')?.n ?? 0,
        };
      }
      if (p.rangProtocolaire === 1 && couvre('censure')) {
        const eng = engagements.filter((e) => e.posteId === p.id);
        const mot = motionsPM.get(p.id) ?? [];
        bilan.premierMinistre = {
          engagements: eng.length,
          motions: mot.length,
          motionsAdoptees: mot.filter((m) => m.adoptee === true).length,
          listeEngagements: details
            ? eng.map((e) => ({ date: jour(e.date), dossier: e.dossier, texte: texteEngagement(e) }))
            : undefined,
          listeMotions: details ? mot.map(motion) : undefined,
        };
      }
      resultat.set(p.id, bilan);
    }
    return resultat;
  }
}
