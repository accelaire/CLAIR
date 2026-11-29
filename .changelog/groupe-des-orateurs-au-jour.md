---
niveau: majeur
type: api
public: [citoyens, reutilisateurs]
pr: [159]
---

Les orateurs d'un débat apparaissent sous le groupe de leur mandat au jour de la prise de parole, et non plus sous leur groupe actuel ; un ministre, sans mandat ce jour-là, n'en a pas. Concerne `parlementaire.groupe` dans `/scrutins/:numero/interventions`, `interventions` et `amendements[].defense` du détail d'un scrutin, et `/agenda/:uid/debat`. À faire de votre côté : ne plus lire ce champ comme le groupe actuel, et prévoir `null`.
