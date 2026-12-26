/**
 * Tokens de CLAIR : source unique des valeurs visuelles du nouveau front.
 *
 * Le CSS (`tokens.css`, généré par `pnpm --filter @clair/theme generate`), le thème Mantine, le
 * Storybook et la documentation en dérivent. En code, on utilise les tokens sémantiques
 * (`var(--clair-fond-…)`, `var(--clair-texte-…)`), jamais les valeurs hexadécimales.
 *
 * Valeurs reprises de `apps/web` (globals.css, tailwind.config.ts, lib/colors.ts), corrigées là où
 * elles ne passaient pas le contraste WCAG AA (voir `tokens.test.ts`).
 */

/** Palette brute. */
export const palette = {
  "bleu-50": "#ECF3FE",
  "bleu-100": "#CEE2FD",
  "bleu-200": "#9EC4FA",
  "bleu-300": "#6DA7F8",
  "bleu-400": "#5598F7",
  "bleu-500": "#297EF5",
  "bleu-600": "#106FF4",
  "bleu-700": "#195BCC",
  "bleu-800": "#1748AB",
  "bleu-900": "#074192",
  blanc: "#FFFFFF",
  "ardoise-50": "#F8FAFC",
  "ardoise-100": "#F1F5F9",
  "ardoise-200": "#E2E8F0",
  "ardoise-500": "#5B6475",
  "ardoise-900": "#0F172A",
  "ardoise-950": "#020817",
  "nuit-950": "#0C0E12",
  "nuit-900": "#12151B",
  "nuit-800": "#22262F",
  "nuit-700": "#373A41",
  "nuit-500": "#767A82",
  "nuit-400": "#94969C",
} as const;

/**
 * Teintes d'apps/web (échelles de Tailwind), pour les couleurs qui distinguent une catégorie :
 * type d'événement, domaine, sorte de résultat. Identiques dans les deux thèmes : c'est l'écran qui
 * choisit la teinte claire et la sombre. Un rôle (texte, fond, statut, vote) prend d'abord un token
 * de `colors`, dont le contraste est testé. On n'ajoute ici que ce qui sert.
 */
