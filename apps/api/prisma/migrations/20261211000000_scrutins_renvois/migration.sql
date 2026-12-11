-- Renvois au droit en vigueur repérés dans le titre des scrutins (« l'article
-- 49, alinéa 3, de la Constitution », T5, ticket #46). Table vide, remplie
-- ensuite par `sync-renvois-legi`. La clé étrangère ne pose qu'un verrou bref
-- sur `scrutins` : la table qui la porte est vide, rien à valider.
--
-- Le trigger d'horodatage est celui de `prisma/triggers.sql`, copié ici (une
-- migration ne doit pas dépendre d'un fichier qui évolue).

-- CreateTable
CREATE TABLE "scrutins_renvois" (
    "scrutin_id" TEXT NOT NULL,
    "renvois" JSONB NOT NULL,
    "empreinte_titre" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "calcule_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scrutins_renvois_pkey" PRIMARY KEY ("scrutin_id")
);

-- AddForeignKey
ALTER TABLE "scrutins_renvois" ADD CONSTRAINT "scrutins_renvois_scrutin_id_fkey" FOREIGN KEY ("scrutin_id") REFERENCES "scrutins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Horodatage
CREATE OR REPLACE TRIGGER scrutins_renvois_updated_at BEFORE INSERT OR UPDATE ON scrutins_renvois
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('version', 'calcule_le');
