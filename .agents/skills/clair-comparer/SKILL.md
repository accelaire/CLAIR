---
name: clair-comparer
description: Compare the current CLAIR site (apps/web) and the new one (apps/site) page by page with desktop and mobile screenshots, annotated differences and a browsable comparison page. Use when asked to screenshot the existing site, to compare both sites, to check that a screen still matches the current one, to record why a difference exists, or to regenerate the comparison page.
---

# CLAIR — comparer le site actuel et la bêta

Le résultat est une page, `index.html` : 89 pages du site, en ordinateur ou en mobile, côte à côte ou superposées avec un curseur. Chaque différence est entourée, numérotée et expliquée.

Toutes les commandes se lancent à la racine du dépôt. Le détail (format des notes, données, variables) est dans [README.md](README.md).

## 1. Lancer les deux sites sur les mêmes données

Trois terminaux. Les données sont fictives, jamais celles de la production.

```bash
node .agents/skills/clair-comparer/donnees-exemple/serveur.mjs 4399

export NEXT_PUBLIC_API_URL=http://127.0.0.1:4399        # site actuel
pnpm --filter @clair/web build && pnpm --filter @clair/web exec next start -p 3000

export API_URL=http://127.0.0.1:4399                    # bêta
pnpm --filter @clair/site build && pnpm --filter @clair/site exec next start -p 3010
```

## 2. Capturer

```bash
node .agents/skills/clair-comparer/capture.mjs                               # tout
node .agents/skills/clair-comparer/capture.mjs --only=scrutin,agenda         # quelques pages
node .agents/skills/clair-comparer/capture.mjs --sites=actuel --only=accueil # le site actuel seul
```

Navigateur absent : `pnpm exec playwright install chromium`, ou `CHROMIUM=<chemin>`.

## 3. Relire et noter

1. **Lire chaque PNG** recapturé, des deux côtés.
2. Un écart involontaire se corrige dans `packages/`, jamais dans `apps/web`.
3. Un écart voulu se note dans `notes.json` : avant, après, pourquoi, et le sélecteur qui l'entoure.

## 4. Générer la page

```bash
pnpm --filter @clair/storybook build && node .agents/skills/clair-comparer/stories.mjs   # composants, facultatif
node .agents/skills/clair-comparer/planche.mjs
```

Les réglages de la page (écran, vue, filtres) sont dans son adresse : un lien partagé rouvre la même vue.

## Règles

- `apps/web` est la référence et ne se modifie pas.
- Aucune idée de `idees-beta1.json` n'est reprise sans accord du mainteneur.
- Aucune image dans git.
