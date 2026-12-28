import { REGLE_SORT_DU_TEXTE } from './sort-du-texte.js';
import { libelleArticle, type ArticleConstitution } from './articles-constitution.js';


/**
 * Statut du sujet, énoncé en toutes lettres pour le modèle.
 *
 * La valeur brute de la colonne est ambiguë à la lecture : `promulgue` se laisse
 * comprendre comme « promulgation », donc comme une étape en cours. Le modèle
 * écrivait ainsi « le texte est en cours de promulgation » pour des lois déjà
 * publiées, et deux régénérations successives ont reproduit la même phrase — le
 * contrôle qualité la signale, à juste titre.
 *
 * Chaque statut est donc accompagné de ce qu'il implique de la procédure :
 * terminée ou non. C'est précisément ce dont le résumé doit rendre compte.
 */
const STATUTS_SUJET: Record<string, string> = {
  promulgue: 'promulgué — la loi est définitivement adoptée et publiée, la procédure est CLOSE',
  rejete: 'rejeté — le texte n’a pas été adopté, la procédure est CLOSE',
  adopte: 'adopté — voté par le Parlement, la promulgation reste à venir',
  caduc: 'caduc — la procédure s’est arrêtée sans vote final',
  retire: 'retiré — le texte a été retiré par son auteur',
  en_cours: 'en cours d’examen — la procédure n’est pas terminée',
};

// =============================================================================
// Prompts FR pour l'enrichissement IA des entités parlementaires
// =============================================================================

export const SYSTEM_PROMPT = `Tu es un vulgarisateur parlementaire expert. Tu expliques les décisions de l'Assemblée nationale et du Sénat en français clair et accessible pour un citoyen non-expert.

Règles :
- Sois factuel, neutre et concis.
- N'utilise pas de jargon juridique sans l'expliquer.
- Ne prends pas parti politiquement.
- Réponds en texte brut, sans markdown ni bullet points.
- 1 à 3 phrases maximum.
- N'affirme que ce que le contexte permet d'établir : ne déduis jamais l'objet
  d'un article de son numéro.
- Ne décris jamais de mémoire un article de la Constitution : seulement avec
  l'explication fournie, s'il y en a une.
- Ne commente jamais ce qui manque dans le contexte. Écris ce que tu sais, et
  rien sur ce que tu ignores : le lecteur ne doit pas lire tes limites.
${REGLE_SORT_DU_TEXTE}`;

export const SYSTEM_PROMPT_DOSSIER = `Tu es un analyste parlementaire expert. Tu résumes les dossiers législatifs et analyses les positions des groupes politiques de manière factuelle et accessible.

Règles :
- Sois factuel, neutre et pédagogue.
- N'utilise pas de jargon juridique sans l'expliquer.
- Ne prends pas parti politiquement.
- Réponds en texte brut, sans markdown.
- Analyse les positions des groupes à partir de leurs votes et actions concrètes.
- Ne décris jamais de mémoire un article de la Constitution : seulement avec
  l'explication fournie, s'il y en a une.
${REGLE_SORT_DU_TEXTE}`;

export const SYSTEM_PROMPT_SUJET = `Tu es un analyste parlementaire expert. Tu synthétises les sujets législatifs cross-chambre (Assemblée nationale et Sénat) pour les rendre accessibles aux citoyens.

Règles :
- Sois factuel, neutre et pédagogue.
- N'utilise pas de jargon juridique sans l'expliquer.
- Ne prends pas parti politiquement.
- Réponds en texte brut, sans markdown.
- Distingue clairement le résumé factuel des enjeux politiques.
${REGLE_SORT_DU_TEXTE}`;

// =============================================================================
// SCRUTINS
// =============================================================================

interface ScrutinPromptData {
  titre: string;
  sort: string;
  typeVote: string;
  /**
   * Chambre du vote. Absente, le modèle prenait tout vote pour un vote des
   * députés : le 7 octobre 2026, 1 664 des 4 775 résumés de scrutins du Sénat
   * commençaient par « Les députés ont… ».
   */
  chambre?: 'assemblee' | 'senat' | 'congres' | null;
  objetLibelle?: string | null;
  tags?: string[];
  dossierTitre?: string | null;
  amendements?: { numero: string; exposeSommaire?: string | null; dispositif?: string | null }[];
  /**
   * Texte de l'article sur lequel porte le scrutin, quand on le connaît.
   *
   * C'est la pièce qui manquait : sans elle, un scrutin « l'article 15 de la
   * PPL … » n'offrait au modèle que le numéro de l'article, et il en inventait
   * le contenu (retour utilisateur sur le scrutin 2076, où le résumé décrivait
   * les critères d'accès à l'aide à mourir quand l'article 15 crée la
   * commission de contrôle).
   */
  article?: { numero: string; libelle: string; contenu: string } | null;
  /** Le vote porte sur l'article lui-même, et non sur un amendement le visant. */
  porteSurArticleEntier?: boolean;
  /** Articles de la Constitution cités par le titre, avec l'explication du site (#149). */
  articlesConstitution?: ArticleConstitution[];
}

/**
 * Ce que disent les articles de la Constitution cités, tel que le site
 * l'explique. Sans cela le modèle les décrivait de mémoire, et se trompait :
 * « l'article 34-1, qui encadre le suivi des finances publiques ».
 */
export function blocConstitution(articles: ArticleConstitution[] | undefined): string[] {
  if (!articles || articles.length === 0) return [];
  return [
    "\n--- Articles de la Constitution cités, et ce qu'ils disent (fait foi) ---",
    ...articles.map((a) => `${libelleArticle(a)} (${a.objet}) : ${a.explication}`),
    "Si tu évoques un de ces articles, décris-le d'après cette explication, sans rien y ajouter.",
  ];
}

/**
 * Plafond du texte d'article injecté.
 *
 * Les articles vont de 200 à 7 400 caractères. Tronquer haut garde le
 * dispositif complet dans l'immense majorité des cas, sans faire exploser le
 * coût sur les quelques articles-fleuves (codes réécrits en bloc).
 */
const MAX_ARTICLE_CHARS = 6000;

/**
 * Portée d'une motion de censure, que le modèle ignorait : « la motion est
 * rejetée, le projet de loi de finances pour 2025 poursuit son examen
 * normalement », alors que le rejet d'une motion déposée sur un 49.3 vaut
 * adoption du texte. Seules les voix POUR sont décomptées et publiées.
 */
export function porteeMotionDeCensure(titre: string): string | null {
  if (!/motion de censure/i.test(titre)) return null;
  const regle = /alin[ée]a\s*3/i.test(titre)
    ? 'motion déposée après un engagement de responsabilité (article 49, alinéa 3) : rejetée, le texte est considéré comme adopté sans vote ; adoptée, le Gouvernement est renversé et le texte rejeté'
    : 'motion de censure spontanée (article 49, alinéa 2) : elle ne porte sur aucun texte ; adoptée, elle renverse le Gouvernement, rejetée, il reste en place';
  return `Nature : ${regle}. Seules les voix POUR la motion sont décomptées et publiées : un député qui ne l'a pas votée n'a pas « voté contre », et on ne connaît ni les voix contre ni les abstentions.`;
}

type MotionVoix = { date: Date; titre: string; sort: string; pourParGroupe: { nom: string; pour: number }[] };

/**
 * Phrase des voix sur les motions de censure, calculée et non générée. Même
 * avec la liste des groupes qui n'avaient pas voté la motion, le modèle leur
 * prêtait d'un tirage à l'autre une opposition ou un vote « contre » (le RN sur
 * la motion du PLF 2025), voire faisait « rejeter » la motion par LFI qui
 * l'avait déposée. Les voix pour étant les seules publiées, la phrase s'écrit
 * sans le modèle.
 */
export function phraseMotionsCensure(motions: MotionVoix[]): string {
  return motions.map((m) => {
    const date = m.date.toISOString().slice(0, 10).split('-').reverse().join('/');
    const voix = m.pourParGroupe.map((g) => `${g.nom} (${g.pour})`).join(', ');
    const issue = m.sort === 'adopte' ? 'adoptée' : 'rejetée';
    return voix
      ? `Motion de censure du ${date}, ${issue} : ont voté pour ${voix}. Les autres groupes ne l'ont pas votée ; seules les voix pour sont publiées.`
      : `Motion de censure du ${date}, ${issue} : aucune voix pour n'est publiée.`;
  }).join(' ');
}

/**
 * Sépare RÉSUMÉ et POSITIONS d'une réponse de dossier. Le modèle n'écrit pas
 * toujours la ligne exacte demandée : « ---POSITIONS--- », « ---\nPOSITIONS »,
 * « POSITIONS --- » ont été observés le même jour. Sans séparateur reconnu, tout
 * ce qui suit le premier paragraphe compte comme POSITIONS.
 */
