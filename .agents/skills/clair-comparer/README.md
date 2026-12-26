# Comparer le site actuel et la bêta : le détail

Une capture par page et par site, en ordinateur (1440 px) et en mobile (390 px, @2x), page entière. La marche à suivre est dans [SKILL.md](SKILL.md).

## Fichiers

| Fichier | Rôle |
|---|---|
| `pages.mjs` | Les pages capturées et leurs adresses |
| `capture.mjs` | Prend les captures, pose les repères, mesure l'écart |
| `notes.json` | Ce qui diffère, page par page, et pourquoi |
| `idees-beta1.json` | Les bonnes idées de la première bêta, à décider |
| `planche.mjs` | Génère `index.html`, la page de comparaison |
| `stories.mjs` | Captures des composants de Storybook |
| `donnees-exemple/` | API de données fictives, commune aux deux sites |

Les images, `index.html` et les mesures sont générés et ignorés par git.

Le préfixe d'un dossier suit le menu : 0 accueil, 1 et 2 parlementaires et gouvernements, 3 et 4 votes et textes, 5 travaux, 6 lobbying, 7 sénatoriales, 8 et 9 pages éditoriales. Au-delà de 16 000 px, une capture est découpée en tuiles (`beta-desktop-1.png`, `-2.png`…), dix au plus.

## Les notes

```json
"30-scrutins-liste": {
  "titre": "Liste des scrutins",
  "reperes": [
    {
      "vue": "desktop | mobile | les deux",
      "selecteur": "sélecteur Playwright, dans la bêta",
      "avant": "ce que montre le site actuel",
      "apres": "ce que montre la bêta",
      "pourquoi": "la raison",
      "type": "accessibilite | technique | donnee | correction | choix"
    }
  ]
}
```

- `reperes: []` : page relue, sans différence voulue. Page sans fiche : « À relire ».
- `voir` : pour un onglet, la fiche qui décrit le haut de la page.
- `00-commun` : ce qui change sur toutes les pages, dit une seule fois, sans sélecteur.
- `beta1` : ce que la première version de la bêta avait de particulier, avec une `suite` : `revenu` (de nouveau comme le site actuel), `garde` ou `reprendre` (à décider) ; `"absente"` si la page n'existait pas.
- Un repère introuvable fait échouer la capture : une note ne peut pas décrire un élément qui n'existe plus.
- `ecart.json` donne la part de pixels différents. C'est un indice pour choisir quoi relire, pas une note : un texte décalé d'une ligne le fait monter.

## Les données

Les deux sites tournent contre la même API de données fictives (`donnees-exemple/serveur.mjs`) : élus, scrutins, textes et organisations inventés. Un écart vient donc de l'interface, jamais des données. Next garde les réponses en cache : après un changement de ces données, vider `.next/cache/fetch-cache` des deux sites et les relancer.

## La première bêta

La page de comparaison peut montrer une troisième colonne, la première version de la bêta. Son code n'est plus dans la branche : sans ses captures, la page n'a que deux colonnes. Avec une copie de ce code servie sur le port 3020 et `serveur.mjs 4398 --beta1`, lancer `capture.mjs --sites=beta1`.

## Variables d'environnement

`ACTUEL_URL`, `BETA_URL` et `BETA1_URL` (adresses des sites), `CHROMIUM` (chemin d'un Chromium déjà installé), `EXEMPLES` (fichier JSON qui remplace `donnees-exemple/exemples.json`).
