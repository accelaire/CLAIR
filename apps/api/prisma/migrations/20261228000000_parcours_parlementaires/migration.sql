-- Fiches des parlementaires sans texte rédigé par l'IA : l'auteur de chaque
-- proposition déposée, et le parcours relevé dans Wikipédia avec ses preuves.

-- CreateTable
CREATE TABLE "dossiers_auteurs" (
    "id" TEXT NOT NULL,
    "dossier_id" TEXT NOT NULL,
    "parlementaire_id" TEXT NOT NULL,
    "nature" TEXT NOT NULL,
    "date_depot" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dossiers_auteurs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcours_parlementaires" (
    "parlementaire_id" TEXT NOT NULL,
    "faits" JSONB NOT NULL,
    "article_url" TEXT NOT NULL,
    "article_hash" TEXT NOT NULL,
    "modele" TEXT NOT NULL,
    "genere_le" TIMESTAMP(3) NOT NULL,
    "verifie_le" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parcours_parlementaires_pkey" PRIMARY KEY ("parlementaire_id")
);

-- CreateIndex
CREATE INDEX "dossiers_auteurs_parlementaire_id_date_depot_idx" ON "dossiers_auteurs"("parlementaire_id", "date_depot");

-- CreateIndex
CREATE UNIQUE INDEX "dossiers_auteurs_dossier_id_parlementaire_id_key" ON "dossiers_auteurs"("dossier_id", "parlementaire_id");

-- CreateIndex
CREATE INDEX "parcours_parlementaires_verifie_le_idx" ON "parcours_parlementaires"("verifie_le");

-- AddForeignKey
ALTER TABLE "dossiers_auteurs" ADD CONSTRAINT "dossiers_auteurs_dossier_id_fkey" FOREIGN KEY ("dossier_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dossiers_auteurs" ADD CONSTRAINT "dossiers_auteurs_parlementaire_id_fkey" FOREIGN KEY ("parlementaire_id") REFERENCES "parlementaires"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcours_parlementaires" ADD CONSTRAINT "parcours_parlementaires_parlementaire_id_fkey" FOREIGN KEY ("parlementaire_id") REFERENCES "parlementaires"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Horodatage.
CREATE OR REPLACE TRIGGER dossiers_auteurs_updated_at BEFORE INSERT OR UPDATE ON dossiers_auteurs
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
-- Relire un article inchangé n'est pas une modification du parcours.
CREATE OR REPLACE TRIGGER parcours_parlementaires_updated_at BEFORE INSERT OR UPDATE ON parcours_parlementaires
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('verifie_le');
