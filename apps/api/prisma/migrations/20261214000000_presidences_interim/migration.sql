-- Historique des gouvernements (G6, #171), D6 : les deux intérims d'Alain Poher,
-- président du Sénat (1969, 1974), sont des présidences à part, marquées.
-- Colonne non nulle avec défaut constant : pas de réécriture de la table
-- (PostgreSQL 11+), verrou bref ; les présidences existantes valent false.

-- AlterTable
ALTER TABLE "presidences" ADD COLUMN "interim" BOOLEAN NOT NULL DEFAULT false;
