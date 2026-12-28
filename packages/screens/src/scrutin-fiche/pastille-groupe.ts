import type { CSSProperties } from "react";

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Texte foncé de la charte et gris de repli d'apps/web (`couleurDeTexteSur`, `#888`). */
const FONCE = "#020817";
const SANS_COULEUR = "#888888";

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((debut) => {
    const canal = Number.parseInt(hex.slice(debut, debut + 2), 16) / 255;
    return canal <= 0.03928 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Pastille pleine à la couleur du groupe (donnée de l'API), et le texte, blanc ou foncé, qui
 * contraste le plus avec elle.
 */
export const fondDeGroupe = (couleur: string | null | undefined): CSSProperties => {
  const trouve = HEX.exec(couleur?.trim() ?? "")?.[1] ?? SANS_COULEUR.slice(1);
  const hex = trouve.length === 3 ? [...trouve].map((c) => c + c).join("") : trouve;
  const l = luminance(hex) + 0.05;
  const surBlanc = 1.05 / l;
  const surFonce = l / (luminance(FONCE.slice(1)) + 0.05);
  return { backgroundColor: `#${hex}`, color: surFonce > surBlanc ? FONCE : "#ffffff" };
};
