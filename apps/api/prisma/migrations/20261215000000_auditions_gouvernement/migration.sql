-- Auditions de membres du Gouvernement par les organes parlementaires
-- (agenda : filtres et Gouvernement). Une table vide, remplie par l'étape
-- `clair:auditions_gouvernement` de l'ingestion. Les clés étrangères vers
-- `reunions`, `membres_gouvernement` et `postes_ministeriels` ne posent qu'un
-- verrou bref : la table qui les porte est vide, rien à valider.
--
-- Le trigger d'horodatage est celui de `prisma/triggers.sql`, copié ici (une
-- migration ne doit pas dépendre d'un fichier qui évolue). Pas de trigger de
-- liaison vers `reunions` : le rapprochement est un calcul de CLAIR, pas un
-- contenu publié par l'assemblée (comme `petitions_textes`).

-- CreateTable
CREATE TABLE "auditions_gouvernement" (
    "id" TEXT NOT NULL,
    "reunion_id" TEXT NOT NULL,
    "membre_id" TEXT NOT NULL,
    "poste_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditions_gouvernement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auditions_gouvernement_membre_id_idx" ON "auditions_gouvernement"("membre_id");

-- CreateIndex
CREATE INDEX "auditions_gouvernement_poste_id_idx" ON "auditions_gouvernement"("poste_id");

-- CreateIndex
CREATE UNIQUE INDEX "auditions_gouvernement_reunion_id_membre_id_key" ON "auditions_gouvernement"("reunion_id", "membre_id");

-- AddForeignKey
ALTER TABLE "auditions_gouvernement" ADD CONSTRAINT "auditions_gouvernement_reunion_id_fkey" FOREIGN KEY ("reunion_id") REFERENCES "reunions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditions_gouvernement" ADD CONSTRAINT "auditions_gouvernement_membre_id_fkey" FOREIGN KEY ("membre_id") REFERENCES "membres_gouvernement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditions_gouvernement" ADD CONSTRAINT "auditions_gouvernement_poste_id_fkey" FOREIGN KEY ("poste_id") REFERENCES "postes_ministeriels"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Horodatage
CREATE OR REPLACE TRIGGER auditions_gouvernement_updated_at BEFORE INSERT OR UPDATE ON auditions_gouvernement
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
