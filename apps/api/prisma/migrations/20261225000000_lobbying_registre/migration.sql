-- Répertoire des représentants d'intérêts : exercices, fiches d'activité et
-- clients. Remplace actions_lobby, supprimée dans une migration à part une fois
-- l'API et le site basculés. Les tables se remplissent par
-- `sync --lobbyistes`, à lancer avant de déployer l'API qui les lit.
-- AlterTable
ALTER TABLE "lobbyistes" ADD COLUMN     "motif_cessation" TEXT,
ADD COLUMN     "nom_usage" TEXT,
ADD COLUMN     "sigle" TEXT;

-- CreateTable
CREATE TABLE "exercices_lobby" (
    "id" INTEGER NOT NULL,
    "lobbyiste_id" TEXT NOT NULL,
    "date_debut" DATE NOT NULL,
    "date_fin" DATE NOT NULL,
    "montant_libelle" TEXT,
    "montant_min" INTEGER,
    "montant_max" INTEGER,
    "effectif" DOUBLE PRECISION,
    "sans_activite" BOOLEAN NOT NULL DEFAULT false,
    "defaut_declaration" BOOLEAN NOT NULL DEFAULT false,
    "date_publication" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exercices_lobby_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activites_lobby" (
    "id" TEXT NOT NULL,
    "lobbyiste_id" TEXT NOT NULL,
    "exercice_id" INTEGER NOT NULL,
    "objet" TEXT NOT NULL,
    "observation" TEXT,
    "date_publication" DATE NOT NULL,
    "domaines" TEXT[],
    "secteurs" TEXT[],
    "cibles" JSONB NOT NULL,
    "cibles_types" TEXT[],
    "cible_precision" TEXT,
    "decisions" TEXT[],
    "actions_menees" TEXT[],
    "action_precision" TEXT,
    "en_propre" BOOLEAN NOT NULL,
    "tiers" TEXT[],
    "empreinte" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activites_lobby_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients_lobby" (
    "id" TEXT NOT NULL,
    "cabinet_id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "identifiant_national" TEXT NOT NULL,
    "lobbyiste_id" TEXT,
    "ancien" BOOLEAN NOT NULL,
    "date_ajout" DATE,
    "date_cessation" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clients_lobby_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exercices_lobby_lobbyiste_id_date_fin_idx" ON "exercices_lobby"("lobbyiste_id", "date_fin");

-- CreateIndex
CREATE INDEX "activites_lobby_lobbyiste_id_date_publication_id_idx" ON "activites_lobby"("lobbyiste_id", "date_publication" DESC, "id");

-- CreateIndex
CREATE INDEX "activites_lobby_date_publication_id_idx" ON "activites_lobby"("date_publication" DESC, "id");

-- CreateIndex
CREATE INDEX "activites_lobby_exercice_id_idx" ON "activites_lobby"("exercice_id");

-- CreateIndex
CREATE INDEX "activites_lobby_secteurs_idx" ON "activites_lobby" USING GIN ("secteurs");

-- CreateIndex
CREATE INDEX "activites_lobby_cibles_types_idx" ON "activites_lobby" USING GIN ("cibles_types");

-- CreateIndex
CREATE INDEX "clients_lobby_lobbyiste_id_idx" ON "clients_lobby"("lobbyiste_id");

-- CreateIndex
CREATE UNIQUE INDEX "clients_lobby_cabinet_id_identifiant_national_key" ON "clients_lobby"("cabinet_id", "identifiant_national");

-- AddForeignKey
ALTER TABLE "exercices_lobby" ADD CONSTRAINT "exercices_lobby_lobbyiste_id_fkey" FOREIGN KEY ("lobbyiste_id") REFERENCES "lobbyistes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites_lobby" ADD CONSTRAINT "activites_lobby_lobbyiste_id_fkey" FOREIGN KEY ("lobbyiste_id") REFERENCES "lobbyistes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites_lobby" ADD CONSTRAINT "activites_lobby_exercice_id_fkey" FOREIGN KEY ("exercice_id") REFERENCES "exercices_lobby"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients_lobby" ADD CONSTRAINT "clients_lobby_cabinet_id_fkey" FOREIGN KEY ("cabinet_id") REFERENCES "lobbyistes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients_lobby" ADD CONSTRAINT "clients_lobby_lobbyiste_id_fkey" FOREIGN KEY ("lobbyiste_id") REFERENCES "lobbyistes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Horodatage.
CREATE OR REPLACE TRIGGER exercices_lobby_updated_at BEFORE INSERT OR UPDATE ON exercices_lobby
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();
CREATE OR REPLACE TRIGGER activites_lobby_updated_at BEFORE INSERT OR UPDATE ON activites_lobby
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at('empreinte');
CREATE OR REPLACE TRIGGER clients_lobby_updated_at BEFORE INSERT OR UPDATE ON clients_lobby
  FOR EACH ROW EXECUTE FUNCTION clair_set_updated_at();

-- Désinscriptions que la HATVP ne publie plus : date et motif de 160 des
-- organisations absentes du répertoire, relevés dans celui du 26/08/2026.
-- Une date déjà en base n'est pas touchée.
UPDATE "lobbyistes" l
SET "date_cessation" = v.jour::date, "motif_cessation" = v.motif
FROM (VALUES
  ('130012503', '2020-12-31', 'CESSATION'), ('130013014', '2020-12-31', 'CESSATION'), ('130013022', '2020-12-31', 'CESSATION'), ('130013170', '2020-12-31', 'CESSATION'),
  ('130013188', '2019-12-31', 'CESSATION'), ('130014053', '2020-12-31', 'CESSATION'), ('130020712', '2020-01-31', 'CESSATION'), ('130021975', '2020-12-31', 'CESSATION'),
  ('130022023', '2021-01-01', 'CESSATION'), ('130022031', '2021-01-01', 'ABANDON'), ('130022346', '2019-12-31', 'CESSATION'), ('180120016', '2020-12-31', 'CESSATION'),
  ('180900037', '2020-12-31', 'CESSATION'), ('181008608', '2020-12-31', 'CESSATION'), ('181100033', '2020-12-31', 'CESSATION'), ('181700022', '2021-11-25', 'CESSATION'),
  ('181700030', '2021-11-21', 'CESSATION'), ('181800020', '2020-12-31', 'CESSATION'), ('182308023', '2020-12-31', 'ABANDON'), ('182500025', '2021-11-29', 'CESSATION'),
  ('182800029', '2020-12-31', 'CESSATION'), ('183000017', '2020-12-31', 'CESSATION'), ('183100056', '2020-01-01', 'CESSATION'), ('183200039', '2020-12-31', 'CESSATION'),
  ('183500073', '2021-01-01', 'CESSATION'), ('183500214', '2020-12-31', 'CESSATION'), ('183600022', '2020-12-31', 'CESSATION'), ('183700020', '2020-12-31', 'CESSATION'),
  ('184800035', '2020-12-31', 'CESSATION'), ('185000031', '2020-12-31', 'CESSATION'), ('185208519', '2021-05-10', 'CESSATION'), ('185208600', '2020-12-31', 'CESSATION'),
  ('185522026', '2021-05-10', 'CESSATION'), ('185522042', '2020-12-31', 'CESSATION'), ('185600095', '2021-01-01', 'CESSATION'), ('187000070', '2021-11-29', 'CESSATION'),
  ('187100037', '2021-02-01', 'CESSATION'), ('187420013', '2020-12-31', 'CESSATION'), ('187500053', '2020-12-31', 'CESSATION'), ('187600069', '2020-12-31', 'CESSATION'),
  ('189100035', '2020-12-31', 'CESSATION'), ('189400013', '2020-12-31', 'CESSATION'), ('304153927', '2020-12-31', 'CESSATION'), ('314208869', '2020-10-01', 'CESSATION'),
  ('320459092', '2020-06-06', 'CESSATION'), ('327787412', '2020-01-01', 'CESSATION'), ('329450738', '2020-02-27', 'ABANDON'), ('338093784', '2020-08-17', 'ABANDON'),
  ('341949410', '2018-08-30', 'CESSATION'), ('342432580', '2021-06-30', 'CESSATION'), ('345308936', '2020-03-31', 'CESSATION'), ('352170013', '2021-03-30', 'ABANDON'),
  ('352849137', '2020-03-31', 'ABANDON'), ('378251391', '2021-05-04', 'CESSATION'), ('378270441', '2020-06-26', 'CESSATION'), ('379914237', '2021-03-31', 'ABANDON'),
  ('380342808', '2020-03-31', 'ABANDON'), ('384342424', '2021-03-01', 'ABANDON'), ('387944259', '2020-01-15', 'ABANDON'), ('389548678', '2021-07-01', 'ABANDON'),
  ('393501812', '2020-11-01', 'CESSATION'), ('393520556', '2021-10-04', 'ABANDON'), ('393791504', '2019-03-31', 'CESSATION'), ('394192389', '2019-09-01', 'CESSATION'),
  ('399179639', '2018-01-01', 'CESSATION'), ('404091621', '2019-09-01', 'CESSATION'), ('409615572', '2020-12-31', 'CESSATION'), ('414945188', '2020-01-01', 'ABANDON'),
  ('417703584', '2018-04-19', 'ABANDON'), ('419838529', '2019-12-31', 'ABANDON'), ('420970667', '2021-05-06', 'CESSATION'), ('421259615', '2021-11-25', 'ABANDON'),
  ('423504521', '2018-12-31', 'ABANDON'), ('424581064', '2020-01-01', 'ABANDON'), ('434009155', '2019-12-15', 'CESSATION'), ('438568610', '2018-01-01', 'CESSATION'),
  ('439977919', '2021-10-25', 'ABANDON'), ('443918818', '2020-07-01', 'ABANDON'), ('444087704', '2018-12-31', 'CESSATION'), ('444529366', '2021-05-12', 'CESSATION'),
  ('448272773', '2019-09-30', 'CESSATION'), ('450856190', '2019-04-04', 'ABANDON'), ('451782262', '2021-11-01', 'CESSATION'), ('453720062', '2019-12-31', 'CESSATION'),
  ('479483315', '2019-01-01', 'ABANDON'), ('480404441', '2021-01-01', 'CESSATION'), ('480937184', '2018-01-01', 'ABANDON'), ('481176915', '2020-12-19', 'CESSATION'),
  ('482565116', '2020-05-18', 'CESSATION'), ('483532990', '2021-10-04', 'CESSATION'), ('489305367', '2021-06-17', 'CESSATION'), ('491825683', '2018-12-31', 'ABANDON'),
  ('493457741', '2019-01-01', 'CESSATION'), ('498687888', '2018-07-11', 'CESSATION'), ('500124037', '2021-01-01', 'CESSATION'), ('500633722', '2021-01-15', 'CESSATION'),
  ('501596761', '2020-07-31', 'ABANDON'), ('501779854', '2021-01-01', 'CESSATION'), ('503085342', '2020-12-31', 'ABANDON'), ('503312159', '2019-09-18', 'CESSATION'),
  ('512686064', '2019-05-31', 'ABANDON'), ('515275378', '2019-02-25', 'ABANDON'), ('519183156', '2020-01-01', 'ABANDON'), ('529066433', '2019-12-31', 'CESSATION'),
  ('529586273', '2019-04-08', 'ABANDON'), ('533897419', '2019-11-28', 'CESSATION'), ('537579948', '2020-12-31', 'CESSATION'), ('538982521', '2020-07-23', 'CESSATION'),
  ('539566158', '2021-05-06', 'CESSATION'), ('542029848', '2019-07-01', 'ABANDON'), ('542037031', '2018-01-01', 'ABANDON'), ('542168463', '2020-01-01', 'ABANDON'),
  ('552029068', '2021-12-10', 'ABANDON'), ('552049447', '2021-03-18', 'CESSATION'), ('562011528', '2021-01-28', 'CESSATION'), ('652009044', '2020-12-01', 'ABANDON'),
  ('672050085', '2019-03-15', 'ABANDON'), ('682039896', '2020-12-31', 'ABANDON'), ('698800935', '2021-01-29', 'CESSATION'), ('712034040', '2021-03-31', 'ABANDON'),
  ('753678028', '2020-11-01', 'CESSATION'), ('778297143', '2021-05-21', 'CESSATION'), ('779221530', '2019-01-01', 'CESSATION'), ('784359416', '2018-12-31', 'CESSATION'),
  ('784450165', '2021-05-06', 'ABANDON'), ('790256671', '2021-07-01', 'CESSATION'), ('793350166', '2020-01-01', 'CESSATION'), ('793426651', '2020-06-28', 'ABANDON'),
  ('797611084', '2021-07-15', 'CESSATION'), ('798973574', '2021-06-02', 'ABANDON'), ('801186875', '2019-12-31', 'CESSATION'), ('802045336', '2019-07-31', 'CESSATION'),
  ('808332670', '2021-03-25', 'CESSATION'), ('812219798', '2021-10-12', 'CESSATION'), ('813528866', '2020-06-29', 'CESSATION'), ('813595477', '2021-11-26', 'CESSATION'),
  ('814202974', '2021-09-30', 'CESSATION'), ('817398993', '2020-03-31', 'ABANDON'), ('820315661', '2019-12-31', 'CESSATION'), ('823816517', '2021-05-13', 'ABANDON'),
  ('824739171', '2020-12-31', 'ABANDON'), ('827771338', '2021-05-01', 'CESSATION'), ('828690529', '2019-04-17', 'CESSATION'), ('829519289', '2020-01-01', 'ABANDON'),
  ('848506564', '2020-06-04', 'ABANDON'), ('H000000003', '2020-11-09', 'ABANDON'), ('H240826088', '2020-03-31', 'ABANDON'), ('H379351099', '2021-03-23', 'CESSATION'),
  ('H423836737', '2021-08-03', 'ABANDON'), ('H592994634', '2019-01-01', 'ABANDON'), ('H654322884', '2021-01-01', 'ABANDON'), ('H695154247', '2020-12-03', 'ABANDON'),
  ('H765706412', '2019-12-31', 'ABANDON'), ('H774631185', '2020-09-15', 'ABANDON'), ('H827092950', '2020-10-27', 'CESSATION'), ('H853630290', '2019-12-31', 'ABANDON'),
  ('H893077630', '2020-09-17', 'ABANDON'), ('H947797144', '2021-02-11', 'ABANDON'), ('H971192852', '2020-09-15', 'ABANDON'), ('W751233677', '2019-12-31', 'ABANDON')
) AS v(identifiant, jour, motif)
WHERE l."identifiant_national" = v.identifiant AND l."sorti_du_registre_le" IS NOT NULL AND l."date_cessation" IS NULL;
