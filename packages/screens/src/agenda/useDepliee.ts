import { useEffect, useState } from "react";

const CLE = "agenda-expanded";

const lire = (): string[] => {
  try {
    const lu: unknown = JSON.parse(window.sessionStorage.getItem(CLE) ?? "[]");
    return Array.isArray(lu) ? lu.filter((id) => typeof id === "string") : [];
  } catch {
    // Stockage indisponible ou illisible : rien n'est déplié d'avance.
    return [];
  }
};

/**
 * Ce qui a été déplié reste déplié au retour arrière, le temps de la session. Lu après le premier
 * rendu, qui doit être celui du serveur.
 */
export const useDepliee = (id: string): [boolean, () => void] => {
  const [depliee, setDepliee] = useState(false);
  useEffect(() => {
    if (lire().includes(id)) setDepliee(true);
  }, [id]);
  const basculer = () => {
    const suivante = !depliee;
    setDepliee(suivante);
    const autres = lire().filter((autre) => autre !== id);
    try {
      window.sessionStorage.setItem(CLE, JSON.stringify(suivante ? [...autres, id] : autres));
    } catch {
      // Stockage indisponible : l'état reste celui de la page.
    }
  };
  return [depliee, basculer];
};
