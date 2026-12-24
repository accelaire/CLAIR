-- Lobbying : d'où vient le texte d'un amendement. Acteurs cités dans l'exposé,
-- amendements de même texte qui en citent, passages communs avec une déclaration HATVP.
-- Tables vides à la création : `importer-preuves-lobbying` les remplit.
-- CreateTable
CREATE TABLE "acteurs_cites" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "identifiant_national" TEXT,
    "lobbyiste_id" TEXT,
    "retire_le" DATE,
    "motif_retrait" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acteurs_cites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ecritures_acteurs" (
    "texte" TEXT NOT NULL,
    "acteur_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ecritures_acteurs_pkey" PRIMARY KEY ("texte")
);

-- CreateTable
CREATE TABLE "amendements_sources" (
    "id" TEXT NOT NULL,
    "amendement_id" TEXT NOT NULL,
    "acteur_id" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "phrase" TEXT NOT NULL,
    "nom_tel_quel" TEXT,
    "methode" TEXT NOT NULL,
    "retire_le" DATE,
    "motif_retrait" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "amendements_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "amendements_jumeaux" (
    "id" TEXT NOT NULL,
    "amendement_id" TEXT NOT NULL,
    "citant_id" TEXT NOT NULL,
    "niveau" TEXT NOT NULL,
    "recouvrement" DOUBLE PRECISION NOT NULL,
    "methode" TEXT NOT NULL,
    "retire_le" DATE,
    "motif_retrait" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "amendements_jumeaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concordances" (
    "id" TEXT NOT NULL,
    "activite_id" TEXT NOT NULL,
    "amendement_id" TEXT NOT NULL,
    "champ_hatvp" TEXT NOT NULL,
    "passage_hatvp" TEXT NOT NULL,
    "champ_amendement" TEXT NOT NULL,
    "passage_amendement" TEXT NOT NULL,
    "mots_propres" INTEGER NOT NULL,
    "nb_organisations" INTEGER NOT NULL,
    "sens" TEXT,
    "relecture" TEXT,
    "methode" TEXT NOT NULL,
    "retire_le" DATE,
    "motif_retrait" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "concordances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "acteurs_cites_identifiant_national_key" ON "acteurs_cites"("identifiant_national");

-- CreateIndex
CREATE UNIQUE INDEX "acteurs_cites_lobbyiste_id_key" ON "acteurs_cites"("lobbyiste_id");

-- CreateIndex
CREATE INDEX "ecritures_acteurs_acteur_id_idx" ON "ecritures_acteurs"("acteur_id");

-- CreateIndex
CREATE INDEX "amendements_sources_acteur_id_idx" ON "amendements_sources"("acteur_id");

-- CreateIndex
CREATE UNIQUE INDEX "amendements_sources_amendement_id_acteur_id_key" ON "amendements_sources"("amendement_id", "acteur_id");

-- CreateIndex
CREATE INDEX "amendements_jumeaux_citant_id_idx" ON "amendements_jumeaux"("citant_id");

-- CreateIndex
CREATE UNIQUE INDEX "amendements_jumeaux_amendement_id_citant_id_key" ON "amendements_jumeaux"("amendement_id", "citant_id");

-- CreateIndex
CREATE INDEX "concordances_amendement_id_idx" ON "concordances"("amendement_id");

-- CreateIndex
CREATE UNIQUE INDEX "concordances_activite_id_amendement_id_key" ON "concordances"("activite_id", "amendement_id");

-- AddForeignKey
ALTER TABLE "acteurs_cites" ADD CONSTRAINT "acteurs_cites_lobbyiste_id_fkey" FOREIGN KEY ("lobbyiste_id") REFERENCES "lobbyistes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ecritures_acteurs" ADD CONSTRAINT "ecritures_acteurs_acteur_id_fkey" FOREIGN KEY ("acteur_id") REFERENCES "acteurs_cites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendements_sources" ADD CONSTRAINT "amendements_sources_amendement_id_fkey" FOREIGN KEY ("amendement_id") REFERENCES "amendements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendements_sources" ADD CONSTRAINT "amendements_sources_acteur_id_fkey" FOREIGN KEY ("acteur_id") REFERENCES "acteurs_cites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendements_jumeaux" ADD CONSTRAINT "amendements_jumeaux_amendement_id_fkey" FOREIGN KEY ("amendement_id") REFERENCES "amendements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendements_jumeaux" ADD CONSTRAINT "amendements_jumeaux_citant_id_fkey" FOREIGN KEY ("citant_id") REFERENCES "amendements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concordances" ADD CONSTRAINT "concordances_activite_id_fkey" FOREIGN KEY ("activite_id") REFERENCES "activites_lobby"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concordances" ADD CONSTRAINT "concordances_amendement_id_fkey" FOREIGN KEY ("amendement_id") REFERENCES "amendements"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Horodatage.
CREATE OR REPLACE TRIGGER acteurs_cites_updated_at BEFORE INSERT OR UPDATE ON acteurs_cites
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER ecritures_acteurs_updated_at BEFORE INSERT OR UPDATE ON ecritures_acteurs
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER amendements_sources_updated_at BEFORE INSERT OR UPDATE ON amendements_sources
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER amendements_jumeaux_updated_at BEFORE INSERT OR UPDATE ON amendements_jumeaux
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER concordances_updated_at BEFORE INSERT OR UPDATE ON concordances
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
