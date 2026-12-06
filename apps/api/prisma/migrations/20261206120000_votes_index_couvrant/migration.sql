-- Index couvrant pour les votes d'un parlementaire.
--
-- Les votes sont écrits scrutin par scrutin : ceux d'un même parlementaire sont
-- éparpillés dans la table, à raison d'une page par vote. Sa fiche lit tous ses
-- votes (comptage, regroupement par dossier) : des milliers d'accès aléatoires
-- dès que ces pages ne sont plus en mémoire, soit 15 à 37 s en prod.
--
-- L'index unique (parlementaire_id, scrutin_id) les range déjà côte à côte. En
-- y ajoutant `position` et `statut_votant`, seules colonnes lues en plus, ces
-- requêtes ne lisent plus que l'index (`Index Only Scan`, `Heap Fetches: 0`).
-- Remplacer l'index existant plutôt qu'en créer un second : en local il passe de
-- 362 à 317 Mo (l'ancien était gonflé), pas un octet de plus à garder en cache.
--
-- Prisma ne sait pas déclarer `INCLUDE` : voir le commentaire du modèle Vote.
--
-- En prod, jouer les trois instructions UNE PAR UNE (psql -c), hors transaction,
-- car CONCURRENTLY l'interdit ; l'unicité reste garantie à chaque instant, par
-- l'un ou l'autre index. Puis `prisma migrate resolve --applied`.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "votes_parlementaire_id_scrutin_id_couvrant"
  ON "votes" ("parlementaire_id", "scrutin_id")
  INCLUDE ("position", "statut_votant");

DROP INDEX CONCURRENTLY IF EXISTS "votes_parlementaire_id_scrutin_id_key";

ALTER INDEX "votes_parlementaire_id_scrutin_id_couvrant"
  RENAME TO "votes_parlementaire_id_scrutin_id_key";
