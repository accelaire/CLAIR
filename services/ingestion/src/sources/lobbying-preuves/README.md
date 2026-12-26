# D'où vient le texte d'un amendement : données relues

Chargées par `importer-preuves-lobbying`, contrôlées chaque nuit par `clair:preuves_lobbying`. Produites et relues hors de CLAIR en décembre 2026, elles ne se recalculent pas : les verdicts sont une relecture.

| Fichier | Une ligne par | Lignes |
| :--- | :--- | ---: |
| `livraison-2026-12-24/acteurs.json` | organisation citée, avec toutes les façons relues d'écrire son nom | 689 |
| `livraison-2026-12-24/sources_citees.json` | organisation qu'un auteur cite dans son exposé, avec la phrase exacte | 14 553 |
| `livraison-2026-12-24/jumeaux.json` | amendement de même texte qu'un autre qui cite sa source | 12 270 |
| `livraison-2026-12-24/concordances.json` | passage commun à une fiche d'activité HATVP et à un amendement, avec son verdict | 1 440 |
| `corrections.json` | erreur de la livraison trouvée en la recoupant avec le registre | 62 |
| `ecarts.json` | phrase relue où une organisation est nommée sans être la source (`acteur` nul : aucune ne l'est) | 73 |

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

## Nouvelles citations et noms inconnus

`clair:citations` relit chaque nuit tous les exposés (`workers/citations-regle.ts`) et recalcule les jumeaux (`workers/jumeaux-regle.ts`). Sur les amendements de la livraison, il redonne 14 480 de ses 14 553 citations et retire les 73 autres, lues à tort (voir plus bas) ; il ajoute 189 jumeaux dont la source cite une antenne devenue un acteur, et en retire 11 dont la source ne cite plus d'organisation nationale. Si deux phrases citent la même organisation, il garde le lien le plus direct (`source`, puis `demande`, puis `soutenu`), puis la première phrase. Après lui, l'import de la livraison n'a plus à être rejoué.

Les 5 176 phrases relues sont la suite de contrôle de la règle (`workers/__fixtures__/citations-cas-de-controle.json`) : toutes doivent passer. 29 d'entre elles étaient mal lues dans la livraison ; `citations-cas-corriges.json` donne la bonne lecture et sa raison. Quatre familles d'erreurs, corrigées par la règle : la source d'un autre amendement (« l'amendement n° 2670, travaillé avec X »), qui nomme ou crée autre chose (« association créée à l'initiative de X »), l'antenne nommée avant l'organisation (« l'antenne Bretagne de X »), un sigle partagé (SMA).

Un nom absent du dictionnaire attend dans `ecritures_en_attente` :

1. `preparer-relecture-ecritures <dossier>` écrit `lot.json`, `consigne.md` et `cle.json`. Un leurre est un nom connu, présenté sans sa propre fiche parmi les candidats.
2. Le relecteur reçoit `lot.json` et `consigne.md`, **jamais `cle.json`**, et rend `verdicts.json`.
3. `importer-relecture-ecritures <dossier>` ajoute les noms acceptés au dictionnaire. Le recalcul suivant publie leurs citations.
4. Ranger `cle.json` et `verdicts.json` dans `relectures/<date>-ecritures/`.

### Tirage du 26 décembre 2026

250 citations tirées au hasard parmi les 15 880 publiées (150 sur toute la liste, 100 parmi celles ajoutées depuis le 25 décembre), mêlées à 30 leurres : 20 phrases de `ecarts.json`, 10 antennes locales présentées comme l'organisation nationale. Deux IA les ont relues chacune de son côté, sans savoir lesquelles étaient des leurres (`relectures/2026-12-26-tirage/verdicts.json`).

- Un leurre accepté sur 30 par l'une (Gemini), aucun par l'autre (Claude, trois « doute »).
- Deux vraies erreurs : « FAS » pour la Fédération des ascenseurs, et des actions « portées par les Chambres d'agriculture ».
- La recherche des erreurs du même genre dans toute la liste en a donné 46 : sigles partagés (FAS, AMF, ADLC, CNL), noms communs (« mouvement associatif »), source d'un autre amendement, organisation que l'auteur critique. La règle v4 et `ecarts.json` les corrigent sans toucher aux autres.

