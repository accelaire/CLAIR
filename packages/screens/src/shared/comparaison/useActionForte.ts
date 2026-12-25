"use client";

import { useEffect, useRef } from "react";
import { signalerActionForte } from "../../feedback/relance.ts";

/**
 * Une comparaison affichée est une action forte pour l'invitation à donner son avis, comptée une
 * fois par visite de la page.
 */
export const useActionForte = (affichee: boolean) => {
  const faite = useRef(false);
  useEffect(() => {
    if (!affichee || faite.current) return;
    faite.current = true;
    signalerActionForte();
  }, [affichee]);
};