export function separerResumePositions(reponse: string): { resume: string; positions: string } {
  const sep = /\n*(?:-{3}\s*POSITIONS\s*(?:-{3})?|POSITIONS\s*-{3})[ \t]*\n*/i;
  const m = sep.exec(reponse);
  if (m) {
    return { resume: reponse.slice(0, m.index).replace(/\n*-{3}\s*$/, ''), positions: reponse.slice(m.index + m[0].length) };
  }
  const paragraphes = reponse.split(/\n{2,}/);
  return { resume: paragraphes[0] ?? '', positions: paragraphes.slice(1).join('\n\n') };
}

/**
 * Partie POSITIONS d'un dossier à motions : retire les phrases du modèle qui
 * parlent d'une motion de censure, puis ajoute la phrase calculée.
 */
export function positionsAvecMotions(positions: string, motions: MotionVoix[]): string {
  if (motions.length === 0) return positions;
  const paragraphes = positions.split(/\n{2,}/).map((p) =>
    p.split(/(?<=[.!?])\s+/).filter((phrase) => !/motion de censure|la motion\b/i.test(phrase)).join(' ').trim(),
  ).filter(Boolean);
  return [...paragraphes, phraseMotionsCensure(motions)].join('\n\n');
}

export function buildScrutinResumePrompt(data: ScrutinPromptData): string {
  const parts: string[] = [
    `Titre du scrutin : ${data.titre}`,
    `Résultat : ${data.sort === 'adopte' ? 'Adopté' : 'Rejeté'}`,
    `Type : ${data.typeVote}`,
  ];
  const motion = porteeMotionDeCensure(data.titre);
  if (motion) parts.push(motion);
  if (data.chambre === 'senat') {
    parts.push('Chambre : Sénat. Ce sont les SÉNATEURS qui ont voté : ne parle jamais des députés comme auteurs de ce vote.');
  } else if (data.chambre === 'congres') {
    parts.push('Chambre : Congrès du Parlement. Ce sont les députés ET les sénateurs, réunis à Versailles, qui ont voté : ne parle jamais des seuls députés ni des seuls sénateurs.');
  } else if (data.chambre === 'assemblee') {
    parts.push('Chambre : Assemblée nationale. Ce sont les députés qui ont voté.');
  }

  if (data.objetLibelle) {
    parts.push(`Objet : ${data.objetLibelle}`);
  }
  // `tags` n'est plus transmis : mots-clés cherchés en sous-chaîne, « europe »
  // y est faux à 95 % (via « ue »), et le modèle en tirait « un sujet lié à
  // l'Europe » sur l'IVG ou la chaîne pénale.
  if (data.dossierTitre) {
    parts.push(`Dossier législatif : ${data.dossierTitre}`);
  }
  parts.push(...blocConstitution(data.articlesConstitution));

  // Inclure le contenu des amendements votés (exposé sommaire = explication du "pourquoi")
  if (data.amendements && data.amendements.length > 0) {
    for (const amdt of data.amendements.slice(0, 3)) {
      const amParts: string[] = [`\nAmendement n°${amdt.numero} :`];
      if (amdt.exposeSommaire) {
        const expose = amdt.exposeSommaire.length > 1500
          ? amdt.exposeSommaire.slice(0, 1500) + '...'
          : amdt.exposeSommaire;
        amParts.push(`Exposé sommaire : ${expose}`);
      }
      if (amdt.dispositif) {
        const dispositif = amdt.dispositif.length > 500
          ? amdt.dispositif.slice(0, 500) + '...'
          : amdt.dispositif;
        amParts.push(`Dispositif : ${dispositif}`);
      }
      parts.push(amParts.join('\n'));
    }
  }

  // Le texte de l'article est placé APRÈS les amendements : pour un vote sur
  // amendement, on veut que le modèle lise d'abord ce que l'amendement change,
  // puis le texte dans lequel ce changement s'inscrit.
  if (data.article) {
    const contenu =
      data.article.contenu.length > MAX_ARTICLE_CHARS
        ? data.article.contenu.slice(0, MAX_ARTICLE_CHARS) + '…'
        : data.article.contenu;
    const entete = data.porteSurArticleEntier
      ? `\nTexte de l'${data.article.libelle.toLowerCase()}, tel que soumis au vote :`
      : `\n${data.article.libelle} du texte, que cet amendement vise :`;
    parts.push(entete, contenu);
  }

  // La consigne dépend de ce qu'on a pu fournir : demander « quel impact
  // concret » sans donner le texte revient à demander une invention.
  if (data.article && data.porteSurArticleEntier) {
    parts.push(
      '',
      "Explique en 1 à 3 phrases simples ce que dit cet article et quel impact concret il peut avoir pour les citoyens. Appuie-toi sur le texte fourni, sans extrapoler au-delà."
    );
  } else if (data.article) {
    parts.push(
      '',
      "Explique en 1 à 3 phrases simples ce que cet amendement change dans l'article, et ce que ce changement implique concrètement. Appuie-toi sur le texte fourni, sans extrapoler au-delà."
    );
  } else {
    parts.push(
      '',
      // « ce que cela implique pour la suite du parcours » faisait inventer la
      // suite : « le texte doit encore être examiné au Sénat », écrit sur des
      // votes… du Sénat. Le modèle ne connaît pas les étapes suivantes.
      "Explique en 1 à 3 phrases simples ce qui a été voté et sa portée. Tiens-toi à ce qu'établissent le libellé, le dossier et le résultat. N'annonce aucune étape à venir du parcours législatif : tu ne la connais pas."
    );
  }

  return parts.join('\n');
}

// =============================================================================
// DOSSIERS LÉGISLATIFS
// =============================================================================

interface GroupePosition {
  nom: string;
  slug: string;
  /** Intitulé complet du groupe. Sans lui le modèle développe le sigle de
   *  mémoire et se trompe (UDDPLR rendu « Union des démocrates et
   *  indépendants » au lieu d'« Union des droites pour la République »). */
  nomComplet?: string | null;
  pour: number;
  contre: number;
  abstention: number;
  orientation?: string | null;
  /**
   * Chambre des votes, renseignée pour un sujet qui réunit des votes des deux
   * chambres : « SOC » y désigne alors deux groupes distincts, celui de
   * l'Assemblée et celui du Sénat.
   */
  chambre?: 'assemblee' | 'senat' | null;
}

interface VoteArticle {
  article: string;
  sort: string;
  chambre?: 'assemblee' | 'senat' | null;
  groupes: GroupePosition[];
}

const NOM_CHAMBRE = { assemblee: 'Assemblée nationale', senat: 'Sénat' } as const;

interface DossierPromptData {
  titre: string;
  titreCourt?: string | null;
  chambre?: 'assemblee' | 'senat' | null;
  procedureLibelle?: string | null;
  etat?: string | null;
  /** Décisions datées de la navette (`parcoursDossier`), connues pour les dossiers AN. */
  parcours?: string[];
  /** Motions de censure du dossier, avec les seules voix POUR par groupe. */
  motionsCensure?: { date: Date; titre: string; sort: string; pourParGroupe: { nom: string; pour: number }[] }[];
  scrutinsResumes: {
    titre: string; sort: string; typeVote: string; resumeIA?: string | null;
    date?: Date | null; chambre?: string | null;
  }[];
  positionsEnsemble: GroupePosition[];
  votesArticles: VoteArticle[];
  amendementsClefs: { numero: string; exposeSommaire?: string | null; auteurLibelle?: string | null; sort?: string | null }[];
  /** Articles de la Constitution cités par les titres des votes du prompt (#149). */
  articlesConstitution?: ArticleConstitution[];
}

function formatGroupePosition(g: GroupePosition): string {
  const total = g.pour + g.contre + g.abstention;
  if (total === 0) return `${g.nom} : aucun vote exprimé`;

  // L'abstention est une position, pas une absence de position : quand elle
  // domine le groupe, elle prime sur le ratio pour/contre des rares voix
  // exprimées. Sans ça un groupe à 0 pour / 1 contre / 12 abstentions était
  // annoncé « Très opposé » au modèle.
  const expressed = g.pour + g.contre;
  let tendency: string;
  if (expressed === 0) {
    tendency = 'Abstention totale';
  } else if (g.abstention > expressed) {
    // Strictement supérieur. À égalité (ex. 15 pour / 0 contre / 15
    // abstentions) l'abstention ne domine pas, et le libellé ferait écrire au
    // modèle que le groupe s'est abstenu alors que toutes ses voix exprimées
    // étaient favorables.
    tendency = 'Abstention majoritaire';
  } else {
    const pctPourExpr = (g.pour / expressed) * 100;
    if (pctPourExpr >= 70) tendency = 'Très favorable';
    else if (pctPourExpr >= 55) tendency = 'Plutôt favorable';
    else if (pctPourExpr <= 30) tendency = 'Très opposé';
    else if (pctPourExpr <= 45) tendency = 'Plutôt opposé';
    else tendency = 'Divisé';
  }

  const orientationLabel = g.orientation ? ` [${g.orientation.replace(/_/g, ' ')}]` : '';
  const nomAffiche = g.nomComplet && g.nomComplet !== g.nom ? `${g.nom} (${g.nomComplet})` : g.nom;
  return `${nomAffiche}${orientationLabel} : ${g.pour} pour, ${g.contre} contre, ${g.abstention} abstention → ${tendency}`;
}