Un sigle partagé se règle dans `SIGLES_PARTAGES` (`citations-regle.ts`), d'après l'exposé entier.

## Citations à risque

`clair:citations` ne publie pas tout de suite une citation nouvelle dont l'organisation n'est nommée que par un sigle, ou dont la phrase est inhabituelle (`workers/garde-fou-regle.ts`) : elle attend dans `amendements_sources`, invisible (`motif_retrait` = `a_verifier`). Tous les trois jours, `clair:garde_fou_citations` la fait vérifier par Mistral (`workers/garde-fou-citations.ts`). Sans objection, elle est publiée ; sinon elle attend une relecture (`a_relire`). Les citations déjà publiées ne sont pas revérifiées.

1. `preparer-relecture-citations <dossier>` écrit `lot.json`, `consigne.md` et `cle.json`. Au moins un élément sur dix est un leurre, une phrase de `ecarts.json` avec son exposé. L'objection de Mistral n'est pas montrée.
2. Le relecteur reçoit `lot.json` et `consigne.md`, **jamais `cle.json`**, et rend `verdicts.json`. Un second relecteur, qui ne voit pas les verdicts du premier, relit tout ce qui est `juste`. En désaccord, on garde `faux`.
3. `importer-relecture-citations <dossier>` publie les citations justes et écarte les autres (`relue_fausse`). Le lot entier est refusé s'il est incomplet ou si plus de 10 % des leurres sont acceptés.
4. Ranger `cle.json` et `verdicts.json` dans `relectures/<date>-citations/`.

Mesures du 26 décembre 2026, `mistral-large-4-0` :

| Jeu | Citations | Publiées | Mises de côté |
| :--- | ---: | ---: | ---: |
| Vraies erreurs (les 46 du tirage, 63 lues dans `ecarts.json`) | 109 | 12 | 97 |
| Citations à risque déjà en ligne, tirées au hasard et jamais vues pendant la mise au point | 120 | 106 | 14 |

- Un tiers des citations sont à risque (5 103 sur 15 880). Deux des 109 erreurs ne le sont pas et passent sans vérification.
- Les consignes ont été mises au point sur les 109 erreurs : sur des erreurs nouvelles, le résultat peut être moins bon.
- Ce qui passe encore : une fédération citée comme membre d'une autre (« SNAP-CGT »), un nom commun, une simple préoccupation « rencontrée ».
- `mistral-small-2603` laisse passer plus de la moitié des erreurs.

## Nouveaux passages communs

`clair:concordances` cherche chaque semaine les passages communs aux déclarations et aux amendements (`workers/concordances-regle.ts`). Les nouveaux attendent dans `concordances`, sans verdict : l'API ne les sert pas.

1. `preparer-relecture-concordances <dossier>` écrit `lot.json`, `consigne.md` et `cle.json`. Au moins un élément sur dix est un leurre.
2. Le relecteur reçoit `lot.json` et `consigne.md`, **jamais `cle.json`**, et rend `verdicts.json`. Un second relecteur, qui ne voit pas les verdicts du premier, relit tout ce qui est `meme`. En désaccord, on garde `voisin`, sauf si une troisième lecture des deux textes lève le doute.
3. `importer-relecture-concordances <dossier>` pose les verdicts. Le lot entier est refusé s'il est incomplet ou si plus de 10 % des leurres sont acceptés.
4. Ranger `cle.json` et `verdicts.json` dans `relectures/<date>/` : un verdict ne se recalcule pas.

| Lot | Couples | Même mesure | Leurres acceptés | Relecteurs |
| :--- | ---: | ---: | ---: | :--- |
| `relectures/2026-12-24/` | 404 | 222 | 0 sur 56 | deux IA (Claude, puis Gemini sur tout ce qui est `meme`) ; 20 désaccords, dont 5 levés par une troisième lecture et 15 non publiés |

Rejouer un lot ne change rien : seuls les couples encore en attente, dont les deux textes n'ont pas bougé depuis, reçoivent un verdict.
