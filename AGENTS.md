# AGENTS.md — CLAIR

Instructions pour les agents de code (Codex, OpenCode, Copilot…). Claude Code lit `CLAUDE.md`, ignoré par git : un `CLAUDE.md` local peut importer ce fichier par une ligne `@AGENTS.md`.

## Le projet

CLAIR rend lisible l'activité du Parlement français (députés, sénateurs, scrutins, dossiers législatifs, amendements, lobbying) à partir des données ouvertes. Site : clair.vote ; documentation : docs.clair.vote. Projet associatif, **apartisan** : aucune opinion politique ne doit transparaître dans le code, les données ou les textes.

Monorepo pnpm 12 + Turbo. Deux fronts cohabitent pendant la migration :

- **`apps/site`** : le nouveau site (Next 16, React 19, Mantine 9), construit écran par écran sur `packages/*`, déployé sur beta.clair.vote. C'est là que se fait le travail front.
- **`apps/web`** : le site actuel (Next 14, Tailwind), en ligne sur clair.vote. **Il ne se modifie pas**, sauf correctif demandé explicitement.

Avant une tâche non triviale, lire la documentation dans `docs/` :
- `docs/01-guide/stack-technique.mdx` : architecture et choix techniques
- `docs/01-guide/guide-developpeur/contribution.mdx` : règles de contribution (elles priment sur ce fichier en cas de doute)
- `docs/02-donnees/` : modèle Prisma, sources, ingestion, qualité des données, enrichissement IA
- `docs/04-front/` : architecture du nouveau front, design system, catalogue des composants

## Où mettre quoi

### Nouveau front

| Besoin | Emplacement |
|---|---|
| Route du site | `apps/site/app/<route>/page.tsx` : `metadata`, chargement serveur (`apps/site/lib/api-server.ts`), puis l'écran ; rien d'autre |
| Écran | `packages/screens/src/<ecran-kebab>/` : `XxxScreen.tsx`, `params.ts` (état d'URL), `XxxScreen.module.css`, test, `fixtures.ts` (données fictives) |
| Composant réutilisable | `packages/ui/src/<catégorie>/<nom-kebab>/` (skill `clair-composant`), export dans `packages/ui/src/index.ts` |
| Story | à côté du composant (`Nom.stories.tsx`, skill `clair-story`) ; l'atelier `apps/storybook` n'a que sa configuration et l'introduction |
| Couleur, taille, rayon, ombre (token) | `packages/theme/src/tokens.ts`, puis `pnpm --filter @clair/theme generate` ; la doc et Storybook les lisent directement |
| Type d'une réponse de l'API | `packages/data/src/<domaine>.ts`, écrit à la main d'après les réponses relevées (pas généré depuis l'OpenAPI) |
| Accès aux données | `packages/api-client` (client HTTP, `useApiQuery`) |
| Configuration partagée (tsconfig, Vitest) | `packages/config` |
| Page de doc d'un composant | `docs/04-front/03-composants/<famille>/<nom-kebab>.mdx` (modèle : `badge.mdx`) |
| Architecture, design system | `docs/04-front/01-architecture/`, `docs/04-front/02-design-system/` |
| Test e2e du site | `e2e/site.*.spec.ts` ; route d'API simulée : `e2e/fake-api.mjs` |

### API, données, outillage

| Besoin | Emplacement |
|---|---|
| Route d'API | `apps/api/src/modules/<domaine>/` : `.controller.ts`, `.service.ts`, `.schema.ts` (Zod), tests à côté |
| Modèle de données | `apps/api/prisma/schema.prisma` + migration écrite à la main (voir « Pièges ») |
| Source open data / synchronisation | `services/ingestion/src/sources/<source>/` (un client par source, un test par parser) |
| Commande CLI d'ingestion | `services/ingestion/src/cli.ts` |
| Prompt ou enrichissement IA | `services/ingestion/src/llm/` |
| Contrôle de qualité des données | `services/ingestion/src/checks/` |
| Documentation | `docs/<NN-section>/*.mdx`, puis `pnpm docs:nav` |
| Note d'un changement notable (fragment) | `.changelog/<sujet>.md`, dans la même PR (skill `clair-changelog`, norme dans `docs/03-changelog/index.mdx`) |
| Page d'une version | `docs/03-changelog/vX-Y-Z.mdx`, seulement lors d'une version (`pnpm changelog:prepare`) |
| Version d'une dépendance du nouveau front | `catalog` de `pnpm-workspace.yaml` (skill `clair-deps`) |
| Skill d'agent | `.agents/skills/<nom>/SKILL.md` (`.github/skills` y pointe) |

