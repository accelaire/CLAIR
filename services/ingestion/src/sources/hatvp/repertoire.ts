/**
 * Lecture du répertoire des représentants d'intérêts (HATVP), depuis
 * `agora_repertoire_opendata.json`.
 *
 * POURQUOI LE JSON ET PAS LES CSV, lus jusqu'en décembre 2026. Les deux portent
 * les mêmes 24 360 exercices et 113 437 fiches d'activité (comparés champ à
 * champ le 24/12/2026). Mais l'identifiant d'exercice des CSV est un numéro de
 * ligne, redistribué à chaque export : celui du JSON suit l'exercice d'un
 * fichier à l'autre. Et les CSV coupent les ministères à leurs virgules.
 *
 * Fonctions pures : ni réseau, ni base.
 */
import { ciblesDuLibelle, type Cible } from './cibles';
import { jourHatvp, type ExerciceHatvp } from './exercices';
import { trancheDuLibelle } from './tranches';

type Texte = string | null;

/** Les champs lus du fichier. Un champ sans valeur y est absent. */
export interface PublicationHatvp {
  identifiantNational?: Texte;
  typeIdentifiantNational?: Texte;
  denomination?: Texte;
  nomUsage?: Texte;
  nomUsageHatvp?: Texte;
  sigleHatvp?: Texte;
  categorieOrganisation?: { label?: Texte } | null;
  adresse?: Texte;
  codePostal?: Texte;
  ville?: Texte;
  lienSiteWeb?: Texte;
  dateCreation?: Texte;
  dateCessation?: Texte;
  motifDesinscription?: Texte;
  collaborateurs?: unknown[] | null;
  activites?: { listSecteursActivites?: { label?: Texte }[] | null } | null;
  clients?: {
    denomination?: Texte;
    identifiantNational?: Texte;
    ancienClient?: boolean;
    dateAjout?: Texte;
    dateCessation?: Texte;
    dateDesactivation?: Texte;
  }[] | null;
  exercices?: { publicationCourante?: ExerciceBrut | null }[] | null;
}

interface ExerciceBrut {
  exerciceId?: number;
  dateDebut?: Texte;
  dateFin?: Texte;
  montantDepense?: Texte;
  nombreSalaries?: number | null;
  noActivite?: boolean;
  defautDeclaration?: boolean;
  publicationDate?: Texte;
  activites?: { publicationCourante?: ActiviteBrute | null }[] | null;
}

interface ActiviteBrute {
  identifiantFiche?: Texte;
  objet?: Texte;
  publicationDate?: Texte;
  domainesIntervention?: string[] | null;
  actionsRepresentationInteret?: {
    /** Sic. */
    reponsablesPublics?: string[] | null;
    responsablePublicAutre?: Texte;
    decisionsConcernees?: string[] | null;
    actionsMenees?: string[] | null;
    actionMeneeAutre?: Texte;
    tiers?: string[] | null;
    observation?: Texte;
  }[] | null;
}

export interface OrganisationHatvp {
  identifiantNational: string;
  siren: string | null;
  nom: string;
  nomUsage: string | null;
  sigle: string | null;
  categorie: string | null;
  adresse: string | null;
  codePostal: string | null;
  ville: string | null;
  siteWeb: string | null;
  secteurs: string[];
  /** Personnes nommées au registre. */
  nbPersonnes: number;
  dateCessation: string | null;
  motifCessation: string | null;
  exercices: ExerciceHatvp[];
  activites: ActiviteHatvp[];
  clients: ClientHatvp[];
}

export interface ActiviteHatvp {
  /** `identifiantFiche`, unique dans tout le répertoire. */
  id: string;
  exerciceId: number;
  objet: string;
  observation: string | null;
  datePublication: string;
  domaines: string[];
  cibles: Cible[];
  ciblePrecision: string | null;
  decisions: string[];
  actionsMenees: string[];
  actionPrecision: string | null;
  enPropre: boolean;
  tiers: string[];
}

export interface ClientHatvp {
  nom: string;
  identifiantNational: string;
  ancien: boolean;
  dateAjout: string | null;
  dateCessation: string | null;
}

