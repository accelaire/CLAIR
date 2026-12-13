-- Renvois au droit en vigueur repérés dans les résumés IA (scrutins, dossiers,
-- sujets), ticket #149 : une ligne par texte lu (entité, identifiant, champ).
-- Table commune et sans clé étrangère : elle sert trois entités ;
-- `sync-renvois-legi` efface les lignes d'un résumé disparu. `ecartes` garde
-- les références que la source ne confirme pas, non liées : le contrôle IA
-- les compte (référence peut-être inventée par le modèle). Table vide,
-- remplie ensuite par `sync-renvois-legi --seulement resumes`.
--
-- Le trigger d'horodatage est celui de `prisma/triggers.sql`, copié ici (une
-- migration ne doit pas dépendre d'un fichier qui évolue).

-- CreateTable
CREATE TABLE "resumes_renvois" (
    "entite" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "champ" TEXT NOT NULL,
    "renvois" JSONB NOT NULL,
    "ecartes" JSONB NOT NULL,
    "empreinte" TEXT NOT NULL,
    "date_reference" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "calcule_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resumes_renvois_pkey" PRIMARY KEY ("entite","entite_id","champ")
);

-- Horodatage
CREATE OR REPLACE TRIGGER resumes_renvois_updated_at BEFORE INSERT OR UPDATE ON resumes_renvois
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('version', 'calcule_le');
