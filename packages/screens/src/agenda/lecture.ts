import type { AgendaActe, AgendaReunion } from "@clair/data";
import { nomAffiche } from "../shared/reunions/reunions.ts";
import { jourParis } from "./params.ts";

/**
 * Ce que l'agenda dit d'une réunion ou d'un acte du Gouvernement : titre, nature, horaire, ordre
 * du jour (reprise de `lib/agenda.ts` et `ActeGouvernementCard.tsx` de apps/web). Les heures et
 * les jours sont ceux de Paris, quel que soit le fuseau du lecteur.
 */

/** Sans heure de fin connue, une réunion est réputée durer 4 h. */
const DUREE_PAR_DEFAUT_MS = 4 * 60 * 60 * 1000;
const DEMI_JOURNEE_MS = 12 * 60 * 60 * 1000;

/** Ce qu'il faut d'une réunion pour la nommer, sur l'agenda comme sur l'accueil. */
type Nommable = { type: string; commission: { nom: string; type?: string | null } | null };
type Horaire = Pick<AgendaReunion, "dateDebut" | "dateFin">;

const HEURE_A_PARIS = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
});

export const heureAParis = (iso: string) => HEURE_A_PARIS.format(new Date(iso));

/** Jour `YYYY-MM-DD` à Paris d'un instant ISO. */
export const jourAParis = (iso: string) => jourParis(new Date(iso));

const minutesAParis = (iso: string) => {
  const [heures = 0, minutes = 0] = heureAParis(iso).split(":").map(Number);
  return heures * 60 + minutes;
};

