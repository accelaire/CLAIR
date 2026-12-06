---
niveau: correctif
type: correction
public: [citoyens, reutilisateurs]
pr: [164]
---

Les fiches de députés et de sénateurs se chargent plus vite quand elles ne sont pas en cache : le regroupement de leurs votes par dossier ne calcule plus la position du groupe que pour les dossiers affichés, et leurs votes se lisent dans un index sans parcourir la table. Une rafale de robots sur ces fiches pouvait faire attendre l'API jusqu'à 37 secondes, puis répondre en erreur. Les réponses de `GET /deputes/:slug/votes/dossiers` et `GET /senateurs/:slug/votes/dossiers` ne changent pas.
