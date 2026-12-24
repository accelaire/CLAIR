# D'où vient le texte d'un amendement : données relues

Chargées par `importer-preuves-lobbying`, contrôlées chaque nuit par `clair:preuves_lobbying`. Produites et relues hors de CLAIR en décembre 2026, elles ne se recalculent pas : les verdicts sont une relecture.

| Fichier | Une ligne par | Lignes |
| :--- | :--- | ---: |
| `livraison-2026-12-24/acteurs.json` | organisation citée, avec toutes les façons relues d'écrire son nom | 689 |
| `livraison-2026-12-24/sources_citees.json` | organisation qu'un auteur cite dans son exposé, avec la phrase exacte | 14 553 |
| `livraison-2026-12-24/jumeaux.json` | amendement de même texte qu'un autre qui cite sa source | 12 270 |
| `livraison-2026-12-24/concordances.json` | passage commun à une fiche d'activité HATVP et à un amendement, avec son verdict | 1 440 |
| `corrections.json` | erreur de la livraison trouvée en la recoupant avec le registre | 62 |

- **Ne pas modifier les fichiers de la livraison** : `manifeste.json` porte leur sha256, l'import les refuse sinon. Un lien faux se retire par `depublier-preuve-lobbying`.
- Périmètre : amendements de la 17e législature de l'Assemblée et du Sénat depuis 2023, jusqu'au 27 novembre 2026.
- Relecture faite par une IA, sans contrôle humain systématique. Seul le verdict `meme` (l'amendement fait ce que l'organisation déclare demander) se publie.
- `tiers`, dans `concordances.json`, contient l'organisation elle-même (« X (en propre) ») : lire plutôt la fiche en base.
- Une citation d'antenne locale (« CAPEB Mayotte ») n'est jamais reliée à l'organisation nationale.

## Corrections

Le 24 décembre 2026, les 689 acteurs ont été recoupés avec le registre (nom, nom d'usage, sigle, site web, initiales) et les 472 liens relus. `corrections.json` s'applique à l'import :

- `inscriptions` : 27 acteurs livrés comme non inscrits l'étaient (210 citations), chacun avec sa preuve ;
- `antennesInscrites` : 10 antennes locales ont leur propre fiche (41 citations) ;
- `antennes` : nom des autres antennes, tel qu'écrit. Trois citations livrées comme nationales sont en fait locales (UNICEM Occitanie, Mouvement associatif de La Réunion).

Laissés sans lien, faute de preuve : Coalition Eau (le registre inscrit le GRET, « GRET - Coalition eau ») et l'Association française du gaz. Homonymes à ne pas relier : UNAF (familles, et non apiculteurs), FNAT (associations tutélaires, et non taxis), SNPI (infirmiers, et non immobilier), OIP (prisons, et non « Open Internet Project »).
- L'idée du mot pour mot vient de Wiki-Lobby (lobby.lexmachine.net).

Sources : exposés des amendements (Assemblée nationale et Sénat) et répertoire des représentants d'intérêts de la HATVP, sous Licence Ouverte.
