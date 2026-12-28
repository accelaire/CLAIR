/** Contenu de la page « Méthodologie » (repris de apps/web/app/methodologie/page.tsx). */
import {
  BookOpen,
  CalendarDays,
  Database,
  FileJson,
  HelpCircle,
  Landmark,
  type LucideIcon,
  RefreshCw,
  Scale,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  code,
  externalLink,
  labelled,
  link,
  type RichText,
  strong,
} from "../shared/rich-text/rich-text.ts";

export type BlocTexte = {
  type: "texte" /** Marge du dessus, en px. */;
  haut: 0 | 8 | 16;
  texte: RichText;
};

export type BlocListe = {
  type: "liste";
  puces?: "disque" | "numero";
  /** Marge du dessus, en px. */
  haut: 0 | 8 | 16;
  /** Écart entre les lignes, en px. */
  ecart: 4 | 8 | 12;
  items: readonly RichText[];
};

export type BlocMethodologie =
  | BlocTexte
  | BlocListe
  | { type: "donnees"; titre: string; liste: BlocListe }
  | { type: "format"; texte: string }
  | { type: "note"; titre: string; blocs: readonly (BlocTexte | BlocListe)[] };

export type CarteMethodologie = {
  /** Ancre de la carte (`#hatvp` est cité par d'autres pages). */
  id?: string;
  titre: string;
  /** Adresse de la source. */
  lien?: string;
  ton?: "info";
  blocs: readonly BlocMethodologie[];
};

export type SectionMethodologie = {
  /** Ancre de la section : `#enrichissement-ia`, `#gouvernements`… sont citées par d'autres pages. */
  id: string;
  icone: LucideIcon;
  titre: string;
  intro: string;
  disposition: "sources" | "pile" | "deux" | "trois";
  cartes: readonly CarteMethodologie[];
};

