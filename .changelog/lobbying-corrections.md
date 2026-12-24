---
niveau: mineur
type: correction
public: [citoyens, reutilisateurs]
pr: [207]
---

Budgets de lobbying corrigés : les fiches montraient la plus haute tranche jamais déclarée. Elles donnent maintenant la dernière tranche publiée par la HATVP, son exercice, l'effectif et le nombre réel d'activités, sans total en euros ; les organisations absentes du répertoire sont masquées. API : `budgetLibelle`, `effectifDeclare`, `categorieLibelle`, `actionsCount` et l'exercice s'ajoutent. Rupture : `budgetTotal`, le champ `parlementaire` des activités (toujours vide) et la route `/api/v1/analytics/lobbying-top` sont retirés.
