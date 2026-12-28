import type { ReunionDetail } from "@clair/data";

/**
 * Titre de la page : « Séance publique » pour une séance (sa pseudo-commission est la chambre
 * elle-même et n'apprend rien), sinon le nom de l'organe réuni. Hors de l'écran, qui est un module
 * client : la route s'en sert aussi côté serveur, pour les métadonnées.
 */
export const titreDeReunion = (reunion: ReunionDetail) =>
  reunion.type === "seance"
    ? "Séance publique"
    : (reunion.commission?.nom ?? "Réunion de commission");