Skills disponibles : `clair-react` (standards front), `clair-composant` (créer ou migrer un composant), `clair-story` (stories), `clair-verifier` (vérification et captures), `clair-comparer` (captures du site actuel et de la bêta, écarts notés, page de comparaison), `clair-deps` (dépendances à jour), `clair-changelog` (fragments et versions).

## Règles

- **Ordre de priorité** : demande explicite > guide de contribution > ce fichier > conventions du code existant. La configuration du dépôt (tsconfig, ESLint, CI) s'applique dans tous les cas.
- **TypeScript strict**, pas de `any`, pas de `as` qui masque une erreur ; `import type` pour les types.
- **Inspecter avant de modifier** : chercher si un composant (`packages/ui/src/index.ts`), un écran, un helper ou un service existe déjà. Pas de nouvelle dépendance sans le signaler explicitement.
- **Une tâche = un changement ciblé** : pas de refactor non lié, pas de reformatage de fichiers non touchés.
- **Libellés de l'interface, documentation, messages de commit et commentaires en français** ; identifiants de code en anglais ou français selon le fichier existant.
- **Distinguer la donnée officielle de la donnée calculée ou générée par IA** (résumés Mistral, positions, statistiques) : dans l'interface, la documentation et l'API.
- **Données** : ne jamais inventer de données parlementaires (les fixtures sont fictives et le disent) ; ne jamais écrire en base de production ; ne jamais lire ni afficher `.env`.
- **Accessibilité** (RGAA / WCAG AA) : HTML sémantique, nom accessible pour chaque contrôle, navigation au clavier, focus visible, jamais la couleur seule pour porter une information (vote, groupe, statut).
- **Nouveau front** (détail : skill `clair-react`) : aucun `next/*` dans `packages/` ; données via `@clair/api-client`, jamais de `fetch` direct dans un écran ; navigateur → proxy `/api/v1` de `apps/site`, qui porte le secret interne ; état de page dans l'URL (`parseXxxParams` / `xxxParamsOf`) ; aucune valeur visuelle en dur (`var(--clair-…)`, CSS modules, pas de Tailwind).
- **`apps/web`** (correctif seulement) : données navigateur via TanStack Query et `lib/api.ts`, serveur via `fetchFromApi` (`lib/api-server.ts`), filtres dans l'URL (`hooks/useUrlFilters.ts`).
- **API** : toute route a un schéma Zod ; la référence OpenAPI de la doc en est générée, ne jamais l'écrire à la main.
- **Documentation** : elle vit dans `docs/` (docs.clair.vote), pas dans le wiki GitHub. Un changement de comportement que `docs/` décrit met à jour la page concernée dans la même PR.
- **Versions** : une PR notable ajoute un fragment `.changelog/<sujet>.md` (skill `clair-changelog`), sinon sa description contient, seule sur sa ligne, `Journal : aucun` (pas de labels GitHub). Ne jamais monter une version, créer, pousser ou déplacer un tag, ni publier une GitHub Release sans demande explicite du mainteneur.

## Environnement

- **Node 24** (`.nvmrc`). Sous Node 20, `services/ingestion/src/utils/encodage.test.ts` échoue volontairement : `TextDecoder('latin1')` n'y décode pas en windows-1252 comme sous Node 24. Sous Node 18, la CLI d'ingestion plante au chargement de `undici`.
- **Un seul `.env`**, à la racine (copie de `.env.example`) ; `apps/api/.env` et `services/ingestion/.env` sont des liens symboliques vers lui (`docs/01-guide/guide-developpeur/demarrage-local.mdx`). Certaines variables de `.env.example` ne sont lues par aucun code : chercher dans le code avant de s'y fier.
- Sans `MISTRAL_API_KEY`, l'enrichissement IA est sauté sans erreur : un passage sans clé ne prouve rien sur l'IA.

## Modèle de données : ce qu'il faut savoir avant d'y toucher

Référence complète : `docs/02-donnees/modele-prisma.mdx` (dont « Ce que l'API n'expose pas »).

- **`Parlementaire` est une personne.** Il n'y a pas de modèle `Depute` : députés et sénateurs partagent la table et se distinguent par leurs mandats (`MandatParlementaire`, `Mandat`). `/deputes` et `/senateurs` sont deux vues sur la même table.
- **Le groupe politique est un attribut du mandat, jamais de la personne.** Un vote, une statistique ou un prompt IA qui porte sur le passé prend le groupe du mandat en cours à la date des faits, pas le groupe actuel. Les statistiques sont bornées aux périodes de mandat.
- **`GroupePolitique.nom` est le code figé par la source** (`UMP` pour Les Républicains, `SOC`, `LREM`) et sert de clé de rapprochement ; le libellé d'usage est `nomCourt`. Côté API, une extension Prisma (`apps/api/src/plugins/prisma.ts`) remplace `nom` par `nomCourt` à chaque lecture : comparer en SQL sur les colonnes, jamais sur un `nom` déjà lu.
- **Pas de comptes** : ni `User`, ni authentification. L'API est publique et en lecture seule.
- Les fonctions gouvernementales sont dans `MembreGouvernement`, pas dans les mandats parlementaires.
- Sénatoriales 2026 : résultats et mandats locaux se joignent aux candidatures par identifiants source stables, jamais par clé étrangère.
- **Un numéro n'est pas une clé.** Numéros de scrutin et d'amendement se répètent d'une chambre, d'une législature ou d'une lecture à l'autre, et les homonymes existent : tout rapprochement porte la chambre et la législature.

