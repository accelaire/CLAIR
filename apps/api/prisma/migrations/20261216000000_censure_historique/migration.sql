-- Historique des gouvernements (G6, #171), étape 5 (D19) : recours au 49.3 et
-- motions de censure depuis 1959, lus dans les listes de l'Assemblée nationale.
-- Un recours historique n'a pas de dossier AN, une motion historique pas de
-- scrutin : les deux colonnes deviennent facultatives, et une `cle` identifie
-- les lignes historiques. La nuit n'écrit que les lignes qui ont un dossier ou
-- un scrutin ; la commande `sync-censure-historique` que celles qui ont une clé.
--
-- Une motion porte désormais sa date, ses voix, la majorité requise et son
-- sort ; celles de la nuit sont recopiées de leur scrutin ci-dessous (environ
-- 70 lignes), puis par la nuit. Colonnes nullables et sans défaut : aucune
-- réécriture de table, verrous brefs, et l'ancien code reste valide entre la
-- migration et le déploiement.

-- AlterTable
ALTER TABLE "engagements_responsabilite" ALTER COLUMN "dossier_id" DROP NOT NULL,
ADD COLUMN "cle" TEXT,
ADD COLUMN "texte_titre" TEXT;

-- AlterTable
ALTER TABLE "motions_censure" ALTER COLUMN "scrutin_id" DROP NOT NULL,
ADD COLUMN "adoptee" BOOLEAN,
ADD COLUMN "cle" TEXT,
ADD COLUMN "date" DATE,
ADD COLUMN "date_depot" DATE,
ADD COLUMN "majorite_requise" INTEGER,
ADD COLUMN "nombre_signataires" INTEGER,
ADD COLUMN "objet" TEXT,
ADD COLUMN "pour" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "engagements_responsabilite_cle_key" ON "engagements_responsabilite"("cle");

-- CreateIndex
CREATE UNIQUE INDEX "motions_censure_cle_key" ON "motions_censure"("cle");

-- Motions de la nuit : recopiées de leur scrutin (même lecture que l'API).
UPDATE "motions_censure" m
SET "date" = s."date"::date,
    "pour" = s."nombre_pour",
    "majorite_requise" = NULLIF(s."source_data"->'syntheseVote'->>'nbrSuffragesRequis', '')::int,
    "adoptee" = (s."sort" = 'adopte')
FROM "scrutins" s
WHERE s."id" = m."scrutin_id";
