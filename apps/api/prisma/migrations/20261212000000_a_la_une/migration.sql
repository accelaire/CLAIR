-- À la une au Parlement (U2, #172), lot 0 : mode fantôme. Six tables vides,
-- remplies par la commande `a-la-une` de l'ingestion ; rien n'est encore servi
-- par l'API. Les clés étrangères vers `dossiers_legislatifs`, `sujets` et
-- `scrutins` ne posent qu'un verrou bref : les tables qui les portent sont
-- vides, rien à valider.
--
-- `embeddings` et `llm_appels` sont génériques : ils serviront à d'autres
-- fonctions que la une (D9, D10 de la spec).
--
-- Les triggers d'horodatage sont ceux de `prisma/triggers.sql`, copiés ici (une
-- migration ne doit pas dépendre d'un fichier qui évolue).

-- CreateTable
CREATE TABLE "une_sujets" (
    "id" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "etat" TEXT NOT NULL DEFAULT 'candidat',
    "piste" TEXT,
    "chaleur" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "chaleur_fond" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "detail" JSONB,
    "calcule_le" TIMESTAMP(3) NOT NULL,
    "premiere_vue" TIMESTAMP(3) NOT NULL,
    "dernier_signal" TIMESTAMP(3) NOT NULL,
    "dernier_signal_parlement" TIMESTAMP(3),
    "entree_une" TIMESTAMP(3),
    "sortie_une" TIMESTAMP(3),
    "epingle" BOOLEAN NOT NULL DEFAULT false,
    "masque" BOOLEAN NOT NULL DEFAULT false,
    "titre_ia" TEXT,
    "chapo_ia" TEXT,
    "ia_modele" TEXT,
    "ia_content_hash" TEXT,
    "ia_generated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "une_sujets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "une_entites" (
    "id" TEXT NOT NULL,
    "une_sujet_id" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "dossier_id" TEXT,
    "sujet_id" TEXT,
    "scrutin_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "une_entites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "une_signaux" (
    "id" TEXT NOT NULL,
    "famille" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "libelle" TEXT NOT NULL,
    "media" TEXT,
    "url" TEXT,
    "poids" DOUBLE PRECISION NOT NULL,
    "histoire" TEXT,
    "une_sujet_id" TEXT,
    "rattachement" TEXT,
    "similarite" DOUBLE PRECISION,
    "candidats" JSONB,
    "premiere_vue" TIMESTAMP(3) NOT NULL,
    "derniere_vue" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "une_signaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "une_passages" (
    "id" TEXT NOT NULL,
    "debut" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3),
    "declencheur" TEXT NOT NULL,
    "presse" TEXT NOT NULL,
    "nb_signaux" INTEGER NOT NULL DEFAULT 0,
    "nb_nouveaux" INTEGER NOT NULL DEFAULT 0,
    "nb_histoires" INTEGER NOT NULL DEFAULT 0,
    "nb_appels_llm" INTEGER NOT NULL DEFAULT 0,
    "jetons" INTEGER NOT NULL DEFAULT 0,
    "cout_estime" DECIMAL(12,6),
    "classement" JSONB,
    "erreurs" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "une_passages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "embeddings" (
    "id" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "modele" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "vecteur" REAL[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "llm_appels" (
    "id" TEXT NOT NULL,
    "fonction" TEXT NOT NULL,
    "fournisseur" TEXT NOT NULL,
    "modele" TEXT NOT NULL,
    "jetons_entree" INTEGER NOT NULL,
    "jetons_sortie" INTEGER NOT NULL DEFAULT 0,
    "cout_estime" DECIMAL(12,6),
    "latence_ms" INTEGER NOT NULL,
    "succes" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "llm_appels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "une_sujets_cle_key" ON "une_sujets"("cle");

-- CreateIndex
CREATE UNIQUE INDEX "une_sujets_slug_key" ON "une_sujets"("slug");

-- CreateIndex
CREATE INDEX "une_sujets_etat_idx" ON "une_sujets"("etat");

-- CreateIndex
CREATE INDEX "une_entites_dossier_id_idx" ON "une_entites"("dossier_id");

-- CreateIndex
CREATE INDEX "une_entites_sujet_id_idx" ON "une_entites"("sujet_id");

-- CreateIndex
CREATE INDEX "une_entites_scrutin_id_idx" ON "une_entites"("scrutin_id");

-- CreateIndex
CREATE UNIQUE INDEX "une_entites_une_sujet_id_cle_key" ON "une_entites"("une_sujet_id", "cle");

-- CreateIndex
CREATE INDEX "une_signaux_une_sujet_id_date_idx" ON "une_signaux"("une_sujet_id", "date");

-- CreateIndex
CREATE INDEX "une_signaux_date_idx" ON "une_signaux"("date");

-- CreateIndex
CREATE UNIQUE INDEX "une_signaux_famille_cle_key" ON "une_signaux"("famille", "cle");

-- CreateIndex
CREATE INDEX "une_passages_debut_idx" ON "une_passages"("debut");

-- CreateIndex
CREATE UNIQUE INDEX "embeddings_entite_entite_id_modele_key" ON "embeddings"("entite", "entite_id", "modele");

-- CreateIndex
CREATE INDEX "llm_appels_fonction_created_at_idx" ON "llm_appels"("fonction", "created_at");

-- AddForeignKey
ALTER TABLE "une_entites" ADD CONSTRAINT "une_entites_une_sujet_id_fkey" FOREIGN KEY ("une_sujet_id") REFERENCES "une_sujets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "une_entites" ADD CONSTRAINT "une_entites_dossier_id_fkey" FOREIGN KEY ("dossier_id") REFERENCES "dossiers_legislatifs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "une_entites" ADD CONSTRAINT "une_entites_sujet_id_fkey" FOREIGN KEY ("sujet_id") REFERENCES "sujets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "une_entites" ADD CONSTRAINT "une_entites_scrutin_id_fkey" FOREIGN KEY ("scrutin_id") REFERENCES "scrutins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "une_signaux" ADD CONSTRAINT "une_signaux_une_sujet_id_fkey" FOREIGN KEY ("une_sujet_id") REFERENCES "une_sujets"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Horodatage. La chaleur, son détail et la date du calcul bougent à chaque
-- passage sans que le sujet change ; de même la dernière lecture d'un signal
-- et son regroupement en histoire.
CREATE OR REPLACE TRIGGER une_sujets_updated_at BEFORE INSERT OR UPDATE ON une_sujets
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('chaleur', 'chaleur_fond', 'detail', 'calcule_le', 'ia_content_hash', 'ia_generated_at');
CREATE OR REPLACE TRIGGER une_entites_updated_at BEFORE INSERT OR UPDATE ON une_entites
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER une_signaux_updated_at BEFORE INSERT OR UPDATE ON une_signaux
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('derniere_vue', 'histoire', 'similarite', 'candidats');
CREATE OR REPLACE TRIGGER une_passages_updated_at BEFORE INSERT OR UPDATE ON une_passages
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER embeddings_updated_at BEFORE INSERT OR UPDATE ON embeddings
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER llm_appels_updated_at BEFORE INSERT OR UPDATE ON llm_appels
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
