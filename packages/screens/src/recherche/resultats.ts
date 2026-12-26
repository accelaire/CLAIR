import type { SearchCategorie, SearchPersonne, SearchPhotoCredit, SearchResult } from "@clair/data";
import { formatDossierTitre, parseStatut, STATUTS } from "@clair/ui";
import {
  BookOpen,
  Building2,
  FileText,
  Flag,
  Landmark,
  type LucideIcon,
  PenLine,
  Tag,
  Users,
  Vote,
} from "lucide-react";
import { libellePoste, moisAnnee } from "../shared/gouvernements/gouvernements.ts";
import { categorieEnLettres } from "../shared/lobbying/lobbying.ts";
import {
  cheminPetition,
  dateLongue,
  LIBELLE_CHAMBRE,
  libelleEtape,
  signaturesEnClair,
  TON_ETAPE,
  type TonEtiquette,
} from "../shared/petitions/petitions.ts";
import { legislatureLabel, parlementaireHref, scrutinHref } from "../shared/scrutins.ts";

/** Libellés et icônes des catégories (repris de `LIBELLES` de apps/web/app/recherche). */
export const CATEGORIE: Record<SearchCategorie, { pluriel: string; icone: LucideIcon }> = {
  personnes: { pluriel: "Personnes", icone: Users },
  gouvernements: { pluriel: "Gouvernements", icone: Flag },
  groupes: { pluriel: "Groupes", icone: Landmark },
  commissions: { pluriel: "Commissions", icone: BookOpen },
  scrutins: { pluriel: "Scrutins", icone: Vote },
  sujets: { pluriel: "Sujets", icone: Tag },
  lobbyistes: { pluriel: "Lobbyistes", icone: Building2 },
  dossiers: { pluriel: "Dossiers", icone: FileText },
  petitions: { pluriel: "Pétitions", icone: PenLine },
};

const CATEGORIE_DU_TYPE: Record<SearchResult["_type"], SearchCategorie> = {
  personne: "personnes",
  gouvernement: "gouvernements",
  groupe: "groupes",
  commission: "commissions",
  scrutin: "scrutins",
  sujet: "sujets",
  lobbyiste: "lobbyistes",
  dossier: "dossiers",
  petition: "petitions",
};

export const categorieDe = (resultat: SearchResult) => CATEGORIE_DU_TYPE[resultat._type];

/** Clé stable d'un résultat dans une liste. */
export const cleDe = (resultat: SearchResult) => {
  switch (resultat._type) {
    case "personne":
      return resultat.cle;
    case "gouvernement":
      return `gouvernement-${resultat.slug}`;
    case "petition":
      return `petition-${resultat.chambre}-${resultat.numero}`;
    default:
      return `${resultat._type}-${resultat.id}`;
  }
};

export type TonBadge =
  | "neutre"
  | "info"
  | "succes"
  | "avertissement"
  | "erreur"
  | `petition-${"bleu" | "violet" | "vert" | "ambre" | "gris"}`;

/** Une carte, de la même forme quel que soit le type du résultat. */
export type Carte = {
  href: string;
  titre: string;
  /** Titre long (scrutin, dossier) : coupé à deux lignes. */
  titreLong?: boolean;
  badge?: { texte: string; ton: TonBadge };
  contexte?: string;
  /** Pastille de couleur devant le contexte (groupe politique, écrit à côté). */
  pastille?: string | null;
  detail?: string;
  photo?: string | null;
  /** Crédit d'une photo de Wikimedia Commons. */
  credit?: string;
};

const joindre = (...morceaux: (string | null | false | undefined)[]) =>
  morceaux.filter(Boolean).join(" · ") || undefined;

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);