## API

- Tout est servi sous `/api/v1`, sauf `/health`, `/health/ready` et `/health/live`, à la racine (`/api/v1/health` répond 404). Swagger : `/docs`.
- `/search` interroge Postgres par Prisma : il n'y a pas de moteur de recherche dans la pile.

## Ingestion et sources

- La CLI (`services/ingestion/src/cli.ts`) compte bien plus de commandes que les scripts du `package.json` : `pnpm --filter @clair/ingestion exec tsx src/cli.ts <commande>`. Liste : `docs/02-donnees/commandes-cli.mdx`. `check-ia-quality` n'a pas de script.
- `pnpm ingestion:backfill` resynchronise députés et sénateurs ; il ne rattrape pas l'historique.
- Pas de file de messages : chaque commande s'exécute jusqu'au bout, la concurrence passe par `p-limit`.
- Les comptes rendus intégraux de la DILA ne publient plus rien depuis janvier 2026 ; les débats de séance de l'Assemblée viennent de syceron. La base LEGI de la DILA, elle, reste à jour.
- Le Sénat n'a pas d'open data pour les commissions, l'agenda et les débats : ces données sont lues sur son site HTML, dont la structure peut changer sans préavis.

## Pièges connus

- **Pas de rapprochement par sous-chaîne sur un texte libre.** Chercher `LR`, `SOC`, `UE` ou un nom de famille « n'importe où » dans un libellé a déjà attribué en masse des scrutins, des amendements et des thèmes au mauvais groupe ou au mauvais député. Rapprocher par identifiant (`auteurRef`, uid de la source) ou par mot entier.
- **Tri total.** Un `ORDER BY` qui pagine, ou qui désigne « le dernier » ou « le majoritaire », se termine par une colonne unique ; sinon les pages sautent des lignes et les ex æquo tombent au hasard d'une exécution à l'autre.
- **Une passe « compléter si `IS NULL` » ne corrige rien** : elle fige les erreurs passées. Un rattachement corrigé se rejoue aussi sur les lignes déjà remplies.
- **Prisma** : `_count` sur une relation agrège toute la table liée à chaque appel ; `set` sur une relation plusieurs-à-plusieurs efface puis réinsère tous les liens et date le parent à chaque passage (passer par `alignerLiens`, `services/ingestion/src/utils/synchro-differentielle.ts`). Dans une requête SQL brute écrite en chaîne JS, l'antislash d'une regex Postgres se double (`\\s`), sinon elle ne trouve rien, sans erreur.
- **`sourceData`** (blob brut de la source) ne sort jamais dans une réponse de liste.
- **IA** : le prompt ne reçoit que des faits sourcés ; aucun calcul (âge, durée) n'est demandé au modèle ; une abstention en bloc est une position ; un champ réécrit par le modèle n'entre pas dans le hash de contenu, sinon tout le corpus est régénéré à chaque passage.
- `pnpm db:migrate` ne fonctionne pas sur ce dépôt : une migration s'écrit à partir d'un `prisma migrate diff` relu, et une nouvelle table reçoit son trigger `updated_at` (`apps/api/prisma/triggers.sql`). `pnpm db:push` (qui enchaîne `db:triggers`) sert à créer une base locale **vide** ; sur une base existante, ne lancer ni `db:push` ni `db:migrate` sans demande explicite.
- **Type-check en CI** : `pnpm type-check` (api, web, ingestion et scripts) et le job `front` (`packages/*`, `apps/storybook`, `apps/site`) doivent rester à zéro erreur. Installé avec `node-linker=hoisted`, `apps/web` voit deux `@types/react` et signale de fausses erreurs : vérifier avec l'installation par défaut de pnpm, celle de la CI.
- **Deux outils de format** : Biome (`pnpm check`, `pnpm fix`) couvre `packages/*`, `apps/site`, `apps/storybook`, `scripts/changelog`, `e2e` et les fichiers de configuration racine (`biome.jsonc`) ; ESLint (`pnpm lint`) garde `apps/web`, `apps/api`, `services/ingestion`, `scripts/*.ts` et `apps/api/prisma`. Il n'y a pas de Prettier : ne pas reformater un fichier en entier. Ne pas reformater un fichier de l'un avec l'autre.
- **pnpm 12** :
  - toute commande `pnpm add`, `pnpm update` ou `pnpm install` qui réécrit le lockfile peut relancer une résolution complète, qui fait bouger des versions indirectes de `apps/web`, de l'API ou de l'ingestion : **toujours relire `git diff pnpm-lock.yaml`** et n'y garder que ce que la tâche demande ;
  - `hoistPattern` (`pnpm-workspace.yaml`) ne hisse ni `lucide-react` ni `@types/react(-dom)`, présents en deux versions (React 18 pour `apps/web`, React 19 pour le nouveau front) : ne pas retirer ces exclusions ;
  - `packageExtensions` donne `@types/react` 18 en pair facultatif à des bibliothèques d'`apps/web`, **à leur version exacte** : si l'une d'elles change de version, l'extension ne s'applique plus et le build d'`apps/web` peut casser ;
  - `allowBuilds` liste les seuls scripts d'installation autorisés ; `minimumReleaseAge` refuse une version publiée depuis moins d'un jour ;
  - hors ligne, `pnpm install --frozen-lockfile --offline` échoue sur la vérification du lockfile s'il a changé et que les métadonnées du registre ne sont pas en cache.