export const decalerJour = (jour: string, ecart: number) => {
  const date = new Date(`${jour}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ecart);
  return date.toISOString().slice(0, 10);
};

/** Déplacement ou mission : la source les date de minuit, sur plusieurs jours. */
const surPlusieursJours = ({ dateDebut, dateFin }: Horaire) =>
  dateFin !== null &&
  minutesAParis(dateDebut) === 0 &&
  jourAParis(dateFin) !== jourAParis(dateDebut);

export const estSansHoraire = (reunion: Horaire) =>
  surPlusieursJours(reunion) || (minutesAParis(reunion.dateDebut) === 0 && !reunion.dateFin);

const joursDeLaReunion = (reunion: Horaire) => {
  const debut = jourAParis(reunion.dateDebut);
  if (!reunion.dateFin || !surPlusieursJours(reunion)) return [debut];
  const fin = jourAParis(reunion.dateFin);
  const jours: string[] = [];
  for (let jour = debut; jour <= fin && jours.length < 62; jour = decalerJour(jour, 1))
    jours.push(jour);
  return jours;
};

const MOIS_COURTS = "janv.,févr.,mars,avr.,mai,juin,juil.,août,sept.,oct.,nov.,déc.".split(",");

const jourAbrege = (jour: string) =>
  `${Number(jour.slice(8))} ${MOIS_COURTS[Number(jour.slice(5, 7)) - 1]}`;

/** « 14:30 », « 14:30 – 16:00 », « Journée » ou « 20 – 23 nov. ». */
export const horaireDeLaReunion = (reunion: Horaire): { debut: string; fin: string | null } => {
  const { dateDebut, dateFin } = reunion;
  if (dateFin && surPlusieursJours(reunion))
    return { debut: jourAbrege(jourAParis(dateDebut)), fin: jourAbrege(jourAParis(dateFin)) };
  if (estSansHoraire(reunion)) return { debut: "Journée", fin: null };
  if (!dateFin) return { debut: heureAParis(dateDebut), fin: null };
  // Fin un autre jour : l'heure suffit pour une séance qui passe minuit, la date est plus juste
  // pour une réunion qui reprend le lendemain.
  const longue = new Date(dateFin).getTime() - new Date(dateDebut).getTime() > DEMI_JOURNEE_MS;
  return {
    debut: heureAParis(dateDebut),
    fin:
      longue && jourAParis(dateFin) !== jourAParis(dateDebut)
        ? jourAbrege(jourAParis(dateFin))
        : heureAParis(dateFin),
  };
};

export const estAnnulee = (reunion: Pick<AgendaReunion, "etat">) => reunion.etat === "annule";
export const estSeance = (reunion: Pick<AgendaReunion, "type">) => reunion.type === "seance";

/**
 * Titre d'une réunion. L'organe d'une séance (« Assemblée nationale de la 17ème législature ») ne
 * dit rien au lecteur : la chambre est déjà donnée à côté.
 */
export const titreDeReunion = (reunion: Nommable) => {
  if (estSeance(reunion)) return "Séance publique";
  if (reunion.commission?.nom) return nomAffiche(reunion.commission.nom);
  if (reunion.type === "initiative_parlementaire") return "Réunion d'un groupe d'études";
  return "Réunion de commission";
};

const NATURES: Record<string, string> = {
  hemicycle: "Séance publique",
  permanente: "Commission permanente",
  enquete: "Commission d'enquête",
  mission_info: "Mission d'information",
  delegation: "Délégation",
  office: "Office parlementaire",
  groupe_etudes: "Groupe d'études",
  groupe_amitie: "Groupe d'amitié",
  mixte_paritaire: "Commission mixte paritaire",
  assemblee_internationale: "Délégation internationale",
  speciale: "Commission spéciale",
};

/** Nature de l'organe, pour la pastille : « Commission d'enquête », « Groupe d'amitié »… */
export const natureDeReunion = (reunion: Nommable) =>
  (estSeance(reunion) ? NATURES.hemicycle : NATURES[reunion.commission?.type ?? ""]) ??
  (reunion.type === "initiative_parlementaire" ? "Groupe d'études" : "Commission");

/** Points de l'ordre du jour : retours à la ligne de l'Assemblée, « | » du Sénat. */
export const pointsDeLOrdreDuJour = (odj: string | null | undefined) =>
  (odj ?? "")
    .split(/\r\n|\r|\n|\|/)
    .map((point) =>
      point
        .replace(/^[\s\-–—•·.*]+/, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((point) => point.length > 1)
    .map((point) => point.charAt(0).toLocaleUpperCase("fr-FR") + point.slice(1));

export const MOMENTS = [
  { cle: "matin", label: "Matin" },
  { cle: "apres-midi", label: "Après-midi" },
  { cle: "soir", label: "Soir" },
] as const;
export type Moment = (typeof MOMENTS)[number]["cle"];

/** Matin avant 12 h, soir à partir de 19 h, à Paris. */
export const momentDeLaReunion = (reunion: Pick<AgendaReunion, "dateDebut">): Moment => {
  const minutes = minutesAParis(reunion.dateDebut);
  return minutes < 12 * 60 ? "matin" : minutes < 19 * 60 ? "apres-midi" : "soir";
};

/** Fin réelle, ou présumée quatre heures après le début. */
export const finPresumee = ({ dateDebut, dateFin }: Horaire) =>
  dateFin ? new Date(dateFin).getTime() : new Date(dateDebut).getTime() + DUREE_PAR_DEFAUT_MS;

export const estEnCours = (reunion: Horaire, instant: number) =>
  instant >= new Date(reunion.dateDebut).getTime() && instant <= finPresumee(reunion);

/**
 * « 2e séance » : rang d'une séance de l'Assemblée dans sa journée, quand il y en a plusieurs. Le
 * Sénat ne numérote pas les siennes.
 */
export const rangsDesSeances = (reunions: readonly AgendaReunion[]) => {
  const parJour = new Map<string, AgendaReunion[]>();
  for (const reunion of reunions) {
    if (!estSeance(reunion) || estAnnulee(reunion)) continue;
    if (reunion.commission?.chambre !== "assemblee") continue;
    const jour = jourAParis(reunion.dateDebut);
    parJour.set(jour, [...(parJour.get(jour) ?? []), reunion]);
  }
  const rangs = new Map<string, string>();
  for (const seances of parJour.values()) {
    if (seances.length < 2) continue;
    seances
      .sort((a, b) => a.dateDebut.localeCompare(b.dateDebut))
      .forEach((seance, index) => {
        rangs.set(seance.id, index === 0 ? "1re séance" : `${index + 1}e séance`);
      });
  }
  return rangs;
};

/**
 * Réunions rangées par jour à Paris : l'API les range par jour UTC, et une réunion de 0 h 30
 * tombait la veille. Une mission de plusieurs jours figure à chacun de ses jours.
 */
export const reunionsParJour = (reunions: readonly AgendaReunion[]) => {
  const uniques = new Map(reunions.map((reunion) => [reunion.id, reunion]));
  const triees = [...uniques.values()].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  const parJour: Record<string, AgendaReunion[]> = {};
  for (const reunion of triees)
    for (const jour of joursDeLaReunion(reunion)) {
      parJour[jour] ??= [];
      parJour[jour].push(reunion);
    }
  return parJour;
};

const DEPOT = { assemblee: "à l’Assemblée nationale", senat: "au Sénat" } as const;

/** Surtitre, titre et contexte d'un acte du Gouvernement, lus aussi par la recherche. */
export const texteDeLActe = (
  acte: AgendaActe,
): { surtitre: string; titre: string; detail: string | null } => {
  const gouvernement = acte.gouvernement?.nom
    ? `gouvernement ${acte.gouvernement.nom}`
    : "Gouvernement";
  switch (acte.type) {
    case "nomination":
      return { surtitre: "Gouvernement", titre: `Nomination du ${gouvernement}`, detail: null };
    case "fin":
      return { surtitre: "Gouvernement", titre: `Fin du ${gouvernement}`, detail: null };
    case "projet":
      return {
        surtitre: `Dépôt d’un projet de loi ${acte.chambre ? DEPOT[acte.chambre] : ""}`.trim(),
        titre: acte.dossier.titre,
        detail: gouvernement.charAt(0).toUpperCase() + gouvernement.slice(1),
      };
    case "engagement":
      return {
        surtitre: "Recours à l’article 49, alinéa 3",
        titre: `Le ${gouvernement} engage sa responsabilité`,
        detail: acte.dossier.titre.replace(
          /^Engagement de la responsabilité du Gouvernement sur /i,
          "",
        ),
      };
    case "motion":
      return {
        surtitre: `Motion de censure · article 49, alinéa ${acte.alinea}`,
        titre: `Motion de censure ${acte.scrutin.sort === "adopte" ? "adoptée" : "rejetée"}`,
        detail: [
          `Contre le ${gouvernement}`,
          acte.premierSignataire ? `déposée par ${acte.premierSignataire}` : null,
        ]
          .filter(Boolean)
          .join(", "),
      };
  }
};
