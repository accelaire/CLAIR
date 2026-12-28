import type { AgendaActe, AgendaEvenement, AgendaReunion } from "@clair/data";
import { chambreDeReunion } from "./evenements.ts";
import { estSeance, texteDeLActe } from "./lecture.ts";
import type { AgendaParams, CategorieAgenda } from "./params.ts";

/**
 * Filtres de l'agenda, appliqués dans le navigateur au mois déjà chargé (reprise de
 * `lib/agenda-filtres.ts` de apps/web) : une seule requête par mois, la même pour tous.
 */

const CATEGORIE_PAR_TYPE_ORGANE: Record<string, CategorieAgenda> = {
  hemicycle: "seances",
  permanente: "commissions",
  speciale: "commissions",
  enquete: "commissions",
  mixte_paritaire: "commissions",
  mission_info: "missions",
  delegation: "missions",
  office: "missions",
};

/**
 * Catégorie d'une réunion. Sans organe rattaché, une réunion de l'Assemblée est presque toujours
 * une audition de rapporteurs : elle va avec les missions.
 */
export const categorieDeReunion = (
  reunion: Pick<AgendaReunion, "type" | "commission">,
): CategorieAgenda => {
  if (estSeance(reunion)) return "seances";
  if (reunion.type === "initiative_parlementaire") return "autres";
  const type = reunion.commission?.type;
  return type ? (CATEGORIE_PAR_TYPE_ORGANE[type] ?? "autres") : "missions";
};

/** Minuscules, sans accents ni ponctuation : « Nuñez » se trouve en tapant « nunez ». */
const normaliser = (texte: string) =>
  texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Tous les mots cherchés doivent figurer, dans n'importe quel ordre. */
const trouve = (textes: readonly (string | null | undefined)[], recherche: string) => {
  const corpus = normaliser(textes.filter(Boolean).join(" "));
  return normaliser(recherche)
    .split(" ")
    .every((mot) => corpus.includes(mot));
};

export const nombreDeFiltres = (params: AgendaParams) =>
  [
    params.q.trim(),
    params.chambre,
    params.types.length > 0,
    params.organes.length > 0,
    params.video,
  ].filter(Boolean).length;

export const reunionPasse = (reunion: AgendaReunion, params: AgendaParams) => {
  if (params.chambre && chambreDeReunion(reunion) !== params.chambre) return false;
  const membres = reunion.membresGouvernement ?? [];
  if (params.types.length > 0) {
    const entendu = params.types.includes("gouvernement") && membres.length > 0;
    if (!entendu && !params.types.includes(categorieDeReunion(reunion))) return false;
  }
  const slug = reunion.commission?.slug;
  if (params.organes.length > 0 && !(slug && params.organes.includes(slug))) return false;
  if (params.video && !reunion.captationVideo && !reunion.urlVideo) return false;
  return trouve(
    [
      estSeance(reunion) ? "Séance publique" : null,
      reunion.commission?.nom,
      reunion.odjResume,
      reunion.lieu,
      ...membres.map((membre) => `${membre.prenom} ${membre.nom}`),
    ],
    params.q,
  );
};

/**
 * Un repère ou un acte du Gouvernement n'a ni organe ni vidéo : filtrer par organe ou sur la vidéo
 * les écarte, sauf si leur type est demandé.
 */
const horsReunionPasse = (
  categorie: CategorieAgenda,
  chambre: string | null,
  textes: readonly (string | null | undefined)[],
  params: AgendaParams,
) => {
  const garde =
    params.types.length > 0
      ? params.types.includes(categorie)
      : params.organes.length === 0 && !params.video;
  if (!garde) return false;
  if (params.chambre && chambre && chambre !== params.chambre) return false;
  return trouve(textes, params.q);
};

export const evenementPasse = (evenement: AgendaEvenement, params: AgendaParams) =>
  horsReunionPasse("reperes", evenement.chambre, [evenement.titre, evenement.description], params);

export const actePasse = (acte: AgendaActe, params: AgendaParams) => {
  const { surtitre, titre, detail } = texteDeLActe(acte);
  return horsReunionPasse(
    "gouvernement",
    acte.chambre,
    [surtitre, titre, detail, acte.gouvernement?.nom],
    params,
  );
};

/**
 * Organes du mois, les plus actifs d'abord, avec leur nombre de réunions. La chambre suit le nom
 * quand les deux sont montrées : deux commissions des finances se ressemblent fort.
 */
export const optionsOrganes = (
  reunions: readonly AgendaReunion[],
  chambre: AgendaParams["chambre"],
) => {
  const parSlug = new Map<string, { value: string; label: string; count: number }>();
  for (const reunion of reunions) {
    const organe = reunion.commission;
    if (!organe?.slug || !organe.nom || estSeance(reunion)) continue;
    const sienne = chambreDeReunion(reunion);
    if (chambre && sienne !== chambre) continue;
    const label = chambre ? organe.nom : `${organe.nom} (${sienne === "senat" ? "Sénat" : "AN"})`;
    const option = parSlug.get(organe.slug) ?? { value: organe.slug, label, count: 0 };
    option.count += 1;
    parSlug.set(organe.slug, option);
  }
  return [...parSlug.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr"),
  );
};