- `apps/web` n'a pas de tests : vérifier une modification de l'interface par un build et dans le navigateur.
- Le thème de la doc (`docs/zudoku.config.tsx`) lit les tokens de `@clair/theme` : il n'y a plus de couleur à recopier. Les couleurs d'`apps/web` (`globals.css`, `tailwind.config.ts`) sont indépendantes et ne se modifient pas.
- Le build de la doc télécharge la spécification OpenAPI de l'API de production (`docs/scripts/export-openapi-spec.mjs`) ; les tests e2e du site n'en ont pas besoin (`--project=site`).
- Le build d'`apps/web` prérend `/sitemap.xml` contre l'API (`API_URL`, `CLAIR_INTERNAL_SECRET`). Celui d'`apps/site` ne dépend pas de l'API.

## Vérifier avant de rendre la main

```bash
pnpm check                                       # Biome (nouveau front, outillage)
pnpm lint                                        # ESLint (apps/web, apps/api, ingestion, scripts)
pnpm type-check                                  # tous les workspaces et scripts, comme la CI
pnpm --filter <workspace touché> test            # api, ingestion, packages/* (pnpm test : tous)
pnpm --filter <workspace touché> test:coverage   # packages/* : couverture sous son seuil = échec
pnpm --filter @clair/storybook test:stories      # si packages/ui ou packages/screens change
pnpm --filter @clair/site build && pnpm test:e2e --project=site   # si apps/site ou packages/screens change
pnpm --filter @clair/web build                   # si apps/web change
pnpm docs:nav && pnpm docs:validate              # si docs/ change
pnpm docs:erd                                    # si le schéma Prisma change
pnpm changelog:test                              # si scripts/changelog change
pnpm --filter @clair/ingestion check-quality     # si ingestion / rattachement / IA change (base remplie)
pnpm --filter @clair/ingestion exec tsx src/cli.ts check-ia-quality   # si l'enrichissement IA change
pnpm changelog:check                             # fragment de la PR, si elle est notable
```

Signaler toute commande qui n'a pas pu être lancée, et pourquoi.

## Git

- **Ne jamais commiter ni pousser sans demande explicite du mainteneur**, à chaque fois : une autorisation donnée pour un commit ne vaut pas pour les suivants. Les modifications restent dans l'arbre de travail tant qu'il ne l'a pas demandé.
- Pas de branches ni de worktrees de travail laissés derrière soi : un agent qui en crée les supprime une fois son travail repris.
- Branche depuis `master` : `feat/…`, `fix/…`, `docs/…`, `chore/…`.
- Conventional Commits **en français**, vérifiés par commitlint au commit (lefthook, `commitlint.config.cjs`) : `type(portée): description`, sans point final.
  - Types acceptés : `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
  - Portée libre mais en usage : `site`, `ui`, `theme`, `data`, `storybook`, `front`, `web`, `api`, `ingestion`, `ia`, `db`, `docs`, `repo`, `changelog`, ou un domaine (`senat`, `senatoriales`, `scrutins`…).
  - Sujets longs acceptés.
- Lefthook formate aussi les fichiers indexés avec Biome avant chaque commit (hooks installés par `pnpm install`).
- Une PR fait une chose ; un changement visuel est accompagné de captures.
- **Aucune attribution d'IA** dans les commits ni dans les PR : pas de ligne `Co-Authored-By` au nom d'un assistant ou d'un modèle (Claude, Copilot…), pas de lien de session, pas de mention « Generated with ». Le commit est signé par la personne qui contribue, et elle en répond.
