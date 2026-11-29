-- Fait pointer les prises de parole du Sénat vers le compte rendu INTÉGRAL.
--
-- Les prises sont lues dans `cri.zip`, le compte rendu intégral, et leur ancre
-- `par_N` est celle de sa page d'une journée :
--   https://www.senat.fr/seances/s202610/s20261021/s20261021_mono.html#par_335
-- `sourceUrl` pointait pourtant le compte rendu ANALYTIQUE :
--   https://www.senat.fr/cra/s20261021/s20261021_mono.html#par_335
-- un autre document, dont les `par_N` numérotent d'autres paragraphes. Le lien
-- ouvrait la bonne journée au mauvais endroit, souvent dans un autre débat : le
-- 21/10/2026, par_335 est la question de M. Margueritte dans l'intégral, la
-- discussion de l'encadrement des loyers dans l'analytique.
--
-- Vérifié le 29/11/2026 : 42 prises tirées de 7 journées (2017 à 2026)
-- retombent toutes sur leur paragraphe dans l'intégral. Les 318 661 prises du
-- Sénat portaient toutes la forme analytique, datée du jour de la prise.
-- `urlCompteRenduIntegralSenat` écrit désormais la bonne forme ; cette migration
-- réécrit les lignes déjà en base, que la synchro ne relit pas.
--
-- Seul le chemin change, l'ancre est gardée. Idempotent : une ligne réécrite ne
-- correspond plus au motif.

UPDATE "interventions"
SET "source_url" = regexp_replace(
  "source_url",
  '^https://www\.senat\.fr/cra/s((\d{6})\d{2})/s\1_mono\.html#',
  'https://www.senat.fr/seances/s\2/s\1/s\1_mono.html#'
)
WHERE "chambre" = 'senat'
  AND "source_url" ~ '^https://www\.senat\.fr/cra/s(\d{8})/s\1_mono\.html#';
