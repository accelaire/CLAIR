-- Lobbying : tranche et exercice du dernier montant déclaré, catégorie
-- officielle, désinscription, sortie du registre, exercice de chaque activité.
-- Colonnes nullables ou à défaut constant : aucune réécriture de table.
ALTER TABLE "lobbyistes"
  ADD COLUMN "categorie_libelle" TEXT,
  ADD COLUMN "budget_libelle" TEXT,
  ADD COLUMN "exercice_debut" DATE,
  ADD COLUMN "exercice_fin" DATE,
  ADD COLUMN "effectif_declare" DOUBLE PRECISION,
  ADD COLUMN "defaut_declaration" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "date_cessation" DATE,
  ADD COLUMN "sorti_du_registre_le" DATE;

ALTER TABLE "actions_lobby"
  ADD COLUMN "exercice_debut" DATE,
  ADD COLUMN "exercice_fin" DATE;