export const teintes = {
  blanc: "#FFFFFF",
  encre: "#020817",
  /** Tracés et légendes du radar des groupes. */
  trace: "#CCCCCC",
  "trace-texte": "#808080",
  noir: "#000000",
  /** Bleu de l'État : postes au Gouvernement. */
  etat: "#000091",
  "ardoise-100": "#F1F5F9",
  "ardoise-200": "#E2E8F0",
  "ardoise-300": "#CBD5E1",
  "ardoise-400": "#94A3B8",
  "ardoise-700": "#334155",
  "ardoise-800": "#1E293B",
  "gris-400": "#9CA3AF",
  "gris-700": "#374151",
  "rouge-50": "#FEF2F2",
  "rouge-200": "#FECACA",
  "rouge-300": "#FCA5A5",
  "rouge-400": "#F87171",
  "rouge-500": "#EF4444",
  "rouge-700": "#B91C1C",
  "rouge-800": "#991B1B",
  "rouge-900": "#7F1D1D",
  "rouge-950": "#450A0A",
  "orange-100": "#FFEDD5",
  "orange-400": "#FB923C",
  "orange-500": "#F97316",
  "orange-700": "#C2410C",
  "orange-800": "#9A3412",
  "orange-900": "#7C2D12",
  "ambre-50": "#FFFBEB",
  "ambre-100": "#FEF3C7",
  "ambre-200": "#FDE68A",
  "ambre-300": "#FCD34D",
  "ambre-400": "#FBBF24",
  "ambre-500": "#F59E0B",
  "ambre-700": "#B45309",
  "ambre-900": "#78350F",
  "ambre-950": "#451A03",
  "jaune-400": "#FACC15",
  "jaune-500": "#EAB308",
  "vert-50": "#F0FDF4",
  "vert-100": "#DCFCE7",
  "vert-200": "#BBF7D0",
  "vert-400": "#4ADE80",
  "vert-500": "#22C55E",
  "vert-600": "#16A34A",
  "vert-700": "#15803D",
  "vert-800": "#166534",
  "vert-900": "#14532D",
  "vert-950": "#052E16",
  "emeraude-50": "#ECFDF5",
  "emeraude-100": "#D1FAE5",
  "emeraude-200": "#A7F3D0",
  "emeraude-300": "#6EE7B7",
  "emeraude-400": "#34D399",
  "emeraude-500": "#10B981",
  "emeraude-700": "#047857",
  "emeraude-800": "#065F46",
  "emeraude-900": "#064E3B",
  "emeraude-950": "#022C22",
  "sarcelle-100": "#CCFBF1",
  "sarcelle-400": "#2DD4BF",
  "sarcelle-700": "#0F766E",
  "sarcelle-800": "#115E59",
  "sarcelle-900": "#134E4A",
  "cyan-100": "#CFFAFE",
  "cyan-400": "#22D3EE",
  "cyan-800": "#155E75",
  "cyan-900": "#164E63",
  "ciel-50": "#F0F9FF",
  "ciel-100": "#E0F2FE",
  "ciel-200": "#BAE6FD",
  "ciel-300": "#7DD3FC",
  "ciel-400": "#38BDF8",
  "ciel-500": "#0EA5E9",
  "ciel-700": "#0369A1",
  "ciel-800": "#075985",
  "ciel-900": "#0C4A6E",
  "ciel-950": "#082F49",
  "azur-100": "#DBEAFE",
  "azur-400": "#60A5FA",
  "azur-500": "#3B82F6",
  "azur-700": "#1D4ED8",
  "azur-900": "#1E3A8A",
  "indigo-50": "#EEF2FF",
  "indigo-100": "#E0E7FF",
  "indigo-200": "#C7D2FE",
  "indigo-300": "#A5B4FC",
  "indigo-400": "#818CF8",
  "indigo-500": "#6366F1",
  "indigo-600": "#4F46E5",
  "indigo-700": "#4338CA",
  "indigo-800": "#3730A3",
  "indigo-900": "#312E81",
  "indigo-950": "#1E1B4B",
  "violet-50": "#F5F3FF",
  "violet-100": "#EDE9FE",
  "violet-200": "#DDD6FE",
  "violet-300": "#C4B5FD",
  "violet-400": "#A78BFA",
  "violet-500": "#8B5CF6",
  "violet-700": "#6D28D9",
  "violet-800": "#5B21B6",
  "violet-900": "#4C1D95",
  "violet-950": "#2E1065",
  "pourpre-100": "#F3E8FF",
  "pourpre-400": "#C084FC",
  "pourpre-500": "#A855F7",
  "pourpre-700": "#7E22CE",
  "pourpre-900": "#581C87",
  "rose-100": "#FCE7F3",
  "rose-400": "#F472B6",
  "rose-800": "#9D174D",
  "rose-900": "#831843",
  "framboise-50": "#FFF1F2",
  "framboise-100": "#FFE4E6",
  "framboise-200": "#FECDD3",
  "framboise-300": "#FDA4AF",
  "framboise-400": "#FB7185",
  "framboise-500": "#F43F5E",
  "framboise-700": "#BE123C",
  "framboise-800": "#9F1239",
  "framboise-900": "#881337",
  "framboise-950": "#4C0519",
} as const;