export interface Repertoire {
  organisations: OrganisationHatvp[];
  /** Ce que le fichier contient et que la lecture n'a pas pu retenir. */
  ecarts: {
    organisationsSansIdentifiant: number;
    /** Même identifiant national que la ligne retenue. */
    organisationsEnDouble: string[];
    exercicesIllisibles: number;
    activitesIllisibles: number;
    clientsSansIdentifiant: number;
    responsablesInconnus: string[];
  };
}

const texte = (v: Texte | undefined): string | null => v?.trim() || null;
const uniques = (valeurs: Iterable<string>): string[] => [...new Set([...valeurs].map((v) => v.trim()).filter(Boolean))];

/** Suffixe d'un `tiers` quand l'organisation agit pour elle-même. */
const EN_PROPRE = /\s*\(en propre\)$/;

/**
 * Lève une erreur si le fichier n'a pas la forme attendue ou si une tranche de
 * dépenses est hors de la grille : un montant mal lu s'afficherait à la place
 * du vrai, mieux vaut garder les données de la veille.
 */
export function lireRepertoire(fichier: unknown): Repertoire {
  const publications = (fichier as { publications?: PublicationHatvp[] } | null)?.publications;
  if (!Array.isArray(publications)) throw new Error('Répertoire HATVP illisible : pas de liste « publications »');

  const ecarts: Repertoire['ecarts'] = {
    organisationsSansIdentifiant: 0,
    organisationsEnDouble: [],
    exercicesIllisibles: 0,
    activitesIllisibles: 0,
    clientsSansIdentifiant: 0,
    responsablesInconnus: [],
  };
  const tranchesInconnues = new Set<string>();
  const responsablesInconnus = new Set<string>();

  const parIdentifiant = new Map<string, PublicationHatvp>();
  for (const p of publications) {
    const identifiant = texte(p.identifiantNational);
    if (!identifiant || !texte(p.denomination)) {
      ecarts.organisationsSansIdentifiant++;
      continue;
    }
    const deja = parIdentifiant.get(identifiant);
    if (!deja) {
      parIdentifiant.set(identifiant, p);
      continue;
    }
    // La HATVP a déjà réinscrit une organisation sous le même identifiant. La
    // plus récente donne la fiche, quel que soit l'ordre du fichier (garder
    // tantôt l'une, tantôt l'autre la faisait changer chaque nuit) ; les
    // exercices et les clients des deux sont gardés.
    ecarts.organisationsEnDouble.push(identifiant);
    const [recente, ancienne] = rang(p) > rang(deja) ? [p, deja] : [deja, p];
    parIdentifiant.set(identifiant, {
      ...recente,
      exercices: [...(ancienne.exercices ?? []), ...(recente.exercices ?? [])],
      clients: [...(ancienne.clients ?? []), ...(recente.clients ?? [])],
    });
  }

  const organisations = [...parIdentifiant].map(([identifiantNational, p]): OrganisationHatvp => {
    const exercices: ExerciceHatvp[] = [];
    const activites: ActiviteHatvp[] = [];
    for (const { publicationCourante: e } of p.exercices ?? []) {
      const [dateDebut, dateFin] = [jourHatvp(e?.dateDebut), jourHatvp(e?.dateFin)];
      if (!e || typeof e.exerciceId !== 'number' || !dateDebut || !dateFin) {
        ecarts.exercicesIllisibles++;
        continue;
      }
      const montantLibelle = texte(e.montantDepense);
      const tranche = montantLibelle ? trancheDuLibelle(montantLibelle) : null;
      if (montantLibelle && !tranche) tranchesInconnues.add(montantLibelle);
      exercices.push({
        id: e.exerciceId,
        dateDebut,
        dateFin,
        montantLibelle,
        montantMin: tranche?.min ?? null,
        montantMax: tranche?.max ?? null,
        effectif: e.nombreSalaries ?? null,
        sansActivite: e.noActivite === true,
        defautDeclaration: e.defautDeclaration === true,
        datePublication: jourHatvp(e.publicationDate),
      });
      for (const { publicationCourante: a } of e.activites ?? []) {
        const activite = a ? lireActivite(a, e.exerciceId) : null;
        if (!activite) {
          ecarts.activitesIllisibles++;
          continue;
        }
        for (const c of activite.cibles) if (c.type === 'autre') responsablesInconnus.add(c.responsable);
        activites.push(activite);
      }
    }

    const clients = new Map<string, ClientHatvp>();
    for (const c of p.clients ?? []) {
      const [identifiant, nom] = [texte(c.identifiantNational), texte(c.denomination)];
      if (!identifiant || !nom) {
        ecarts.clientsSansIdentifiant++;
        continue;
      }
      clients.set(identifiant, {
        nom,
        identifiantNational: identifiant,
        // Un client désactivé dont l'indicateur manque (vu une fois) est ancien.
        ancien: c.ancienClient ?? Boolean(c.dateDesactivation),
        dateAjout: jourHatvp(c.dateAjout),
        dateCessation: jourHatvp(c.dateCessation),
      });
    }

    const nom = texte(p.denomination)!;
    const nomUsage = texte(p.nomUsageHatvp) ?? texte(p.nomUsage);
    return {
      identifiantNational,
      siren: p.typeIdentifiantNational === 'SIREN' ? identifiantNational : null,
      nom,
      nomUsage: nomUsage === nom ? null : nomUsage,
      sigle: texte(p.sigleHatvp),
      categorie: texte(p.categorieOrganisation?.label),
      adresse: texte(p.adresse),
      codePostal: texte(p.codePostal),
      ville: texte(p.ville),
      siteWeb: texte(p.lienSiteWeb),
      secteurs: uniques((p.activites?.listSecteursActivites ?? []).map((s) => s.label ?? '')),
      nbPersonnes: p.collaborateurs?.length ?? 0,
      dateCessation: jourHatvp(p.dateCessation),
      motifCessation: texte(p.motifDesinscription),
      exercices,
      activites,
      clients: [...clients.values()],
    };
  });

  if (tranchesInconnues.size > 0) {
    throw new Error(`Tranches de dépenses HATVP inconnues : ${[...tranchesInconnues].join(' ; ')} (sources/hatvp/tranches.ts)`);
  }
  ecarts.responsablesInconnus = [...responsablesInconnus];
  return { organisations, ecarts };
}

