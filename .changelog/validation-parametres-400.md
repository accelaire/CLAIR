---
niveau: correctif
type: correction
public: [reutilisateurs]
pr: []
---

Une requête dont un paramètre est invalide (par exemple `page=-1` sur `/petitions` ou `page=abc` sur `/dossiers`) reçoit maintenant une réponse 400 avec le détail des champs, au lieu d'une 500. Les erreurs de validation déjà prises en charge par Fastify (par exemple `page=0` sur `/scrutins`) gardent leur format actuel, avec `statusCode`.
