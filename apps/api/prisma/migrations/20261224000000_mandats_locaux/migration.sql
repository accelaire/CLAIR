-- Mandats locaux des parlementaires (#198) : maires, adjoints, conseillers
-- municipaux, départementaux, régionaux… lus dans le Répertoire national des
-- élus et, pour les sénateurs en exercice, confrontés au fichier du Sénat.

-- CreateTable
CREATE TABLE "mandats_locaux" (
    "id" TEXT NOT NULL,
    "parlementaire_id" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "famille" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "lieu" TEXT,
    "code_collectivite" TEXT,
    "date_debut" DATE,
    "source_date" DATE NOT NULL,
    "confiance" TEXT NOT NULL,
    "disparu_le" DATE,
    "reserve" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mandats_locaux_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mandats_locaux_famille_role_idx" ON "mandats_locaux"("famille", "role");

-- CreateIndex
CREATE UNIQUE INDEX "mandats_locaux_parlementaire_id_cle_key" ON "mandats_locaux"("parlementaire_id", "cle");

-- AddForeignKey
ALTER TABLE "mandats_locaux" ADD CONSTRAINT "mandats_locaux_parlementaire_id_fkey" FOREIGN KEY ("parlementaire_id") REFERENCES "parlementaires"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Horodatage.
CREATE OR REPLACE TRIGGER mandats_locaux_updated_at BEFORE INSERT OR UPDATE ON mandats_locaux
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