export const sections: readonly SectionMethodologie[] = [
  {
    id: "sources",
    icone: Database,
    titre: "Sources de données",
    intro:
      "Toutes nos données proviennent de sources officielles et publiques. Aucune donnée n'est inventée ou estimée.",
    disposition: "sources",
    cartes: [
      {
        titre: "Assemblée nationale - Open Data",
        lien: "https://data.assemblee-nationale.fr",
        blocs: [
          {
            type: "texte",
            haut: 0,
            texte:
              "Le portail Open Data de l'Assemblée nationale fournit des exports JSON complets de l'activité parlementaire.",
          },
          {
            type: "donnees",
            titre: "Données collectées :",
            liste: {
              type: "liste",
              puces: "disque",
              haut: 8,
              ecart: 4,
              items: [
                labelled(
                  "Députés",
                  "identité, groupe politique, circonscription, mandats, depuis la XIVe législature (juin 2012)",
                ),
                labelled(
                  "Scrutins publics",
                  "votes solennels et ordinaires avec résultats détaillés, depuis la XIVe législature (juillet 2012 ; l'Assemblée n'en publie aucun du 25 novembre 2016 à la fin de cette législature)",
                ),
                labelled(
                  "Votes individuels",
                  "position de chaque député sur chaque scrutin (pour, contre, abstention, absent). De juillet 2012 à février 2014, l'Assemblée ne nommait, sur un scrutin ordinaire, que les députés qui n'avaient pas suivi leur groupe : ces 710 scrutins ne comptent ni dans la présence ni dans la loyauté",
                ),
                labelled(
                  "Amendements",
                  "texte, auteur, sort (adopté, rejeté, retiré), depuis la XIVe législature (juillet 2012)",
                ),
                labelled(
                  "Dossiers législatifs",
                  "projets et propositions de loi, procédure, depuis la XIVe législature (juin 2012)",
                ),
                labelled(
                  "Commissions",
                  "organes parlementaires, types, composition et mandats des membres",
                ),
                labelled(
                  "Réunions",
                  "agenda des commissions et séances publiques, participants, ordres du jour",
                ),
                labelled(
                  "Vidéos",
                  "replays des séances et commissions (via videos.assemblee-nationale.fr)",
                ),
              ],
            },
          },
          { type: "format", texte: "Archives ZIP contenant des fichiers JSON" },
        ],
      },
      {
        titre: "Sénat - Open Data",
        lien: "https://data.senat.fr",
        blocs: [
          {
            type: "texte",
            haut: 0,
            texte:
              "Le Sénat publie ses données en open data via son portail dédié (data.senat.fr), complété par le scraping de pages publiques (senat.fr, videos.senat.fr) lorsque l'open data ne couvre pas un périmètre.",
          },
          {
            type: "donnees",
            titre: "Données collectées :",
            liste: {
              type: "liste",
              puces: "disque",
              haut: 8,
              ecart: 4,
              items: [
                labelled(
                  "Sénateurs",
                  "identité, groupe politique, circonscription, série (en cours) + historique complet des anciens sénateurs, mandats et appartenances de groupe datés (ODSEN, data.senat.fr)",
                ),
                labelled(
                  "Scrutins publics",
                  "votes avec résultats par groupe, y compris l'historique complet via la base DOSLEG (data.senat.fr)",
                ),
                labelled("Votes individuels", "position de chaque sénateur"),
                labelled("Amendements", "propositions de modification des textes"),
                labelled("Interventions", "prises de parole en séance"),
                labelled(
                  "Commissions",
                  "commissions permanentes, spéciales et d'enquête, avec composition des bureaux (président, vice-présidents, secrétaires, rapporteur général — scraping senat.fr)",
                ),
                labelled("Réunions", "comptes rendus des commissions avec participants identifiés"),
                labelled(
                  "Dossiers législatifs",
                  "base DOSLEG (data.senat.fr) avec commissions saisies au fond et pour avis (scraping senat.fr)",
                ),
                labelled(
                  "Agenda des séances",
                  "séances publiques à venir avec ordres du jour (via l'API senat.fr)",
                ),
                labelled("Vidéos", "replays des séances publiques (scraping videos.senat.fr)"),
              ],
            },
          },
          {
            type: "format",
            texte:
              "Archives ZIP (DOSLEG), CSV latin1 (ODSEN), JSON (API senat.fr), HTML scraping (bureaux, commissions saisies, vidéos)",
          },
        ],
      },
      {
        titre: "DILA - Comptes rendus des débats",
        lien: "https://echanges.dila.gouv.fr/OPENDATA",
        blocs: [
          {
            type: "texte",
            haut: 0,
            texte:
              "La Direction de l'Information Légale et Administrative publie les comptes rendus intégraux des débats parlementaires.",
          },
          {
            type: "donnees",
            titre: "Données collectées :",
            liste: {
              type: "liste",
              puces: "disque",
              haut: 8,
              ecart: 4,
              items: [
                labelled("Interventions", "texte intégral des prises de parole en séance"),
                labelled("Questions au Gouvernement", "questions orales et réponses"),
                labelled("Explications de vote", "justifications des positions"),
              ],
            },
          },
          { type: "format", texte: "Archives TAR contenant des fichiers XML" },
        ],
      },
      {
        titre: "DILA - Base LEGI (droit consolidé)",
        lien: "https://echanges.dila.gouv.fr/OPENDATA/LEGI/",
        blocs: [
          {
            type: "texte",
            haut: 0,
            texte: [
              "La base LEGI est le droit consolidé publié par la DILA : les codes, les lois et les décrets, avec chaque version datée de chaque article. CLAIR en tient un index (identifiants, numéros, dates de vigueur, sans le texte des articles) pour relier les références au droit à Légifrance (voir ",
              link("Liens vers le droit", "#liens-vers-le-droit"),
              ").",
            ],
          },
          {
            type: "format",
            texte:
              "une archive complète, puis une archive des modifications par jour (TAR contenant des fichiers XML)",
          },
        ],
      },
      {
        id: "hatvp",
        titre: "HATVP - Répertoire des représentants d'intérêts",
        lien: "https://www.hatvp.fr/le-repertoire/",
        blocs: [
          {
            type: "texte",
            haut: 0,
            texte:
              "La Haute Autorité pour la Transparence de la Vie Publique tient le registre obligatoire des lobbyistes en France.",
          },
          {
            type: "donnees",
            titre: "Données collectées :",
            liste: {
              type: "liste",
              puces: "disque",
              haut: 8,
              ecart: 4,
              items: [
                labelled(
                  "Représentants d'intérêts",
                  "entreprises, associations, cabinets de conseil, syndicats",
                ),
                labelled(
                  "Activités de lobbying",
                  "objet, observation, décisions visées, actions menées, et organisations pour le compte desquelles l'activité est menée",
                ),
                labelled(
                  "Responsables publics visés",
                  "tous les types déclarés (parlementaires, ministères, collectivités...). Le répertoire ne demande aucun nom",
                ),
                labelled("Moyens déclarés", "tranche de dépenses et effectif, par exercice"),
                labelled(
                  "Clients",
                  "organisations pour lesquelles un représentant d'intérêts déclare agir",
                ),
              ],
            },
          },
          {
            type: "note",
            titre: "Note sur le comptage",
            blocs: [
              {
                type: "texte",
                haut: 8,
                texte:
                  "Les chiffres affichés sur CLAIR peuvent différer de ceux du site HATVP. Cela s'explique par notre méthodologie :",
              },
              {
                type: "liste",
                puces: "disque",
                haut: 8,
                ecart: 4,
                items: [
                  labelled(
                    "Activités déclarées",
                    "CLAIR compte une activité par fiche publiée par la HATVP. Une même activité déclarée sur trois exercices compte donc trois fois.",
                  ),
                  labelled(
                    "Dernière déclaration",
                    "la tranche de dépenses et l'effectif affichés sont ceux du dernier exercice dont le montant est publié. La HATVP publie une tranche, jamais un montant exact : CLAIR n'additionne pas ces tranches.",
                  ),
                  labelled(
                    "Dates",
                    "la date d'une activité est celle de la publication de la déclaration. La HATVP ne publie pas la date de l'action.",
                  ),
                  labelled(
                    "Objet et observation",
                    "textes rédigés par l'organisation, repris tels quels. Si elle y nomme quelqu'un, c'est sa déclaration : CLAIR ne la vérifie pas et n'en tire aucun lien vers la fiche d'un élu.",
                  ),
                  labelled(
                    "Organisations inscrites",
                    "une organisation absente du répertoire du jour sort des listes et des compteurs. Sa page indique sa date de désinscription, ou à défaut la date où CLAIR a constaté son absence.",
                  ),
                  labelled(
                    "Déclarations retirées",
                    "la HATVP retire des déclarations du répertoire, environ cinq ans après une désinscription ou plus tôt, sans en donner la raison. CLAIR garde celles qu'il a relevées et les montre à part sur la page de l'organisation, avec la date du constat, sans les compter. Une saisie en double, encore publiée pour le même exercice, n'est pas montrée.",
                  ),
                  labelled(
                    "Clients",
                    "un client est relié à sa propre page par son identifiant national, jamais par son nom. Beaucoup d'organisations portent le même.",
                  ),
                  labelled(
                    "Entités distinctes",
                    "Les branches régionales d'organisations (ex: Chambres de métiers départementales) sont comptées séparément si elles ont des identifiants HATVP distincts.",
                  ),
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "synchronisation",
    icone: RefreshCw,
    titre: "Synchronisation des données",
    intro:
      "Notre système d'ingestion récupère et met à jour les données de manière automatique et régulière.",
    disposition: "pile",
    cartes: [
      {
        titre: "Processus de collecte",
        blocs: [
          {
            type: "liste",
            puces: "numero",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Vérification des mises à jour",
                "Le système vérifie régulièrement si de nouvelles données sont disponibles sur les sources (via ETag ou date de modification).",
              ),
              labelled(
                "Téléchargement",
                "Les nouvelles archives sont téléchargées et décompressées (ZIP pour l'AN, TAR/XML pour la DILA).",
              ),
              labelled(
                "Transformation",
                "Les données brutes sont transformées pour correspondre à notre modèle de données unifié.",
              ),
              labelled(
                "Stockage",
                "Les données sont enregistrées dans notre base PostgreSQL avec traçabilité de la source.",
              ),
              labelled(
                "Indexation",
                "Les données sont indexées pour permettre la recherche full-text.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Fréquence des mises à jour",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 8,
            items: [
              labelled("Scrutins et votes", "Synchronisation quotidienne"),
              labelled("Parlementaires", "Synchronisation quotidienne"),
              labelled("Interventions", "Synchronisation quotidienne"),
              labelled("Amendements", "Synchronisation quotidienne"),
              labelled("Questions au Gouvernement", "Synchronisation quotidienne"),
              labelled("Lobbying (HATVP)", "Synchronisation quotidienne"),
              labelled("Commissions et réunions", "Synchronisation biquotidienne"),
              labelled(
                "Vidéos et directs",
                "Détection en temps réel pour l'Assemblée nationale (proxy vers l'API vidéo), synchronisation biquotidienne pour le Sénat (scraping videos.senat.fr)",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "enrichissement-ia",
    icone: Sparkles,
    titre: "Enrichissement par intelligence artificielle",
    intro:
      "Pour rendre les données parlementaires plus accessibles, CLAIR utilise l'intelligence artificielle pour générer des résumés et des analyses complémentaires.",
    disposition: "pile",
    cartes: [
      {
        titre: "Technologie utilisée",
        blocs: [
          {
            type: "texte",
            haut: 16,
            texte: [
              "CLAIR s'appuie sur les modèles de ",
              externalLink("Mistral AI", "https://mistral.ai"),
              ", une entreprise française spécialisée dans l'IA générative. Le modèle ",
              strong("Mistral Small"),
              " est utilisé pour sa capacité à traiter du texte en français avec précision et sobriété. Le modèle ",
              strong("mistral-embed"),
              " calcule les vecteurs sémantiques utilisés pour le classement et le rattachement des dossiers aux sujets parlementaires.",
            ],
          },
        ],
      },
      {
        titre: "Sources complémentaires",
        blocs: [
          {
            type: "texte",
            haut: 16,
            texte:
              "Pour enrichir les fiches de parlementaires et le rattachement des sujets, CLAIR s'appuie sur des sources publiques complémentaires, toujours signalées comme telles :",
          },
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              [
                externalLink("Wikipédia", "https://fr.wikipedia.org"),
                " : biographies des parlementaires (API publique, extrait textuel).",
              ],
              [
                externalLink("Wikidata", "https://www.wikidata.org"),
                " : faits structurés et sourcés (appartenances politiques, fonctions, dates) avec lien citable vers chaque entité.",
              ],
            ],
          },
          {
            type: "texte",
            haut: 16,
            texte:
              "Ces sources ne remplacent jamais les données officielles : elles apportent uniquement du contexte biographique ou thématique.",
          },
        ],
      },
      {
        titre: "Données enrichies",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Résumés de scrutins",
                "Chaque scrutin public reçoit un résumé en langage clair expliquant l'objet du vote et son contexte.",
              ),
              labelled(
                "Synthèses de dossiers législatifs",
                "Les dossiers sont résumés avec une analyse des positions des groupes politiques basée sur les votes effectifs de leurs membres.",
              ),
              labelled(
                "Résumés de sujets parlementaires",
                "Les sujets transversaux regroupant plusieurs dossiers bénéficient d'une synthèse globale.",
              ),
              labelled(
                "Fiches de parlementaires",
                "Chaque député et sénateur dispose d'une fiche de synthèse (résumé, parcours, positions clés, faits notables) rédigée à partir de ses données officielles (mandats, statistiques de votes et d'interventions, déclarations HATVP) complétées par des sources publiques (Wikipédia, Wikidata).",
              ),
              labelled(
                "Positions des groupes par sujet",
                "Sur un sujet donné, l'action de chaque groupe politique est résumée à partir des amendements qu'il a effectivement déposés.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Garanties de fiabilité",
        ton: "info",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 8,
            items: [
              labelled(
                "Données factuelles en entrée",
                "Pour les résumés de scrutins, dossiers et sujets, l'IA reçoit uniquement des données officielles (titres, résultats de votes, positions des groupes) et non des opinions. Les fiches de parlementaires s'appuient en complément sur des sources publiques (Wikipédia, Wikidata), toujours signalées comme générées par IA.",
              ),
              labelled(
                "Positions calculées, pas générées",
                "Les positions des groupes politiques sont calculées à partir des votes individuels réels, puis transmises à l'IA comme contexte factuel.",
              ),
              labelled(
                "Contrôle qualité automatisé",
                "Un pipeline de vérification détecte les inversions de position et les incohérences entre les résumés générés et les données sources.",
              ),
              labelled(
                "Aucune donnée inventée",
                "L'IA ne génère pas de statistiques ou de chiffres. Tous les nombres affichés proviennent directement des sources officielles.",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "modele",
    icone: FileJson,
    titre: "Modèle de données",
    intro: "Les données sont structurées autour des entités principales suivantes :",
    disposition: "deux",
    cartes: [
      {
        titre: "Parlementaire",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Député ou sénateur avec son identité, groupe politique, circonscription, et statistiques d'activité (présence, loyauté au groupe, nombre d'interventions et amendements).",
          },
        ],
      },
      {
        titre: "Groupe politique",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Groupe parlementaire à l'Assemblée ou au Sénat, avec sa position sur l'échiquier politique et la liste de ses membres.",
          },
        ],
      },
      {
        titre: "Scrutin",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Vote public avec date, titre, type (solennel, ordinaire, motion), résultat global et répartition des votes.",
          },
        ],
      },
      {
        titre: "Vote",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Position individuelle d'un parlementaire sur un scrutin : pour, contre, abstention ou absent.",
          },
        ],
      },
      {
        titre: "Intervention",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Prise de parole en séance : question, intervention libre, ou explication de vote.",
          },
        ],
      },
      {
        titre: "Amendement",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Proposition de modification d'un texte avec auteur, contenu et sort (adopté, rejeté, retiré).",
          },
        ],
      },
      {
        titre: "Commission",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Commission parlementaire (permanente, spéciale, d'enquête) avec ses membres actuels et anciens, ses réunions et les dossiers législatifs examinés.",
          },
        ],
      },
      {
        titre: "Réunion",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Séance publique ou réunion de commission avec date, lieu, ordre du jour, participants et lien vers la vidéo.",
          },
        ],
      },
      {
        titre: "Lobbyiste",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Représentant d'intérêts inscrit au répertoire HATVP : entreprise, association, cabinet de conseil, syndicat.",
          },
        ],
      },
      {
        titre: "Activité de lobbying",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Activité déclarée à la HATVP par un représentant d'intérêts : son objet, les responsables publics visés et l'exercice concerné.",
          },
        ],
      },
    ],
  },
  {
    id: "stack",
    icone: Server,
    titre: "Stack technique",
    intro: "CLAIR est construit avec des technologies modernes et open source :",
    disposition: "trois",
    cartes: [
      {
        titre: "Frontend",
        blocs: [
          {
            type: "liste",
            haut: 8,
            ecart: 4,
            items: ["Next.js 14 (App Router)", "TypeScript", "Tailwind CSS", "TanStack Query"],
          },
        ],
      },
      {
        titre: "Backend",
        blocs: [
          {
            type: "liste",
            haut: 8,
            ecart: 4,
            items: ["Fastify", "Prisma ORM", "PostgreSQL", "Redis (cache & queues)"],
          },
        ],
      },
      {
        titre: "Ingestion",
        blocs: [
          {
            type: "liste",
            haut: 8,
            ecart: 4,
            items: [
              "Mistral AI (résumés + embeddings)",
              "Tisseuse (références au droit)",
              "Connecteurs sources (open data + scraping)",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "gouvernements",
    icone: Landmark,
    titre: "Gouvernements et ministres",
    intro:
      "Les gouvernements de la Ve République, leurs membres et leurs postes viennent de deux sources. Depuis Fillon I (17 mai 2007), l'open data de l'Assemblée nationale (fichier « acteurs, mandats et organes », AMO30), lu chaque nuit ; ses dates sont en général celles de la publication au Journal officiel. De Debré (8 janvier 1959) à Villepin, le relevé des décrets de composition du Gouvernement publié sur data.gouv.fr (« Historique des Gouvernements de la Vème République », Licence Ouverte), recoupé et corrigé par CLAIR, chargé une fois : ses dates sont celles des décrets.",
    disposition: "pile",
    cartes: [
      {
        titre: "Composition d'un gouvernement",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Fins de poste",
                "un membre sorti reste en fonction jusqu'à la nomination de son successeur, d'où des postes qui finissent le lendemain de la fin du gouvernement.",
              ),
              labelled(
                "Domaines",
                "le classement des portefeuilles par domaine (Économie, Justice, Armées…) est fait par CLAIR, la source n'en donne pas. Le premier thème nommé décide, sauf trois exceptions où il tromperait sur le cœur du ministère : « Affaires sociales et santé » et « Solidarités et santé », ministères de la Santé de leur époque, et « Jeunesse et sports », longtemps le ministère des Sports.",
              ),
              labelled(
                "Identifiants",
                "chaque gouvernement garde celui de la source (",
                code("PO…"),
                "), chaque poste celui de son mandat (",
                code("PM…"),
                "). Avant 2007, CLAIR attribue les siens, préfixés (",
                code("HIST-G-1959-01-08"),
                ", ",
                code("HIST-P-0001"),
                "), qui ne changent jamais. L'API les reprend.",
              ),
              labelled(
                "Avant 2007",
                "un gouvernement court du décret de nomination de son Premier ministre au début du suivant. Les jours d'affaires courantes entre une démission et la nomination suivante lui reviennent, comme dans l'AMO30. Un intérim est un poste à part, marqué « par intérim ». Les corrections apportées au relevé (lignes fusionnées, doublons, orthographe) sont listées, avec leur preuve, dans le dépôt de CLAIR.",
              ),
              labelled(
                "État civil avant 2007",
                "le relevé ne donne ni date de naissance ni civilité. CLAIR les prend dans Wikidata, pour une personne retenue seulement si l'une de ses fonctions y commence à un mois près d'un de ses postes. Un ministre est rattaché à une fiche de parlementaire par son nom, son prénom et sa date de naissance, avec un seul candidat de chaque côté.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Parcours d'un ministre",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Postes reconduits",
                "un poste repris d'un gouvernement à l'autre (même domaine, même rang protocolaire, sans interruption de plus de 45 jours) forme une seule étape du parcours. Le regroupement est fait par CLAIR ; chaque poste garde ses dates dans l'API.",
              ),
              labelled(
                "Une page par personne",
                "un ministre qui a une fiche de député ou de sénateur sur CLAIR y retrouve son parcours au Gouvernement. Les autres ont une page de membre du Gouvernement.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Bilan",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              [
                strong("Depuis juin 2012"),
                " (gouvernement Ayrault II) : tous les projets de loi, d'après les dossiers de l'Assemblée nationale et la base DOSLEG du Sénat, avec leurs signataires. Les dossiers de la XIVe législature (2012-2017) viennent de son archive, chargée une fois.",
              ],
              labelled(
                "D'octobre 1977 à juin 2012",
                "la base DOSLEG du Sénat seule, chargée une fois. Elle voit les projets déposés au Sénat et ceux de l'Assemblée qui lui sont transmis, pas ceux restés à l'Assemblée (un projet sur cinq de 2012 à 2017). Les chiffres sont donc marqués « partiels ». Les ministres auteurs du texte de dépôt sont rattachés à leur poste par leur nom et la date (99 % des 2 543 auteurs). Avant juin 1997, les textes déposés à l'Assemblée ne nomment aucun ministre : ces projets comptent pour le gouvernement, pas pour une personne. Les réponses en séance commencent en juin 2017 : avant, « pas de données ».",
              ),
              labelled(
                "Projets de loi",
                "un projet est rattaché au poste de chacun de ses signataires ; son stade (déposé, examiné, adopté, promulgué) est celui que le texte a atteint. Les projets que le Premier ministre signe au nom du gouvernement sont sur la page de ce gouvernement.",
              ),
              labelled(
                "49.3 et motions de censure",
                "un recours au 49.3 compte pour le Premier ministre du jour, une motion de censure pour le gouvernement en fonction le jour du vote. Depuis juin 2017, ils sont lus dans les dossiers et les scrutins de l'Assemblée. De janvier 1959 à juin 2017, ils viennent des deux listes que l'Assemblée publie (recours au 49.3 et motions de censure depuis 1958), chargées une fois : 88 recours et 106 motions, dont une seule adoptée, en octobre 1962. Ces listes donnent le texte visé par un 49.3, mais pas son dossier : avant 2012, il est cité par son titre, sans lien. Elles ne nomment pas l'auteur d'une motion en réponse à un 49.3.",
              ),
              labelled(
                "Sources",
                "les dossiers législatifs, les scrutins et les comptes rendus de l'Assemblée nationale, et ceux du Sénat. Pour un projet déposé d'abord au Sénat, l'Assemblée ne nomme que le Premier ministre : ses ministres viennent alors de la base DOSLEG du Sénat.",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "questions",
    icone: HelpCircle,
    titre: "Questions au Gouvernement",
    intro:
      "Les questions écrites, les questions orales sans débat et les questions au Gouvernement posées en séance, publiées au Journal officiel : à l'Assemblée nationale depuis la XIVe législature (juin 2012), au Sénat depuis février 1978. Leur texte et celui de la réponse viennent de l'open data des deux chambres. Avant le 21 juin 2017, CLAIR garde le titre, les dates, le sort et le ministère, et le texte se lit sur le site de la chambre.",
    disposition: "pile",
    cartes: [
      {
        titre: "Sur la fiche d'un parlementaire",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "« Questions posées » compte les questions qu'il a déposées, de toutes natures et quel que soit leur sort, sur toute sa carrière. Auparavant, cette carte comptait les prises de parole en séance de questions : des paragraphes du compte rendu plutôt que des questions, et aucune question écrite.",
          },
        ],
      },
      {
        titre: "Pour un ministre ou un gouvernement",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Rattachement",
                "une question compte pour le poste ministériel qui y a répondu ; en attente, pour celui de son dernier attributaire ; close sans réponse, pour celui en fonction à sa clôture.",
              ),
              labelled(
                "Délai de réponse",
                "de la publication de la question au Journal officiel à celle de la réponse, en jours. Le règlement des deux chambres donne au ministre un mois, renouvelable une fois : une réponse est « dans le délai » si elle paraît au plus tard deux mois après la question.",
              ),
              labelled(
                "Taux de réponse",
                "répondues sur répondues et en attente depuis plus de deux mois. Une question en attente depuis moins longtemps ne pèse pas sur le taux. Les questions retirées, transformées, closes par la fin du mandat de leur auteur ou dont la séance a été annulée en sont exclues.",
              ),
              labelled(
                "Questions caduques",
                "closes sans réponse par la fin de la législature ou par un changement de gouvernement. Elles sont hors du taux de réponse, mais leur nombre est toujours affiché à côté. Pour un poste ou un gouvernement terminé, le taux de réponse vaudrait presque toujours 100 % : ce qui n'a pas eu de réponse est devenu caduc ou a suivi le ministère au gouvernement suivant. CLAIR y affiche donc le taux caduques comprises, qui les compte en non-réponses.",
              ),
              [
                strong("Signalement"),
                " (Assemblée) : un président de groupe peut signaler une question restée sans réponse ; le ministre doit alors répondre dans les dix jours.",
              ],
              labelled(
                "Questions au Gouvernement en séance",
                "posées et répondues le même jour, elles sont comptées, sans taux ni délai. Chacune est reliée à son échange dans le compte rendu de la séance : à l'Assemblée par la prise de parole de son auteur, au Sénat par le texte publié, retrouvé dans le compte rendu. Quelques-unes n'ont pas d'échange, faute de compte rendu dans l'open data (Assemblée, séances du 11 et du 18 mars 2026).",
              ),
            ],
          },
        ],
      },
      {
        titre: "Avant juin 2017",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Chiffres partiels avant juin 2012",
                "avant la XIVe législature, seules les questions du Sénat sont en base (environ 233 000 de 1978 à 2017). Les chiffres d'un gouvernement ou d'un ministre de cette période sont marqués « partiels ».",
              ),
              [
                strong("De juin 2012 à juin 2017"),
                ", les deux chambres : les 110 000 questions de la XIVe législature de l'Assemblée sont rattachées au poste par le libellé du ministère et la date, comme depuis 2017. Celles restées sans réponse à la fin de la législature, le 20 juin 2017, comptent pour le poste en fonction ce jour-là, comme à chaque fin de législature.",
              ],
              [
                strong("De 2007 à 2017"),
                ", le Sénat nomme le ministre qui a répondu. ",
                strong("De 2002 à 2007"),
                ", il donne le ministère, sous son nom du moment : CLAIR le rapproche de l'intitulé du poste en fonction à la date de la réponse (92 % des réponses). Quand ni le nom ni l'intitulé ne suffisent, jusqu'en 2017, le ministre est déduit du thème, comme avant 2002 (environ 7 000 réponses de 2002 à 2017).",
              ],
              [
                strong("Avant le 17 juin 2002"),
                ", le Sénat ne donne qu'un thème, le même de 1978 à 2002 (« Agriculture », « Budget (M.D.) »…). CLAIR en déduit le ministre : les postes en fonction à la date de la réponse dont l'intitulé porte ce thème, puis, s'il en reste plusieurs, le plus haut rang, et le portefeuille le plus proche du thème. Le jour d'un changement de gouvernement, le sortant l'emporte : la réponse publiée ce jour-là a été signée avant. 99,4 % des réponses d'avant 2002 trouvent ainsi un ministre.",
              ],
              labelled(
                "Ce que vaut la déduction",
                "appliquée aux réponses de 2007 à 2017, où le Sénat nomme le ministre, elle trouve toujours le bon gouvernement, le bon domaine 93 fois sur 100, et le bon ministre 91 fois sur 100 seulement (un secrétaire d'État que le thème désigne sans le dire, une réponse publiée juste après un remaniement). Ces questions comptent donc pour un gouvernement et un domaine, mais restent à part pour une personne : sur la page d'un ministre et dans le comparateur des ministres, elles sont données à côté de ses chiffres, jamais dedans. Chacune porte la mention « ministre déduit ».",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "application-des-lois",
    icone: Scale,
    titre: "Application des lois",
    intro:
      "Une loi promulguée attend souvent des textes réglementaires (décrets, arrêtés) pour s'appliquer. Légifrance publie pour chaque loi un échéancier de ces mesures ; le baromètre de l'application des lois de LexImpact (Assemblée nationale) les reprend depuis le 19 juillet 2002, avec l'état de chacune, et les publie chaque jour sur data.gouv.fr sous Licence Ouverte. CLAIR les relit chaque nuit.",
    disposition: "pile",
    cartes: [
      {
        titre: "Une loi et ses mesures",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "État d'une mesure",
                "appliquée, en attente ou sans objet (devenue inutile). Il est déduit par LexImpact de l'observation de la DILA dans l'échéancier ; les mesures sans objet sont hors des comptes.",
              ),
              labelled(
                "Délai",
                "de la date de la loi à la parution au Journal officiel du texte d'application, en jours. Le titre et la date de ce texte viennent de la base LEGI de la DILA.",
              ),
              labelled(
                "Six mois",
                "le délai que le Gouvernement s'est fixé pour prendre les mesures d'application d'une loi (circulaire du Premier ministre du 29 février 2008 relative à l'application des lois). Une mesure en attente d'une loi de moins de six mois est « dans le délai » ; au-delà, elle est « en retard ».",
              ),
              labelled(
                "Lois sans taux",
                "une loi d'application directe n'attend aucune mesure, une loi sans échéancier publié n'en dit rien. Ni l'une ni l'autre n'a de pourcentage : ni 100 %, ni 0 %.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Pour un gouvernement ou un ministre",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Rattachement",
                "une loi compte pour le gouvernement en fonction à sa date, depuis 2002. Pour un ministre, depuis juin 2017 : les lois issues des projets dont il a été chef de file, sinon cosignataire. Une proposition de loi n'est à aucun ministre.",
              ),
              [
                strong("Appliquées dans les six mois"),
                " (chiffre principal) : parmi les mesures des lois promulguées depuis plus de six mois, celles dont le texte a paru au plus tard six mois après la loi. Le taux actuel (appliquées sur attendues) favorise les gouvernements anciens, dont les textes ont eu des années pour paraître : il est affiché à côté, jamais seul.",
              ],
              labelled(
                "Appliquées à son départ",
                "pour un gouvernement terminé, les mesures appliquées au plus tard son dernier jour. Une mesure appliquée ensuite reste au gouvernement qui a promulgué la loi.",
              ),
              labelled(
                "Seuil",
                "pas de pourcentage sous cinq mesures attendues, les nombres seuls (« 2 sur 3 »).",
              ),
              labelled(
                "Gouvernement en cours",
                "ses lois les plus récentes sont encore dans le délai ; ses chiffres ne se comparent pas à ceux d'un gouvernement terminé.",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "comparer-les-gouvernements",
    icone: Landmark,
    titre: "Comparer les gouvernements",
    intro:
      "Le comparateur met côte à côte deux à quatre gouvernements, ou deux à quatre membres du Gouvernement, choisis dans leur liste comme les députés et les sénateurs. La liste des ministres se filtre par portefeuille : elle retrouve tous les titulaires d'un domaine, d'un gouvernement à l'autre. Ses chiffres sont ceux des pages d'un gouvernement et d'un membre : mêmes sources, mêmes définitions. Il n'établit aucun classement.",
    disposition: "pile",
    cartes: [
      {
        titre: "Ce que couvre chaque chiffre",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Une couverture par case",
                "chaque indicateur a ses sources et sa période. Une case sans données dit « pas de données », jamais 0. Une case dont les sources ne couvrent qu'une partie de la période est marquée « partiel », et sa bulle dit ce qu'elle couvre.",
              ),
              labelled(
                "Aujourd'hui",
                "la composition des gouvernements remonte à Debré (janvier 1959) ; les projets de loi, à octobre 1977 (partiels jusqu'en juin 2012) ; les 49.3 et les motions de censure, à Debré (janvier 1959) ; les réponses en séance, à Philippe II (20 juin 2017) ; les questions, à février 1978 pour le Sénat seul et à juin 2012 pour les deux chambres ; l'application des lois, aux lois de juillet 2002. Un ministre en poste avant ces dates a donc des chiffres partiels.",
              ),
              labelled(
                "Gouvernement en fonction",
                "ses chiffres sont provisoires. Ses projets de loi sont encore en navette, ses questions encore en attente : le comparateur les montre au lieu de les lisser.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Rendre les chiffres comparables",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Par mois",
                "les gouvernements durent d'un mois à plus de trois ans. Les nombres sont aussi donnés par mois d'exercice, sur les seuls jours que couvrent les données. Pas de rapport au mois sous 90 jours ; les taux et les délais ne sont jamais rapportés au mois.",
              ),
              labelled(
                "Pourcentages",
                "aucun pourcentage sur moins de 20 éléments, les nombres restent. L'application des lois garde sa règle : pas de taux sous 5 mesures attendues.",
              ),
              labelled(
                "Questions héritées",
                "une question close sans réponse compte pour le gouvernement en fonction à sa clôture. Un gouvernement hérite ainsi des questions caduques d'une fin de législature (Élisabeth Borne, un mois après sa nomination) ou de la clôture des questions par le Sénat (Michel Barnier, deux jours après l'entrée en fonction de ses ministres). Le comparateur garde cette règle, pour donner les mêmes chiffres que la page du gouvernement, et dit combien de questions reçues, et de caduques, avaient été déposées avant la nomination.",
              ),
              labelled(
                "La case mise en avant",
                "la plus grande valeur d'une ligne, rien d'autre, et sans le vert et l'orange du comparateur des parlementaires. Plus de textes ou plus de 49.3 n'est ni mieux ni pire. Un chiffre partiel n'est jamais comparé.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Portefeuilles et ministres",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Domaines",
                "CLAIR range chaque portefeuille dans un domaine d'après son intitulé, le premier thème nommé décidant. Un ministère mixte n'est donc que dans un domaine : sous Gabriel Attal, « Travail, santé et solidarités » est en Travail, et le domaine Santé ne compte que le ministre délégué. Les intitulés de chaque poste sont affichés pour le dire. Le filtre « Portefeuille » de la liste des ministres suit ce classement.",
              ),
              labelled(
                "Ministres",
                "seuls leurs postes au Gouvernement sont comparés ; un ministre qui a été parlementaire se compare aussi sur sa fiche. Le temps au Gouvernement ne compte pas deux fois des postes tenus en même temps. Une question est héritée quand elle précède le début du poste.",
              ),
              labelled(
                "Réponses en séance",
                "leur total seulement, sans le détail par chambre, que donne la page de chaque membre.",
              ),
              labelled(
                "Déclarations HATVP",
                "hors du comparateur. La HATVP retire les déclarations d'un ministre à la fin de ses fonctions : seul le gouvernement en fonction en aurait.",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "declarations-hatvp",
    icone: ShieldCheck,
    titre: "Déclarations HATVP",
    intro:
      "Les députés, les sénateurs et les membres du Gouvernement déclarent leurs intérêts et leur patrimoine à la Haute Autorité pour la transparence de la vie publique (HATVP). La HATVP publie en open data, sous Licence Ouverte, la liste des déclarations et le contenu de celles qu'elle rend publiques. CLAIR les relit chaque nuit.",
    disposition: "pile",
    cartes: [
      {
        titre: "Ce que CLAIR montre, et pourquoi",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Seulement ce que la HATVP publie aujourd'hui",
                "la HATVP retire les déclarations à la fin des fonctions. CLAIR les retire aussi, à la synchronisation suivante, sans en garder de copie.",
              ),
              labelled(
                "Déclarations d'intérêts",
                "rendues publiques et réutilisables par la loi (Code électoral, art. LO 135-2 pour les parlementaires ; loi du 11 octobre 2013, art. 5, pour les membres du Gouvernement). CLAIR en reprend le contenu section par section, tel que le déclarant l'a saisi, sans le corriger, le résumer ni l'interpréter. Chaque déclaration renvoie à son document officiel sur hatvp.fr.",
              ),
              labelled(
                "Patrimoine d'un parlementaire",
                "la loi ne le rend pas public. Il est seulement consultable en préfecture par les électeurs (Code électoral, art. LO 135-2), et le publier est puni (loi du 11 octobre 2013, art. 26). CLAIR n'en montre que la date de dépôt.",
              ),
              labelled(
                "Patrimoine d'un membre du Gouvernement",
                "la HATVP le publie. CLAIR donne le lien vers son document officiel, sans en reprendre le contenu, dont la loi ne prévoit la réutilisation que pour les déclarations d'intérêts.",
              ),
              [
                strong("Ce que la HATVP ne publie pas"),
                " (adresses, noms des proches) apparaît comme « non publié par la HATVP ». CLAIR ne reprend jamais le nom du conjoint.",
              ],
            ],
          },
        ],
      },
      {
        titre: "À qui appartient une déclaration",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Parlementaires",
                "par l'identifiant de l'Assemblée ou du Sénat que la HATVP publie avec la déclaration. À défaut, par le nom exact, s'il est seul parmi les élus de la chambre et du département dont le mandat court ou a pris fin depuis moins de deux ans.",
              ),
              labelled(
                "Membres du Gouvernement",
                "par le nom exact, s'il est seul parmi les membres en fonction ou partis depuis moins de deux ans.",
              ),
              labelled(
                "Jamais par un nom porté par plusieurs personnes",
                "une déclaration qu'on ne sait pas rattacher sûrement n'est pas montrée. La date de naissance publiée n'est pas une clé, car elle est parfois mal saisie.",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "mandats-locaux",
    icone: Landmark,
    titre: "Mandats locaux",
    intro:
      "Les fiches des députés et des sénateurs, en exercice ou anciens, montrent leurs mandats locaux en cours : maire, conseiller municipal, départemental, régional… Ils viennent du Répertoire national des élus, que le ministère de l'Intérieur publie chaque trimestre sous Licence Ouverte.",
    disposition: "pile",
    cartes: [
      {
        titre: "Ce que CLAIR montre, et ce qu'il écarte",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "À qui appartient un mandat",
                "le nom, le prénom et la date de naissance doivent correspondre. Jamais le nom seul. Au moindre doute, le mandat n'est pas montré.",
              ),
              [
                strong("Le répertoire est en retard sur les démissions"),
                ", parfois de plusieurs mois. CLAIR écarte donc un mandat que le Sénat dit terminé, ou qu'il ne confirme pas, pour un sénateur en exercice, et une fonction qu'un député devait quitter en entrant à l'Assemblée. La fiche donne la date du fichier lu.",
              ],
              [
                strong("La date de début est celle du mandat en cours"),
                ", pas une ancienneté : un maire réélu en 2026 y repart de 2026.",
              ],
              labelled(
                "Pas d'historique",
                "le répertoire ne contient que les mandats en cours. Les députés-maires d'avant 2017 n'y sont pas.",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "agenda",
    icone: CalendarDays,
    titre: "Agenda",
    intro:
      "Les séances publiques et les réunions de commission, de mission et de délégation viennent des agendas publiés par l'Assemblée nationale et le Sénat. L'agenda en base commence en mai 2024. CLAIR y ajoute deux choses que les chambres ne publient pas sous cette forme.",
    disposition: "pile",
    cartes: [
      {
        titre: "Les membres du Gouvernement entendus",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "Aucune des deux chambres ne dit quel ministre une commission entend : l'information n'est que dans le texte de l'ordre du jour. CLAIR l'y cherche, réunion par réunion, à chaque mise à jour.",
          },
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              [
                strong("Le prénom et le nom"),
                " d'un membre du Gouvernement figurent dans l'ordre du jour, en mots entiers, sans tenir compte des accents ni de la ponctuation (« Nuñez » ou « Nunez »).",
              ],
              labelled(
                "En fonction ce jour-là",
                "il occupait un poste le jour de la réunion, à Paris. Un ancien ministre entendu sur ses fonctions passées n'est pas compté. Le poste affiché est celui qu'il occupait ce jour-là.",
              ),
              labelled(
                "Ce qui ne compte pas",
                "son cabinet ou ses conseillers entendus à sa place, son remplacement à la commission quand il entre au Gouvernement, un texte dont il est l'auteur, un nom cité entre parenthèses (rapporteurs) ou suivi d'une autre qualité (« ancien ministre », « député »).",
              ),
              labelled(
                "Ce que la règle ne voit pas",
                "un ministre désigné par son seul titre (« audition du ministre de l'Intérieur ») ou par son seul nom. CLAIR préfère manquer une audition qu'en inventer une. Hors séance publique seulement : l'ordre du jour d'une séance ne nomme pas les ministres présents.",
              ),
            ],
          },
        ],
      },
      {
        titre: "Les actes du Gouvernement",
        blocs: [
          {
            type: "texte",
            haut: 8,
            texte:
              "La nomination et la fin d'un gouvernement, le dépôt d'un projet de loi, l'engagement de sa responsabilité (article 49, alinéa 3) et le vote d'une motion de censure, lus dans les données du bilan des gouvernements. Un projet de loi est daté de son dépôt à l'Assemblée ou au Sénat, pas du Conseil des ministres qui l'a délibéré : les deux tombent souvent le même mercredi, mais pas toujours, et l'open data ne donne pas la date du Conseil.",
          },
        ],
      },
    ],
  },
  {
    id: "liens-vers-le-droit",
    icone: BookOpen,
    titre: "Liens vers le droit",
    intro:
      "Quand un amendement, le titre d'un vote ou un résumé cite un article ou un texte de loi (« l'article L. 121-1 du code de la consommation », « la loi n° 2024-42 du 26 janvier 2024 »), CLAIR le relie à Légifrance, dans la version en vigueur à la date du texte qui le cite : le dépôt de l'amendement, le jour du vote ou la rédaction du résumé.",
    disposition: "pile",
    cartes: [
      {
        titre: "Repérer, puis rattacher",
        blocs: [
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Repérage",
                "les références sont repérées par ",
                externalLink(
                  "Tisseuse",
                  "https://git.tricoteuses.fr/logiciels/tricoteuses-juridique/src/branch/main/packages/tisseuse",
                ),
                ", un logiciel libre (licence AGPL-3.0) de ",
                externalLink("Tricoteuses", "https://www.tricoteuses.fr/"),
                ", qui connaît la façon dont le droit français se cite : articles, alinéas, codes, lois et décrets numérotés, renvois au « même code ».",
              ),
              labelled(
                "Rattachement",
                "chaque référence est cherchée dans l'index que CLAIR tient de la base LEGI de la DILA, mis à jour chaque nuit. Un article n'est lié que si son texte et son numéro y sont trouvés : CLAIR ne devine jamais un texte à partir d'un seul numéro.",
              ),
              labelled(
                "Où",
                "le dispositif et l'exposé sommaire des amendements, le titre des votes, et les résumés des votes, des dossiers et des sujets. Sous le titre d'un vote, un article de la Constitution cité s'ouvre aussi sur une courte explication, celle de la page ",
                link("Le scrutin public", "/comprendre/scrutin#constitution"),
                ".",
              ),
            ],
          },
        ],
      },
      {
        titre: "Ce qui n'est pas lié",
        blocs: [
          { type: "texte", haut: 8, texte: "CLAIR préfère manquer un lien qu'en mettre un faux." },
          {
            type: "liste",
            haut: 16,
            ecart: 12,
            items: [
              labelled(
                "Un article sans son texte",
                "« l'article 3 » du texte en discussion, ou un numéro dont le code n'est pas nommé. Quand un amendement de l'Assemblée porte sur un article du texte en discussion, le dernier texte que cite cet article donne le contexte de son dispositif (« l'article L. 632-1 » d'un article qui modifie le code rural).",
              ),
              labelled(
                "Un texte publié après la date qui le cite",
                "« la loi de finances pour 2026 » d'un amendement d'octobre 2025 désigne le projet alors en discussion, pas la loi qui en est sortie.",
              ),
              [strong("Les textes européens et les divisions"), " (titres, chapitres, sections)."],
              [
                strong("Dans un résumé"),
                ", une référence que la source du résumé ne cite pas : les amendements, les articles et les titres des votes que le modèle a lus, ou la loi issue du dossier. Seuls un code et la Constitution nommés en entier échappent à cette règle. Un lien Légifrance donnerait un air officiel à une phrase du modèle : une référence qu'il n'a pas lue reste du texte simple. Un résumé réécrit depuis la dernière lecture n'a aucun lien jusqu'à la suivante.",
              ],
            ],
          },
        ],
      },
    ],
  },
];

/** Encart gris de fin de page. */
export const limitations: readonly RichText[] = [
  labelled(
    "Délai de publication",
    "Les données ne sont disponibles sur CLAIR qu'après leur publication par les sources officielles, généralement sous 24 à 48h.",
  ),
  labelled(
    "Scrutins non publics",
    "Seuls les scrutins publics sont disponibles. Les votes en commission ou à main levée ne sont pas enregistrés nominativement.",
  ),
  labelled(
    "Données HATVP",
    "Les informations de lobbying sont déclaratives. Leur exactitude dépend des déclarations des représentants d'intérêts.",
  ),
  labelled(
    "Statistiques calculées",
    "Les taux de présence et de loyauté sont calculés par nos soins à partir des données brutes. La méthodologie de calcul est documentée dans notre code source. Au Sénat, les scrutins ordinaires sont votés par groupe : la présence n'y est mesurée qu'aux scrutins solennels, où chaque sénateur vote en personne ou délègue son vote.",
  ),
];
