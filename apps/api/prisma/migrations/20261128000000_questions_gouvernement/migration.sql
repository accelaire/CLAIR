-- Questions au Gouvernement (ticket #125, G2) : voir SPEC-QUESTIONS-GOUVERNEMENT.md.
--
-- - `questions` : questions écrites, orales sans débat et au Gouvernement de
--   l'Assemblée (15e législature et suivantes) et du Sénat (depuis le
--   21/06/2017), avec leur réponse et le poste ministériel qui a répondu ;
-- - `questions_attributions` : les ministères successivement chargés de chaque
--   question ;
-- - `questions_interventions` : l'échange en séance d'une QG de l'Assemblée.
--
-- Créations seules : le code déjà déployé ignore ces tables, la migration peut
-- donc passer en production avant la fusion. Les clés étrangères vers
-- `parlementaires`, `postes_ministeriels` et `interventions` y prennent un
-- verrou bref qui bloque les écritures (pas les lectures) : à jouer hors du
-- batch nocturne.
--
-- Les triggers d'horodatage sont la copie de `prisma/triggers.sql` à la date de
-- la migration ; ils viennent après les tables, qu'ils supposent.

SET lock_timeout = '5s';

-- CreateTable
CREATE TABLE "questions" (
    "id" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "chambre" TEXT NOT NULL,
    "nature" TEXT NOT NULL,
    "legislature" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "auteur_ref" TEXT NOT NULL,
    "parlementaire_id" TEXT,
    "groupe_source" TEXT,
    "titre" TEXT,
    "rubrique" TEXT,
    "texte" TEXT,
    "date_depot" DATE NOT NULL,
    "statut" TEXT NOT NULL,
    "code_cloture" TEXT,
    "date_cloture" DATE,
    "reponse_texte" TEXT,
    "date_reponse" DATE,
    "ministere_reponse" TEXT,
    "poste_id" TEXT,
    "liaison" TEXT,
    "date_signalement" DATE,
    "renouvellements" DATE[],
    "question_rappelee_uid" TEXT,
    "transformee_en_uid" TEXT,
    "url_source" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions_attributions" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "rang" INTEGER NOT NULL,
    "ministere_ref" TEXT,
    "libelle" TEXT NOT NULL,
    "libelle_court" TEXT,
    "nom_ministre" TEXT,
    "date_jo" DATE,
    "poste_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "questions_attributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions_interventions" (
    "question_id" TEXT NOT NULL,
    "intervention_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "questions_interventions_pkey" PRIMARY KEY ("question_id","intervention_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "questions_uid_key" ON "questions"("uid");

-- CreateIndex
CREATE INDEX "questions_parlementaire_id_date_depot_idx" ON "questions"("parlementaire_id", "date_depot");

-- CreateIndex
CREATE INDEX "questions_poste_id_statut_idx" ON "questions"("poste_id", "statut");

-- CreateIndex
CREATE INDEX "questions_chambre_nature_date_depot_idx" ON "questions"("chambre", "nature", "date_depot");

-- CreateIndex
CREATE INDEX "questions_question_rappelee_uid_idx" ON "questions"("question_rappelee_uid");

-- CreateIndex
CREATE INDEX "questions_transformee_en_uid_idx" ON "questions"("transformee_en_uid");

-- CreateIndex
CREATE INDEX "questions_attributions_poste_id_idx" ON "questions_attributions"("poste_id");

-- CreateIndex
CREATE UNIQUE INDEX "questions_attributions_question_id_rang_key" ON "questions_attributions"("question_id", "rang");

-- CreateIndex
CREATE INDEX "questions_interventions_intervention_id_idx" ON "questions_interventions"("intervention_id");

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_parlementaire_id_fkey" FOREIGN KEY ("parlementaire_id") REFERENCES "parlementaires"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_poste_id_fkey" FOREIGN KEY ("poste_id") REFERENCES "postes_ministeriels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions_attributions" ADD CONSTRAINT "questions_attributions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions_attributions" ADD CONSTRAINT "questions_attributions_poste_id_fkey" FOREIGN KEY ("poste_id") REFERENCES "postes_ministeriels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions_interventions" ADD CONSTRAINT "questions_interventions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions_interventions" ADD CONSTRAINT "questions_interventions_intervention_id_fkey" FOREIGN KEY ("intervention_id") REFERENCES "interventions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Horodatage (copie de prisma/triggers.sql)
CREATE OR REPLACE TRIGGER questions_updated_at BEFORE INSERT OR UPDATE ON questions
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('empreinte');
CREATE OR REPLACE TRIGGER questions_attributions_updated_at BEFORE INSERT OR UPDATE ON questions_attributions
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER questions_interventions_updated_at BEFORE INSERT OR UPDATE ON questions_interventions
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();

CREATE OR REPLACE TRIGGER questions_attributions_touch_question_ins AFTER INSERT ON questions_attributions
  REFERENCING NEW TABLE AS nouvelles FOR EACH STATEMENT EXECUTE FUNCTION clair_touch_parent('questions', 'question_id');
CREATE OR REPLACE TRIGGER questions_attributions_touch_question_upd AFTER UPDATE ON questions_attributions
  REFERENCING OLD TABLE AS anciennes NEW TABLE AS nouvelles FOR EACH STATEMENT EXECUTE FUNCTION clair_touch_parent('questions', 'question_id');
CREATE OR REPLACE TRIGGER questions_attributions_touch_question_del AFTER DELETE ON questions_attributions
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION clair_touch_parent('questions', 'question_id');