/** Rôles de couleur, identiques en clair et en sombre. */
type ColorRoles = {
  "fond-page": string;
  "fond-surface": string;
  "fond-neutre": string;
  "fond-action": string;
  "fond-action-survol": string;
  "fond-marque": string;
  "fond-marque-fonce": string;
  "texte-sur-action": string;
  "texte-titre": string;
  "texte-defaut": string;
  "texte-mention": string;
  "texte-action": string;
  "bordure-defaut": string;
  "bordure-forte": string;
  focus: string;
  "statut-succes": string;
  "statut-succes-fond": string;
  "statut-erreur": string;
  "statut-erreur-fond": string;
  "statut-avertissement": string;
  "statut-avertissement-fond": string;
  "statut-info": string;
  "statut-info-fond": string;
  "statut-neutre": string;
  "statut-neutre-fond": string;
  "chambre-assemblee": string;
  "chambre-assemblee-fond": string;
  "chambre-senat": string;
  "chambre-senat-fond": string;
  "ecart-haut": string;
  "ecart-haut-vif": string;
  "ecart-bas": string;
  "ecart-bas-vif": string;
  "filtre-orange": string;
  "filtre-orange-fond": string;
  "filtre-orange-bordure": string;
  "filtre-orange-icone": string;
  "filtre-orange-compte": string;
  "filtre-orange-compte-fond": string;
  "filtre-indigo": string;
  "filtre-indigo-fond": string;
  "filtre-indigo-bordure": string;
  "filtre-indigo-icone": string;
  "filtre-indigo-compte": string;
  "filtre-indigo-compte-fond": string;
  "filtre-violet": string;
  "filtre-violet-fond": string;
  "filtre-violet-bordure": string;
  "dissident-fond": string;
  "dissident-fond-ligne": string;
  "dissident-bordure": string;
  "vote-lien": string;
  "vote-lien-fond": string;
  "question-repondue": string;
  "question-repondue-vif": string;
  "question-attente": string;
  "question-attente-vif": string;
  "question-caduque": string;
  "question-caduque-vif": string;
  "question-transformee": string;
  "question-transformee-vif": string;
  "decor-coeur": string;
  "vote-pour": string;
  "vote-pour-fond": string;
  "vote-contre": string;
  "vote-contre-fond": string;
  "vote-abstention": string;
  "vote-abstention-fond": string;
  "vote-absent": string;
  "vote-absent-fond": string;
  "decompte-pour": string;
  "decompte-contre": string;
  "decompte-abstention": string;
  "decompte-ambre": string;
  "decompte-moyen": string;
  "decompte-cohesion": string;
  "picto-pour": string;
  "picto-contre": string;
  "lien-assemblee": string;
  "lien-senat": string;
  "petition-ouverte": string;
  "petition-ouverte-fond": string;
  "petition-avance": string;
  "petition-avance-fond": string;
  "petition-examen": string;
  "petition-examen-fond": string;
  "petition-aboutie": string;
  "petition-aboutie-fond": string;
  "petition-seuil": string;
  "petition-seuil-fond": string;
  "saisie-fond": string;
  "saisie-fond-fond": string;
  "saisie-avis": string;
  "saisie-avis-fond": string;
  "sort-adopte": string;
  "sort-adopte-fond": string;
  "sort-rejete": string;
  "sort-rejete-fond": string;
  "sort-retire": string;
  "sort-retire-fond": string;
  "sort-tombe": string;
  "sort-tombe-fond": string;
  "sort-irrecevable": string;
  "sort-irrecevable-fond": string;
  "sort-attente": string;
  "sort-attente-fond": string;
  "decompte-jaune": string;
  "application-appliquee": string;
  "application-appliquee-fond": string;
  "application-appliquee-bordure": string;
  "application-retard": string;
  "application-retard-fond": string;
  "application-retard-bordure": string;
  "application-delai": string;
  "application-delai-fond": string;
  "application-delai-bordure": string;
  "application-delai-vif": string;
  "application-icone": string;
  "note-avertissement": string;
  "note-avertissement-titre": string;
  "note-avertissement-fond": string;
  "note-info": string;
  "note-info-titre": string;
  "note-info-fond": string;
  "terminal-fond": string;
  "terminal-texte": string;
  "terminal-mention": string;
  "etiquette-violet-fond": string;
  "etiquette-bleu-fond": string;
  "etiquette-vert-fond": string;
  "etiquette-ambre-fond": string;
  "etiquette-rouge-fond": string;
  "amendement-rejete": string;
  "amendement-rejete-fond": string;
  "amendement-tombe": string;
  "amendement-tombe-fond": string;
  "amendement-irrecevable": string;
  "amendement-irrecevable-fond": string;
  "amendement-attente": string;
  "amendement-attente-fond": string;
  "amendement-autre": string;
  "amendement-autre-fond": string;
  "bouton-blanc-texte": string;
};

