// Pages capturées, dans l'ordre du menu. `chemin` vaut pour les deux fronts ; `beta` le remplace
// pour le nouveau quand l'adresse diffère.
// Exemples : ceux des données fictives. EXEMPLES=<fichier.json>, mêmes clés, en donne d'autres (une base
// réelle, par exemple) : les prendre par ordre alphabétique ou de date, sans critère politique.
import { readFileSync } from "node:fs";

const EXEMPLES = JSON.parse(
  readFileSync(process.env.EXEMPLES ?? new URL("./donnees-exemple/exemples.json", import.meta.url), "utf8"),
);
const {
  DEPUTE,
  DEPUTE_MINISTRE,
  SENATEUR,
  SCRUTIN,
  SCRUTIN_AMENDEMENT,
  SUJET_EN_COURS,
  REUNION_COMMISSION,
  DOSSIER,
  COMMISSION,
  REUNION,
  LOBBYISTE,
  GOUVERNEMENT,
  GROUPE,
  SUJET,
  RECHERCHE,
  AGENDA,
  DEPUTES_COMPARES,
  SENATEURS_COMPARES,
  VOTES_MOIS,
  GOUVERNEMENTS_COMPARES,
  MINISTRE,
  MINISTRES_COMPARES,
  PETITION,
} = EXEMPLES;

// Les deux fronts ouvrent un onglet par l'ancre de l'adresse (`#amendements`) ; le nouveau la
// traduit ensuite en paramètre.
const onglet = (base, nom) => ({ chemin: `${base}#${nom}` });

const comparer = (base, slugs) => `${base}/comparer${slugs ? `?slugs=${slugs}` : ""}`;

