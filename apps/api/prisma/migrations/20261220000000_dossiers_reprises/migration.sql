-- Textes repris (#165) : un texte déposé à l'Assemblée qui reprend, en tout ou
-- en partie, un texte déposé avant lui. Rapprochement automatique par
-- comparaison des dispositifs, recalculé chaque nuit (`clair:textes_repris`).

-- CreateTable
CREATE TABLE "dossiers_reprises" (
    "id" TEXT NOT NULL,
    "dossier_id" TEXT NOT NULL,
    "dossier_repris_id" TEXT NOT NULL,
    "texte_ref" TEXT NOT NULL,
    "texte_repris_ref" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "part_retrouvee" DOUBLE PRECISION NOT NULL,
    "part_reprise" DOUBLE PRECISION NOT NULL,
    "mots_communs" INTEGER NOT NULL,
    "methode" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dossiers_reprises_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "dossiers_reprises_texte_ref_texte_repris_ref_key" ON "dossiers_reprises"("texte_ref", "texte_repris_ref");

-- CreateIndex
CREATE INDEX "dossiers_reprises_dossier_id_idx" ON "dossiers_reprises"("dossier_id");

-- CreateIndex
CREATE INDEX "dossiers_reprises_dossier_repris_id_idx" ON "dossiers_reprises"("dossier_repris_id");

-- AddForeignKey
ALTER TABLE "dossiers_reprises" ADD CONSTRAINT "dossiers_reprises_dossier_id_fkey" FOREIGN KEY ("dossier_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dossiers_reprises" ADD CONSTRAINT "dossiers_reprises_dossier_repris_id_fkey" FOREIGN KEY ("dossier_repris_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Horodatage.
CREATE OR REPLACE TRIGGER dossiers_reprises_updated_at BEFORE INSERT OR UPDATE ON dossiers_reprises
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
