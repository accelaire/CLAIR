import type { GouvernementsReponse, MembresReponse } from "@clair/data";
import {
  creditPhoto,
  libellePoste,
  lienPersonne,
  photoDe,
} from "../shared/gouvernements/gouvernements.ts";
import type { MinistresFiltres } from "./params.ts";

/** Un poste, tel que la carte l'affiche et que les filtres le lisent. */
export type PosteMinistre = {
  /** « Ministre · Armées ». */
  libelle: string;
  domaine: string | null;
  gouvernement: { slug: string; nom: string } | null;
  /** Années de début et de fin ; `null` pour un poste en cours. */
  debut: string;
  fin: string | null;
};

/** Un membre du Gouvernement, réduit à ce que sa carte affiche. */
export type Ministre = {
  slug: string;
  prenom: string;
  nom: string;
  photo: string | null;
  /** Crédit d'une photo de Wikimedia Commons ; absent pour la photo d'une fiche. */
  credit?: string;
  /** Sa fiche de parlementaire, sinon sa page de membre. */
  lien: string | null;
  /** Le plus récent d'abord. */
  postes: PosteMinistre[];
};

export type Ministres = {
  membres: Ministre[];
  domaines: MembresReponse["domaines"];
  source: string;
  sourceHistorique: string | null;
};

/**
 * La réponse de `/gouvernements/membres` réduite aux champs affichés : la liste entière part avec
 * la page (recherche et filtres ne font aucun appel), elle doit rester légère.
 */
export const ministresDe = (reponse: MembresReponse): Ministres => ({
  membres: reponse.data.map((m) => ({
    slug: m.slug,
    prenom: m.prenom,
    nom: m.nom,
    photo: photoDe(m),
    ...(m.photo && !m.parlementaire?.photoUrl ? { credit: creditPhoto(m.photo) } : {}),
    lien: lienPersonne(m),
    postes: m.postes.map((p) => ({
      libelle: libellePoste(p.qualite, p.intituleCourt, p.intitule),
      domaine: p.domaine,
      gouvernement: p.gouvernement ? { slug: p.gouvernement.slug, nom: p.gouvernement.nom } : null,
      debut: p.dateDebut.slice(0, 4),
      fin: p.dateFin?.slice(0, 4) ?? null,
    })),
  })),
  domaines: reponse.domaines,
  source: reponse.source.url,
  sourceHistorique: reponse.sourceHistorique?.url ?? null,
});

const sansAccents = (texte: string) => texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

type Portee = Pick<MinistresFiltres, "portefeuille" | "gouvernement">;

const posteRetenu = (poste: PosteMinistre, { portefeuille, gouvernement }: Portee) =>
  (!portefeuille || poste.domaine === portefeuille) &&
  (!gouvernement || poste.gouvernement?.slug === gouvernement);

/**
 * Les membres retenus : chaque mot cherché est dans leur nom (sans accents ni casse), et un même
 * poste répond aux deux filtres.
 */
export const filtrerMinistres = (
  membres: readonly Ministre[],
  { recherche, ...portee }: Pick<MinistresFiltres, "recherche"> & Portee,
): Ministre[] => {
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  return membres.filter((m) => {
    const nom = sansAccents(`${m.prenom} ${m.nom}`);
    return mots.every((mot) => nom.includes(mot)) && m.postes.some((p) => posteRetenu(p, portee));
  });
};

/** Le poste à montrer : le plus récent de ceux que les filtres retiennent. */
export const posteAffiche = (m: Ministre, portee: Portee): PosteMinistre | undefined =>
  m.postes.find((p) => posteRetenu(p, portee)) ?? m.postes[0];

/** Un gouvernement, réduit au filtre de la liste. */
export type GouvernementOption = { slug: string; nom: string; debut: string };

export const optionsGouvernements = (reponse: GouvernementsReponse): GouvernementOption[] =>
  reponse.data.map(({ slug, nom, dateDebut }) => ({ slug, nom, debut: dateDebut.slice(0, 4) }));