export type ColorToken = keyof ColorRoles;

/** Couleurs du thème clair. */
const clair: ColorRoles = {
  "fond-page": palette.blanc,
  "fond-surface": palette.blanc,
  "fond-neutre": palette["ardoise-100"],
  "fond-action": palette["bleu-600"],
  "fond-action-survol": palette["bleu-700"],
  "fond-marque": palette["bleu-700"],
  "fond-marque-fonce": palette["bleu-800"],
  "texte-sur-action": palette.blanc,
  "texte-titre": palette["ardoise-950"],
  "texte-defaut": palette["ardoise-950"],
  "texte-mention": palette["ardoise-500"],
  "texte-action": palette["bleu-700"],
  "bordure-defaut": palette["ardoise-200"],
  "bordure-forte": palette["ardoise-500"],
  focus: palette["bleu-600"],
  "statut-succes": "#15803D",
  "statut-succes-fond": "#DCFCE7",
  "statut-erreur": "#B91C1C",
  "statut-erreur-fond": "#FEE2E2",
  "statut-avertissement": "#B45309",
  "statut-avertissement-fond": "#FEF3C7",
  "statut-info": "#1D4ED8",
  "statut-info-fond": "#DBEAFE",
  "statut-neutre": "#374151",
  "statut-neutre-fond": "#F3F4F6",
  "chambre-assemblee": "#7E22CE",
  "chambre-assemblee-fond": "#F3E8FF",
  "chambre-senat": "#1D4ED8",
  "chambre-senat-fond": "#DBEAFE",
  "ecart-haut": "#15803D",
  "ecart-haut-vif": "#22C55E",
  "ecart-bas": "#C2410C",
  "ecart-bas-vif": "#F97316",
  // Filtres actifs : mêmes teintes dans les deux thèmes, comme apps/web.
  "filtre-orange": "#C2410C",
  "filtre-orange-fond": "#FFEDD5",
  "filtre-orange-bordure": "#FDBA74",
  "filtre-orange-icone": "#EA580C",
  "filtre-orange-compte": "#9A3412",
  "filtre-orange-compte-fond": "#FED7AA",
  "filtre-indigo": "#4338CA",
  "filtre-indigo-fond": "#E0E7FF",
  "filtre-indigo-bordure": "#A5B4FC",
  "filtre-indigo-icone": "#4F46E5",
  "filtre-indigo-compte": "#3730A3",
  "filtre-indigo-compte-fond": "#C7D2FE",
  "filtre-violet": "#7E22CE",
  "filtre-violet-fond": "#F3E8FF",
  "filtre-violet-bordure": "#D8B4FE",
  "dissident-fond": "#FFFBF6",
  "dissident-fond-ligne": "#FFFAF4",
  "dissident-bordure": "#FED7AA",
  "vote-lien": "#4F46E5",
  "vote-lien-fond": "#EEF2FF",
  "question-repondue": "#047857",
  "question-repondue-vif": "#10B981",
  "question-attente": "#B45309",
  "question-attente-vif": "#F59E0B",
  "question-caduque": "#B91C1C",
  "question-caduque-vif": "#EF4444",
  "question-transformee": "#0369A1",
  "question-transformee-vif": "#0EA5E9",
  "decor-coeur": "#EF4444",
  "vote-pour": "#166534",
  "vote-pour-fond": "#DCFCE7",
  "vote-contre": "#B91C1C",
  "vote-contre-fond": "#FEE2E2",
  "vote-abstention": "#854D0E",
  "vote-abstention-fond": "#FEF9C3",
  "vote-absent": "#374151",
  "vote-absent-fond": "#F3F4F6",
  // Décomptes de votes et taux : teintes de apps/web, foncées ou éclaircies sous 4,5:1.
  "decompte-pour": "#15803D",
  "decompte-contre": "#DC2626",
  "decompte-abstention": "#A16207",
  "decompte-ambre": "#B45309",
  "decompte-moyen": "#C2410C",
  "decompte-cohesion": "#2563EB",
  "picto-pour": "#16A34A",
  "picto-contre": "#DC2626",
  "lien-assemblee": "#9333EA",
  "lien-senat": "#2563EB",
  // Parcours d'une pétition.
  "petition-ouverte": "#065F46",
  "petition-ouverte-fond": "#D1FAE5",
  "petition-avance": "#1E40AF",
  "petition-avance-fond": "#DBEAFE",
  "petition-examen": "#5B21B6",
  "petition-examen-fond": "#EDE9FE",
  "petition-aboutie": "#166534",
  "petition-aboutie-fond": "#DCFCE7",
  "petition-seuil": "#92400E",
  "petition-seuil-fond": "#FEF3C7",
  // Saisine d'une commission.
  "saisie-fond": "#6D28D9",
  "saisie-fond-fond": "#EDE9FE",
  "saisie-avis": "#0369A1",
  "saisie-avis-fond": "#E0F2FE",
  // Sorts d'amendement et positions expliqués (/comprendre) : mêmes teintes dans les deux thèmes, comme apps/web.
  "sort-adopte": "#166534",
  "sort-adopte-fond": "#DCFCE7",
  "sort-rejete": "#991B1B",
  "sort-rejete-fond": "#FEE2E2",
  "sort-retire": "#854D0E",
  "sort-retire-fond": "#FEF9C3",
  "sort-tombe": "#9A3412",
  "sort-tombe-fond": "#FFEDD5",
  "sort-irrecevable": "#334155",
  "sort-irrecevable-fond": "#F1F5F9",
  "sort-attente": "#374151",
  "sort-attente-fond": "#E5E7EB",
  "decompte-jaune": "#A16207",
  // Mesures d'application d'une loi.
  "application-appliquee": "#047857",
  "application-appliquee-fond": "#ECFDF5",
  "application-appliquee-bordure": "#A7F3D0",
  "application-retard": "#B91C1C",
  "application-retard-fond": "#FEF2F2",
  "application-retard-bordure": "#FECACA",
  "application-delai": "#B45309",
  "application-delai-fond": "#FFFBEB",
  "application-delai-bordure": "#FDE68A",
  "application-delai-vif": "#FBBF24",
  "application-icone": "#059669",
  // Notes de la méthodologie.
  "note-avertissement": "#B45309",
  "note-avertissement-titre": "#92400E",
  "note-avertissement-fond": "#FFFBEB",
  "note-info": "#1D4ED8",
  "note-info-titre": "#1E40AF",
  "note-info-fond": "#EFF6FF",
  // Page API : terminal et bouton blanc, identiques dans les deux thèmes.
  "terminal-fond": "#09090B",
  "terminal-texte": "#F4F4F5",
  "terminal-mention": "#A1A1AA",
  // Étiquettes posées sur la page et sorts d'amendement, teintes de apps/web.
  "etiquette-violet-fond": "#F3E8FF",
  "etiquette-bleu-fond": "#DBEAFE",
  "etiquette-vert-fond": "#DCFCE7",
  "etiquette-ambre-fond": "#FEF3C7",
  "etiquette-rouge-fond": "#FEE2E2",
  "amendement-rejete": "#991B1B",
  "amendement-rejete-fond": "#FEE2E2",
  "amendement-tombe": "#9A3412",
  "amendement-tombe-fond": "#FFEDD5",
  "amendement-irrecevable": "#334155",
  "amendement-irrecevable-fond": "#F1F5F9",
  "amendement-attente": "#1E40AF",
  "amendement-attente-fond": "#DBEAFE",
  "amendement-autre": "#1F2937",
  "amendement-autre-fond": "#F3F4F6",
  "bouton-blanc-texte": "#374151",
};