/** `null` sans identifiant, sans objet ou sans date de publication : dater du jour serait l'inventer. */
function lireActivite(a: ActiviteBrute, exerciceId: number): ActiviteHatvp | null {
  const id = texte(a.identifiantFiche);
  const objet = texte(a.objet);
  const datePublication = jourHatvp(a.publicationDate);
  if (!id || !objet || !datePublication) return null;

  // Neuf fiches sur 113 437 réunissent deux ou trois actions : leurs
  // responsables, décisions et tiers s'additionnent.
  const actions = a.actionsRepresentationInteret ?? [];
  const cibles = new Map<string, Cible>();
  for (const libelle of actions.flatMap((x) => x.reponsablesPublics ?? [])) {
    for (const c of ciblesDuLibelle(libelle)) cibles.set(`${c.responsable}|${c.organisme ?? ''}`, c);
  }
  const reunir = (champ: (x: (typeof actions)[number]) => Texte | undefined): string | null =>
    uniques(actions.map((x) => champ(x) ?? '')).join('\n\n') || null;
  const tiers = actions.flatMap((x) => x.tiers ?? []);

  return {
    id,
    exerciceId,
    objet,
    observation: reunir((x) => x.observation),
    datePublication,
    domaines: uniques(a.domainesIntervention ?? []),
    cibles: [...cibles.values()],
    ciblePrecision: reunir((x) => x.responsablePublicAutre),
    decisions: uniques(actions.flatMap((x) => x.decisionsConcernees ?? [])),
    actionsMenees: uniques(actions.flatMap((x) => x.actionsMenees ?? [])),
    actionPrecision: reunir((x) => x.actionMeneeAutre),
    enPropre: tiers.some((t) => EN_PROPRE.test(t)),
    tiers: uniques(tiers.filter((t) => !EN_PROPRE.test(t))),
  };
}

/** Date de création, « 20/02/2025 14:55:17 », sous une forme qui se compare. */
function rang(p: PublicationHatvp): string {
  const date = p.dateCreation ?? '';
  return `${jourHatvp(date) ?? ''}${date.slice(10)}|${p.denomination ?? ''}`;
}