/** Position dominante d'un groupe, `null` si aucune voix ou si ex æquo. */
function positionDominante(g: GroupePosition): 'POUR' | 'CONTRE' | 'ABSTENTION' | null {
  const max = Math.max(g.pour, g.contre, g.abstention);
  if (max === 0) return null;

  // Ex æquo ⇒ aucune position dominante. Départager par l'ordre des tests
  // ferait d'un groupe à 5 pour / 5 contre un groupe « POUR », que
  // `formatDivergences` transmettrait ensuite au modèle comme un fait à ne pas
  // contredire. Mieux vaut taire une divergence que d'en publier une fausse.
  // Même règle que le badge de dissidence côté API.
  if ([g.pour, g.contre, g.abstention].filter(n => n === max).length > 1) return null;

  if (g.abstention === max) return 'ABSTENTION';
  return g.pour === max ? 'POUR' : 'CONTRE';
}

/** Coupe un libellé de scrutin à une longueur lisible. */
function articleCourt(titre: string): string {
  const cut = titre.slice(0, 70).trim();
  return cut.length < titre.length ? `${cut}…` : cut;
}

/**
 * Divergences entre le vote d'un groupe sur l'ensemble et ses votes article par
 * article. Le calcul est fait ICI plutôt que délégué au modèle : livré aux
 * seules lignes chiffrées, il concluait « le groupe X a voté pour tous les
 * articles » alors que X s'était abstenu en bloc sur l'un d'eux.
 */
function formatDivergences(positionsEnsemble: GroupePosition[], votesArticles: VoteArticle[]): string[] {
  if (positionsEnsemble.length === 0 || votesArticles.length === 0) return [];

  // Un groupe se repère par son sigle ET sa chambre : indexé sur le seul sigle,
  // le SOC du Sénat écrasait celui de l'Assemblée, et les votes par article de
  // l'un étaient comparés au vote sur l'ensemble de l'autre.
  const cle = (g: { nom: string; chambre?: string | null }) => `${g.nom}|${g.chambre ?? ''}`;
  const ensembleParGroupe = new Map(positionsEnsemble.map(g => [cle(g), { g, pos: positionDominante(g) }]));
  const lignes: string[] = [];

  for (const [k, { g: groupe, pos: posEnsemble }] of ensembleParGroupe) {
    if (!posEnsemble) continue;
    const ecarts: string[] = [];

    for (const va of votesArticles) {
      const g = va.groupes.find(x => cle({ nom: x.nom, chambre: x.chambre ?? va.chambre }) === k);
      if (!g) continue;
      const posArticle = positionDominante(g);
      if (posArticle && posArticle !== posEnsemble) {
        ecarts.push(`${posArticle} sur « ${articleCourt(va.article)} »`);
      }
    }

    if (ecarts.length > 0) {
      const nom = groupe.chambre ? `${groupe.nom} (${NOM_CHAMBRE[groupe.chambre]})` : groupe.nom;
      lignes.push(`${nom} : ${posEnsemble} sur l'ensemble, MAIS ${ecarts.join(' ; ')}`);
    }
  }

  if (lignes.length === 0) {
    return ['Aucune : chaque groupe a tenu la même position sur l\'ensemble et sur les articles fournis.'];
  }
  return lignes;
}

export function buildDossierResumePrompt(data: DossierPromptData): string {
  const chambreLabel = data.chambre === 'senat' ? 'Sénat' : data.chambre === 'assemblee' ? 'Assemblée nationale' : null;
  const parts: string[] = [
    `Dossier : ${data.titre}`,
  ];

  if (chambreLabel) {
    parts.push(`Chambre : ${chambreLabel}`);
  }
  if (data.titreCourt) {
    parts.push(`Titre court : ${data.titreCourt}`);
  }
  if (data.procedureLibelle) {
    parts.push(`Procédure : ${data.procedureLibelle}`);
  }
  if (data.etat) {
    parts.push(`État : ${STATUTS_SUJET[data.etat] ?? data.etat}`);
  }

  // La navette datée : sans elle le modèle supposait l'ordre habituel (AN puis
  // Sénat) et inventait des étapes, cf. `parcoursDossier`.
  if (data.parcours && data.parcours.length > 0) {
    parts.push('\n--- Parcours officiel (décisions datées, dans l\'ordre — fait foi) ---');
    parts.push(...data.parcours);
  }

  // Scrutins clés avec leurs résumés IA, datés et situés.
  if (data.scrutinsResumes.length > 0) {
    parts.push('\n--- Votes clés ---');
    for (const s of data.scrutinsResumes) {
      const contexte = [
        s.typeVote,
        s.sort === 'adopte' ? 'Adopté' : 'Rejeté',
        ...(s.date ? [s.date.toISOString().slice(0, 10).split('-').reverse().join('/')] : []),
        ...(s.chambre ? [s.chambre === 'senat' ? 'Sénat' : s.chambre === 'congres' ? 'Congrès du Parlement' : 'Assemblée nationale'] : []),
      ].join(', ');
      parts.push(`[${contexte}] ${s.resumeIA ?? s.titre}`);
    }
  }

  if (data.motionsCensure && data.motionsCensure.length > 0) {
    parts.push('\n--- Motions de censure (seules les voix POUR sont publiées) ---');
    // Une ligne par fait : « rejetée — … — Voix pour : LFI-NFP 71 » sur une même
    // ligne faisait écrire au modèle que LFI avait « rejeté » la motion qu'elle
    // avait déposée et votée.
    for (const m of data.motionsCensure) {
      const date = m.date.toISOString().slice(0, 10).split('-').reverse().join('/');
      const issue = m.sort === 'adopte' ? 'ADOPTÉE' : 'REJETÉE faute de majorité absolue';
      parts.push(`Motion du ${date}, ${issue}. ${porteeMotionDeCensure(m.titre) ?? ''}`);
      const voix = m.pourParGroupe.map((g) => `${g.nom} (${g.pour})`).join(', ') || 'aucun groupe';
      parts.push(`  Ont voté POUR la motion, donc l'ont SOUTENUE : ${voix}.`);
      // Groupes présents ailleurs dans le dossier sans aucune voix pour : le
      // modèle écrivait qu'ils s'étaient « opposés à la motion ».
      const votants = new Set(m.pourParGroupe.map((g) => g.nom));
      const absents = [...new Set([
        ...data.positionsEnsemble.map((g) => g.nom),
        ...data.votesArticles.flatMap((va) => va.groupes.map((g) => g.nom)),
      ])].filter((nom) => !votants.has(nom));
      if (absents.length > 0) {
        parts.push(`  N'ont pas voté la motion (aucune voix pour, ce qui ne veut PAS dire contre) : ${absents.join(', ')}.`);
      }
    }
  }

  // Positions des groupes — votes sur l'ensemble du texte (solennel ou ordinaire)
  if (data.positionsEnsemble.length > 0) {
    parts.push('\n--- Positions des groupes sur l\'ensemble du texte (données fiables) ---');
    for (const g of data.positionsEnsemble) {
      parts.push(formatGroupePosition(g));
    }
  }

  // Votes sur les articles clés — nuance qualitative
  if (data.votesArticles.length > 0) {
    parts.push('\n--- Votes sur les articles clés (positions nuancées par article) ---');
    // Tous les groupes présents, sans troncature : couper la liste faisait
    // disparaître ceux qui s'abstenaient en bloc, et le modèle leur inventait
    // une position à partir du vote sur l'ensemble.
    for (const va of data.votesArticles) {
      const résultat = va.sort === 'adopte' ? 'Adopté' : 'Rejeté';
      parts.push(`${va.article} (${résultat}) :`);
      for (const g of va.groupes) {
        parts.push(`  ${formatGroupePosition(g)}`);
      }
    }

    const divergences = formatDivergences(data.positionsEnsemble, data.votesArticles);
    if (divergences.length > 0) {
      parts.push('\n--- Divergences entre le vote sur l\'ensemble et les votes par article (calculées, à reprendre telles quelles) ---');
      parts.push(...divergences);
    }
  }

  // Amendements clés — contexte qualitatif sur les enjeux du débat
  if (data.amendementsClefs.length > 0) {
    parts.push('\n--- Amendements significatifs (contexte sur les points de débat) ---');
    for (const a of data.amendementsClefs) {
      const sortStr = a.sort ? ` (${a.sort})` : '';
      const auteur = a.auteurLibelle ? ` — ${a.auteurLibelle}` : '';
      const expose = a.exposeSommaire
        ? a.exposeSommaire.length > 500 ? a.exposeSommaire.slice(0, 500) + '...' : a.exposeSommaire
        : '';
      parts.push(`Amendement n°${a.numero}${auteur}${sortStr} : ${expose}`);
    }
  }

  parts.push(...blocConstitution(data.articlesConstitution));

  parts.push(
    '',
    'Génère un résumé structuré en deux parties séparées par la ligne exacte "---POSITIONS---" :',
    '1. RÉSUMÉ (3 à 5 phrases) : Explique de quoi traite ce dossier, ce qui a été décidé et, pour un texte adopté, ce qu\'il change pour les citoyens. RÈGLES STRICTES :',
    '- Pour un texte rejeté, retiré, caduc ou encore en discussion, n\'écris rien sur ce dont les citoyens bénéficieront ou non : dis ce que le texte prévoyait et ce qu\'il est devenu. La même mesure peut être prise par un autre texte ou par le Gouvernement.',
    '- N\'attribue un contenu à un article numéroté que si les données ci-dessus le disent. Un exposé sommaire d\'amendement décrit ce que son auteur veut changer, PAS le contenu de l\'article ni celui du texte adopté.',
    '- Si tu ne sais pas ce que contient un article, décris la mesure sans la numéroter plutôt que d\'inventer le rattachement.',
    '- Ne présente pas une mesure de portée limitée (dérogation locale, cas particulier) comme une mesure principale du texte.',
    '- Décris l\'avancement de la procédure UNIQUEMENT d\'après le parcours officiel et les votes datés ci-dessus. N\'annonce aucune étape (examen par une chambre, lecture, promulgation) qui n\'y figure pas, et n\'écris jamais qu\'une chambre n\'a pas encore examiné le texte si une de ses décisions ou un de ses votes est listé.',
    '- Un vote sur une partie d\'une loi de finances (« la première partie… ») ne porte pas sur l\'ensemble du texte : ne le présente pas comme le vote final.',
    '- Ne parle PAS des motions de censure dans POSITIONS : les voix sur les motions y sont ajoutées automatiquement à partir des données.',
    data.positionsEnsemble.length > 0 || data.votesArticles.length > 0
      ? '2. POSITIONS (3 à 6 phrases) : Analyse les positions de chaque groupe politique majeur. RÈGLES STRICTES :'
      : (data.motionsCensure?.length ?? 0) > 0
        ? '2. POSITIONS : écris seulement « Voix sur la motion : voir ci-dessous. » Les voix sont ajoutées automatiquement à partir des données.'
        : '2. POSITIONS (1 à 2 phrases) : Indique simplement que les votes disponibles ne portent que sur des amendements et ne permettent pas de déterminer la position globale des groupes. Ne décris AUCUNE position de groupe.',
    ...(data.positionsEnsemble.length > 0 || data.votesArticles.length > 0 ? [
    '- Base-toi UNIQUEMENT sur les votes sur l\'ensemble du texte et/ou sur les articles fournis ci-dessus.',
    '- Si des votes par article sont disponibles, mentionne les positions nuancées (ex: "le groupe X s\'est opposé à l\'article 3 sur la clause de conscience").',
    '- L\'ABSTENTION EST UNE POSITION. Un groupe qui s\'abstient n\'est ni favorable ni opposé : dis "s\'est abstenu", jamais "a voté pour" ni "a voté contre". Si un groupe s\'abstient en bloc sur un article alors qu\'il vote pour ailleurs, signale-le explicitement.',
    '- Ne généralise JAMAIS le vote d\'un groupe sur l\'ensemble du texte à ses votes article par article, ni l\'inverse. Chaque affirmation doit correspondre à une ligne chiffrée ci-dessus.',
    '- Toute divergence listée dans la section « Divergences » DOIT apparaître dans ta réponse. Elle est calculée à partir des votes, ne la contredis pas et ne l\'omets pas.',
    '- N\'affirme "tous les articles" / "systématiquement" / "à chaque vote" que si le groupe a effectivement la même position sur TOUTES les lignes fournies.',
    '- Utilise l\'orientation politique entre crochets [gauche/droite/etc.] pour classifier correctement les groupes. Ne JAMAIS inventer de classification (ex: le RN est extrême droite, PAS gauche radicale).',
    '- Nomme les groupes EXACTEMENT comme ci-dessus (ex: "LFI-NFP", pas "LFI-NUPES"). N\'utilise aucun sigle ou intitulé venant de tes connaissances.',
    '- Si un groupe n\'apparaît pas dans les données fournies, ne lui attribue AUCUNE position.',
    '- Si un groupe traditionnellement de gauche vote avec la droite (ou inversement), mentionne-le explicitement.',
    '- ATTENTION : ne regroupe JAMAIS des groupes de familles politiques opposées dans la même catégorie, même s\'ils ont voté de la même manière.',
    ] : []),
  );

  return parts.join('\n');
}

