# Historique des 49.3 et motions de censure (1959-2017)

Les 88 recours à l'article 49, alinéa 3, leurs 51 motions de censure et les 55 motions spontanées de la Ve République jusqu'au 19 juin 2017, chargés une fois tandis que la synchronisation de nuit (`sync-bilan-gouvernement`) couvre la période depuis le 20 juin 2017.

## Source et licence

Deux listes officielles de l'Assemblée nationale, publiées en HTML (sans export structuré) :

- « Engagements de responsabilité du Gouvernement et motions de censure depuis 1958 » (article 49, alinéa 3) : <https://www.assemblee-nationale.fr/dyn/engagements_responsabilite-motions_censures/engagements-de-responsabilite-du-gouvernement-et-motions-de-censure-depuis-1958>
- « Motions de censure depuis 1958 » (article 49, alinéa 2) : <https://www.assemblee-nationale.fr/dyn/engagements_responsabilite-motions_censures/motions-de-censure-depuis-1958>

Données publiques de l'Assemblée nationale : réutilisation libre, avec mention de la source.

Pages HTML enregistrées le 14/12/2026, identifiées par leur empreinte :

| Fichier | sha256 |
| :--- | :--- |
| `engagements-49-3.html` | `868a5872e536e25c3b79e2bd6ac561cbedcfc3c7fea1b0e7738629fc6a6e1048` |
| `motions-49-2.html` | `000b198d849a4fea3b8abb9bf18af867aa30670610ed0bc9d54d1c6bc301c7e3` |

## Fichiers

| Fichier | Contenu | Écrit par |
| :--- | :--- | :--- |
| `engagements.json` | 88 recours au 49.3 (du 25/11/1959 au 20/07/2016) avec leurs 51 motions | `construire.ts` |
| `motions-spontanees.json` | 55 motions de censure spontanées (article 49, alinéa 2) | `construire.ts` |
| `liste-an.ts` | parseur HTML pur des deux listes et de leurs bilans par Premier ministre | à la main |
| `construire.ts` | construction des JSON, recoupement avec les bilans et validation | à la main |
| `corrections.ts` | corrections des listes publiées, avec leur preuve (Villepin 2005 → 2006) | à la main |
| `historique.ts` | types, période couverte et validation (`validerCensureHistorique`) | à la main |
| `fichiers.ts` | lecture des deux JSON embarqués au build | à la main |

Un objet par ligne dans les fichiers JSON, pour des différences lisibles d'une construction à l'autre.

## Identifiants

Chaque ligne historique porte une clé stable `cle` :

- `AN-49-3-<date>-<rang>` : engagement au titre de l'article 49, alinéa 3, où `<rang>` est le rang (à partir de 1) parmi les recours du même jour dans l'ordre de la page (exemple : `AN-49-3-1959-11-25-1`).
- `AN-49-3-<date>-<rang>-M<i>` : `i`-ième motion déposée en réponse à cet engagement (exemple : `AN-49-3-1959-11-25-1-M1`).
- `AN-49-2-<date de dépôt>-<rang>` : motion spontanée de l'article 49, alinéa 2, où `<rang>` est le rang (à partir de 1) parmi les motions déposées le même jour (exemple : `AN-49-2-1960-04-28-1`).

Ces clés servent au chargement différentiel par `sync-censure-historique`.

## Conventions

- **Période** : du 08/01/1959 (début du gouvernement Debré) au 19/06/2017 (veille de la 15e législature). Seules les lignes antérieures au 20/06/2017 sont retenues.
- **Adoption** : `adoptee` vaut `true` si et seulement si `pour >= majoriteRequise`. Une seule motion est adoptée sur la période : déposée le 02/10/1962 et votée le 04/10/1962 contre le gouvernement Pompidou I (280 voix pour, 241 requises).
- **Premier signataire** : pour une motion spontanée, la forme publiée « Nom Prénom (Grp.) » est remise dans l'ordre prénom-nom (« Raoul Bayou »). Le champ vaut `null` quand l'auteur est un groupe (« Groupe socialiste (49 membres) ») et pour toute motion en réponse à un 49.3 (sans auteur dans la liste).
- **Corrections** : appliquées dans `corrections.ts` avant le calcul des clés. La seule correction porte sur le recours de Villepin sur l'égalité des chances (publié au 10/02/2005, corrigé au 10/02/2006, preuve dans le fichier). Si la page publiée change et que la ligne n'est plus reconnue, la construction refuse d'écrire.
- **Deux écrivains disjoints** : la synchronisation de nuit (`sync-bilan-gouvernement`) ne lit, n'écrit et ne supprime que les recours reliés à un dossier AN et les motions reliées à un scrutin (depuis le 20/06/2017). La commande `sync-censure-historique` ne touche qu'aux lignes portant une `cle` (avant le 20/06/2017).

## Construire et charger

En local seulement, jamais en prod, sans accès base ni réseau :

```bash
pnpm --filter @clair/ingestion exec tsx src/sources/censure-historique/construire.ts \
  --engagements <engagements-49-3.html> --motions <motions-49-2.html>
```

Le script affiche l'empreinte sha256 des pages lues. Il refuse d'écrire si une ligne gardée présente une anomalie, si une correction ne reconnaît plus sa ligne, si un compte s'écarte du « Bilan par Premier ministre » publié sur chaque page, ou si `validerCensureHistorique` signale un défaut. Les tests (`historique.test.ts`) valident les fichiers en CI.

Chargement en base, à la main une fois (jamais la nuit) :

```bash
pnpm --filter @clair/ingestion exec tsx src/cli.ts sync-censure-historique [--dry-run] [--archive-an14 <Dossiers_Legislatifs_XIV.json.zip>]
```

L'option `--archive-an14` relie les 6 recours de Manuel Valls (14e législature) au dossier législatif du texte visé. Lancer d'abord avec `--dry-run`, puis sans `--dry-run`.
