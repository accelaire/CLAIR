-- Anciens textes de fiche écrits par l'IA, remplacés par `parcours_parlementaires`.
--
-- À jouer APRÈS le déploiement du code qui ne les lit plus : l'API d'avant les
-- sélectionne encore.

ALTER TABLE "parlementaires"
  DROP COLUMN "resume_ia",
  DROP COLUMN "parcours_ia",
  DROP COLUMN "positions_cles_ia",
  DROP COLUMN "faits_notables_ia",
  DROP COLUMN "ia_content_hash",
  DROP COLUMN "ia_generated_at",
  DROP COLUMN "ia_sources";

CREATE OR REPLACE TRIGGER parlementaires_updated_at BEFORE INSERT OR UPDATE ON parlementaires
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('stats_calculated_at');
