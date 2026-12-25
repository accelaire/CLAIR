"use client";

import type { SearchPersonne } from "@clair/data";
import { useCallback, useEffect, useState } from "react";

export type ChambreDeReunion = "assemblee" | "senat";

/** Ce que la page retient de l'élu choisi : de quoi l'afficher sans requête. */
export type EluSuivi = {
  slug: string;
  prenom: string;
  nom: string;
  photoUrl: string | null;
  groupe: string | null;
  departement: string | null;
};

const cleDeStockage = (chambre: ChambreDeReunion) => `clair_elu_suivi_${chambre}`;

const texteOuNul = (valeur: unknown) => (typeof valeur === "string" ? valeur : null);

/** Élu lu dans le stockage du navigateur ; `null` si l'entrée manque ou n'est pas lisible. */
export const lireEluSuivi = (chambre: ChambreDeReunion): EluSuivi | null => {
  try {
    const brut: unknown = JSON.parse(localStorage.getItem(cleDeStockage(chambre)) ?? "null");
    if (typeof brut !== "object" || brut === null) return null;
    const champs = new Map<string, unknown>(Object.entries(brut));
    const slug = texteOuNul(champs.get("slug"));
    const nom = texteOuNul(champs.get("nom"));
    if (!slug || !nom) return null;
    return {
      slug,
      nom,
      prenom: texteOuNul(champs.get("prenom")) ?? "",
      photoUrl: texteOuNul(champs.get("photoUrl")),
      groupe: texteOuNul(champs.get("groupe")),
      departement: texteOuNul(champs.get("departement")),
    };
  } catch {
    return null;
  }
};

const ecrireEluSuivi = (chambre: ChambreDeReunion, elu: EluSuivi | null) => {
  try {
    if (elu) localStorage.setItem(cleDeStockage(chambre), JSON.stringify(elu));
    else localStorage.removeItem(cleDeStockage(chambre));
  } catch {
    // Navigation privée ou stockage plein : l'élu ne sera simplement pas retenu.
  }
};

/**
 * Élu suivi d'une séance à l'autre, sur cet appareil seulement (même clé que apps/web : le choix
 * fait sur le site actuel est repris). Lu après le montage : la page servie est la même pour tous.
 */
export const useEluSuivi = (chambre: ChambreDeReunion) => {
  const [elu, setElu] = useState<EluSuivi | null>(null);
  useEffect(() => setElu(lireEluSuivi(chambre)), [chambre]);
  const choisir = useCallback(
    (suivant: EluSuivi | null) => {
      setElu(suivant);
      ecrireEluSuivi(chambre, suivant);
    },
    [chambre],
  );
  return [elu, choisir] as const;
};

/** Élu d'après un résultat de recherche ; `null` pour une personne sans mandat parlementaire. */
export const eluDepuisRecherche = (personne: SearchPersonne): EluSuivi | null =>
  personne.parlementaire
    ? {
        slug: personne.parlementaire.slug,
        prenom: personne.prenom,
        nom: personne.nom,
        photoUrl: personne.photoUrl,
        groupe: personne.parlementaire.groupe?.nom ?? null,
        departement: personne.parlementaire.circonscription?.nom ?? null,
      }
    : null;

/** « 1er » → « art. 1er » ; « Après 3 » → « après l'art. 3 ». */
const articleDe = (article: string | null) => {
  if (!article) return null;
  const position = /^(après|avant)\s+(.+)$/i.exec(article.trim());
  return position?.[1]
    ? `${position[1].toLowerCase()} l'art. ${position[2]}`
    : `art. ${article.trim()}`;
};

/** « Projet de loi d'exemple · art. 12 · amendement n° 3898 » ; `null` si le compte rendu n'en dit rien. */
export const sujetDeLaPrise = (prise: {
  dossier: { titre: string } | null;
  articleVise: string | null;
  amendementsVises: string[] | null;
}) => {
  const amendements = prise.amendementsVises ?? [];
  const parties = [
    prise.dossier?.titre,
    articleDe(prise.articleVise),
    amendements.length > 0
      ? `amendement${amendements.length > 1 ? "s" : ""} n° ${amendements.slice(0, 3).join(", ")}${amendements.length > 3 ? "…" : ""}`
      : null,
  ].filter(Boolean);
  return parties.length > 0 ? parties.join(" · ") : null;
};