// =============================================================================
// SUJETS PARLEMENTAIRES
// =============================================================================

interface SujetPromptData {
  label: string;
  description?: string | null;
  category?: string | null;
  status: string;
  dossiersResumes: { titre: string; chambre: string; etat?: string | null; resumeIA?: string | null }[];
  positionsEnsemble: GroupePosition[];
  votesArticles: VoteArticle[];
  /**
   * Chambres où des voix ont RÉELLEMENT été comptées sur ce sujet.
   *
   * Un sujet peut porter un dossier d'une chambre sans en avoir le moindre
   * scrutin — texte transmis, pas encore examiné. Sans cette liste, la consigne
   * « qu'est-ce qui a été voté à l'Assemblée et au Sénat » invitait le modèle à
   * remplir la moitié manquante : sur `renforcement-des-regles-contre-les-
   * campements-illicites`, qui n'a que des votes du Sénat, le résumé publié
   * détaillait la position de treize groupes de l'Assemblée. Aucun n'avait voté.
   */
  chambresAvecVotes: ('assemblee' | 'senat')[];
}

export function buildSujetResumePrompt(data: SujetPromptData): string {
  const chambres = data.chambresAvecVotes;
  const aAN = chambres.includes('assemblee');
  const auSenat = chambres.includes('senat');
  const chambresPhrase = aAN && auSenat
    ? "à l'Assemblée et au Sénat"
    : aAN
      ? "à l'Assemblée nationale"
      : auSenat
        ? 'au Sénat'
        : 'sur ce sujet';
  // Nommer la chambre absente vaut mieux que se taire : sans interdiction
  // explicite, le modèle comble le silence.
  // Des groupes des deux chambres dans les positions : un même sigle (SOC) ou un
  // même nom (« Les Républicains », LR à l'Assemblée et UMP au Sénat) y désigne
  // deux groupes qui votent souvent différemment. Sans la chambre, le modèle
  // écrivait « les socialistes ont voté pour » du PLFSS 2026, vrai à
  // l'Assemblée (125 pour) et faux au Sénat (127 contre).
  const positionsParChambre = new Set([
    ...data.positionsEnsemble.map(g => g.chambre),
    ...data.votesArticles.map(va => va.chambre),
  ].filter(Boolean)).size === 2;
  const contrainteChambres =
    positionsParChambre
      ? '- Les votes fournis couvrent les deux chambres, et un même sigle ou un même nom (SOC, ou « Les Républicains » : LR à l\'Assemblée, UMP au Sénat) y désigne DEUX groupes distincts qui ont pu voter différemment. Chaque fois que tu décris la position d\'un groupe, précise la chambre (« à l\'Assemblée », « au Sénat ») et ne reprends que les chiffres de cette chambre. N\'additionne et ne fusionne jamais les votes des deux chambres.'
    : aAN && auSenat
      ? '- Les votes fournis couvrent les deux chambres : ne confonds pas ceux de l\'Assemblée avec ceux du Sénat.'
      : aAN
        ? '- Les votes fournis ne concernent QUE l\'Assemblée nationale. N\'écris rien sur un vote, une position ou un groupe du Sénat : il n\'y en a aucun ici.'
        : auSenat
          ? '- Les votes fournis ne concernent QUE le Sénat. N\'écris rien sur un vote, une position ou un groupe de l\'Assemblée nationale : il n\'y en a aucun ici.'
          : '- Aucun vote n\'est fourni : ne décris aucune position de groupe, dans aucune chambre.';

  // Procédure close : le résumé ne doit rien annoncer qui reste à faire.
  //
  // Le libellé de statut le dit déjà (« la procédure est CLOSE »), mais c'est du
  // contexte, pas une consigne — et le modèle continuait d'écrire « le texte
  // doit encore être examiné » sur des lois promulguées. 19 sujets sont sortis
  // ainsi de la régénération du 4 septembre 2026, tous rattrapés par
  // l'invariant `resume_contredit_statut`. On l'interdit explicitement.
  const procedureClose = data.status === 'promulgue' || data.status === 'rejete';
  const contrainteStatut = procedureClose
    ? `- La procédure est CLOSE (${data.status === 'promulgue' ? 'loi promulguée' : 'texte rejeté'}). N'annonce aucune étape à venir : ni examen, ni lecture, ni vote, ni promulgation restant à faire. Écris au passé ce qui a eu lieu.`
    : null;

  const parts: string[] = [
    `Sujet parlementaire : ${data.label}`,
    `Statut : ${STATUTS_SUJET[data.status] ?? data.status}`,
  ];

  if (data.description) {
    parts.push(`Description : ${data.description}`);
  }
  if (data.category) {
    parts.push(`Catégorie : ${data.category}`);
  }

  // Dossiers liés avec leurs résumés IA.
  // Ces résumés sont eux-mêmes générés : en cas de contradiction avec les votes
  // chiffrés plus bas, ce sont les votes qui font foi (cf. règles du prompt).
  if (data.dossiersResumes.length > 0) {
    parts.push('\n--- Dossiers législatifs liés (synthèses rédigées, à recouper) ---');
    for (const d of data.dossiersResumes) {
      const chambreLabel = d.chambre === 'senat' ? 'Sénat' : d.chambre === 'assemblee' ? 'AN' : 'AN+Sénat';
      const etatStr = d.etat ? ` [${STATUTS_SUJET[d.etat] ?? d.etat}]` : '';
      if (d.resumeIA) {
        parts.push(`${chambreLabel}${etatStr} : ${d.resumeIA}`);
      } else {
        parts.push(`${chambreLabel}${etatStr} : ${d.titre}`);
      }
    }
  }

  // Positions des groupes — votes sur l'ensemble du texte, une section par
  // chambre quand le sujet réunit les deux.
  if (data.positionsEnsemble.length > 0) {
    const sections = positionsParChambre
      ? (['assemblee', 'senat'] as const).map(c => ({
        titre: `\n--- ${NOM_CHAMBRE[c]} : positions des groupes sur l'ensemble du texte (données fiables) ---`,
        groupes: data.positionsEnsemble.filter(g => g.chambre === c),
      }))
      : [{ titre: '\n--- Positions des groupes sur l\'ensemble du texte (données fiables) ---', groupes: data.positionsEnsemble }];
    for (const { titre, groupes } of sections) {
      if (groupes.length === 0) continue;
      parts.push(titre);
      for (const g of groupes) {
        parts.push(formatGroupePosition(g));
      }
    }
  }

  // Votes sur les articles clés
  if (data.votesArticles.length > 0) {
    parts.push('\n--- Votes sur les articles clés (positions nuancées par article) ---');
    // Aucune troncature : voir buildDossierResumePrompt.
    for (const va of data.votesArticles) {
      const résultat = va.sort === 'adopte' ? 'Adopté' : 'Rejeté';
      const chambre = positionsParChambre && va.chambre ? `, ${NOM_CHAMBRE[va.chambre]}` : '';
      parts.push(`${va.article} (${résultat}${chambre}) :`);
      for (const g of va.groupes) {
        parts.push(`  ${formatGroupePosition(g)}`);
      }
    }

    const divergences = formatDivergences(data.positionsEnsemble, data.votesArticles);
    if (divergences.length > 0) {
      parts.push('\n--- Divergences entre le vote sur l\'ensemble et les votes par article (calculées, à reprendre telles quelles) ---');
      parts.push(...divergences);
    }
  }

  parts.push(
    '',
    'Génère une réponse structurée en trois parties séparées par les lignes exactes "---RESUME---" et "---ENJEUX---" :',
    '1. TITRE (une seule ligne, pas de préfixe) : Un titre court et clair en français pour ce sujet parlementaire, compréhensible par un citoyen (ex: "Financement de la sécurité sociale pour 2026", "Droit à l\'aide à mourir", "Organisation des JO 2030"). Pas d\'acronymes, pas de numéro de législature.',
    '---RESUME---',
    `2. RÉSUMÉ (3 à 5 phrases) : Synthèse accessible de ce sujet pour un citoyen. De quoi s'agit-il, où en est-on, qu'est-ce qui a été voté ${chambresPhrase}. RÈGLES STRICTES :`,
    '- Les synthèses de dossiers ci-dessus sont des textes rédigés, pas des données brutes : ne recopie pas une affirmation qui contredit les votes chiffrés.',
    ...(contrainteStatut ? [contrainteStatut] : []),
    '- N\'attribue un contenu à un article numéroté que si les données ci-dessus le disent explicitement.',
    '- Ne présente pas une mesure de portée limitée (dérogation locale, cas particulier) comme une mesure principale du texte.',
    '---ENJEUX---',
    data.positionsEnsemble.length > 0 || data.votesArticles.length > 0
      ? '3. ENJEUX (3 à 6 phrases) : Quels sont les enjeux concrets pour les citoyens et quelles sont les positions des principaux groupes politiques. RÈGLES STRICTES :'
      : '3. ENJEUX (2 à 4 phrases) : Quels sont les enjeux concrets pour les citoyens. Ne décris AUCUNE position de groupe politique car les seuls votes disponibles portent sur des amendements et ne reflètent pas les positions globales.',
    ...(data.positionsEnsemble.length > 0 || data.votesArticles.length > 0 ? [
    '- Base-toi UNIQUEMENT sur les votes chiffrés sur l\'ensemble du texte et/ou sur les articles fournis. En cas de contradiction avec une synthèse de dossier ci-dessus, les chiffres l\'emportent.',
    '- Si des votes par article sont disponibles, mentionne les positions nuancées.',
    '- L\'ABSTENTION EST UNE POSITION. Un groupe qui s\'abstient n\'est ni favorable ni opposé : dis "s\'est abstenu", jamais "a voté pour" ni "a voté contre". Si un groupe s\'abstient en bloc sur un article alors qu\'il vote pour ailleurs, signale-le explicitement.',
    '- Ne généralise JAMAIS le vote d\'un groupe sur l\'ensemble du texte à ses votes article par article, ni l\'inverse. Chaque affirmation doit correspondre à une ligne chiffrée ci-dessus.',
    '- Toute divergence listée dans la section « Divergences » DOIT apparaître dans ta réponse. Elle est calculée à partir des votes, ne la contredis pas et ne l\'omets pas.',
    '- N\'affirme "tous les articles" / "systématiquement" / "à chaque vote" que si le groupe a effectivement la même position sur TOUTES les lignes fournies.',
    '- Utilise l\'orientation politique entre crochets pour classifier les groupes. Ne JAMAIS inventer de classification.',
    '- Nomme les groupes EXACTEMENT comme ci-dessus (ex: "LFI-NFP", pas "LFI-NUPES"). N\'utilise aucun sigle ou intitulé venant de tes connaissances.',
    '- Si un groupe n\'apparaît pas dans les données, ne lui attribue AUCUNE position.',
    contrainteChambres,
    '- Si un groupe vote contre son camp habituel, mentionne-le.',
    '- Ne regroupe JAMAIS des groupes de familles opposées dans la même catégorie.',
    '- Ne conclus pas à un "soutien transpartisan" ou à un "large consensus" si une famille politique entière a voté contre ou s\'est abstenue.',
    ] : []),
    '- Pourquoi ce sujet est important ou controversé.',
  );

  return parts.join('\n');
}