export const PAGES = [
  { dossier: "01-accueil", chemin: "/" },
  { dossier: "02-recherche", chemin: `/recherche?q=${RECHERCHE}` },

  { dossier: "10-deputes-liste", chemin: "/deputes" },
  { dossier: "10b-deputes-sans-resultat", chemin: "/deputes?search=zzz" },
  { dossier: "10c-deputes-selection", chemin: "/deputes?compare=true" },
  { dossier: "11-depute-fiche-votes", chemin: `/deputes/${DEPUTE}` },
  { dossier: "12-depute-fiche-interventions", ...onglet(`/deputes/${DEPUTE}`, "interventions") },
  { dossier: "13-depute-fiche-amendements", ...onglet(`/deputes/${DEPUTE}`, "amendements") },
  { dossier: "13b-depute-fiche-questions", ...onglet(`/deputes/${DEPUTE}`, "questions") },
  { dossier: "13c-depute-ministre-fiche", chemin: `/deputes/${DEPUTE_MINISTRE}` },
  { dossier: "13d-depute-ministre-questions-recues", ...onglet(`/deputes/${DEPUTE_MINISTRE}`, "questions-recues") },
  { dossier: "13e-depute-ministre-auditions", ...onglet(`/deputes/${DEPUTE_MINISTRE}`, "auditions") },
  { dossier: "13f-depute-ministre-ses-lois", ...onglet(`/deputes/${DEPUTE_MINISTRE}`, "application") },
  { dossier: "13g-depute-fiche-declarations", ...onglet(`/deputes/${DEPUTE}`, "declarations") },
  { dossier: "14-deputes-comparer", chemin: comparer("/deputes", DEPUTES_COMPARES) },
  { dossier: "15-senateurs-liste", chemin: "/senateurs" },
  { dossier: "16-senateur-fiche-votes", chemin: `/senateurs/${SENATEUR}` },
  { dossier: "17-senateur-fiche-interventions", ...onglet(`/senateurs/${SENATEUR}`, "interventions") },
  { dossier: "18-senateurs-comparer", chemin: comparer("/senateurs", SENATEURS_COMPARES) },
  { dossier: "19-groupes-liste", chemin: "/groupes" },
  { dossier: "20-groupe-fiche-assemblee", chemin: GROUPE },
  { dossier: "21-classements", chemin: "/classements" },
  { dossier: "21b-classements-groupes", chemin: "/classements?tab=groupes" },
  { dossier: "22-gouvernements-liste", chemin: "/gouvernements" },
  { dossier: "23-gouvernement-fiche", chemin: GOUVERNEMENT },
  { dossier: "24-gouvernement-questions", ...onglet(GOUVERNEMENT, "questions") },
  { dossier: "25-gouvernement-application-lois", ...onglet(GOUVERNEMENT, "application") },
  { dossier: "26-gouvernements-comparer", chemin: `/gouvernements/comparer?slugs=${GOUVERNEMENTS_COMPARES}` },
  { dossier: "27-ministres-liste", chemin: "/gouvernements/membres" },
  { dossier: "28-ministre-fiche", chemin: `/gouvernements/membres/${MINISTRE}` },
  { dossier: "29-ministres-comparer", chemin: `/gouvernements/membres/comparer?slugs=${MINISTRES_COMPARES}` },

  { dossier: "30-scrutins-liste", chemin: "/scrutins" },
  { dossier: "31-scrutin-fiche-vote", ...onglet(SCRUTIN, "vote") },
  { dossier: "32-scrutin-fiche-debats", ...onglet(SCRUTIN, "debats") },
  { dossier: "32b-scrutin-sur-amendement", chemin: SCRUTIN_AMENDEMENT },
  { dossier: "33-votes-archives", chemin: "/votes" },
  { dossier: "34-votes-annee", chemin: `/votes/${VOTES_MOIS.split("/")[0]}` },
  { dossier: "35-votes-mois", chemin: `/votes/${VOTES_MOIS}` },
  { dossier: "36-dossiers-liste", chemin: "/dossiers" },
  { dossier: "37-dossier-fiche-parcours", chemin: DOSSIER },
  { dossier: "38-dossier-fiche-amendements", ...onglet(DOSSIER, "amendements") },
  { dossier: "39-dossier-fiche-scrutins", ...onglet(DOSSIER, "scrutins") },
  { dossier: "39b-dossier-fiche-application", ...onglet(DOSSIER, "application") },
  { dossier: "40-sujets-liste", chemin: "/sujets" },
  { dossier: "41-sujet-fiche", chemin: SUJET },
  { dossier: "41b-sujet-en-cours", chemin: SUJET_EN_COURS },

  { dossier: "50-commissions-liste", chemin: "/commissions" },
  { dossier: "51-commission-fiche", chemin: COMMISSION },
  { dossier: "52-reunion-seance", chemin: REUNION },
  { dossier: "52b-reunion-seance-debat", chemin: `${REUNION}#debat` },
  { dossier: "52c-reunion-commission", chemin: REUNION_COMMISSION },
  { dossier: "53-agenda", chemin: AGENDA },
  { dossier: "54-petitions-liste", chemin: "/petitions" },
  { dossier: "55-petition-fiche", chemin: PETITION },

  { dossier: "60-lobbying", chemin: "/lobbying" },
  { dossier: "61-lobbyiste-fiche", chemin: LOBBYISTE },
  { dossier: "62-lobbying-actions", chemin: "/lobbying/actions" },

  { dossier: "70-senatoriales-2026", chemin: "/senatoriales-2026" },
  { dossier: "71-senatoriales-departement", chemin: "/senatoriales-2026/ain" },
  ...["carte", "groupes", "presence", "activite", "ages", "commissions", "professions"].map(
    (slug, i) => ({ dossier: `${72 + i}-senatoriales-graphique-${slug}`, chemin: `/senatoriales-2026/graphiques/${slug}` }),
  ),

  { dossier: "80-a-propos", chemin: "/a-propos" },
  { dossier: "81-methodologie", chemin: "/methodologie" },
  { dossier: "82-api", chemin: "/api" },
  { dossier: "83-comprendre", chemin: "/comprendre" },
  ...["parlement", "parlementaire", "scrutin", "dossier-legislatif", "groupes-politiques", "commissions", "lobbying"].map(
    (slug, i) => ({ dossier: `${84 + i}-comprendre-${slug}`, chemin: `/comprendre/${slug}` }),
  ),
  { dossier: "91-guide", chemin: "/guide" },
  ...["decouvrir-mon-depute", "decrypter-un-scrutin", "suivre-un-sujet", "comparer-des-elus", "comprendre-le-lobbying"].map(
    (slug, i) => ({ dossier: `${92 + i}-guide-${slug}`, chemin: `/guide/${slug}` }),
  ),
  { dossier: "97-soutenir", chemin: "/soutenir" },
  { dossier: "98-contact", chemin: "/contact" },
  { dossier: "99-cgu", chemin: "/cgu" },
  { dossier: "99b-confidentialite", chemin: "/confidentialite" },
  { dossier: "99c-mentions-legales", chemin: "/mentions-legales" },
  { dossier: "99d-page-introuvable", chemin: "/cette-page-n-existe-pas" },
];
