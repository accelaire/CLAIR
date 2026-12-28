"use client";

import { useNavigation } from "@clair/ui";
import { useCallback, useEffect, useState } from "react";
import { estNouveau, sectionNouvelleDe } from "./nouveautes.ts";

/** Même clé que apps/web : une section vue sur l'un des deux sites l'est sur l'autre. */
const CLE = "clair_nouveautes_vues";

const lireVues = () => {
  try {
    const brut: unknown = JSON.parse(localStorage.getItem(CLE) ?? "[]");
    return new Set(Array.isArray(brut) ? brut : []);
  } catch {
    return new Set<unknown>();
  }
};

const ecrireVues = (vues: Set<unknown>) => {
  try {
    localStorage.setItem(CLE, JSON.stringify([...vues]));
  } catch {
    // Stockage refusé (navigation privée, quota) : le marqueur reste affiché.
  }
};

/**
 * `nonVue(chemin)` : section récente que ce visiteur n'a pas encore ouverte. Une section est vue dès
 * qu'une de ses pages s'affiche ; la liste reste dans le navigateur, rien n'est envoyé. Toujours
 * faux avant le montage : le serveur ne connaît pas le visiteur, et un marqueur clignoterait.
 */
export const useNouveautesNonVues = () => {
  const { pathname } = useNavigation();
  const [vues, setVues] = useState<Set<unknown> | null>(null);

  useEffect(() => {
    const lues = lireVues();
    const section = sectionNouvelleDe(pathname);
    if (section && !lues.has(section)) {
      lues.add(section);
      ecrireVues(lues);
    }
    setVues(lues);
  }, [pathname]);

  return useCallback(
    (chemin: string) => vues !== null && estNouveau(chemin) && !vues.has(chemin),
    [vues],
  );
};
