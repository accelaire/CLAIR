import type {
  FonctionParlementaire,
  MandatLocal,
  MandatParlementaire,
  ParlementaireDetail,
} from "@clair/data";
import {
  type Mandat,
  type MandatFonction,
  type MandatLocalFrise,
  MandatsTimeline,
} from "@clair/ui";
import { versFrise } from "../shared/gouvernements/BilanEntree.tsx";
import { regrouperPostes } from "../shared/gouvernements/gouvernements.ts";
import { groupeHref, libelleLegislature } from "../shared/parlementaires/chambre.ts";
import { mandatDeLaFonction } from "../shared/parlementaires/fonctions-par-mandat.ts";
import { fonctionEtLieu } from "../shared/parlementaires/mandats-locaux.ts";
import { aUnBilan, BilanPosteLigne } from "./BilanPoste.tsx";

export const periodeDe = (mandat: MandatParlementaire) => {
  if (mandat.legislature !== null) return libelleLegislature(mandat.legislature);
  if (mandat.mandature !== null) return `Mandature ${mandat.mandature}`;
  return mandat.chambre === "senat" ? "Mandat de sénateur" : "Mandat de député";
};

export const versFonction = (fonction: FonctionParlementaire): MandatFonction => ({
  id: fonction.id,
  qualite: fonction.qualite,
  organe: fonction.commission?.nom ?? fonction.institution ?? fonction.typeOrgane,
  href: fonction.commission ? `/commissions/${fonction.commission.slug}` : undefined,
  dateDebut: fonction.dateDebut,
  dateFin: fonction.dateFin,
});

/** Session du Sénat (1er octobre au 30 septembre) contenant une date, par son année de début. */
const sessionDe = (iso: string) => {
  const date = new Date(iso);
  const annee = date.getUTCFullYear();
  return String(date.getUTCMonth() >= 9 ? annee : annee - 1);
};

/**
 * Page du groupe à l'époque du mandat : la législature à l'Assemblée, la session de début au Sénat
 * (une mandature en couvre six). Le mandat de sénateur en cours mène à la page courante.
 */
const groupeDuMandat = ({
  chambre,
  groupe,
  legislature,
  dateDebut,
  dateFin,
}: MandatParlementaire) => {
  if (!groupe) return null;
  const base = groupeHref(chambre, groupe.slug);
  const periode =
    chambre === "assemblee"
      ? legislature !== null
        ? `?legislature=${legislature}`
        : ""
      : dateFin
        ? `?session=${sessionDe(dateDebut)}`
        : "";
  return { sigle: groupe.nom, nom: groupe.nom, couleur: groupe.couleur, href: base + periode };
};

/**
 * Mandats pour la frise, du plus récent au plus ancien : chaque fonction (commission, délégation…)
 * est rattachée au mandat de sa chambre qui la recouvre (`mandatDeLaFonction`).
 */
export const mandatsDeLaFiche = (fiche: ParlementaireDetail): Mandat[] => {
  const recents = [...fiche.mandatsParlementaires].sort((a, b) =>
    b.dateDebut.localeCompare(a.dateDebut),
  );
  const fonctions = new Map<string, FonctionParlementaire[]>();
  for (const fonction of fiche.mandats) {
    const mandat = mandatDeLaFonction(recents, fonction, fiche.chambre);
    if (!mandat) continue;
    fonctions.set(mandat.id, [...(fonctions.get(mandat.id) ?? []), fonction]);
  }
  return recents.map((mandat) => ({
    id: mandat.id,
    chambre: mandat.chambre,
    periode: periodeDe(mandat),
    dateDebut: mandat.dateDebut,
    dateFin: mandat.dateFin,
    groupe: groupeDuMandat(mandat),
    circonscription: mandat.circonscription
      ? `${mandat.circonscription.nom} (${mandat.circonscription.departement})`
      : null,
    fonctions: (fonctions.get(mandat.id) ?? []).map(versFonction),
  }));
};

/** Mandats locaux en cours : la fonction sur une ligne, sa collectivité dessous. */
const locauxDeLaFiche = (locaux: readonly MandatLocal[]): MandatLocalFrise[] =>
  locaux.map(({ id, libelle, debutMandat }) => ({
    id,
    ...fonctionEtLieu(libelle),
    dateDebut: debutMandat,
  }));

const sexeDe = (sexe: string | null): "F" | "M" | null =>
  sexe === "F" || sexe === "M" ? sexe : null;

/**
 * Bloc « Mandats » : une seule frise, du plus récent au plus ancien, des mandats (avec leurs
 * fonctions), des postes au Gouvernement (reconduits regroupés, avec leur bilan) et des mandats
 * locaux, comme `MandatsBlock` d'apps/web. Rien sans mandat ni fonction.
 */
export const FicheMandats = ({ fiche }: { fiche: ParlementaireDetail }) => {
  const mandats = mandatsDeLaFiche(fiche);
  const entrees = regrouperPostes(fiche.fonctionsGouvernementales ?? []);
  const locaux = fiche.mandatsLocaux?.mandats ?? [];
  if (mandats.length + entrees.length + locaux.length + fiche.mandats.length === 0) return null;
  return (
    <MandatsTimeline
      mandats={mandats}
      postes={versFrise(entrees, (entree) =>
        aUnBilan(entree) ? <BilanPosteLigne entree={entree} /> : null,
      )}
      locaux={locauxDeLaFiche(locaux)}
      fonctions={mandats.length === 0 ? fiche.mandats.map(versFonction) : []}
      sexe={sexeDe(fiche.sexe)}
      title="Mandats"
    />
  );
};
