-- Scrutins dont la source ne nomme pas tous les votants (14e législature,
-- juillet 2012 à février 2014 : position de chaque groupe et dissidents seuls).
-- `votes_complets` les écarte de la présence, de la participation et de la
-- loyauté ; `ventilation_publiee` garde ce que l'Assemblée publie.
-- Ajout d'une colonne avec un défaut constant : pas de réécriture de la table.
ALTER TABLE "scrutins" ADD COLUMN "votes_complets" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "scrutins" ADD COLUMN "ventilation_publiee" JSONB;