/** « 1 scrutin », « 12 scrutins ». */
export const compte = (n: number, mot: string) =>
  `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;

const nomChambre = (chambre: string) => (chambre === "senat" ? "Sénat" : "Assemblée nationale");

const creditDe = ({ auteur, licence }: SearchPhotoCredit) =>
  `Photo : ${auteur ? `${auteur}, ` : ""}${licence}, Wikimedia Commons`;

/** « Ancien député · XVIe législature », « Sénatrice », « Ancienne sénatrice · jusqu'en 2020 ». */
const ligneParlement = ({ parlementaire, sexe }: SearchPersonne): string | undefined => {
  if (!parlementaire) return undefined;
  const femme = sexe === "F";
  const fonction =
    parlementaire.chambre === "senat"
      ? femme
        ? "sénatrice"
        : "sénateur"
      : femme
        ? "députée"
        : "député";
  const mandat = parlementaire.dernierMandat;
  const periode =
    parlementaire.actif || !mandat
      ? null
      : mandat.legislature != null
        ? legislatureLabel(mandat.legislature)
        : mandat.mandature != null
          ? `Mandature ${mandat.mandature}`
          : mandat.dateFin
            ? `jusqu'en ${new Date(mandat.dateFin).getUTCFullYear()}`
            : null;
  return joindre(
    parlementaire.actif ? majuscule(fonction) : `${femme ? "Ancienne" : "Ancien"} ${fonction}`,
    periode,
    parlementaire.groupe?.nom,
    parlementaire.circonscription?.nom,
  );
};

/** « Ministre · Culture · Gouvernement Exemple II, jusqu'en févr. 2026 ». */
const ligneGouvernement = ({ gouvernement }: SearchPersonne): string | undefined => {
  const poste = gouvernement?.dernierPoste;
  if (!poste) return undefined;
  const texte = joindre(
    libellePoste(poste.qualite, poste.intituleCourt, poste.intitule),
    poste.gouvernement && `Gouvernement ${poste.gouvernement.nom}`,
  );
  return poste.dateFin === null ? texte : `${texte}, jusqu'en ${moisAnnee(poste.dateFin)}`;
};

/** Sa fiche de parlementaire si elle en a une, sinon sa page de membre du Gouvernement. */
const lienPersonne = ({ parlementaire, gouvernement }: SearchPersonne) => {
  if (parlementaire) return parlementaireHref(parlementaire.chambre, parlementaire.slug);
  return gouvernement ? `/gouvernements/membres/${gouvernement.membreSlug}` : "/gouvernements";
};

const cartePersonne = (personne: SearchPersonne): Carte => {
  const parlement = ligneParlement(personne);
  const gouvernement = ligneGouvernement(personne);
  const poste = personne.gouvernement?.dernierPoste;
  const finMandat = personne.parlementaire?.dernierMandat?.dateFin?.slice(0, 10) ?? "";
  // La fonction en cours d'abord ; à défaut, la plus récente.
  const gouvernementEnPremier =
    poste != null &&
    (poste.dateFin === null || (!personne.parlementaire?.actif && poste.dateFin >= finMandat));
  return {
    href: lienPersonne(personne),
    titre: `${personne.prenom} ${personne.nom}`,
    contexte: gouvernementEnPremier ? gouvernement : parlement,
    pastille: gouvernementEnPremier ? null : personne.parlementaire?.groupe?.couleur,
    detail: gouvernementEnPremier ? parlement : gouvernement,
    photo: personne.photoUrl,
    credit: personne.photoCredit && personne.photoUrl ? creditDe(personne.photoCredit) : undefined,
  };
};

const TON_ETAT: Record<string, TonBadge> = {
  en_cours: "avertissement",
  adopte: "info",
  rejete: "erreur",
  promulgue: "succes",
};

/** Teinte de l'étape d'une pétition : la même que sur sa fiche et dans la liste des pétitions. */
const TON_PETITION: Record<TonEtiquette, TonBadge> = {
  bleu: "petition-bleu",
  violet: "petition-violet",
  vert: "petition-vert",
  ambre: "petition-ambre",
  gris: "petition-gris",
  neutre: "neutre",
};

const jourLong = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