// =============================================================================
// SUJETS — DESCRIPTIONS AMENDEMENTS PAR GROUPE
// =============================================================================

export const SYSTEM_PROMPT_SUJET_GROUPES = `Tu es un analyste parlementaire expert. Tu synthétises l'action législative des groupes politiques sur un sujet donné, en te basant sur les amendements déposés.

Règles :
- Sois factuel, neutre et concis.
- 1 à 2 phrases maximum par groupe.
- Décris ce que le groupe a proposé concrètement via ses amendements.
- N'utilise pas de jargon juridique sans l'expliquer.
- Réponds en texte brut, sans markdown.`;

interface GroupeAmendementPromptData {
  sujetLabel: string;
  groupes: Array<{
    nom: string;
    slug: string;
    chambre: string;
    amendements: Array<{
      numero: string;
      exposeSommaire: string;
      sort?: string | null;
    }>;
  }>;
}

export function buildGroupeAmendementPrompt(data: GroupeAmendementPromptData): string {
  const parts: string[] = [
    `Sujet parlementaire : ${data.sujetLabel}`,
    '',
    'Pour chaque groupe politique ci-dessous, génère une description de 1 à 2 phrases résumant ce que le groupe propose via ses amendements.',
    '',
    'Format de réponse STRICT — une entrée par groupe, séparée par "---" :',
    'GROUPE:slug-chambre',
    'Description du groupe...',
    '---',
    '',
  ];

  for (const groupe of data.groupes) {
    const chambreLabel = groupe.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale';
    parts.push(`--- Groupe : ${groupe.nom} (${chambreLabel}) [clé: ${groupe.slug}-${groupe.chambre}] ---`);
    parts.push(`Amendements (${groupe.amendements.length}) :`);
    for (const a of groupe.amendements.slice(0, 8)) {
      const sortStr = a.sort ? ` [${a.sort}]` : '';
      const expose = a.exposeSommaire.length > 300 ? a.exposeSommaire.slice(0, 300) + '...' : a.exposeSommaire;
      parts.push(`  n°${a.numero}${sortStr} : ${expose}`);
    }
    parts.push('');
  }

  return parts.join('\n');
}

// =============================================================================
// PARLEMENTAIRES (fiches enrichies)
// =============================================================================

