-- Lobbying : noms cités comme source dans un exposé et absents du dictionnaire relu.
-- Vide à la création : `clair:citations` la remplit chaque nuit. Jamais servie par l'API.
-- CreateTable
CREATE TABLE "ecritures_en_attente" (
    "cle" TEXT NOT NULL,
    "mention" TEXT NOT NULL,
    "occurrences" INTEGER NOT NULL,
    "exemple" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'a_relire',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ecritures_en_attente_pkey" PRIMARY KEY ("cle")
);

-- CreateIndex
CREATE INDEX "ecritures_en_attente_statut_occurrences_idx" ON "ecritures_en_attente"("statut", "occurrences");

-- Horodatage.
CREATE OR REPLACE TRIGGER ecritures_en_attente_updated_at BEFORE INSERT OR UPDATE ON ecritures_en_attente
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
