---
niveau: correctif
type: correction
public: [reutilisateurs]
pr: [176]
---

Une requête dont un paramètre est invalide (par exemple `page=-1` sur `/petitions` ou `page=abc` sur `/dossiers`) reçoit maintenant une réponse 400 avec le détail des champs, au lieu d'une 500. Toutes les erreurs d'API gardent désormais le même format (`statusCode`, `code`, `error`, `message`), y compris les 404, 429 et les erreurs de validation Fastify (par exemple `page=0` sur `/scrutins`).
