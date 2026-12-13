---
niveau: mineur
type: fonctionnalite
public: [citoyens, reutilisateurs]
pr: [181]
---

L'agenda se filtre à la mesure de ses 60 réunions par jour : recherche, chambre, types à choix multiple, organes, réunions filmées, dans l'URL. Le Gouvernement y entre : nomination et fin d'un gouvernement, dépôts de projets de loi, 49.3 et motions de censure, et les ministres entendus en commission, retrouvés dans l'ordre du jour (675 auditions depuis mai 2024). Chaque ministre a un onglet « Auditions ». L'API sert les mêmes données (`membresGouvernement`, `gouvernement`, `GET /gouvernements/membres/:slug/auditions`) et un mois d'agenda pèse moitié moins avec `scrutins=nombre`.
