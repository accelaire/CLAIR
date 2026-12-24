import type { Metadata } from 'next';
import { Database, RefreshCw, Server, FileJson, ExternalLink, Sparkles, HelpCircle, Landmark, Scale, ShieldCheck, CalendarDays, BookOpen, Newspaper } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Méthodologie',
  description: 'Découvrez comment CLAIR collecte, structure et présente les données publiques de la vie politique française.',
};

export default function MethodologiePage() {
  return (
    <div className="container mx-auto px-4 py-12">
      {/* Header */}
      <div className="mx-auto max-w-3xl">
        <h1 className="text-4xl font-bold tracking-tight">Méthodologie</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          CLAIR agrège des données publiques provenant de sources officielles.
          Cette page explique comment nous collectons, structurons et présentons
          ces informations.
        </p>
      </div>

      {/* Sources de données */}
      <div className="mx-auto mt-12 max-w-4xl">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Database className="h-6 w-6" />
          Sources de données
        </h2>
        <p className="mt-4 text-muted-foreground">
          Toutes nos données proviennent de sources officielles et publiques.
          Aucune donnée n&apos;est inventée ou estimée.
        </p>

        <div className="mt-8 grid gap-6">
          {/* Assemblée nationale */}
          <div className="rounded-lg border bg-card">
            <div className="border-b p-4">
              <h3 className="flex items-center gap-2 font-semibold">
                Assemblée nationale - Open Data
                <a
                  href="https://data.assemblee-nationale.fr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </h3>
            </div>
            <div className="space-y-3 p-4 text-sm text-muted-foreground">
              <p>
                Le portail Open Data de l&apos;Assemblée nationale fournit des exports JSON
                complets de l&apos;activité parlementaire.
              </p>
              <div>
                <p className="font-medium text-foreground">Données collectées :</p>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  <li><strong>Députés</strong> : identité, groupe politique, circonscription, mandats, depuis la XIVe législature (juin 2012)</li>
                  <li><strong>Scrutins publics</strong> : votes solennels et ordinaires avec résultats détaillés, depuis la XIVe législature (juillet 2012 ; l&apos;Assemblée n&apos;en publie aucun du 25 novembre 2016 à la fin de cette législature)</li>
                  <li><strong>Votes individuels</strong> : position de chaque député sur chaque scrutin (pour, contre, abstention, absent). De juillet 2012 à février 2014, l&apos;Assemblée ne nommait, sur un scrutin ordinaire, que les députés qui n&apos;avaient pas suivi leur groupe : ces 710 scrutins ne comptent ni dans la présence ni dans la loyauté</li>
                  <li><strong>Amendements</strong> : texte, auteur, sort (adopté, rejeté, retiré), depuis la XIVe législature (juillet 2012)</li>
                  <li><strong>Dossiers législatifs</strong> : projets et propositions de loi, procédure, depuis la XIVe législature (juin 2012)</li>
                  <li><strong>Commissions</strong> : organes parlementaires, types, composition et mandats des membres</li>
                  <li><strong>Réunions</strong> : agenda des commissions et séances publiques, participants, ordres du jour</li>
                  <li><strong>Vidéos</strong> : replays des séances et commissions (via videos.assemblee-nationale.fr)</li>
                </ul>
              </div>
              <p>
                <span className="font-medium text-foreground">Format :</span> Archives ZIP contenant des fichiers JSON
              </p>
            </div>
          </div>

          {/* Sénat */}
          <div className="rounded-lg border bg-card">
            <div className="border-b p-4">
              <h3 className="flex items-center gap-2 font-semibold">
                Sénat - Open Data
                <a
                  href="https://data.senat.fr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </h3>
            </div>
            <div className="space-y-3 p-4 text-sm text-muted-foreground">
              <p>
                Le Sénat publie ses données en open data via son portail dédié (data.senat.fr),
                complété par le scraping de pages publiques (senat.fr, videos.senat.fr) lorsque
                l&apos;open data ne couvre pas un périmètre.
              </p>
              <div>
                <p className="font-medium text-foreground">Données collectées :</p>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  <li><strong>Sénateurs</strong> : identité, groupe politique, circonscription, série (en cours) + historique complet des anciens sénateurs, mandats et appartenances de groupe datés (ODSEN, data.senat.fr)</li>
                  <li><strong>Scrutins publics</strong> : votes avec résultats par groupe, y compris l&apos;historique complet via la base DOSLEG (data.senat.fr)</li>
                  <li><strong>Votes individuels</strong> : position de chaque sénateur</li>
                  <li><strong>Amendements</strong> : propositions de modification des textes</li>
                  <li><strong>Interventions</strong> : prises de parole en séance</li>
                  <li><strong>Commissions</strong> : commissions permanentes, spéciales et d&apos;enquête, avec composition des bureaux (président, vice-présidents, secrétaires, rapporteur général — scraping senat.fr)</li>
                  <li><strong>Réunions</strong> : comptes rendus des commissions avec participants identifiés</li>
                  <li><strong>Dossiers législatifs</strong> : base DOSLEG (data.senat.fr) avec commissions saisies au fond et pour avis (scraping senat.fr)</li>
                  <li><strong>Agenda des séances</strong> : séances publiques à venir avec ordres du jour (via l&apos;API senat.fr)</li>
                  <li><strong>Vidéos</strong> : replays des séances publiques (scraping videos.senat.fr)</li>
                </ul>
              </div>
              <p>
                <span className="font-medium text-foreground">Format :</span> Archives ZIP (DOSLEG), CSV latin1 (ODSEN), JSON (API senat.fr), HTML scraping (bureaux, commissions saisies, vidéos)
              </p>
            </div>
          </div>

          {/* DILA */}
          <div className="rounded-lg border bg-card">
            <div className="border-b p-4">
              <h3 className="flex items-center gap-2 font-semibold">
                DILA - Comptes rendus des débats
                <a
                  href="https://echanges.dila.gouv.fr/OPENDATA"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </h3>
            </div>
            <div className="space-y-3 p-4 text-sm text-muted-foreground">
              <p>
                La Direction de l&apos;Information Légale et Administrative publie les comptes
                rendus intégraux des débats parlementaires.
              </p>
              <div>
                <p className="font-medium text-foreground">Données collectées :</p>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  <li><strong>Interventions</strong> : texte intégral des prises de parole en séance</li>
                  <li><strong>Questions au Gouvernement</strong> : questions orales et réponses</li>
                  <li><strong>Explications de vote</strong> : justifications des positions</li>
                </ul>
              </div>
              <p>
                <span className="font-medium text-foreground">Format :</span> Archives TAR contenant des fichiers XML
              </p>
            </div>
          </div>

          {/* DILA, base LEGI (T5, #46) : workers/index-legi.ts. */}
          <div className="rounded-lg border bg-card">
            <div className="border-b p-4">
              <h3 className="flex items-center gap-2 font-semibold">
                DILA - Base LEGI (droit consolidé)
                <a
                  href="https://echanges.dila.gouv.fr/OPENDATA/LEGI/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </h3>
            </div>
            <div className="space-y-3 p-4 text-sm text-muted-foreground">
              <p>
                La base LEGI est le droit consolidé publié par la DILA : les codes, les lois et les décrets, avec chaque
                version datée de chaque article. CLAIR en tient un index (identifiants, numéros, dates de vigueur, sans le
                texte des articles) pour relier les références au droit à Légifrance (voir{' '}
                <a href="#liens-vers-le-droit" className="text-primary hover:underline">
                  Liens vers le droit
                </a>
                ).
              </p>
              <p>
                <span className="font-medium text-foreground">Format :</span> une archive complète, puis une archive des
                modifications par jour (TAR contenant des fichiers XML)
              </p>
            </div>
          </div>

          {/* HATVP */}
          <div id="hatvp" className="rounded-lg border bg-card scroll-mt-20">
            <div className="border-b p-4">
              <h3 className="flex items-center gap-2 font-semibold">
                HATVP - Répertoire des représentants d&apos;intérêts
                <a
                  href="https://www.hatvp.fr/le-repertoire/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </h3>
            </div>
            <div className="space-y-3 p-4 text-sm text-muted-foreground">
              <p>
                La Haute Autorité pour la Transparence de la Vie Publique tient le registre
                obligatoire des lobbyistes en France.
              </p>
              <div>
                <p className="font-medium text-foreground">Données collectées :</p>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  <li><strong>Représentants d&apos;intérêts</strong> : entreprises, associations, cabinets de conseil, syndicats</li>
                  <li><strong>Actions de lobbying</strong> : description des actions menées</li>
                  <li><strong>Cibles</strong> : parlementaires ou administrations contactés</li>
                  <li><strong>Budgets déclarés</strong> : moyens consacrés au lobbying</li>
                </ul>
              </div>
              <div className="mt-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 p-4 border border-amber-200 dark:border-amber-900">
                <p className="font-medium text-amber-800 dark:text-amber-400">Note sur le comptage</p>
                <p className="mt-2 text-amber-700 dark:text-amber-500">
                  Les chiffres affichés sur CLAIR peuvent différer de ceux du site HATVP. Cela s&apos;explique par notre méthodologie :
                </p>
                <ul className="mt-2 list-inside list-disc space-y-1 text-amber-700 dark:text-amber-500">
                  <li><strong>Actions par exercice</strong> : CLAIR compte chaque activité déclarée par exercice fiscal. Une activité identique déclarée sur 3 ans = 3 actions dans CLAIR.</li>
                  <li><strong>Historique complet</strong> : CLAIR conserve l&apos;historique depuis 2018, alors que HATVP peut n&apos;afficher que les données récentes ou agrégées.</li>
                  <li><strong>Entités distinctes</strong> : Les branches régionales d&apos;organisations (ex: Chambres de métiers départementales) sont comptées séparément si elles ont des identifiants HATVP distincts.</li>
                </ul>
                <p className="mt-2 text-amber-700 dark:text-amber-500">
                  Cette approche offre une <strong>transparence maximale</strong> sur l&apos;évolution du lobbying dans le temps.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pipeline d'ingestion */}
      <div className="mx-auto mt-16 max-w-4xl">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <RefreshCw className="h-6 w-6" />
          Synchronisation des données
        </h2>
        <p className="mt-4 text-muted-foreground">
          Notre système d&apos;ingestion récupère et met à jour les données de manière
          automatique et régulière.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Processus de collecte</h3>
            <ol className="mt-4 list-inside list-decimal space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Vérification des mises à jour</strong> : Le système vérifie régulièrement
                si de nouvelles données sont disponibles sur les sources (via ETag ou date de modification).
              </li>
              <li>
                <strong>Téléchargement</strong> : Les nouvelles archives sont téléchargées et
                décompressées (ZIP pour l&apos;AN, TAR/XML pour la DILA).
              </li>
              <li>
                <strong>Transformation</strong> : Les données brutes sont transformées pour
                correspondre à notre modèle de données unifié.
              </li>
              <li>
                <strong>Stockage</strong> : Les données sont enregistrées dans notre base
                PostgreSQL avec traçabilité de la source.
              </li>
              <li>
                <strong>Indexation</strong> : Les données sont indexées
                pour permettre la recherche full-text.
              </li>
            </ol>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Fréquence des mises à jour</h3>
            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              <li>
                <strong>Scrutins et votes</strong> : Synchronisation quotidienne
              </li>
              <li>
                <strong>Parlementaires</strong> : Synchronisation quotidienne
              </li>
              <li>
                <strong>Interventions</strong> : Synchronisation quotidienne
              </li>
              <li>
                <strong>Amendements</strong> : Synchronisation quotidienne
              </li>
              <li>
                <strong>Questions au Gouvernement</strong> : Synchronisation quotidienne
              </li>
              <li>
                <strong>Lobbying (HATVP)</strong> : Synchronisation hebdomadaire
              </li>
              <li>
                <strong>Commissions et réunions</strong> : Synchronisation biquotidienne
              </li>
              <li>
                <strong>Vidéos et directs</strong> : Détection en temps réel pour l&apos;Assemblée nationale (proxy vers l&apos;API vidéo), synchronisation biquotidienne pour le Sénat (scraping videos.senat.fr)
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Enrichissement IA */}
      <div id="enrichissement-ia" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Sparkles className="h-6 w-6" />
          Enrichissement par intelligence artificielle
        </h2>
        <p className="mt-4 text-muted-foreground">
          Pour rendre les données parlementaires plus accessibles, CLAIR utilise
          l&apos;intelligence artificielle pour générer des résumés et des analyses
          complémentaires.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Technologie utilisée</h3>
            <p className="mt-4 text-sm text-muted-foreground">
              CLAIR s&apos;appuie sur les modèles de{' '}
              <a
                href="https://mistral.ai"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Mistral AI
              </a>
              , une entreprise française spécialisée dans l&apos;IA générative.
              Le modèle <strong>Mistral Small</strong> est utilisé pour sa capacité
              à traiter du texte en français avec précision et sobriété.
              Le modèle <strong>mistral-embed</strong> calcule les vecteurs sémantiques
              utilisés pour le classement et le rattachement des dossiers aux sujets
              parlementaires.
            </p>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Sources complémentaires</h3>
            <p className="mt-4 text-sm text-muted-foreground">
              Pour enrichir les fiches de parlementaires et le rattachement des sujets,
              CLAIR s&apos;appuie sur des sources publiques complémentaires, toujours
              signalées comme telles :
            </p>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <a
                  href="https://fr.wikipedia.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Wikipédia
                </a>{' '}
                : biographies des parlementaires (API publique, extrait textuel).
              </li>
              <li>
                <a
                  href="https://www.wikidata.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Wikidata
                </a>{' '}
                : faits structurés et sourcés (appartenances politiques, fonctions,
                dates) avec lien citable vers chaque entité.
              </li>
            </ul>
            <p className="mt-4 text-sm text-muted-foreground">
              Ces sources ne remplacent jamais les données officielles : elles apportent
              uniquement du contexte biographique ou thématique.
            </p>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Données enrichies</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Résumés de scrutins</strong> : Chaque scrutin public reçoit un résumé
                en langage clair expliquant l&apos;objet du vote et son contexte.
              </li>
              <li>
                <strong>Synthèses de dossiers législatifs</strong> : Les dossiers sont résumés
                avec une analyse des positions des groupes politiques basée sur les votes
                effectifs de leurs membres.
              </li>
              <li>
                <strong>Résumés de sujets parlementaires</strong> : Les sujets transversaux
                regroupant plusieurs dossiers bénéficient d&apos;une synthèse globale.
              </li>
              <li>
                <strong>Fiches de parlementaires</strong> : Chaque député et sénateur dispose
                d&apos;une fiche de synthèse (résumé, parcours, positions clés, faits notables)
                rédigée à partir de ses données officielles (mandats, statistiques de votes et
                d&apos;interventions, déclarations HATVP) complétées par des sources publiques
                (Wikipédia, Wikidata).
              </li>
              <li>
                <strong>Positions des groupes par sujet</strong> : Sur un sujet donné, l&apos;action
                de chaque groupe politique est résumée à partir des amendements qu&apos;il a
                effectivement déposés.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border bg-blue-50 dark:bg-blue-950/30 p-6 border-blue-200 dark:border-blue-900">
            <h3 className="font-semibold text-blue-800 dark:text-blue-400">Garanties de fiabilité</h3>
            <ul className="mt-4 space-y-2 text-sm text-blue-700 dark:text-blue-500">
              <li>
                <strong>Données factuelles en entrée</strong> : Pour les résumés de scrutins, dossiers
                et sujets, l&apos;IA reçoit uniquement des données officielles (titres, résultats de
                votes, positions des groupes) et non des opinions. Les fiches de parlementaires
                s&apos;appuient en complément sur des sources publiques (Wikipédia, Wikidata),
                toujours signalées comme générées par IA.
              </li>
              <li>
                <strong>Positions calculées, pas générées</strong> : Les positions des groupes politiques
                sont calculées à partir des votes individuels réels, puis transmises à l&apos;IA
                comme contexte factuel.
              </li>
              <li>
                <strong>Contrôle qualité automatisé</strong> : Un pipeline de vérification détecte
                les inversions de position et les incohérences entre les résumés générés et les
                données sources.
              </li>
              <li>
                <strong>Aucune donnée inventée</strong> : L&apos;IA ne génère pas de statistiques
                ou de chiffres. Tous les nombres affichés proviennent directement des sources officielles.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Modèle de données */}
      <div className="mx-auto mt-16 max-w-4xl">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <FileJson className="h-6 w-6" />
          Modèle de données
        </h2>
        <p className="mt-4 text-muted-foreground">
          Les données sont structurées autour des entités principales suivantes :
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Parlementaire</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Député ou sénateur avec son identité, groupe politique, circonscription,
              et statistiques d&apos;activité (présence, loyauté au groupe, nombre
              d&apos;interventions et amendements).
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Groupe politique</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Groupe parlementaire à l&apos;Assemblée ou au Sénat, avec sa position
              sur l&apos;échiquier politique et la liste de ses membres.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Scrutin</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Vote public avec date, titre, type (solennel, ordinaire, motion),
              résultat global et répartition des votes.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Vote</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Position individuelle d&apos;un parlementaire sur un scrutin :
              pour, contre, abstention ou absent.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Intervention</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Prise de parole en séance : question, intervention libre,
              ou explication de vote.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Amendement</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Proposition de modification d&apos;un texte avec auteur,
              contenu et sort (adopté, rejeté, retiré).
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Commission</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Commission parlementaire (permanente, spéciale, d&apos;enquête) avec ses
              membres actuels et anciens, ses réunions et les dossiers législatifs examinés.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Réunion</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Séance publique ou réunion de commission avec date, lieu, ordre du jour,
              participants et lien vers la vidéo.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Lobbyiste</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Représentant d&apos;intérêts inscrit au répertoire HATVP :
              entreprise, association, cabinet de conseil, syndicat.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Action de lobbying</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Action menée par un lobbyiste auprès d&apos;un parlementaire
              ou d&apos;une administration, avec dates et budget.
            </p>
          </div>
        </div>
      </div>

      {/* Stack technique */}
      <div className="mx-auto mt-16 max-w-4xl">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Server className="h-6 w-6" />
          Stack technique
        </h2>
        <p className="mt-4 text-muted-foreground">
          CLAIR est construit avec des technologies modernes et open source :
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Frontend</h3>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li>Next.js 14 (App Router)</li>
              <li>TypeScript</li>
              <li>Tailwind CSS</li>
              <li>TanStack Query</li>
            </ul>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Backend</h3>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li>Fastify</li>
              <li>Prisma ORM</li>
              <li>PostgreSQL</li>
              <li>Redis (cache & queues)</li>
            </ul>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">Ingestion</h3>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li>Mistral AI (résumés + embeddings)</li>
              <li>Tisseuse (références au droit)</li>
              <li>Connecteurs sources (open data + scraping)</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Gouvernements (G1, #103) : ce que disaient les notes des pages de membres et de gouvernements. */}
      <div id="gouvernements" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Landmark className="h-6 w-6" />
          Gouvernements et ministres
        </h2>
        <p className="mt-4 text-muted-foreground">
          Les gouvernements de la Ve République, leurs membres et leurs postes viennent de deux sources. Depuis Fillon I
          (17 mai 2007), l&apos;open data de l&apos;Assemblée nationale (fichier « acteurs, mandats et organes », AMO30),
          lu chaque nuit ; ses dates sont en général celles de la publication au Journal officiel. De Debré (8 janvier
          1959) à Villepin, le relevé des décrets de composition du Gouvernement publié sur data.gouv.fr
          (« Historique des Gouvernements de la Vème République », Licence Ouverte), recoupé et corrigé par CLAIR,
          chargé une fois : ses dates sont celles des décrets.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Composition d&apos;un gouvernement</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Fins de poste</strong> : un membre sorti reste en fonction jusqu&apos;à la nomination de son
                successeur, d&apos;où des postes qui finissent le lendemain de la fin du gouvernement.
              </li>
              <li>
                <strong>Domaines</strong> : le classement des portefeuilles par domaine (Économie, Justice, Armées…) est
                fait par CLAIR, la source n&apos;en donne pas. Le premier thème nommé décide, sauf trois exceptions où il
                tromperait sur le cœur du ministère : « Affaires sociales et santé » et « Solidarités et santé », ministères
                de la Santé de leur époque, et « Jeunesse et sports », longtemps le ministère des Sports.
              </li>
              <li>
                <strong>Identifiants</strong> : chaque gouvernement garde celui de la source (<span className="font-mono">PO…</span>),
                chaque poste celui de son mandat (<span className="font-mono">PM…</span>). Avant 2007, CLAIR attribue les
                siens, préfixés (<span className="font-mono">HIST-G-1959-01-08</span>, <span className="font-mono">HIST-P-0001</span>),
                qui ne changent jamais. L&apos;API les reprend.
              </li>
              <li>
                <strong>Avant 2007</strong> : un gouvernement court du décret de nomination de son Premier ministre au début
                du suivant. Les jours d&apos;affaires courantes entre une démission et la nomination suivante lui reviennent,
                comme dans l&apos;AMO30. Un intérim est un poste à part, marqué « par intérim ». Les corrections apportées au
                relevé (lignes fusionnées, doublons, orthographe) sont listées, avec leur preuve, dans le dépôt de CLAIR.
              </li>
              <li>
                <strong>État civil avant 2007</strong> : le relevé ne donne ni date de naissance ni civilité. CLAIR les prend
                dans Wikidata, pour une personne retenue seulement si l&apos;une de ses fonctions y commence à un mois près
                d&apos;un de ses postes. Un ministre est rattaché à une fiche de parlementaire par son nom, son prénom et sa
                date de naissance, avec un seul candidat de chaque côté.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Parcours d&apos;un ministre</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Postes reconduits</strong> : un poste repris d&apos;un gouvernement à l&apos;autre (même domaine, même
                rang protocolaire, sans interruption de plus de 45 jours) forme une seule étape du parcours. Le regroupement
                est fait par CLAIR ; chaque poste garde ses dates dans l&apos;API.
              </li>
              <li>
                <strong>Une page par personne</strong> : un ministre qui a une fiche de député ou de sénateur sur CLAIR y
                retrouve son parcours au Gouvernement. Les autres ont une page de membre du Gouvernement.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Bilan</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Depuis juin 2012</strong> (gouvernement Ayrault II) : tous les projets de loi, d&apos;après les dossiers
                de l&apos;Assemblée nationale et la base DOSLEG du Sénat, avec leurs signataires. Les dossiers de la XIVe
                législature (2012-2017) viennent de son archive, chargée une fois.
              </li>
              <li>
                <strong>D&apos;octobre 1977 à juin 2012</strong> : la base DOSLEG du Sénat seule, chargée une fois. Elle voit les
                projets déposés au Sénat et ceux de l&apos;Assemblée qui lui sont transmis, pas ceux restés à l&apos;Assemblée
                (un projet sur cinq de 2012 à 2017). Les chiffres sont donc marqués « partiels ». Les ministres auteurs du texte
                de dépôt sont rattachés à leur poste par leur nom et la date (99 % des 2 543 auteurs). Avant juin 1997, les
                textes déposés à l&apos;Assemblée ne nomment aucun ministre : ces projets comptent pour le gouvernement, pas
                pour une personne. Les réponses en séance commencent en juin 2017 : avant, « pas de données ».
              </li>
              <li>
                <strong>Projets de loi</strong> : un projet est rattaché au poste de chacun de ses signataires ; son stade
                (déposé, examiné, adopté, promulgué) est celui que le texte a atteint. Les projets que le Premier ministre
                signe au nom du gouvernement sont sur la page de ce gouvernement.
              </li>
              <li>
                <strong>49.3 et motions de censure</strong> : un recours au 49.3 compte pour le Premier ministre du jour, une
                motion de censure pour le gouvernement en fonction le jour du vote. Depuis juin 2017, ils sont lus dans les
                dossiers et les scrutins de l&apos;Assemblée. De janvier 1959 à juin 2017, ils viennent des deux listes que
                l&apos;Assemblée publie (recours au 49.3 et motions de censure depuis 1958), chargées une fois : 88 recours et
                106 motions, dont une seule adoptée, en octobre 1962. Ces listes donnent le texte visé par un 49.3, mais pas
                son dossier : avant 2012, il est cité par son titre, sans lien. Elles ne nomment pas l&apos;auteur d&apos;une
                motion en réponse à un 49.3.
              </li>
              <li>
                <strong>Sources</strong> : les dossiers législatifs, les scrutins et les comptes rendus de l&apos;Assemblée
                nationale, et ceux du Sénat. Pour un projet déposé d&apos;abord au Sénat, l&apos;Assemblée ne nomme que le
                Premier ministre : ses ministres viennent alors de la base DOSLEG du Sénat.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Questions au Gouvernement (G2, #125) : les définitions de l'API (questions-stats.ts). */}
      <div id="questions" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <HelpCircle className="h-6 w-6" />
          Questions au Gouvernement
        </h2>
        <p className="mt-4 text-muted-foreground">
          Les questions écrites, les questions orales sans débat et les questions au Gouvernement posées en séance, publiées au
          Journal officiel : à l&apos;Assemblée nationale depuis la XIVe législature (juin 2012), au Sénat depuis février
          1978. Leur texte et celui de la réponse viennent de l&apos;open data des deux chambres. Avant le 21 juin 2017,
          CLAIR garde le titre, les dates, le sort et le ministère, et le texte se lit sur le site de la chambre.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Sur la fiche d&apos;un parlementaire</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              « Questions posées » compte les questions qu&apos;il a déposées, de toutes natures et quel que soit leur sort, sur
              toute sa carrière. Auparavant, cette carte comptait les prises de parole en séance de questions : des paragraphes
              du compte rendu plutôt que des questions, et aucune question écrite.
            </p>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Pour un ministre ou un gouvernement</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Rattachement</strong> : une question compte pour le poste ministériel qui y a répondu ; en attente, pour
                celui de son dernier attributaire ; close sans réponse, pour celui en fonction à sa clôture.
              </li>
              <li>
                <strong>Délai de réponse</strong> : de la publication de la question au Journal officiel à celle de la réponse, en
                jours. Le règlement des deux chambres donne au ministre un mois, renouvelable une fois : une réponse est « dans le
                délai » si elle paraît au plus tard deux mois après la question.
              </li>
              <li>
                <strong>Taux de réponse</strong> : répondues sur répondues et en attente depuis plus de deux mois. Une question
                en attente depuis moins longtemps ne pèse pas sur le taux. Les questions retirées, transformées, closes par la
                fin du mandat de leur auteur ou dont la séance a été annulée en sont exclues.
              </li>
              <li>
                <strong>Questions caduques</strong> : closes sans réponse par la fin de la législature ou par un changement de
                gouvernement. Elles sont hors du taux de réponse, mais leur nombre est toujours affiché à côté. Pour un poste ou
                un gouvernement terminé, le taux de réponse vaudrait presque toujours 100 % : ce qui n&apos;a pas eu de réponse
                est devenu caduc ou a suivi le ministère au gouvernement suivant. CLAIR y affiche donc le taux caduques
                comprises, qui les compte en non-réponses.
              </li>
              <li>
                <strong>Signalement</strong> (Assemblée) : un président de groupe peut signaler une question restée sans
                réponse ; le ministre doit alors répondre dans les dix jours.
              </li>
              <li>
                <strong>Questions au Gouvernement en séance</strong> : posées et répondues le même jour, elles sont comptées,
                sans taux ni délai. Chacune est reliée à son échange dans le compte rendu de la séance : à
                l&apos;Assemblée par la prise de parole de son auteur, au Sénat par le texte publié, retrouvé dans le
                compte rendu. Quelques-unes n&apos;ont pas d&apos;échange, faute de compte rendu dans l&apos;open data
                (Assemblée, séances du 11 et du 18 mars 2026).
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Avant juin 2017</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Chiffres partiels avant juin 2012</strong> : avant la XIVe législature, seules les questions du Sénat
                sont en base (environ 233 000 de 1978 à 2017). Les chiffres d&apos;un gouvernement ou d&apos;un ministre de cette
                période sont marqués « partiels ».
              </li>
              <li>
                <strong>De juin 2012 à juin 2017</strong>, les deux chambres : les 110 000 questions de la XIVe législature
                de l&apos;Assemblée sont rattachées au poste par le libellé du ministère et la date, comme depuis 2017. Celles
                restées sans réponse à la fin de la législature, le 20 juin 2017, comptent pour le poste en fonction ce
                jour-là, comme à chaque fin de législature.
              </li>
              <li>
                <strong>De 2007 à 2017</strong>, le Sénat nomme le ministre qui a répondu. <strong>De 2002 à 2007</strong>, il
                donne le ministère, sous son nom du moment : CLAIR le rapproche de l&apos;intitulé du poste en fonction à la
                date de la réponse (92 % des réponses). Quand ni le nom ni l&apos;intitulé ne suffisent, jusqu&apos;en 2017, le
                ministre est déduit du thème, comme avant 2002 (environ 7 000 réponses de 2002 à 2017).
              </li>
              <li>
                <strong>Avant le 17 juin 2002</strong>, le Sénat ne donne qu&apos;un thème, le même de 1978 à 2002 («
                Agriculture », « Budget (M.D.) »…). CLAIR en déduit le ministre : les postes en fonction à la date de la
                réponse dont l&apos;intitulé porte ce thème, puis, s&apos;il en reste plusieurs, le plus haut rang, et le
                portefeuille le plus proche du thème. Le jour d&apos;un changement de gouvernement, le sortant l&apos;emporte : la
                réponse publiée ce jour-là a été signée avant. 99,4 % des réponses d&apos;avant 2002 trouvent ainsi un
                ministre.
              </li>
              <li>
                <strong>Ce que vaut la déduction</strong> : appliquée aux réponses de 2007 à 2017, où le Sénat nomme le
                ministre, elle trouve toujours le bon gouvernement, le bon domaine 93 fois sur 100, et le bon ministre 91 fois
                sur 100 seulement (un secrétaire d&apos;État que le thème désigne sans le dire, une réponse publiée juste après
                un remaniement). Ces questions comptent donc pour un gouvernement et un domaine, mais restent à part pour une
                personne : sur la page d&apos;un ministre et dans le comparateur des ministres, elles sont données à côté de ses
                chiffres, jamais dedans. Chacune porte la mention « ministre déduit ».
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Application des lois (G3, #126) : les définitions de l'API (application-lois-stats.ts). */}
      <div id="application-des-lois" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Scale className="h-6 w-6" />
          Application des lois
        </h2>
        <p className="mt-4 text-muted-foreground">
          Une loi promulguée attend souvent des textes réglementaires (décrets, arrêtés) pour s&apos;appliquer. Légifrance
          publie pour chaque loi un échéancier de ces mesures ; le baromètre de l&apos;application des lois de LexImpact
          (Assemblée nationale) les reprend depuis le 19 juillet 2002, avec l&apos;état de chacune, et les publie chaque jour
          sur data.gouv.fr sous Licence Ouverte. CLAIR les relit chaque nuit.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Une loi et ses mesures</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>État d&apos;une mesure</strong> : appliquée, en attente ou sans objet (devenue inutile). Il est
                déduit par LexImpact de l&apos;observation de la DILA dans l&apos;échéancier ; les mesures sans objet sont hors
                des comptes.
              </li>
              <li>
                <strong>Délai</strong> : de la date de la loi à la parution au Journal officiel du texte d&apos;application, en
                jours. Le titre et la date de ce texte viennent de la base LEGI de la DILA.
              </li>
              <li>
                <strong>Six mois</strong> : le délai que le Gouvernement s&apos;est fixé pour prendre les mesures
                d&apos;application d&apos;une loi (circulaire du Premier ministre du 29 février 2008 relative à
                l&apos;application des lois). Une mesure en attente d&apos;une loi de moins de six mois est « dans le délai » ;
                au-delà, elle est « en retard ».
              </li>
              <li>
                <strong>Lois sans taux</strong> : une loi d&apos;application directe n&apos;attend aucune mesure, une loi sans
                échéancier publié n&apos;en dit rien. Ni l&apos;une ni l&apos;autre n&apos;a de pourcentage : ni 100 %, ni 0 %.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Pour un gouvernement ou un ministre</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Rattachement</strong> : une loi compte pour le gouvernement en fonction à sa date, depuis 2002. Pour
                un ministre, depuis juin 2017 : les lois issues des projets dont il a été chef de file, sinon cosignataire. Une
                proposition de loi n&apos;est à aucun ministre.
              </li>
              <li>
                <strong>Appliquées dans les six mois</strong> (chiffre principal) : parmi les mesures des lois promulguées
                depuis plus de six mois, celles dont le texte a paru au plus tard six mois après la loi. Le taux actuel
                (appliquées sur attendues) favorise les gouvernements anciens, dont les textes ont eu des années pour paraître :
                il est affiché à côté, jamais seul.
              </li>
              <li>
                <strong>Appliquées à son départ</strong> : pour un gouvernement terminé, les mesures appliquées au plus tard
                son dernier jour. Une mesure appliquée ensuite reste au gouvernement qui a promulgué la loi.
              </li>
              <li>
                <strong>Seuil</strong> : pas de pourcentage sous cinq mesures attendues, les nombres seuls (« 2 sur 3 »).
              </li>
              <li>
                <strong>Gouvernement en cours</strong> : ses lois les plus récentes sont encore dans le délai ; ses chiffres
                ne se comparent pas à ceux d&apos;un gouvernement terminé.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Comparer les gouvernements (G5, #157) : SPEC-COMPARER-GOUVERNEMENTS, table de couverture de l'API (couverture.ts). */}
      <div id="comparer-les-gouvernements" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Landmark className="h-6 w-6" />
          Comparer les gouvernements
        </h2>
        <p className="mt-4 text-muted-foreground">
          Le comparateur met côte à côte deux à quatre gouvernements, ou deux à quatre membres du Gouvernement, choisis
          dans leur liste comme les députés et les sénateurs. La liste des ministres se filtre par portefeuille : elle
          retrouve tous les titulaires d&apos;un domaine, d&apos;un gouvernement à l&apos;autre. Ses chiffres sont ceux
          des pages d&apos;un gouvernement et d&apos;un membre : mêmes sources, mêmes définitions. Il n&apos;établit
          aucun classement.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Ce que couvre chaque chiffre</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Une couverture par case</strong> : chaque indicateur a ses sources et sa période. Une case sans
                données dit « pas de données », jamais 0. Une case dont les sources ne couvrent qu&apos;une partie de la
                période est marquée « partiel », et sa bulle dit ce qu&apos;elle couvre.
              </li>
              <li>
                <strong>Aujourd&apos;hui</strong> : la composition des gouvernements remonte à Debré (janvier 1959) ; les
                projets de loi, à octobre 1977 (partiels jusqu&apos;en juin 2012) ; les 49.3 et les motions de censure, à Debré
                (janvier 1959) ; les réponses en séance, à Philippe II (20 juin 2017) ;
                les questions, à février 1978 pour le Sénat seul et à juin 2012 pour les deux chambres ; l&apos;application
                des lois, aux lois de juillet 2002. Un ministre en poste avant ces dates a donc des chiffres partiels.
              </li>
              <li>
                <strong>Gouvernement en fonction</strong> : ses chiffres sont provisoires. Ses projets de loi sont encore en
                navette, ses questions encore en attente : le comparateur les montre au lieu de les lisser.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Rendre les chiffres comparables</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Par mois</strong> : les gouvernements durent d&apos;un mois à plus de trois ans. Les nombres sont
                aussi donnés par mois d&apos;exercice, sur les seuls jours que couvrent les données. Pas de rapport au mois
                sous 90 jours ; les taux et les délais ne sont jamais rapportés au mois.
              </li>
              <li>
                <strong>Pourcentages</strong> : aucun pourcentage sur moins de 20 éléments, les nombres restent.
                L&apos;application des lois garde sa règle : pas de taux sous 5 mesures attendues.
              </li>
              <li>
                <strong>Questions héritées</strong> : une question close sans réponse compte pour le gouvernement en
                fonction à sa clôture. Un gouvernement hérite ainsi des questions caduques d&apos;une fin de législature
                (Élisabeth Borne, un mois après sa nomination) ou de la clôture des questions par le Sénat (Michel Barnier,
                deux jours après l&apos;entrée en fonction de ses ministres). Le comparateur garde cette règle, pour donner les mêmes chiffres que la page du
                gouvernement, et dit combien de questions reçues, et de caduques, avaient été déposées avant la nomination.
              </li>
              <li>
                <strong>La case mise en avant</strong> : la plus grande valeur d&apos;une ligne, rien d&apos;autre, et
                sans le vert et l&apos;orange du comparateur des parlementaires. Plus de textes ou plus de 49.3 n&apos;est
                ni mieux ni pire. Un chiffre partiel n&apos;est jamais comparé.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Portefeuilles et ministres</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Domaines</strong> : CLAIR range chaque portefeuille dans un domaine d&apos;après son intitulé, le
                premier thème nommé décidant. Un ministère mixte n&apos;est donc que dans un domaine : sous Gabriel Attal,
                « Travail, santé et solidarités » est en Travail, et le domaine Santé ne compte que le ministre délégué.
                Les intitulés de chaque poste sont affichés pour le dire. Le filtre « Portefeuille » de la liste des
                ministres suit ce classement.
              </li>
              <li>
                <strong>Ministres</strong> : seuls leurs postes au Gouvernement sont comparés ; un ministre qui a été
                parlementaire se compare aussi sur sa fiche. Le temps au Gouvernement ne compte pas deux fois des postes
                tenus en même temps. Une question est héritée quand elle précède le début du poste.
              </li>
              <li>
                <strong>Réponses en séance</strong> : leur total seulement, sans le détail par chambre, que donne la page
                de chaque membre.
              </li>
              <li>
                <strong>Déclarations HATVP</strong> : hors du comparateur. La HATVP retire les déclarations d&apos;un
                ministre à la fin de ses fonctions : seul le gouvernement en fonction en aurait.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Déclarations HATVP (G4, #127) : SPEC-DECLARATIONS-HATVP, définitions de l'API (declarations-hatvp.service.ts). */}
      <div id="declarations-hatvp" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <ShieldCheck className="h-6 w-6" />
          Déclarations HATVP
        </h2>
        <p className="mt-4 text-muted-foreground">
          Les députés, les sénateurs et les membres du Gouvernement déclarent leurs intérêts et leur patrimoine à la Haute
          Autorité pour la transparence de la vie publique (HATVP). La HATVP publie en open data, sous Licence Ouverte, la
          liste des déclarations et le contenu de celles qu&apos;elle rend publiques. CLAIR les relit chaque nuit.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Ce que CLAIR montre, et pourquoi</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Seulement ce que la HATVP publie aujourd&apos;hui</strong> : la HATVP retire les déclarations à la fin
                des fonctions. CLAIR les retire aussi, à la synchronisation suivante, sans en garder de copie.
              </li>
              <li>
                <strong>Déclarations d&apos;intérêts</strong> : rendues publiques et réutilisables par la loi (Code électoral,
                art. LO 135-2 pour les parlementaires ; loi du 11 octobre 2013, art. 5, pour les membres du Gouvernement).
                CLAIR en reprend le contenu section par section, tel que le déclarant l&apos;a saisi, sans le corriger, le
                résumer ni l&apos;interpréter. Chaque déclaration renvoie à son document officiel sur hatvp.fr.
              </li>
              <li>
                <strong>Patrimoine d&apos;un parlementaire</strong> : la loi ne le rend pas public. Il est seulement consultable
                en préfecture par les électeurs (Code électoral, art. LO 135-2), et le publier est puni (loi du 11 octobre
                2013, art. 26). CLAIR n&apos;en montre que la date de dépôt.
              </li>
              <li>
                <strong>Patrimoine d&apos;un membre du Gouvernement</strong> : la HATVP le publie. CLAIR donne le lien vers son
                document officiel, sans en reprendre le contenu, dont la loi ne prévoit la réutilisation que pour les
                déclarations d&apos;intérêts.
              </li>
              <li>
                <strong>Ce que la HATVP ne publie pas</strong> (adresses, noms des proches) apparaît comme « non publié par la
                HATVP ». CLAIR ne reprend jamais le nom du conjoint.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">À qui appartient une déclaration</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Parlementaires</strong> : par l&apos;identifiant de l&apos;Assemblée ou du Sénat que la HATVP publie
                avec la déclaration. À défaut, par le nom exact, s&apos;il est seul parmi les élus de la chambre et du
                département dont le mandat court ou a pris fin depuis moins de deux ans.
              </li>
              <li>
                <strong>Membres du Gouvernement</strong> : par le nom exact, s&apos;il est seul parmi les membres en fonction
                ou partis depuis moins de deux ans.
              </li>
              <li>
                <strong>Jamais par un nom porté par plusieurs personnes</strong> : une déclaration qu&apos;on ne sait pas
                rattacher sûrement n&apos;est pas montrée. La date de naissance publiée n&apos;est pas une clé, car elle est
                parfois mal saisie.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Mandats locaux (#198) : workers/mandats-locaux.ts, sources/repertoire-elus/. */}
      <div id="mandats-locaux" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Landmark className="h-6 w-6" />
          Mandats locaux
        </h2>
        <p className="mt-4 text-muted-foreground">
          Les fiches des députés et des sénateurs, en exercice ou anciens, montrent leurs mandats locaux en cours : maire,
          conseiller municipal, départemental, régional… Ils viennent du Répertoire national des élus, que le ministère de
          l&apos;Intérieur publie chaque trimestre sous Licence Ouverte.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Ce que CLAIR montre, et ce qu&apos;il écarte</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>À qui appartient un mandat</strong> : le nom, le prénom et la date de naissance doivent correspondre.
                Jamais le nom seul. Au moindre doute, le mandat n&apos;est pas montré.
              </li>
              <li>
                <strong>Le répertoire est en retard sur les démissions</strong>, parfois de plusieurs mois. CLAIR écarte donc
                un mandat que le Sénat dit terminé, ou qu&apos;il ne confirme pas, pour un sénateur en exercice, et une
                fonction qu&apos;un député devait quitter en entrant à l&apos;Assemblée. La fiche donne la date du fichier lu.
              </li>
              <li>
                <strong>La date de début est celle du mandat en cours</strong>, pas une ancienneté : un maire réélu en 2026 y
                repart de 2026.
              </li>
              <li>
                <strong>Pas d&apos;historique</strong> : le répertoire ne contient que les mandats en cours. Les
                députés-maires d&apos;avant 2017 n&apos;y sont pas.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Agenda : ce que CLAIR ajoute aux agendas des deux chambres (workers/auditions-gouvernement.ts, actesSurPeriode). */}
      <div id="agenda" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <CalendarDays className="h-6 w-6" />
          Agenda
        </h2>
        <p className="mt-4 text-muted-foreground">
          Les séances publiques et les réunions de commission, de mission et de délégation viennent des agendas publiés par
          l&apos;Assemblée nationale et le Sénat. L&apos;agenda en base commence en mai 2024. CLAIR y ajoute deux choses que les
          chambres ne publient pas sous cette forme.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Les membres du Gouvernement entendus</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Aucune des deux chambres ne dit quel ministre une commission entend : l&apos;information n&apos;est que dans le
              texte de l&apos;ordre du jour. CLAIR l&apos;y cherche, réunion par réunion, à chaque mise à jour.
            </p>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Le prénom et le nom</strong> d&apos;un membre du Gouvernement figurent dans l&apos;ordre du jour, en mots
                entiers, sans tenir compte des accents ni de la ponctuation (« Nuñez » ou « Nunez »).
              </li>
              <li>
                <strong>En fonction ce jour-là</strong> : il occupait un poste le jour de la réunion, à Paris. Un ancien ministre
                entendu sur ses fonctions passées n&apos;est pas compté. Le poste affiché est celui qu&apos;il occupait ce jour-là.
              </li>
              <li>
                <strong>Ce qui ne compte pas</strong> : son cabinet ou ses conseillers entendus à sa place, son remplacement à la
                commission quand il entre au Gouvernement, un texte dont il est l&apos;auteur, un nom cité entre parenthèses
                (rapporteurs) ou suivi d&apos;une autre qualité (« ancien ministre », « député »).
              </li>
              <li>
                <strong>Ce que la règle ne voit pas</strong> : un ministre désigné par son seul titre (« audition du ministre de
                l&apos;Intérieur ») ou par son seul nom. CLAIR préfère manquer une audition qu&apos;en inventer une. Hors séance
                publique seulement : l&apos;ordre du jour d&apos;une séance ne nomme pas les ministres présents.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Les actes du Gouvernement</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              La nomination et la fin d&apos;un gouvernement, le dépôt d&apos;un projet de loi, l&apos;engagement de sa
              responsabilité (article 49, alinéa 3) et le vote d&apos;une motion de censure, lus dans les données du bilan des
              gouvernements. Un projet de loi est daté de son dépôt à l&apos;Assemblée ou au Sénat, pas du Conseil des ministres
              qui l&apos;a délibéré : les deux tombent souvent le même mercredi, mais pas toujours, et l&apos;open data ne donne
              pas la date du Conseil.
            </p>
          </div>
        </div>
      </div>

      {/* Liens vers le droit (T5 #46, #148, #170, #149) : workers/renvois-legi.ts, utils/renvois-legi.ts de l'API. */}
      <div id="liens-vers-le-droit" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <BookOpen className="h-6 w-6" />
          Liens vers le droit
        </h2>
        <p className="mt-4 text-muted-foreground">
          Quand un amendement, le titre d&apos;un vote ou un résumé cite un article ou un texte de loi
          (« l&apos;article L. 121-1 du code de la consommation », « la loi n° 2024-42 du 26 janvier 2024 »), CLAIR le
          relie à Légifrance, dans la version en vigueur à la date du texte qui le cite : le dépôt de l&apos;amendement, le
          jour du vote ou la rédaction du résumé.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Repérer, puis rattacher</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Repérage</strong> : les références sont repérées par{' '}
                <a
                  href="https://git.tricoteuses.fr/logiciels/tricoteuses-juridique/src/branch/main/packages/tisseuse"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Tisseuse
                </a>
                , un logiciel libre (licence AGPL-3.0) de{' '}
                <a
                  href="https://www.tricoteuses.fr/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Tricoteuses
                </a>
                , qui connaît la façon dont le droit français se cite : articles, alinéas, codes, lois et décrets
                numérotés, renvois au « même code ».
              </li>
              <li>
                <strong>Rattachement</strong> : chaque référence est cherchée dans l&apos;index que CLAIR tient de la base
                LEGI de la DILA, mis à jour chaque nuit. Un article n&apos;est lié que si son texte et son numéro y sont
                trouvés : CLAIR ne devine jamais un texte à partir d&apos;un seul numéro.
              </li>
              <li>
                <strong>Où</strong> : le dispositif et l&apos;exposé sommaire des amendements, le titre des votes, et les
                résumés des votes, des dossiers et des sujets. Sous le titre d&apos;un vote, un article de la Constitution
                cité s&apos;ouvre aussi sur une courte explication, celle de la page{' '}
                <a href="/comprendre/scrutin#constitution" className="text-primary hover:underline">
                  Le scrutin public
                </a>
                .
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Ce qui n&apos;est pas lié</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              CLAIR préfère manquer un lien qu&apos;en mettre un faux.
            </p>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Un article sans son texte</strong> : « l&apos;article 3 » du texte en discussion, ou un numéro dont
                le code n&apos;est pas nommé. Quand un amendement de l&apos;Assemblée porte sur un article du texte en
                discussion, le dernier texte que cite cet article donne le contexte de son dispositif (« l&apos;article
                L. 632-1 » d&apos;un article qui modifie le code rural).
              </li>
              <li>
                <strong>Un texte publié après la date qui le cite</strong> : « la loi de finances pour 2026 » d&apos;un
                amendement d&apos;octobre 2025 désigne le projet alors en discussion, pas la loi qui en est sortie.
              </li>
              <li>
                <strong>Les textes européens et les divisions</strong> (titres, chapitres, sections).
              </li>
              <li>
                <strong>Dans un résumé</strong>, une référence que la source du résumé ne cite pas : les amendements, les
                articles et les titres des votes que le modèle a lus, ou la loi issue du dossier. Seuls un code et la
                Constitution nommés en entier échappent à cette règle. Un lien Légifrance donnerait un air officiel à une
                phrase du modèle : une référence qu&apos;il n&apos;a pas lue reste du texte simple. Un résumé réécrit depuis
                la dernière lecture n&apos;a aucun lien jusqu&apos;à la suivante.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* À la une au Parlement : workers/a-la-une/regles.ts (score), juge.ts (rattachement), redaction.ts (contrôles). */}
      <div id="a-la-une" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Newspaper className="h-6 w-6" />
          À la une au Parlement
        </h2>
        <p className="mt-4 text-muted-foreground">
          Plusieurs fois par jour (toutes les deux heures dans la journée, et après la mise à jour de la nuit),
          l&apos;accueil montre 1 à 3 sujets « à chaud » et au plus 1 sujet « de fond », et ce que le Parlement en
          fait.
        </p>

        <div className="mt-8 space-y-6">
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">La sélection : un score, sans IA</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              La sélection repose sur un score de chaleur, sans IA. Il est calculé à partir de signaux datés, chacun pesé
              puis atténué avec le temps (décroissance exponentielle), avec un plafond par famille.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm text-muted-foreground">
                <thead>
                  <tr className="border-b text-foreground">
                    <th scope="col" className="py-2 pr-4 font-medium">Famille de signaux</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Poids</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Temps caractéristique</th>
                    <th scope="col" className="py-2 font-medium">Plafond</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <th scope="row" className="py-2 pr-4 font-medium text-foreground">
                      Presse (Google Actualités)
                    </th>
                    <td className="py-2 pr-4">1 par média distinct</td>
                    <td className="py-2 pr-4 whitespace-nowrap">12 h</td>
                    <td className="py-2 whitespace-nowrap">6</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 pr-4 font-medium text-foreground">
                      Point de l&apos;ordre du jour de la séance publique (d&apos;hier à demain soir)
                    </th>
                    <td className="py-2 pr-4">3</td>
                    <td className="py-2 pr-4 whitespace-nowrap">12 h</td>
                    <td className="py-2 whitespace-nowrap">4</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 pr-4 font-medium text-foreground">
                      Vote (4 derniers jours)
                    </th>
                    <td className="py-2 pr-4">Son importance de 1 à 5, plus 2 s&apos;il est solennel</td>
                    <td className="py-2 pr-4 whitespace-nowrap">24 h</td>
                    <td className="py-2 whitespace-nowrap">6</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 pr-4 font-medium text-foreground">
                      Événement
                    </th>
                    <td className="py-2 pr-4">
                      Engagement de responsabilité (49.3) : 6, motion de censure : 6, promulgation : 4
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">48 h</td>
                    <td className="py-2 whitespace-nowrap">8</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 pr-4 font-medium text-foreground">
                      Question au Gouvernement
                    </th>
                    <td className="py-2 pr-4">1</td>
                    <td className="py-2 pr-4 whitespace-nowrap">24 h</td>
                    <td className="py-2 whitespace-nowrap">3</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 pr-4 font-medium text-foreground">
                      Étape d&apos;une pétition
                    </th>
                    <td className="py-2 pr-4">1</td>
                    <td className="py-2 pr-4 whitespace-nowrap">48 h</td>
                    <td className="py-2 whitespace-nowrap">2</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Entrer, rester, sortir</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Entrée à la une</strong> : une chaleur d&apos;au moins 6 et au moins deux familles de signaux, dont
                une du Parlement (séance, vote, événement, question, pétition). Une rafale de presse seule ne suffit pas. Un
                sujet doit être relié à un texte, un sujet ou un vote de CLAIR.
              </li>
              <li>
                <strong>Sortie et durée minimale</strong> : un sujet sort sous 3 (la moitié du seuil d&apos;entrée, pour ne
                pas clignoter). Sa durée minimale à chaud est de 6 h. Il sort après 7 jours sans nouveau signal du Parlement.
                Un nouveau sujet ne déloge un sujet à la une que s&apos;il est au moins deux fois plus chaud. Il y a 3 places
                à chaud et 1 place de fond.
              </li>
              <li>
                <strong>Ordre</strong> : chaleur décroissante, puis date d&apos;entrée, puis identifiant.
              </li>
              <li>
                <strong>De fond</strong> : activité du Parlement sur au moins 3 jours distincts dans les 14 derniers jours,
                et au moins 3 articles de presse sur 7 jours. Décroissance lente (7 jours), une place et durée minimale de
                24 h.
              </li>
              <li>
                <strong>À la main</strong> : CLAIR peut mettre un sujet à la une ou en retirer un (rattachement faux, sujet
                sensible). Un sujet mis à la une à la main est signalé comme tel.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">La presse</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Requêtes fixes</strong> : Google Actualités est interrogé avec des requêtes fixes (« Assemblée
                nationale », « au Sénat », « projet de loi », « proposition de loi », « député », « 49.3 », « motion de
                censure », « commission mixte paritaire »…).
              </li>
              <li>
                <strong>Affichage</strong> : la sélection de Google est affichée comme telle, en liens seuls (titre, média,
                date).
              </li>
              <li>
                <strong>Sont écartés</strong> : sites de partis, syndicats, institutions, réseaux sociaux et titres non
                latins.
              </li>
              <li>
                <strong>Indisponibilité</strong> : si Google Actualités ne répond pas, l&apos;encart le dit.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Le rattachement</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Un article ou un point de l&apos;ordre du jour est rattaché à un texte selon deux règles.
            </p>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Par identifiant</strong> : quand il y en a un.
              </li>
              <li>
                <strong>Par choix dans une liste fermée</strong> : sinon, un modèle de langage choisit parmi une liste fermée
                de textes candidats (proposés par similarité), ou répond « aucun ».
              </li>
              <li>
                <strong>Dans le doute, « aucun »</strong> : un parlement étranger, un titre qui ne fait que partager le thème
                d&apos;un texte, ou un titre qui ne nomme ni le Parlement, ni le Gouvernement, ni une loi.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Le titre et le chapô rédigés par IA, et leurs contrôles</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Ils sont rédigés par IA (Mistral) à partir des seuls faits de la base (navette, votes avec la position des
              groupes au jour du vote, agenda, événements). La presse sert seulement à savoir de quoi on parle.
            </p>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <strong>Contrôles avant publication</strong> : chaque nombre du texte doit figurer dans les faits ; pas de
                vocabulaire évaluatif ; pas de « la gauche », « la droite » ni « l&apos;opposition » ; un groupe n&apos;est
                nommé que s&apos;il figure dans les faits ; pas de date relative (« hier », « demain ») ; longueur bornée.
              </li>
              <li>
                <strong>Texte refusé</strong> : un texte refusé deux fois n&apos;est pas publié. Le sujet s&apos;affiche avec
                son intitulé et ses chiffres.
              </li>
              <li>
                <strong>Réécriture</strong> : le texte est réécrit seulement quand les faits changent.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-6">
            <h3 className="font-semibold">Les chiffres</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Les chiffres affichés (dernier vote, séance à venir, nombre de médias) sont toujours lus dans la base, jamais
              écrits par l&apos;IA. Le dernier vote affiché est, dans les 30 derniers jours, un vote sur l&apos;ensemble du texte (ou d&apos;une de ses parties) ou
              une motion de censure : un vote d&apos;article, d&apos;amendement ou de procédure ne dit pas où en est le texte. Une motion de censure se compte en voix pour.
            </p>
          </div>
        </div>
      </div>

      {/* Limitations */}
      <div className="mx-auto mt-16 max-w-4xl rounded-xl bg-muted/50 p-8">
        <h2 className="text-2xl font-bold">Limitations et transparence</h2>
        <ul className="mt-6 space-y-4 text-muted-foreground">
          <li>
            <strong>Délai de publication</strong> : Les données ne sont disponibles sur CLAIR
            qu&apos;après leur publication par les sources officielles, généralement sous 24 à 48h.
          </li>
          <li>
            <strong>Scrutins non publics</strong> : Seuls les scrutins publics sont disponibles.
            Les votes en commission ou à main levée ne sont pas enregistrés nominativement.
          </li>
          <li>
            <strong>Données HATVP</strong> : Les informations de lobbying sont déclaratives.
            Leur exactitude dépend des déclarations des représentants d&apos;intérêts.
          </li>
          <li>
            <strong>Statistiques calculées</strong> : Les taux de présence et de loyauté sont
            calculés par nos soins à partir des données brutes. La méthodologie de calcul
            est documentée dans notre code source. Au Sénat, les scrutins ordinaires sont
            votés par groupe : la présence n&apos;y est mesurée qu&apos;aux scrutins
            solennels, où chaque sénateur vote en personne ou délègue son vote.
          </li>
        </ul>
      </div>
    </div>
  );
}
