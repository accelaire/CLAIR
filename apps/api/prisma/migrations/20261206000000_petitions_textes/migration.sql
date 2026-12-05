-- Textes parlementaires cités ou désignés par les pétitions suivies (#84, lot D).

-- AlterTable
ALTER TABLE "petitions" ADD COLUMN "textes_empreinte" TEXT;

-- CreateTable
CREATE TABLE "petitions_textes" (
    "id" TEXT NOT NULL,
    "petition_id" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "dossier_id" TEXT NOT NULL,
    "provenance" TEXT,
    "extrait" TEXT NOT NULL,
    "raison" TEXT,
    "modele" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "petitions_textes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "petitions_textes_dossier_id_idx" ON "petitions_textes"("dossier_id");

-- CreateIndex
CREATE UNIQUE INDEX "petitions_textes_petition_id_relation_dossier_id_key" ON "petitions_textes"("petition_id", "relation", "dossier_id");

-- AddForeignKey
ALTER TABLE "petitions_textes" ADD CONSTRAINT "petitions_textes_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "petitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "petitions_textes" ADD CONSTRAINT "petitions_textes_dossier_id_fkey" FOREIGN KEY ("dossier_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Horodatage. L'empreinte du rapprochement décrit notre traitement, pas la
-- pétition : elle rejoint les colonnes ignorées.
CREATE OR REPLACE TRIGGER petitions_updated_at BEFORE INSERT OR UPDATE ON petitions
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('page_lue_le', 'empreinte_source', 'textes_empreinte');
CREATE OR REPLACE TRIGGER petitions_textes_updated_at BEFORE INSERT OR UPDATE ON petitions_textes
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
