-- Retrait d'« À la une au Parlement » (U2, #172) : ses quatre tables et les
-- vecteurs d'embedding, qu'aucune autre fonction n'utilise. `llm_appels`, le
-- journal des appels aux modèles, reste.
--
-- À jouer APRÈS le déploiement du code qui ne les lit plus, API et ingestion :
-- la synchronisation d'avant écrit encore dedans.

DROP TABLE "une_entites";
DROP TABLE "une_signaux";
DROP TABLE "une_sujets";
DROP TABLE "une_passages";
DROP TABLE "embeddings";