export const carteDe = (resultat: SearchResult): Carte => {
  switch (resultat._type) {
    case "personne":
      return cartePersonne(resultat);
    case "gouvernement": {
      const pm = resultat.premierMinistre;
      const officielle = pm?.parlementaire?.photoUrl;
      return {
        href: `/gouvernements/${resultat.slug}`,
        titre: `Gouvernement ${resultat.nom}`,
        badge: resultat.enCours ? { texte: "En cours", ton: "avertissement" } : undefined,
        contexte: pm ? `Premier ministre : ${pm.prenom} ${pm.nom}` : undefined,
        detail: `${moisAnnee(resultat.dateDebut)} → ${resultat.dateFin ? moisAnnee(resultat.dateFin) : "en cours"}`,
        photo: officielle ?? pm?.photo?.url,
        credit: !officielle && pm?.photo ? creditDe(pm.photo) : undefined,
      };
    }
    case "groupe":
      return {
        href: `/groupes/${resultat.chambre || "assemblee"}/${resultat.slug}`,
        titre: resultat.nom,
        contexte:
          resultat.nomComplet && resultat.nomComplet !== resultat.nom
            ? resultat.nomComplet
            : undefined,
        pastille: resultat.couleur,
        detail: joindre(
          nomChambre(resultat.chambre),
          resultat.statsMembresActifs ? `${resultat.statsMembresActifs} membres` : null,
        ),
      };
    case "commission":
      return {
        href: `/commissions/${resultat.slug}`,
        titre: resultat.nomCourt || resultat.nom,
        badge: resultat.actif ? undefined : { texte: "Dissoute", ton: "neutre" },
        contexte:
          resultat.nomCourt && resultat.nomCourt !== resultat.nom ? resultat.nom : undefined,
        detail: joindre(nomChambre(resultat.chambre), resultat.type?.replace(/_/g, " ")),
      };
    case "scrutin": {
      const statut = parseStatut(resultat.sort);
      return {
        href: scrutinHref(resultat),
        titre: resultat.titre,
        titreLong: true,
        badge: {
          texte: statut ? STATUTS[statut].label : resultat.sort,
          ton:
            resultat.sort === "adopte"
              ? "succes"
              : resultat.sort === "rejete"
                ? "erreur"
                : "neutre",
        },
        detail: joindre(
          `Scrutin n° ${resultat.numero}`,
          jourLong.format(new Date(resultat.date)),
          resultat.chambre === "congres" ? "Congrès" : nomChambre(resultat.chambre),
        ),
      };
    }
    case "sujet":
      return {
        href: `/sujets/${resultat.slug}`,
        titre: resultat.label,
        titreLong: true,
        contexte: resultat.category ? majuscule(resultat.category) : undefined,
        detail: joindre(
          resultat.scrutinCount ? compte(resultat.scrutinCount, "scrutin") : null,
          resultat.dossierCount ? compte(resultat.dossierCount, "dossier") : null,
        ),
      };
    case "lobbyiste":
      return {
        href: `/lobbying/${resultat.id}`,
        titre: resultat.nom,
        contexte: resultat.secteur ?? undefined,
        detail: categorieEnLettres(resultat) ?? undefined,
      };
    case "dossier": {
      const statut = parseStatut(resultat.etat);
      return {
        href: `/dossiers/${resultat.uid}`,
        titre: formatDossierTitre(resultat.titre, resultat.procedureLibelle),
        titreLong: true,
        badge: resultat.etat
          ? {
              texte: statut ? STATUTS[statut].label : resultat.etat,
              ton: TON_ETAT[resultat.etat] ?? "neutre",
            }
          : undefined,
        detail: resultat.loiNumero ? `Loi n° ${resultat.loiNumero}` : undefined,
      };
    }
    case "petition": {
      const { etape, etapeDate } = resultat;
      return {
        href: cheminPetition(resultat),
        titre: resultat.titre,
        titreLong: true,
        badge: etape
          ? {
              texte: `${libelleEtape(etape, etapeDate)}${etapeDate ? ` · ${dateLongue(etapeDate)}` : ""}`,
              ton: TON_PETITION[TON_ETAPE[etape]],
            }
          : undefined,
        contexte: `${signaturesEnClair(resultat.signatures)} · ${resultat.collecte === "ouverte" ? "signatures ouvertes" : "collecte close"}`,
        detail: `Pétition n° ${resultat.numero} · ${LIBELLE_CHAMBRE[resultat.chambre]}`,
      };
    }
  }
};
