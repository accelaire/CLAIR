-- Index couvrants pour les fiches de parlementaires et de ministres.
--
-- Une fiche lit toutes les lignes d'une personne dans plusieurs tables : ses
-- votes, ses interventions, ses amendements déposés, ses questions, et pour un
-- ministre les questions reçues par ses postes. Ces lignes sont éparpillées
-- (une page de table par vote, par intervention, par question) : des milliers
-- d'accès aléatoires dès que ces pages ne sont plus en mémoire, soit 15 à 37 s
-- en prod pour une fiche froide.
--
-- Chaque index ci-dessous garde sa clé et son nom ; il gagne en `INCLUDE` les
-- seules colonnes que ces requêtes lisent en plus. Elles ne lisent alors que
-- l'index (`Index Only Scan`, `Heap Fetches: 0`). Remplacer chaque index plutôt
-- qu'en créer un second : rien de plus à écrire ni à garder en cache.
--
-- Mesuré en local (blocs lus) : votes par dossier de Catherine Di Folco
-- 35 634 → 7 161 (avec la requête bornée à la page) ; questions reçues par
-- Bruno Le Maire 10 989 → 748 ; interventions de Clémence Guette 4 459 → 369 ;
-- amendements déposés de Bastien Lachaud 1 846 pages de table → 38 d'index ;
-- questions de Jean-Louis Masson 3 363 → 526.
-- Tailles locales : votes 362 → 317 Mo (l'ancien était gonflé), questions
-- (poste) 6 → 16 Mo, questions (auteur) 14 → 17 Mo, interventions 6 → 49 Mo
-- (la clé seule était dédupliquée), amendements 4 → 21 Mo.
--
-- Prisma ne sait pas déclarer `INCLUDE` : voir les commentaires des modèles
-- Vote, Question, Intervention et Amendement, et la page « Modèle Prisma ».
--
-- En prod, jouer les instructions UNE PAR UNE (psql -c), hors transaction, car
-- CONCURRENTLY l'interdit ; chaque table garde à tout instant l'un ou l'autre
-- index (et l'unicité des votes). Puis `prisma migrate resolve --applied`.

-- votes : position et statut, pour la fiche et les votes par dossier
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "votes_parlementaire_id_scrutin_id_couvrant"
  ON "votes" ("parlementaire_id", "scrutin_id")
  INCLUDE ("position", "statut_votant");
DROP INDEX CONCURRENTLY IF EXISTS "votes_parlementaire_id_scrutin_id_key";
ALTER INDEX "votes_parlementaire_id_scrutin_id_couvrant"
  RENAME TO "votes_parlementaire_id_scrutin_id_key";

-- interventions : les deux comptages de la fiche (onglet, prises de parole au
-- Gouvernement) ; `id` parce que le count de Prisma le sélectionne
CREATE INDEX CONCURRENTLY IF NOT EXISTS "interventions_parlementaire_id_couvrant"
  ON "interventions" ("parlementaire_id")
  INCLUDE ("id", "est_presidence", "type", "reunion_id", "seance_id", "date");
DROP INDEX CONCURRENTLY IF EXISTS "interventions_parlementaire_id_idx";
ALTER INDEX "interventions_parlementaire_id_couvrant"
  RENAME TO "interventions_parlementaire_id_idx";

-- amendements : les déposés d'une fiche (UNION avec les cosignés)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "amendements_parlementaire_id_couvrant"
  ON "amendements" ("parlementaire_id")
  INCLUDE ("id");
DROP INDEX CONCURRENTLY IF EXISTS "amendements_parlementaire_id_idx";
ALTER INDEX "amendements_parlementaire_id_couvrant"
  RENAME TO "amendements_parlementaire_id_idx";

-- questions d'une fiche : nombre total et par nature
CREATE INDEX CONCURRENTLY IF NOT EXISTS "questions_parlementaire_id_date_depot_couvrant"
  ON "questions" ("parlementaire_id", "date_depot")
  INCLUDE ("nature", "id");
DROP INDEX CONCURRENTLY IF EXISTS "questions_parlementaire_id_date_depot_idx";
ALTER INDEX "questions_parlementaire_id_date_depot_couvrant"
  RENAME TO "questions_parlementaire_id_date_depot_idx";

-- questions reçues par les postes d'un ministre (QuestionsStats.desGroupes)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "questions_poste_id_statut_couvrant"
  ON "questions" ("poste_id", "statut")
  INCLUDE ("nature", "chambre", "date_depot", "date_reponse", "date_signalement");
DROP INDEX CONCURRENTLY IF EXISTS "questions_poste_id_statut_idx";
ALTER INDEX "questions_poste_id_statut_couvrant"
  RENAME TO "questions_poste_id_statut_idx";
