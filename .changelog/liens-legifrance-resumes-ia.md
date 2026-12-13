---
niveau: mineur
type: fonctionnalite
public: [citoyens, reutilisateurs]
pr: [177]
---

Dans les résumés IA des votes, des dossiers et des sujets, les articles et textes de loi cités (« l'article L. 114-10 du code de la sécurité sociale », « la Constitution ») mènent à Légifrance. Une référence n'est liée que si la source du résumé la cite aussi (amendements, articles et votes du dossier) : un lien ne doit pas donner l'air officiel à une erreur du modèle. L'API les donne dans `renvoisResume` (et `renvoisEnjeux` pour un sujet).
