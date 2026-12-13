# Historique des gouvernements (1959-2007)

Les 31 gouvernements de la Ve République de Debré à Villepin, leurs postes, leurs membres et les présidences de la République de la période. Ceux depuis Fillon I (17 mai 2007) viennent de l'archive AMO30 de l'Assemblée nationale, lue chaque nuit (`workers/gouvernements.ts`) ; ceux d'avant sont ici, chargés une fois.

## Source et licence

« Historique des Gouvernements de la Vème République », publié sur data.gouv.fr par M. Adrien Rosi-dit-Rozzi, sous Licence Ouverte 2.0 : <https://www.data.gouv.fr/datasets/historique-des-gouvernements-de-la-veme-republique>. Données dérivées : d'après ce jeu de données, recoupé avec Wikidata (CC0) et corrigé par CLAIR.

Fichiers lus (version du 13/03/2025), vérifiés par leur empreinte :

| Fichier | sha256 |
| :--- | :--- |
| `liste-membres-gouvernements-5eme-republique.csv` | `3fbc4ea55d4cc10f29f7248b3002e97733c01abb233f5c95ce6e5998a39083f7` |
| `liste-premiers-ministres-5eme-republique.csv` | `71dac9719f914796ea4f33bf650d454114da20c8ee70ef8bc1aada8587e1e936` |
| `liste-presidents-5eme-republique.csv` | `140e6391657143296dfe152e460d6793dc42dcba88f93c1cced6260044839c9e` |

## Fichiers

| Fichier | Une entrée par | Écrit par |
| :--- | :--- | :--- |
| `gouvernements.json` | gouvernement (31) | `construire.ts` |
| `personnes.json` | personne qui a tenu un poste (496, dont 36 déjà membres par l'AMO30) | `construire.ts` |
| `postes.json` | poste (1 402) | `construire.ts` |
| `presidences.json` | présidence de la République (7, dont 2 intérims) | `construire.ts` |
| `corrections.ts` | correction du relevé, avec sa preuve ; personne revue à la main | à la main |

Un objet par ligne, pour des différences lisibles. `cle` est la clé stable d'une entrée (ligne du relevé pour un poste, prénom et nom normalisés pour une personne) : elle garde son identifiant d'une construction à l'autre.

## Identifiants

Attribués par CLAIR, préfixés `HIST-`, jamais réutilisés : `HIST-G-<date de début>` (gouvernement), `HIST-P-<n°>` (poste), `HIST-O-<n°>` (portefeuille dans un gouvernement), `HIST-M-<n°>` (personne absente de l'AMO30), `HIST-R-<date de début>` (présidence). Une personne déjà membre par l'AMO30 (Alain Juppé) garde son `PA…`. La synchronisation de nuit ne lit ni ne supprime aucune ligne `HIST-` (`frontiere.ts`).

## Conventions

- **Gouvernement** : du décret de nomination du Premier ministre au début du gouvernement suivant. Les jours d'affaires courantes, entre une démission et la nomination suivante, reviennent au gouvernement sortant, comme dans l'AMO30. Villepin finit le 16/05/2007, veille de Fillon I.
- **Poste** : aux dates des décrets (celles du relevé). Un poste quitté avec la démission du gouvernement court jusqu'à la fin de ce gouvernement. Le poste de Premier ministre a exactement les dates de son gouvernement.
- **Intérim**, ou portefeuille tenu en plus par le Premier ministre : un poste à part ; un intérim est accordé « par intérim » (`qualiteAccordee`).
- **Portefeuille** (`intituleCourt`) : tiré du libellé du décret (le dernier « chargé de… », sinon le titre), articles retirés, comme les intitulés courts de l'AMO30. Domaine : `domaines-ministeriels.ts` (`INTITULES_AVANT_2007`).
- **Présidences** : une par période continue (de Gaulle 1959-1969, Mitterrand 1981-1995, Chirac 1995-2007), intérims d'Alain Poher à part (`interim`).

## État civil

Le relevé ne donne ni civilité ni date de naissance. Les personnes déjà membres par l'AMO30 gardent l'état civil de l'AMO30. Pour les autres, Wikidata, une personne n'étant retenue que sur une preuve (`preuveWikidata`) :

- `debut_poste` : l'une de ses fonctions y commence à un mois près d'un de ses postes ;
- `fonction_ministerielle` : une fonction de ministre ou de secrétaire d'État qui commence le même mois, ou la même année si Wikidata ne donne que l'année ;
- `revue` : revue à la main, preuve dans `corrections.ts` ;
- `seul_politique` (plus faible) : le seul homonyme exact qui a exercé une fonction politique, majeur et en vie au premier poste. Sert à l'état civil, jamais à la photo : `membres_gouvernement.wikidata_id` n'est écrit que pour les trois preuves précédentes.

Une date de naissance n'est prise que si Wikidata n'en donne qu'une au jour près. Construction du 13/12/2026 : 459 personnes rapprochées sur 460, 453 dates de naissance ; les 7 manquantes sont Jean-Michel Boucheron (deux homonymes politiques) et six personnes à deux dates contradictoires sur Wikidata (Bernard Lafay, Charles Millon, Félix Houphouët-Boigny, Jean Lecanuet, Olivier Guichard, Pierre Pflimlin), laissées vides plutôt que choisies. Civilité : Wikidata, à défaut l'accord du libellé du décret ; 4 libellés du relevé sont mal accordés (Hubert Curien, Jacques Brunhes, Catherine Trautmann, Dominique Versini), Wikidata l'emporte.

## Reconstruire, recharger

En local seulement, jamais en prod :

```bash
pnpm --filter @clair/ingestion exec tsx src/sources/gouvernements-historiques/construire.ts \
  --csv <dossier des trois CSV> --cache <cache Wikidata .json> --rapport <rapport .txt>
```

Il lit la base locale (membres de l'AMO30) et Wikidata (avec cache). Les tests (`historique.test.ts`) valident les fichiers en CI. Puis, en prod, à la main : `sync-gouvernements-historique --dry-run`, puis sans `--dry-run`.