/** Couleurs du thème sombre (fond « nuit » de la maquette Figma de apps/web). */
const sombre: ColorRoles = {
  "fond-page": palette["nuit-950"],
  "fond-surface": palette["nuit-900"],
  "fond-neutre": palette["nuit-800"],
  "fond-action": palette["bleu-600"],
  "fond-action-survol": palette["bleu-700"],
  "fond-marque": "#1C65E3",
  "fond-marque-fonce": "#1B54C5",
  "texte-sur-action": palette.blanc,
  "texte-titre": palette.blanc,
  "texte-defaut": palette.blanc,
  "texte-mention": palette["nuit-400"],
  "texte-action": palette["bleu-400"],
  "bordure-defaut": palette["nuit-800"],
  "bordure-forte": palette["nuit-500"],
  focus: palette["bleu-400"],
  "statut-succes": "#4ADE80",
  "statut-succes-fond": "#0F261B",
  "statut-erreur": "#F87171",
  "statut-erreur-fond": "#341316",
  "statut-avertissement": "#FBBF24",
  "statut-avertissement-fond": "#321C11",
  "statut-info": "#60A5FA",
  "statut-info-fond": "#121D3C",
  "statut-neutre": "#D1D5DB",
  "statut-neutre-fond": "#1B2028",
  "chambre-assemblee": "#C084FC",
  "chambre-assemblee-fond": "#27133B",
  "chambre-senat": "#60A5FA",
  "chambre-senat-fond": "#121D3C",
  "ecart-haut": "#4ADE80",
  "ecart-haut-vif": "#22C55E",
  "ecart-bas": "#FB923C",
  "ecart-bas-vif": "#F97316",
  "filtre-orange": "#C2410C",
  "filtre-orange-fond": "#FFEDD5",
  "filtre-orange-bordure": "#FDBA74",
  "filtre-orange-icone": "#EA580C",
  "filtre-orange-compte": "#9A3412",
  "filtre-orange-compte-fond": "#FED7AA",
  "filtre-indigo": "#4338CA",
  "filtre-indigo-fond": "#E0E7FF",
  "filtre-indigo-bordure": "#A5B4FC",
  "filtre-indigo-icone": "#4F46E5",
  "filtre-indigo-compte": "#3730A3",
  "filtre-indigo-compte-fond": "#C7D2FE",
  "filtre-violet": "#7E22CE",
  "filtre-violet-fond": "#F3E8FF",
  "filtre-violet-bordure": "#D8B4FE",
  "dissident-fond": "#1E1A1B",
  "dissident-fond-ligne": "#1C1517",
  "dissident-bordure": "#FED7AA",
  "vote-lien": "#A5B4FC",
  "vote-lien-fond": "#1A1C33",
  "question-repondue": "#34D399",
  "question-repondue-vif": "#10B981",
  "question-attente": "#FBBF24",
  "question-attente-vif": "#F59E0B",
  "question-caduque": "#F87171",
  "question-caduque-vif": "#EF4444",
  "question-transformee": "#38BDF8",
  "question-transformee-vif": "#0EA5E9",
  "decor-coeur": "#EF4444",
  "vote-pour": "#4ADE80",
  "vote-pour-fond": "#0F261B",
  "vote-contre": "#F87171",
  "vote-contre-fond": "#341316",
  "vote-abstention": "#FACC15",
  "vote-abstention-fond": "#2F1F12",
  "vote-absent": "#D1D5DB",
  "vote-absent-fond": "#1B2028",
  "decompte-pour": "#16A34A",
  "decompte-contre": "#F87171",
  "decompte-abstention": "#CA8A04",
  "decompte-ambre": "#D97706",
  "decompte-moyen": "#EA580C",
  "decompte-cohesion": "#3B82F6",
  "picto-pour": "#16A34A",
  "picto-contre": "#DC2626",
  "lien-assemblee": "#C084FC",
  "lien-senat": "#60A5FA",
  "petition-ouverte": "#6EE7B7",
  "petition-ouverte-fond": "#0E2625",
  "petition-avance": "#93C5FD",
  "petition-avance-fond": "#16203C",
  "petition-examen": "#C4B5FD",
  "petition-examen-fond": "#231740",
  "petition-aboutie": "#86EFAC",
  "petition-aboutie-fond": "#132820",
  "petition-seuil": "#FCD34D",
  "petition-seuil-fond": "#311F17",
  "saisie-fond": "#A78BFA",
  "saisie-fond-fond": "#231740",
  "saisie-avis": "#38BDF8",
  "saisie-avis-fond": "#102534",
  "sort-adopte": "#166534",
  "sort-adopte-fond": "#DCFCE7",
  "sort-rejete": "#991B1B",
  "sort-rejete-fond": "#FEE2E2",
  "sort-retire": "#854D0E",
  "sort-retire-fond": "#FEF9C3",
  "sort-tombe": "#9A3412",
  "sort-tombe-fond": "#FFEDD5",
  "sort-irrecevable": "#334155",
  "sort-irrecevable-fond": "#F1F5F9",
  "sort-attente": "#D1D5DB",
  "sort-attente-fond": "#374151",
  "decompte-jaune": "#FACC15",
  "application-appliquee": "#34D399",
  "application-appliquee-fond": "#091717",
  "application-appliquee-bordure": "#065F46",
  "application-retard": "#F87171",
  "application-retard-fond": "#1D0D10",
  "application-retard-bordure": "#991B1B",
  "application-delai": "#FBBF24",
  "application-delai-fond": "#1D120E",
  "application-delai-bordure": "#B45309",
  "application-delai-vif": "#FBBF24",
  "application-icone": "#059669",
  "note-avertissement": "#F59E0B",
  "note-avertissement-titre": "#FBBF24",
  "note-avertissement-fond": "#221714",
  "note-info": "#3B82F6",
  "note-info-titre": "#60A5FA",
  "note-info-fond": "#0F1526",
  "terminal-fond": "#09090B",
  "terminal-texte": "#F4F4F5",
  "terminal-mention": "#A1A1AA",
  // Mêmes voiles à 30 % qu'apps/web, sur la page (étiquettes) ou sur une carte (sorts).
  "etiquette-violet-fond": "#231235",
  "etiquette-bleu-fond": "#111B36",
  "etiquette-vert-fond": "#0E231A",
  "etiquette-ambre-fond": "#2C1A11",
  "etiquette-rouge-fond": "#2E1215",
  "amendement-rejete": "#F87171",
  "amendement-rejete-fond": "#33171C",
  "amendement-tombe": "#FB923C",
  "amendement-tombe-fond": "#321C18",
  "amendement-irrecevable": "#CBD5E1",
  "amendement-irrecevable-fond": "#161B25",
  "amendement-attente": "#60A5FA",
  "amendement-attente-fond": "#16203C",
  "amendement-autre": "#9CA3AF",
  "amendement-autre-fond": "#161B23",
  "bouton-blanc-texte": "#374151",
};

