-- Déclarations HATVP (G4, #127) : suppression de l'ancienne table
-- `declarations_hatvp`, remplacée par `hatvp_declarants` et
-- `hatvp_declarations` (migration précédente).
--
-- À jouer APRÈS la fusion : le code déployé avant la fusion lit encore cette
-- table (fiches des parlementaires, enrichissement IA). Sa trigger part avec
-- elle.

SET lock_timeout = '5s';

-- DropTable
DROP TABLE "declarations_hatvp";
