---
niveau: mineur
type: fonctionnalite
public: [citoyens, reutilisateurs]
pr: [204]
---

CLAIR connaît les mandats locaux en cours des parlementaires, en exercice et anciens : maire, adjoint, conseiller municipal, départemental ou régional, avec la date du fichier lu. Ils viennent du Répertoire national des élus, mis à jour chaque trimestre. Un mandat que le Sénat dit terminé, ou qu'un nouveau député devait quitter, n'est pas affiché. L'API les sert dans `mandatsLocaux` sur `/api/v1/parlementaires/:slug`.
