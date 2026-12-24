---
niveau: mineur
type: fonctionnalite
public: [citoyens, reutilisateurs]
pr: [209]
---

Lobbying complet : chaque fiche montre tous les responsables publics visés, l'observation, les organisations pour le compte desquelles l'activité est menée, les clients, tous les exercices et l'état d'inscription. Une activité est maintenant une fiche de la HATVP. API : `/lobbying/activites`, `/:id/activites`, `/:id/clients` et `/:id/mandats`. Dépréciées : les routes `/actions`. Rupture : `id` d'une activité devient l'identifiant HATVP ; `resultat`, `budget` et `dateFin`, toujours vides, sont retirés.
