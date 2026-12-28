import type { MesureApplication, StatsApplication, StatutLoi, StatutMesure } from "@clair/data";

/**
 * Règles d'affichage de l'application des lois, reprises de `lib/application-lois.ts` de apps/web :
 * une loi sans mesure n'a pas de taux (ni « 100 % » ni « 0 % ») ; pas de taux sous 5 mesures
 * attendues, les nombres seuls ; une mesure en attente est « dans le délai » pendant six mois, « en
 * retard » ensuite.
 */

export const METHODOLOGIE_APPLICATION = "/methodologie#application-des-lois";

const fr = (n: number) => n.toLocaleString("fr-FR");

/** Un pourcentage à une décimale, à la française (« 87,5 % »). */
export function pourcentage(v: number): string {
  return `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
}

/**
 * Une part : le pourcentage quand il existe, sinon les nombres (D4). `sur` = 0 :
 * rien à compter.
 */
export function part(n: number, sur: number, taux: number | null): string {
  if (sur === 0) return "—";
  return taux === null ? `${fr(n)} sur ${fr(sur)}` : pourcentage(taux);
}

/** Libellé d'une loi sans mesure ; null pour une loi qui en attend. */
export function libelleSansMesure(statut: StatutLoi): string | null {
  if (statut === "application_directe")
    return "D’application directe : aucune mesure réglementaire attendue";
  if (statut === "sans_echeancier")
    return "Pas d’échéancier publié par Légifrance : mesures inconnues";
  return null;
}

/** Mois entiers écoulés de `debut` à `fin` (AAAA-MM-JJ). */
export function moisEntre(debut: string, fin: string): number {
  const [a1, m1, j1] = debut.split("-").map(Number) as [number, number, number];
  const [a2, m2, j2] = fin.split("-").map(Number) as [number, number, number];
  return Math.max(0, (a2 - a1) * 12 + (m2 - m1) - (j2 < j1 ? 1 : 0));
}

/** Un délai en jours, lisible : « 152 jours », « 1 jour ». */
export function enJours(j: number | null): string | null {
  if (j === null) return null;
  return `${fr(j)} jour${j > 1 ? "s" : ""}`;
}

/**
 * Ce qu'on dit d'une mesure (D5). Une mesure en retard l'est depuis la date
 * limite de la loi (six mois après elle).
 */
export function libelleStatutMesure(
  m: Pick<MesureApplication, "statut">,
  dateLimite: string,
  aujourdhui: string,
): string {
  switch (m.statut) {
    case "appliquee":
      return "Appliquée";
    case "sans_objet":
      return "Sans objet";
    case "dans_le_delai":
      return "En attente, dans le délai de six mois";
    case "en_retard": {
      const mois = moisEntre(dateLimite, aujourdhui);
      return mois >= 1
        ? `En attente, en retard de ${mois} mois`
        : "En attente, délai de six mois dépassé";
    }
    default:
      return "État inconnu";
  }
}

/** Rang de tri des mesures pour le lecteur : en retard, dans le délai, appliquées, sans objet. */
export const ORDRE_STATUT: Record<StatutMesure, number> = {
  en_retard: 0,
  dans_le_delai: 1,
  inconnu: 2,
  appliquee: 3,
  sans_objet: 4,
};

/** Les lois du groupe, rangées par ce qu'elles attendent. `qualite` : « comme chef de file ». */
export function phraseLois(s: StatsApplication, qualite?: string): string {
  const morceaux = [
    s.loisAvecMesures > 0 &&
      `${fr(s.loisAvecMesures)} attend${s.loisAvecMesures > 1 ? "ent" : ""} des mesures réglementaires`,
    s.loisApplicationDirecte > 0 && `${fr(s.loisApplicationDirecte)} d’application directe`,
    s.loisSansEcheancier > 0 && `${fr(s.loisSansEcheancier)} sans échéancier publié`,
  ].filter((m): m is string => !!m);
  const lois = `${fr(s.lois)} loi${s.lois > 1 ? "s" : ""} promulguée${s.lois > 1 ? "s" : ""}${qualite ? ` ${qualite}` : ""}`;
  return `${lois}${morceaux.length ? ` : ${morceaux.join(", ")}` : ""}.`;
}