export const colors = { clair, sombre } as const;

export type ColorScheme = keyof typeof colors;

/**
 * Couleurs des graphiques de vote (barres, hémicycles), identiques dans les deux thèmes.
 * Toujours accompagnées d'un libellé ou d'une légende : jamais la couleur seule.
 * Teintes de apps/web (#4CAF50, #F44336, #FF9800, #9E9E9E) foncées dans la même famille pour
 * atteindre 3:1 sur tous les fonds, clairs et sombres (WCAG 1.4.11, voir `tokens.test.ts`).
 */
export const voteChartColors = {
  pour: "#388E3C",
  contre: "#E53935",
  abstention: "#E65100",
  absent: "#808080",
} as const;

/**
 * Couleurs de repli des groupes politiques (apps/web lib/colors.ts), par sigle.
 * La couleur fournie par l'API pour un groupe reste prioritaire.
 * Toujours accompagnées du sigle du groupe.
 */
export const parliamentaryGroups = {
  EPR: { label: "Ensemble pour la République", color: "#FFEB00" },
  LFI: { label: "La France insoumise", color: "#CC2443" },
  RN: { label: "Rassemblement national", color: "#0D378A" },
  DR: { label: "Droite républicaine", color: "#0066CC" },
  SOC: { label: "Socialistes et apparentés", color: "#FF8080" },
  ECO: { label: "Écologiste et social", color: "#00C000" },
  DEM: { label: "Les Démocrates", color: "#FF9900" },
  HOR: { label: "Horizons et indépendants", color: "#00BFFF" },
  GDR: { label: "Gauche démocrate et républicaine", color: "#DD0000" },
  LIOT: { label: "Libertés, indépendants, outre-mer et territoires", color: "#8B4513" },
  UDI: { label: "UDI et indépendants", color: "#00FFFF" },
  NI: { label: "Non inscrits", color: "#AAAAAA" },
} as const;

