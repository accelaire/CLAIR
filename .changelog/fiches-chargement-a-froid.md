---
niveau: correctif
type: correction
public: [citoyens, reutilisateurs]
pr: [164]
---

Les fiches de députés, de sénateurs et de ministres se chargent plus vite quand elles ne sont pas en cache : le regroupement des votes par dossier ne calcule plus la position du groupe que pour les dossiers affichés, et les votes, interventions, amendements et questions d'une personne, comme les questions reçues par un ministre, se lisent dans des index sans parcourir les tables. Une rafale de robots sur ces fiches pouvait faire attendre l'API jusqu'à 37 secondes, puis répondre en erreur. Les réponses de l'API ne changent pas.
