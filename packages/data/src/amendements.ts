import type { OrigineAmendement } from "./lobbying.ts";

/**
 * Renvoi au droit en vigueur repéré dans le dispositif d'un amendement (`renvois` des amendements
 * de `/scrutins/:numero`, `/dossiers/:uid`, `/dossiers/:uid/amendements` et des fiches). Écrit
 * d'après l'API (apps/api, `utils/renvois-legi.ts`) le 2026-11-14.
 *
 * Le repérage est calculé par CLAIR (index de la base LEGI) ; l'adresse mène à Légifrance, dans
 * la version en vigueur au dépôt de l'amendement. Un renvoi douteux est écarté par l'API : un lien
 * faux est pire qu'un lien absent.
 */
export type RenvoiDispositif = {
  /** Positions dans `dispositif` brut, en unités de code UTF-16 (`String#slice`). */
  debut: number;
  fin: number;
  type: "article" | "texte";
  /** Identifiant Légifrance de la version de l'article citée (LEGIARTI). */
  article: string | null;
  /** Identifiant Légifrance du texte : LEGITEXT d'un code, JORFTEXT d'un texte paru au JO. */
  texte: string;
  /** Nature du texte (CODE, LOI, ORDONNANCE…), si l'index la connaît. */
  nature: string | null;
  url: string;
};

/**
 * Renvoi du titre d'un scrutin (`renvoisTitre` de `/scrutins/:numero`), avec de quoi l'expliquer.
 * Les liens mènent à la version en vigueur le jour du vote.
 */
export type RenvoiTitre = RenvoiDispositif & {
  /** Numéro de l'article cité (« 49 », « 34-1 »). */
  numero: string | null;
  /** Alinéa cité (3 pour « article 49, alinéa 3 »). */
  alinea: number | null;
  /** Intitulé du texte cité, d'après la base LEGI. */
  intitule: string | null;
};

/** Amendement que sous-amende un autre. */
export type AmendementParent = {
  id: string;
  uid: string;
  numero: string;
  auteurLibelle: string | null;
};

/**
 * Ce que l'API dit d'un amendement en séance (fiches, dossier, scrutin) : alinéa, discussions,
 * sous-amendements, origine du texte. Tout manque d'une réponse ancienne en cache.
 */
export type SeanceAmendement = OrigineAmendement & {
  /** Liens Légifrance de l'exposé sommaire, en positions dans `exposeSommaire` brut. */
  renvoisExpose?: RenvoiDispositif[];
  alinea?: string | null;
  alineaNumero?: number | null;
  /** Discussion commune : n'a de sens qu'au sein d'un dossier et d'une chambre. */
  idDiscussionCommune?: string | null;
  positionDiscussionCommune?: string | null;
  idDiscussionIdentique?: string | null;
  positionDiscussionIdentique?: string | null;
  amendementParentId?: string | null;
  amendementParent?: AmendementParent | null;
  sousAmendementsCount?: number;
};

/**
 * L'alinéa visé, à lire après l'article : « après l'alinéa 9 », « alinéa 2 ». L'Assemblée publie un
 * libellé, le Sénat un numéro seul ou une mention (« Rédaction complète »).
 */
export const libelleAlinea = ({
  alinea,
  alineaNumero,
}: Pick<SeanceAmendement, "alinea" | "alineaNumero">): string | null => {
  const libelle = alinea?.trim();
  if (libelle) {
    if (/^\d+$/.test(libelle)) return `alinéa ${libelle}`;
    return libelle.charAt(0).toLowerCase() + libelle.slice(1);
  }
  return alineaNumero != null ? `alinéa ${alineaNumero}` : null;
};