/**
 * Version de la consigne des fiches parlementaires. Elle entre dans l'empreinte
 * de chaque fiche (`signatureEditoriale`) : la changer fait régénérer tout le
 * parc, au rythme du plafond nocturne. À incrémenter à chaque modification du
 * prompt qui change ce que les fiches affirment.
 */
export const PROMPT_PARLEMENTAIRE_VERSION = 2;

export const SYSTEM_PROMPT_PARLEMENTAIRE = `Tu es un biographe parlementaire expert. Tu rédiges des fiches de synthèse sur les parlementaires français (députés et sénateurs) destinées aux citoyens.

Règles :
- Sois factuel, neutre et informatif.
- Ne prends jamais parti politiquement.
- Cite les faits vérifiables : mandats, votes notables, prises de position publiques.
- Si des informations manquent, n'invente rien.
- N'écris JAMAIS l'âge d'une personne, ni aucune durée obtenue en soustrayant deux dates : pas de « à 32 ans », « à seulement 23 ans », « âgé de 81 ans », « depuis 12 ans », « après 18 ans de mandat ». Écris les années elles-mêmes (« élu en 2022 », « maire de 2014 à 2020 »). Deux raisons : ces soustractions sont fausses une fois sur deux, et une fiche reste en ligne des mois après sa génération, donc un âge juste le jour même devient faux ensuite. La date de naissance est affichée par la page, calculée depuis la base, et ne t'est donc pas transmise.
- Si les données indiquent « Statut : mandat … terminé », la personne n'est PLUS parlementaire. Parle de ce mandat au passé (« a été député de 2022 à 2026 », « a siégé », « s'est opposé »), jamais au présent (« est député », « siège », « s'oppose »). Ne donne de la fin du mandat que l'année, et n'en donne la raison (démission, défaite, nomination) que si une source la fournit. Si une source indique une fonction actuelle (maire, ministre, sénateur…), présente-la comme son rôle aujourd'hui ; sinon, n'en invente pas.
- N'écris AUCUN chiffre d'activité : ni nombre de votes, d'amendements, d'interventions ou de questions, ni taux de présence ou de loyauté, ni pourcentage. La page les affiche à côté de la fiche, recalculés chaque jour, alors que ta fiche reste en ligne des semaines et ses chiffres seraient vite faux. Sers-t'en seulement pour savoir sur quels sujets la personne s'est investie. Ne qualifie pas non plus son assiduité (« très actif », « peu présent ») d'après le taux de présence : il dépend surtout du nombre de scrutins de la chambre.
- Les données CLAIR (groupe, mandats, statistiques de vote, HATVP) sont à jour quotidiennement et FONT FOI : en cas de contradiction avec une source web (Wikipédia, Wikidata), privilégie toujours les données CLAIR, notamment sur le mandat et le groupe en cours.
- Réponds en texte brut, sans markdown.
- Utilise un ton accessible et engageant, comme un journaliste politique de qualité.`;

interface MandatInfo {
  typeOrgane: string;
  institution: string;
  qualite: string;
  dateDebut: string;
  dateFin?: string | null;
}

interface VoteStats {
  presence: number | null;
  loyaute: number | null;
  participation: number | null;
  interventions: number | null;
  amendements: number | null;
  amendementsAdoptes: number | null;
}

export interface ParlementairePromptData {
  prenom: string;
  nom: string;
  chambre: string;
  groupe?: string | null;
  /** Intitulé complet du groupe : le sigle seul (« RTLI ») laissait le modèle
   *  reprendre le parti de Wikipédia (« groupe Renaissance au Sénat »). */
  groupeIntitule?: string | null;
  profession?: string | null;
  circonscription?: string | null;
  commissionPermanente?: string | null;
  actif: boolean;

  // Stats pré-calculées
  stats: VoteStats;

  // Mandats de député / sénateur (table `mandats_parlementaires`), du plus ancien
  // au plus récent. Années seulement : nos dates de fin AN ne sont pas fiables.
  mandatsParlementaires?: {
    chambre: string;
    legislature?: number | null;
    mandature?: number | null;
    anneeDebut: number;
    anneeFin: number | null;
    /** Siège retrouvé en cours de mandature (retour du gouvernement, suppléance). */
    reprise?: boolean;
    /** Premier mandat commencé entre deux élections générales (remplacement, partielle). */
    entreeEnCours?: boolean;
  }[];

  /** Présidences, vice-présidences et rapports généraux de commission (table `mandats`). */
  fonctionsCommission?: {
    libelle: string;
    /** `null` à l'Assemblée, dont la date de début repart à chaque renouvellement. */
    anneeDebut: number | null;
    anneeFin: number | null;
  }[];
  /** Commission permanente où un député siège d'habitude, hors remplacements d'un jour. */
  commissionHabituelle?: string | null;
  /** Préside aujourd'hui son groupe politique. */
  presideGroupe?: boolean;
  /** Vice-présidence de l'Assemblée en cours. */
  vicePresideAssemblee?: boolean;
  /** Vrai si nos tables portent toutes ses présidences de commission (Sénat seulement). */
  presidencesCompletes?: boolean;

  // Mandats extraits du sourceData (organes de la chambre ; sans les fonctions
  // gouvernementales, que la source publie fausses ou génériques)
  mandats: MandatInfo[];

  /**
   * Postes ministériels et présidences, datés (`postes_ministeriels`,
   * `presidences`, `presidences_chambre`). Font foi : ils remplacent les lignes
   * « Gouvernement », « Ministère » et « Présidence de la République » du
   * `source_data`, sans portefeuille ni gouvernement, et dont l'absence de date
   * de fin faisait dire au modèle qu'un ancien ministre l'était encore.
   */
  fonctionsHorsChambre?: {
    libelle: string;
    gouvernement: string | null;
    dateDebut: string;
    dateFin: string | null;
  }[];

  /** Mairies et présidences locales en cours, sans date (Répertoire national des élus). */
  fonctionsLocales?: { libelle: string }[];
  /** Mandats de conseiller ou d'adjoint en cours, avec l'année où le mandat du moment a commencé. */
  autresMandatsLocaux?: { libelle: string; anneeDebut: number | null }[];
  /** Vrai si un passage au gouvernement ou un trou sépare deux de ses mandats. */
  mandatsDiscontinus?: boolean;


  // Déclarations HATVP
  declarations: { type: string; label: string; datePublication?: string | null; urlDossier?: string | null }[];

  // Sources web (contexte biographique traçable — jamais prioritaire sur nos données)
  wikipediaBio?: string | null;
  wikidataFacts?: {
    description?: string;
    partis: { label: string; debut?: string; fin?: string }[];
    fonctions: { label: string; debut?: string; fin?: string }[];
  } | null;
}

/** Élections de 2026 déjà tenues, que des articles antérieurs donnent encore à venir. */
const ELECTIONS_LOCALES_PASSEES = /(?:municipales|sénatoriales)[^.]{0,40}2026/iu;

/** Formatte une période Wikidata (début/fin par année) en suffixe lisible. */
function periodeStr(f: { debut?: string; fin?: string }): string {
  if (f.debut && f.fin) return ` (${f.debut}–${f.fin})`;
  if (f.debut) return ` (depuis ${f.debut})`;
  if (f.fin) return ` (jusqu'en ${f.fin})`;
  return '';
}

