-- Les votes du Congrès (uid VTCG…) ont leur propre chambre.
-- L'archive des scrutins de l'AN les numérote à part : rangé sous 'assemblee',
-- le vote du 04/03/2024 (VTCGR5L16V1, n° 1) avait la clé unique
-- (numero, chambre, session) du scrutin n° 1 de l'AN en 16e législature et
-- l'écrasait. La ligne garde son identifiant (résumé IA, tags, liens).
-- Migration de données seule : `chambre` est un texte.
UPDATE scrutins
SET chambre = 'congres'
WHERE chambre = 'assemblee'
  AND source_url LIKE '%/scrutins/VTCG%';
