-- Lobbying : ce que la HATVP retire du répertoire est daté au lieu d'être effacé.
-- nb_activites se remplit au passage suivant de sync --lobbyistes, à lancer
-- avant de déployer l'API qui le lit.
-- AlterTable
ALTER TABLE "lobbyistes" ADD COLUMN     "nb_activites" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "exercices_lobby" ADD COLUMN     "retire_le" DATE;

-- AlterTable
ALTER TABLE "activites_lobby" ADD COLUMN     "derniere_presence_le" DATE,
ADD COLUMN     "masquee" TEXT,
ADD COLUMN     "retiree_le" DATE;

-- AlterTable
ALTER TABLE "clients_lobby" ADD COLUMN     "retire_le" DATE;