export function buildParlementaireResumePrompt(data: ParlementairePromptData): string {
  const chambreLabel = data.chambre === 'senat' ? 'Sénateur' : 'Député';
  const role = data.chambre === 'senat' ? 'sénateur' : 'député';
  const parts: string[] = [
    `${data.prenom} ${data.nom} — ${chambreLabel}${data.actif ? '' : ' (ancien)'}`,
  ];

  // Le seul « (ancien) » de l'en-tête ne suffisait pas : la fiche de David
  // Guiraud, régénérée le 2026-09-20 alors qu'il avait quitté l'Assemblée pour
  // la mairie de Roubaix, s'ouvrait sur « est un député français ». Le statut
  // est donc énoncé en toutes lettres. Sans date : nos dates de fin de mandat
  // AN ne sont pas fiables (2026-07-22 en base pour une démission d'avril).
  if (!data.actif) {
    // L'année de fin, quand nos données la donnent : sans elle, le modèle la
    // reconstruisait (« député de 2017 à 2024 » pour un mandat clos en 2026).
    const dernier = data.mandatsParlementaires?.at(-1);
    const fin = dernier?.anneeFin != null ? ` en ${dernier.anneeFin}` : '';
    parts.push(`Statut : mandat de ${role} terminé${fin} — n'est plus ${role} aujourd'hui.`);
    parts.push("Seul son mandat parlementaire est connu comme terminé : n'écris pas que la personne n'a plus aucun mandat électif.");
  }

  if (data.groupe) {
    const chambre = data.chambre === 'senat' ? 'au Sénat' : "à l'Assemblée nationale";
    const libelle = data.actif ? `Groupe politique actuel ${chambre}` : `Dernier groupe politique ${chambre}`;
    const intitule = data.groupeIntitule && data.groupeIntitule !== data.groupe ? ` (${data.groupeIntitule})` : '';
    parts.push(`${libelle} : ${data.groupe}${intitule}`);
  }
  // Pas de date de naissance : la règle interdisant les âges ne suffisait pas,
  // le modèle s'en servait encore (« élu pour la première fois à 22 ans »,
  // refusé deux fois de suite sur la fiche de Louis Boyard le 2026-10-11).
  if (data.profession) {
    parts.push(`Profession : ${data.profession}`);
  }
  if (data.circonscription) {
    parts.push(`Circonscription : ${data.circonscription}`);
  }
  if (data.commissionPermanente) {
    parts.push(`Commission permanente : ${data.commissionPermanente}`);
  }

  // Stats d'activité
  const statsLines: string[] = [];
  if (data.stats.presence != null) statsLines.push(`Présence aux scrutins : ${data.stats.presence}%`);
  if (data.stats.loyaute != null) statsLines.push(`Loyauté au groupe : ${data.stats.loyaute}%`);
  if (data.stats.participation != null) statsLines.push(`Votes exprimés : ${data.stats.participation}`);
  if (data.stats.interventions != null) statsLines.push(`Interventions : ${data.stats.interventions}`);
  if (data.stats.amendements != null) {
    const adoptStr = data.stats.amendementsAdoptes != null
      ? ` (${data.stats.amendementsAdoptes} adoptés)` : '';
    statsLines.push(`Amendements déposés : ${data.stats.amendements}${adoptStr}`);
  }
  if (statsLines.length > 0) {
    parts.push('\n--- Activité parlementaire ---');
    parts.push(...statsLines);
  }

  if (data.mandatsParlementaires?.length) {
    parts.push('\n--- Mandats parlementaires (données CLAIR, font foi) ---');
    for (const m of data.mandatsParlementaires) {
      const periode = m.chambre === 'senat'
        // Sans le renouvellement quand l'entrée n'en vient pas : « renouvellement de
        // 2023 » pour un siège retrouvé en 2025 devenait « élu en 2023 ».
        ? `Sénateur${m.mandature && m.mandature === m.anneeDebut && !m.entreeEnCours ? `, renouvellement de ${m.mandature}` : ''}`
        : `Député${m.legislature ? `, ${m.legislature}e législature` : ''}`;
      const fin = m.anneeFin != null
        ? `${m.anneeFin}`
        : data.actif ? 'en cours' : 'terminé (année non publiée)';
      parts.push(`${periode} : ${m.anneeDebut} → ${fin}${m.reprise ? ' (siège retrouvé en cours de mandature : ce n\'est pas une réélection)'
        : m.entreeEnCours ? ` (entrée en cours de mandature, par remplacement ou élection partielle, pas à une élection générale : écris « devient ${m.chambre === 'senat' ? 'sénateur' : 'député'} » ou « entre au Parlement », pas « élu »)` : ''}`);
    }
    if (data.mandatsParlementaires.length > 1) {
      parts.push("Si tu énumères ses réélections, va jusqu'à la dernière de cette liste.");
      // Siège retrouvé entre deux élections : la note sur la ligne ne suffisait pas, le
      // modèle comptait 2025 à la place de 2026 (Bruno Retailleau, trois essais sur trois).
      for (const chambre of new Set(data.mandatsParlementaires.filter(m => m.reprise).map(m => m.chambre))) {
        const siens = data.mandatsParlementaires.filter(m => m.chambre === chambre);
        const annees = (l: typeof siens) => [...new Set(l.map(m => m.anneeDebut))].join(', ');
        const elections = siens.filter(m => !m.reprise && !m.entreeEnCours);
        parts.push(`${chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}, seules années d'élection à citer, toutes ou aucune : ${annees(elections)}. `
          + `Pour ${annees(siens.filter(m => m.reprise))}, écris que la personne a retrouvé son siège, à part et sans la compter parmi ses élections.`);
      }
      if (data.mandatsDiscontinus) {
        parts.push("Il y a eu une interruption (gouvernement ou mandat non consécutif) : n'écris pas « sans interruption » ni « sans discontinuer ».");
      }
    }
  }

  // Une présidence que Wikipédia garde au présent après sa fin (Olivier Becht, Philippe
  // Ballard) : la consigne n'est donnée que si l'article en parle, sinon le modèle la
  // recopie (« sans exercer de fonction de présidence », Gilbert-Luc Devinaz).
  const web = `${data.wikipediaBio ?? ''} ${data.wikidataFacts?.fonctions.map(f => f.label).join('. ') ?? ''}`;
  const depute = data.chambre !== 'senat' && data.actif;
  const enCours = data.fonctionsCommission?.some(f => f.anneeFin == null) ?? false;
  const fonctionsWeb = depute && !enCours && /présid[^.]{0,60}commission/iu.test(web);
  if (data.fonctionsCommission?.length || data.presidencesCompletes || data.commissionHabituelle || fonctionsWeb) {
    parts.push('\n--- Commission permanente (données CLAIR, font foi) ---');
    if (data.commissionHabituelle) {
      parts.push(`Siège à la ${data.commissionHabituelle.replace(/^C/, 'c')}. Toute autre commission permanente donnée par une autre source s'écrit au passé. N'écris pas depuis quand elle y siège.`);
    }
    for (const f of data.fonctionsCommission ?? []) {
      const debut = f.anneeDebut != null ? `${f.anneeDebut} → ` : '';
      const fin = f.anneeFin != null ? `${debut ? '' : 'terminée en '}${f.anneeFin}${debut ? ', terminée' : ''} : au passé` : 'en cours';
      parts.push(`${f.libelle} : ${debut}${fin}`);
    }
    if (enCours && data.fonctionsCommission?.some(f => f.anneeFin == null && f.anneeDebut == null)) {
      parts.push("Année de début non fournie : n'en écris une que si une autre source la donne. Consacre-lui une phrase à part de son élection.");
    }
    if (!enCours && data.actif && data.fonctionsCommission?.length) {
      // « a présidé la commission des lois », recopié six fois de cette consigne pour un
      // vice-président (Dany Wattebled, 2026-12-28).
      const seulementVice = !data.fonctionsCommission.some(f => /^présidente?(?![\p{L}-])/iu.test(f.libelle));
      parts.push(`Toutes ces fonctions sont terminées, même si une autre source écrit « préside depuis » : dans chaque partie, résumé compris, écris ${seulementVice ? '« a été vice-président » (jamais « a présidé »)' : '« a présidé » ou « a été vice-président »'}, avec les deux années.`);
    }
    if (fonctionsWeb) {
      parts.push("Ni présidente ni vice-présidente d'une commission permanente aujourd'hui : la fonction que donne une autre source s'écrit au passé, avec son année (« a été élu vice-président en 2024 »).");
    }
    if (data.presidencesCompletes) {
      parts.push(data.fonctionsCommission?.length
        ? "N'écris pas qu'elle a présidé une autre commission permanente du Sénat, et ne confonds pas vice-présidence et présidence."
        : "Au Sénat, la personne a été membre de ses commissions permanentes : ne lui prête aucune autre fonction, sans le faire remarquer.");
    }
  }
  if (data.actif && data.presideGroupe) {
    parts.push(`Préside aujourd'hui son groupe politique ${data.chambre === 'senat' ? 'au Sénat' : "à l'Assemblée nationale"}.`);
  } else if (data.actif && /présid[^.]{0,40}groupe/iu.test(web)) {
    parts.push("Ne préside pas de groupe politique au Parlement aujourd'hui : la présidence de groupe que donne une autre source s'écrit au passé, avec ses années.");
  }

  if (depute && data.vicePresideAssemblee) {
    parts.push("Vice-présidente ou vice-président de l'Assemblée nationale aujourd'hui.");
  } else if (depute && data.vicePresideAssemblee === false && /vice-présid[^.]{0,20}Assemblée/iu.test(web)) {
    parts.push("N'est plus à la vice-présidence de l'Assemblée nationale : écris-la au passé, avec ses deux années.");
  }

  // Fonctions au gouvernement et présidences : datées par nos tables. Une
  // fonction sans fin est en cours même pour un ancien parlementaire (un député
  // nommé ministre cède son siège à son suppléant et reste ministre).
  if (data.fonctionsHorsChambre?.length) {
    parts.push('\n--- Fonctions gouvernementales et présidences (données CLAIR, font foi) ---');
    for (const f of data.fonctionsHorsChambre) {
      const gouvernement = f.gouvernement ? `, gouvernement ${f.gouvernement}` : '';
      parts.push(`${f.libelle}${gouvernement} : ${f.dateDebut} → ${f.dateFin ?? 'en cours'}`);
    }
  }

  // Fonctions locales : la consigne est ici et non dans le prompt système, dont
  // tout changement périme la fiche des 2 600 autres (PROMPT_PARLEMENTAIRE_VERSION).
  if (data.fonctionsLocales?.length) {
    parts.push("\n--- Fonctions locales en cours (Répertoire national des élus, font foi) ---");
    for (const f of data.fonctionsLocales) parts.push(f.libelle);
    parts.push(
      "Présente-les comme ses fonctions d'aujourd'hui. Leur date de début n'est pas connue ici : n'en donne une que si une autre source la fournit. "
      + (data.actif
        ? `La personne est toujours ${role} : n'écris pas qu'elle a quitté son siège, et n'explique pas ce cumul.`
        : "N'écris pas qu'elle a quitté le Parlement pour les exercer, sauf si une source le dit. "
          + "Elle n'est plus parlementaire : n'écris ni qu'elle cumule ces fonctions avec un mandat ou un rôle national, ni qu'elle garde un rôle national. "
          + "N'écris pas non plus qu'elle les exerce « toujours » ou « sans discontinuer » : si une source donne un mandat antérieur au même poste, présente les deux périodes séparément, avec leurs années."),
    );
  }

  // Sans cette liste, le modèle écrivait « a été conseiller régional » d'un élu en
  // place, ou « est candidate aux municipales de 2026 » d'une élue (Julien Odoul,
  // Danièle Obono, 2026-12-28). Le jour où un mandat finit, « est conseiller » est relevé
  // par `defautsDatesMandats` ; un fait daté reste vrai.
  if (data.autresMandatsLocaux?.length) {
    parts.push("\n--- Autres mandats locaux en cours (Répertoire national des élus, font foi) ---");
    for (const m of data.autresMandatsLocaux) parts.push(`${m.libelle}${m.anneeDebut ? ` : élection ou réélection en ${m.anneeDebut}` : ''}`);
    parts.push("Si tu les cites, écris-les au présent sans date (« est aussi conseillère municipale de Lyon ») ou en fait daté (« élue conseillère municipale en 2026 », « conseiller régional à partir de 2016, réélu en 2021 » si une source donne la première année). "
      + "N'écris ni « a été conseiller », ni une année de fin, ni « jusqu'en », ni « depuis » cette année : ce peut être une réélection.");
  }
  if (ELECTIONS_LOCALES_PASSEES.test(web)) {
    parts.push("Les élections municipales de mars 2026 et sénatoriales de septembre 2026 ont eu lieu. Une candidature à l'une d'elles s'écrit au passé (« a été candidate aux municipales de 2026 »), jamais au présent ni comme un projet. N'écris « a conduit une liste » que si l'article dit tête de liste.");
  }

  // Mandats et fonctions
  if (data.mandats.length > 0) {
    parts.push('\n--- Mandats et fonctions ---');
    for (const m of data.mandats.slice(0, 15)) {
      // Sans date de fin, un organe de la chambre n'est « en cours » que tant
      // que le mandat l'est : pour un ancien, la source a simplement omis de
      // le clore (le Sénat ne publie aucune date d'appartenance).
      const finStr = m.dateFin
        ? ` → ${m.dateFin}`
        : data.actif
          ? ' → en cours'
          : ' → terminé (date non publiée)';
      // Sans le code brut de l'organe : le modèle lisait « (CNPE) », code des
      // commissions d'enquête, comme un sujet (« commission d'enquête sur le
      // CNPE »). Le libellé de l'institution dit déjà de quel organe il s'agit.
      // Sans date au Sénat, qui ne publie que l'appartenance du jour.
      parts.push(`${m.dateDebut}${finStr} : ${m.qualite} — ${m.institution}`.replace(/^ → /, ''));
    }
  }

  // Déclarations HATVP (transparence)
  if (data.declarations.length > 0) {
    parts.push('\n--- Déclarations HATVP (transparence) ---');
    for (const d of data.declarations) {
      const dateStr = d.datePublication ? ` (publiée le ${d.datePublication})` : '';
      parts.push(`${d.label}${dateStr}`);
    }
  } else {
    parts.push('\n--- Déclarations HATVP ---');
    parts.push('Aucune déclaration publiée trouvée sur le site de la HATVP.');
  }

  // Bio Wikipedia
  if (data.wikipediaBio) {
    parts.push('\n--- Biographie Wikipedia ---');
    parts.push(data.wikipediaBio);
    parts.push(
      "De cet article, reprends seulement, avec tes propres mots, les études, les métiers, les mandats, les fonctions, les candidatures et les partis, avec leurs années. "
      + "N'en reprends ni origine familiale ou vie privée, ni santé, ni procédure judiciaire, sanction, accusation ou polémique, même de façon détournée (« a participé aux débats sur les frais de mandat » pour une sanction), ni parrainage ou soutien, ni opinion ou propos, ni étiquette ou jugement sur la personne ou son parti (« extrême droite », « gauche radicale »…). "
      + "Ne dis rien du résultat d'une candidature que l'article ne donne pas, et ne rattache une liste à un parti que si l'article le dit de cette liste, pas d'une liste adverse. "
      + "L'article peut dater d'avant les dernières élections : un mandat local qu'il donne « depuis » une année s'écrit « à partir de » cette année, sans dire qu'il dure encore, sauf s'il figure dans les fonctions locales en cours ci-dessus.",
    );
  }

  // Faits structurés Wikidata (sourcés, vérifiables)
  if (data.wikidataFacts) {
    const wd = data.wikidataFacts;
    const wdLines: string[] = [];
    if (wd.description) wdLines.push(`Description : ${wd.description}`);
    if (wd.partis.length > 0) {
      wdLines.push('Partis politiques : ' + wd.partis.map(p => `${p.label}${periodeStr(p)}`).join(' ; '));
    }
    if (wd.fonctions.length > 0) {
      // Même fonction reprise plus tard (maire en 2008, puis en 2026) alors que
      // la première ligne n'a jamais été close : « depuis 2008 » serait faux.
      const reprise = (f: { label: string; debut?: string; fin?: string }) =>
        f.debut && !f.fin && wd.fonctions.some(g => g.label === f.label && g.debut && g.debut > f.debut!);
      // Mairie jamais close dans Wikidata alors que le répertoire n'en connaît
      // aucune : quittée. Le modèle inventait sinon une année de fin (Philippe
      // Paul, « maire jusqu'en 2020 » pour une démission en 2017).
      const maireAujourdHui = data.fonctionsLocales?.some(f => /^maire /i.test(f.libelle));
      const mairieQuittee = (f: { label: string; debut?: string; fin?: string }) =>
        !maireAujourdHui && !!f.debut && !f.fin && /^maire /i.test(f.label);
      // Autre mandat local jamais clos : rien ne dit qu'il dure encore (Christian
      // Girard, « conseiller municipal depuis 2020 », absent du répertoire).
      const localSansFin = (f: { label: string; debut?: string; fin?: string }) =>
        !!f.debut && !f.fin && /^(?:conseill|adjoint|membre du conseil|vice-président)/i.test(f.label);
      wdLines.push('Fonctions occupées : ' + wd.fonctions
        .map(f => `${f.label}${
          reprise(f) ? ` (mandat antérieur commencé en ${f.debut}, fin non renseignée)`
          : mairieQuittee(f) ? ` (commencé en ${f.debut}, terminé depuis, année de fin inconnue : n'en donne aucune)`
          : localSansFin(f) ? ` (commencé en ${f.debut}, fin non renseignée : n'écris ni « depuis ${f.debut} » ni qu'elle l'exerce encore)`
          : periodeStr(f)
        }`)
        .join(' ; '));
    }
    if (wdLines.length > 0) {
      parts.push('\n--- Faits structurés (Wikidata, sourcés) ---');
      parts.push(...wdLines);
    }
  }

  parts.push(
    '',
    'Génère une fiche de synthèse structurée en trois parties séparées par les lignes exactes "---PARCOURS---" et "---POSITIONS---" et "---FAITS---" :',
    data.actif
      ? '1. RÉSUMÉ (3 à 5 phrases) : Qui est ce parlementaire ? Son parcours politique en quelques mots, son rôle actuel, ce qui le distingue. Accessible et engageant.'
      : `1. RÉSUMÉ (3 à 5 phrases) : Qui est cet ancien ${role} ? Son parcours politique en quelques mots, ce qu'a été son mandat, ce qui l'a distingué, et sa fonction actuelle seulement si une source la donne. Accessible et engageant.`,
    '---PARCOURS---',
    '2. PARCOURS (3 à 8 phrases) : Détaille sa carrière politique, ses mandats importants, ses responsabilités passées et actuelles. Mentionne sa formation ou profession d\'origine si pertinent.',
    '---POSITIONS---',
    '3. POSITIONS CLÉS (3 à 6 phrases) : Ses prises de position notables, ses combats politiques, les sujets sur lesquels il s\'est distingué. Appuie-toi sur ses votes, amendements et interventions, sans en citer le nombre.',
    '---FAITS---',
    '4. FAITS NOTABLES (2 à 4 phrases) : Élections, responsabilités et réalisations marquantes. Uniquement des faits vérifiables, sans polémique ni procédure judiciaire, et sans signaler leur absence.',
  );

  return parts.join('\n');
}
