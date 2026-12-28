import type { FooterProps, HeaderProps } from "@clair/ui";
import { Heart } from "lucide-react";
import { createElement } from "react";

/**
 * Rubriques de l'en-tête, par rôle comme dans apps/web (components/layout/header.tsx, master) :
 * qui décide, les lois et les votes, les élections, le lobbying, les outils.
 */
export const navigation: HeaderProps["navigation"] = [
  {
    label: "Qui décide",
    items: [
      { label: "Députés", href: "/deputes" },
      { label: "Sénateurs", href: "/senateurs" },
      { label: "Gouvernements", href: "/gouvernements" },
      { label: "Ministres", href: "/gouvernements/membres" },
      { label: "Groupes politiques", href: "/groupes" },
      { label: "Commissions", href: "/commissions" },
    ],
  },
  {
    label: "Lois et votes",
    items: [
      { label: "Sujets", href: "/sujets" },
      { label: "Dossiers législatifs", href: "/dossiers" },
      { label: "Scrutins", href: "/scrutins" },
      { label: "Pétitions", href: "/petitions" },
      { label: "Agenda", href: "/agenda" },
    ],
  },
  {
    label: "Élections",
    items: [{ label: "Sénatoriales 2026", href: "/senatoriales-2026" }],
  },
  { label: "Lobbying", href: "/lobbying" },
  {
    label: "Outils",
    items: [
      { label: "Classements", href: "/classements" },
      { label: "Comparer des députés", href: "/deputes?compare=true" },
      { label: "Comparer des sénateurs", href: "/senateurs?compare=true" },
      { label: "Comparer des gouvernements", href: "/gouvernements?compare=true" },
      { label: "Comparer des ministres", href: "/gouvernements/membres?compare=true" },
      { label: "Comprendre", href: "/comprendre" },
      { label: "Guide pratique", href: "/guide" },
    ],
  },
];

export const cta = { label: "Nous soutenir", href: "/soutenir" };

export const DOCS_URL = "https://docs.clair.vote";

/** Pied de page (même contenu que apps/web components/layout/footer.tsx). */
export const footer: Omit<FooterProps, "social"> = {
  tagline: "Plateforme citoyenne de transparence politique. Données 100% publiques, 0% d'opinion.",
  columns: [
    {
      title: "Explorer",
      links: [
        { label: "Députés", href: "/deputes" },
        { label: "Sénateurs", href: "/senateurs" },
        { label: "Gouvernements", href: "/gouvernements" },
        { label: "Groupes politiques", href: "/groupes" },
        { label: "Sujets", href: "/sujets" },
        { label: "Dossiers législatifs", href: "/dossiers" },
        { label: "Scrutins", href: "/scrutins" },
        { label: "Pétitions", href: "/petitions" },
        { label: "Agenda", href: "/agenda" },
        { label: "Lobbying", href: "/lobbying" },
      ],
    },
    {
      title: "Ressources",
      links: [
        { label: "Nous soutenir", href: "/soutenir", accent: true, icon: createElement(Heart) },
        { label: "À propos", href: "/a-propos" },
        { label: "Méthodologie", href: "/methodologie" },
        { label: "Contact", href: "/contact" },
        { label: "Comprendre", href: "/comprendre" },
        { label: "Guide pratique", href: "/guide" },
        { label: "API ouverte", href: "/api" },
        { label: "Documentation", href: DOCS_URL, external: true },
      ],
    },
    {
      title: "Légal",
      links: [
        { label: "Mentions légales", href: "/mentions-legales" },
        { label: "Confidentialité", href: "/confidentialite" },
        { label: "CGU", href: "/cgu" },
      ],
    },
  ],
  sources: [
    { label: "Assemblée nationale", href: "https://data.assemblee-nationale.fr" },
    { label: "Sénat", href: "https://data.senat.fr" },
    { label: "HATVP", href: "https://www.hatvp.fr" },
    { label: "Ministère de l'Intérieur", href: "https://www.elections.interieur.gouv.fr" },
    { label: "DILA", href: "https://echanges.dila.gouv.fr/OPENDATA" },
  ],
};