/** Palette des graphiques sans groupe (apps/web lib/colors.ts CHART_COLORS). */
export const chartPalette = [
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#F97316",
  "#EAB308",
  "#22C55E",
  "#14B8A6",
  "#06B6D4",
  "#6366F1",
  "#A855F7",
  "#F43F5E",
  "#84CC16",
] as const;

export const fonts = {
  interface: '"Inter Variable", "Inter", system-ui, sans-serif',
  code: 'ui-monospace, "SFMono-Regular", Menlo, monospace',
} as const;

type TextStyle = { size: number; lineHeight: number; weight: 400 | 500 | 600 | 700 };

/** Échelle typographique (px), alignée sur celle de apps/web (Tailwind). */
export const typeScale = {
  h1: { size: 36, lineHeight: 40, weight: 700 },
  h2: { size: 30, lineHeight: 36, weight: 700 },
  h3: { size: 24, lineHeight: 32, weight: 600 },
  h4: { size: 20, lineHeight: 28, weight: 600 },
  h5: { size: 18, lineHeight: 28, weight: 600 },
  h6: { size: 16, lineHeight: 24, weight: 600 },
  lg: { size: 18, lineHeight: 28, weight: 400 },
  md: { size: 16, lineHeight: 24, weight: 400 },
  sm: { size: 14, lineHeight: 20, weight: 400 },
  xs: { size: 12, lineHeight: 16, weight: 400 },
  chiffre: { size: 30, lineHeight: 36, weight: 700 },
} as const satisfies Record<string, TextStyle>;

