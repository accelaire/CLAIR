-- Déclarations HATVP (G4, #127) : les personnes dont la HATVP liste des
-- déclarations (parlementaires, membres du Gouvernement), et ces déclarations,
-- avec le contenu des déclarations d'intérêts publiées.
--
-- Deux créations de table : le code déployé les ignore, la migration peut
-- passer en production avant la fusion. Les tables restent vides jusqu'à la
-- première nuit (ou la commande `sync-declarations-hatvp`). L'ancienne table
-- `declarations_hatvp` est supprimée par la migration suivante, après la fusion.
--
-- Les triggers d'horodatage sont la copie de `prisma/triggers.sql` à la date
-- de la migration.

SET lock_timeout = '5s';

-- CreateTable
CREATE TABLE "hatvp_declarants" (
    "id" TEXT NOT NULL,
    "url_dossier" TEXT NOT NULL,
    "civilite" TEXT,
    "prenom" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "parlementaire_id" TEXT,
    "membre_gouvernement_id" TEXT,
    "liaison" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hatvp_declarants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hatvp_declarations" (
    "id" TEXT NOT NULL,
    "declarant_id" TEXT NOT NULL,
    "cle_source" TEXT NOT NULL,
    "type_mandat" TEXT NOT NULL,
    "type_document" TEXT NOT NULL,
    "qualite" TEXT,
    "departement" TEXT,
    "date_depot" DATE,
    "date_publication" DATE,
    "statut" TEXT NOT NULL,
    "document" TEXT,
    "contenu" JSONB,
    "uuid_xml" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hatvp_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hatvp_declarants_url_dossier_key" ON "hatvp_declarants"("url_dossier");

-- CreateIndex
CREATE INDEX "hatvp_declarants_parlementaire_id_idx" ON "hatvp_declarants"("parlementaire_id");

-- CreateIndex
CREATE INDEX "hatvp_declarants_membre_gouvernement_id_idx" ON "hatvp_declarants"("membre_gouvernement_id");

-- CreateIndex
CREATE INDEX "hatvp_declarations_type_document_idx" ON "hatvp_declarations"("type_document");

-- CreateIndex
CREATE UNIQUE INDEX "hatvp_declarations_declarant_id_cle_source_key" ON "hatvp_declarations"("declarant_id", "cle_source");

-- AddForeignKey
ALTER TABLE "hatvp_declarants" ADD CONSTRAINT "hatvp_declarants_parlementaire_id_fkey" FOREIGN KEY ("parlementaire_id") REFERENCES "parlementaires"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hatvp_declarants" ADD CONSTRAINT "hatvp_declarants_membre_gouvernement_id_fkey" FOREIGN KEY ("membre_gouvernement_id") REFERENCES "membres_gouvernement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hatvp_declarations" ADD CONSTRAINT "hatvp_declarations_declarant_id_fkey" FOREIGN KEY ("declarant_id") REFERENCES "hatvp_declarants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Triggers d'horodatage (prisma/triggers.sql)
CREATE OR REPLACE TRIGGER hatvp_declarants_updated_at BEFORE INSERT OR UPDATE ON hatvp_declarants
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER hatvp_declarations_updated_at BEFORE INSERT OR UPDATE ON hatvp_declarations
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
