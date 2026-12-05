-- Application des lois (G3, #126) : les lois promulguées depuis le 19/07/2002
-- suivies par le baromètre de LexImpact (data.gouv.fr), et les mesures
-- réglementaires que chacune attend, avec leur état et leur texte d'application.
--
-- Deux créations de table : le code déployé les ignore, la migration peut
-- passer en production avant la fusion. Les tables restent vides jusqu'à la
-- première nuit (ou la commande `sync-application-lois`).
--
-- Les triggers d'horodatage sont la copie de `prisma/triggers.sql` à la date
-- de la migration.

SET lock_timeout = '5s';

-- CreateTable
CREATE TABLE "lois_application" (
    "id" TEXT NOT NULL,
    "jorftext" TEXT NOT NULL,
    "numero" TEXT,
    "titre" TEXT NOT NULL,
    "date_loi" DATE NOT NULL,
    "legislature" INTEGER NOT NULL,
    "dossier_legifrance" TEXT,
    "an_dossier_uid" TEXT,
    "senat_signet" TEXT,
    "dossier_an_id" TEXT,
    "dossier_senat_id" TEXT,
    "gouvernement_id" TEXT,
    "gouvernement_source" TEXT,
    "commission_organe_uid" TEXT,
    "commission_libelle" TEXT,
    "application_directe" BOOLEAN NOT NULL,
    "sans_echeancier" BOOLEAN NOT NULL,
    "ratification_accord" BOOLEAN NOT NULL,
    "habilitation" BOOLEAN NOT NULL,
    "ratification_ordonnances" BOOLEAN NOT NULL,
    "mesures_attendues" INTEGER NOT NULL,
    "mesures_appliquees" INTEGER NOT NULL,
    "mots_cles" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lois_application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mesures_application" (
    "id" TEXT NOT NULL,
    "loi_id" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "articles" TEXT,
    "base_legale" TEXT,
    "objet" TEXT,
    "observation" TEXT,
    "texte_cid" TEXT,
    "date_prevue" DATE,
    "date_prevue_source" TEXT,
    "etat" TEXT NOT NULL,
    "delai_jours" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mesures_application_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lois_application_jorftext_key" ON "lois_application"("jorftext");

-- CreateIndex
CREATE INDEX "lois_application_dossier_an_id_idx" ON "lois_application"("dossier_an_id");

-- CreateIndex
CREATE INDEX "lois_application_dossier_senat_id_idx" ON "lois_application"("dossier_senat_id");

-- CreateIndex
CREATE INDEX "lois_application_gouvernement_id_idx" ON "lois_application"("gouvernement_id");

-- CreateIndex
CREATE INDEX "lois_application_date_loi_idx" ON "lois_application"("date_loi");

-- CreateIndex
CREATE INDEX "lois_application_numero_idx" ON "lois_application"("numero");

-- CreateIndex
CREATE INDEX "mesures_application_texte_cid_idx" ON "mesures_application"("texte_cid");

-- CreateIndex
CREATE INDEX "mesures_application_etat_idx" ON "mesures_application"("etat");

-- CreateIndex
CREATE UNIQUE INDEX "mesures_application_loi_id_ordre_key" ON "mesures_application"("loi_id", "ordre");

-- AddForeignKey
ALTER TABLE "lois_application" ADD CONSTRAINT "lois_application_dossier_an_id_fkey" FOREIGN KEY ("dossier_an_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lois_application" ADD CONSTRAINT "lois_application_dossier_senat_id_fkey" FOREIGN KEY ("dossier_senat_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lois_application" ADD CONSTRAINT "lois_application_gouvernement_id_fkey" FOREIGN KEY ("gouvernement_id") REFERENCES "gouvernements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mesures_application" ADD CONSTRAINT "mesures_application_loi_id_fkey" FOREIGN KEY ("loi_id") REFERENCES "lois_application"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Horodatage.
CREATE OR REPLACE TRIGGER lois_application_updated_at BEFORE INSERT OR UPDATE ON lois_application
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER mesures_application_updated_at BEFORE INSERT OR UPDATE ON mesures_application
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