/** Grille de 4 px (1v = 4 px), nommée comme dans le DSFR. */
export const spacing = {
  "1v": 4,
  "2v": 8,
  "3v": 12,
  "4v": 16,
  "6v": 24,
  "8v": 32,
  "10v": 40,
  "12v": 48,
  "16v": 64,
} as const;

/** Rayons (apps/web : --radius = 8 px). */
export const radius = {
  aucun: 0,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  pilule: 999,
} as const;

/** Ombres. */
export const shadows = {
  sm: "0 1px 2px rgba(2, 8, 23, 0.06)",
  md: "0 4px 12px rgba(2, 8, 23, 0.10)",
  lg: "0 10px 30px rgba(2, 8, 23, 0.16)",
} as const;

/** Points de rupture (px), ceux de apps/web (Tailwind) pour garder les mêmes mises en page. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;

/** Largeur maximale du contenu (apps/web : container 2xl). */
export const contentMaxWidth = 1280;

/**
 * Couleurs des images de partage (Open Graph), celles d'apps/web. Toujours sur fond sombre, et en
 * valeurs directes : le moteur de `next/og` ne lit pas les variables CSS.
 */
export const imagePartage = {
  fondDebut: "#0C1222",
  fondFin: "#162032",
  blanc: "#FFFFFF",
  titre: "#F8FAFC",
  texte: "#E2E8F0",
  texteDoux: "#CBD5E1",
  mention: "#94A3B8",
  mentionDouce: "#64748B",
  signature: "#475569",
  pastille: "rgba(255,255,255,0.08)",
  marque: "#3B82F6",
  textes: "#8B5CF6",
  agenda: "#10B981",
  lobbying: "#F59E0B",
  elections: "#F43F5E",
  succes: "#22C55E",
  erreur: "#EF4444",
  avertissement: "#EAB308",
  neutre: "#6B7280",
} as const;
