import { describe, it, expect } from 'vitest';
import {
  buildDossierResumePrompt,
  buildScrutinResumePrompt,
  porteeMotionDeCensure,
  positionsAvecMotions,
  separerResumePositions,
  buildSujetResumePrompt,
  buildParlementaireResumePrompt,
  SYSTEM_PROMPT_PARLEMENTAIRE,
  SYSTEM_PROMPT,
  SYSTEM_PROMPT_DOSSIER,
} from './prompts';
import { explicationDe } from './articles-constitution';

// =============================================================================
// Tendance et divergences dans le prompt dossier
// =============================================================================
//
// Ces deux règles décident de ce que le modèle écrira noir sur blanc à propos
// du vote d'un groupe. Une erreur ici ne produit pas un plantage mais une
// affirmation fausse publiée sur le site, d'où ces tests sur les cas limites.
//
// Les helpers testés (`formatGroupePosition`, `positionDominante`) sont privés :
// on les exerce par le prompt qui les utilise plutôt que d'élargir la surface
// exportée pour les besoins du test.

const groupe = (over: Partial<Parameters<typeof buildDossierResumePrompt>[0]['positionsEnsemble'][0]> = {}) => ({
  nom: 'GRP',
  slug: 'grp',
  pour: 0,
  contre: 0,
  abstention: 0,
  ...over,
});

function promptFor(
  positionsEnsemble: ReturnType<typeof groupe>[],
  votesArticles: { article: string; sort: string; groupes: ReturnType<typeof groupe>[] }[] = [],
): string {
  return buildDossierResumePrompt({
    titre: 'Dossier test',
    scrutinsResumes: [],
    positionsEnsemble,
    votesArticles,
    amendementsClefs: [],
  });
}

describe('formatGroupePosition — tendance annoncée au modèle', () => {
  it("n'annonce pas l'abstention majoritaire quand elle égale les voix exprimées", () => {
    // 15 pour / 0 contre / 15 abstentions : l'abstention ne domine pas, et
    // 100 % des voix exprimées sont favorables.
    const prompt = promptFor([groupe({ pour: 15, contre: 0, abstention: 15 })]);

    expect(prompt).not.toContain('Abstention majoritaire');
    expect(prompt).toContain('Très favorable');
  });

  it("annonce l'abstention majoritaire quand elle dépasse strictement les exprimés", () => {
    const prompt = promptFor([groupe({ pour: 1, contre: 0, abstention: 12 })]);

    expect(prompt).toContain('Abstention majoritaire');
  });

  it("annonce l'abstention totale quand aucune voix n'est exprimée", () => {
    const prompt = promptFor([groupe({ pour: 0, contre: 0, abstention: 9 })]);

    expect(prompt).toContain('Abstention totale');
  });

  it('ne conclut pas « Très opposé » sur un groupe qui s’abstient en bloc', () => {
    // Régression historique : 0 pour / 1 contre / 12 abstentions était annoncé
    // « Très opposé » à partir des seules voix exprimées.
    const prompt = promptFor([groupe({ pour: 0, contre: 1, abstention: 12 })]);

    expect(prompt).not.toContain('Très opposé');
  });
});

describe('positionDominante — divergences ensemble / articles', () => {
  it('ne publie aucune divergence pour un groupe parfaitement partagé', () => {
    // 5 pour / 5 contre n'est pas une position « POUR ». Départager
    // arbitrairement fabriquerait une divergence que le prompt impose ensuite
    // au modèle comme un fait à ne pas contredire.
    const prompt = promptFor(
      [groupe({ pour: 5, contre: 5, abstention: 0 })],
      [{ article: 'Article 1', sort: 'adopte', groupes: [groupe({ pour: 0, contre: 0, abstention: 6 })] }],
    );

    expect(prompt).not.toContain("sur l'ensemble, MAIS");
  });

  it('publie la divergence quand les deux positions sont franches', () => {
    const prompt = promptFor(
      [groupe({ pour: 10, contre: 1, abstention: 0 })],
      [{ article: 'Article 1', sort: 'adopte', groupes: [groupe({ pour: 0, contre: 0, abstention: 11 })] }],
    );

    expect(prompt).toContain("sur l'ensemble, MAIS");
    expect(prompt).toContain('ABSTENTION');
  });

  it("ignore l'article dont la position est elle-même à égalité", () => {
    const prompt = promptFor(
      [groupe({ pour: 10, contre: 1, abstention: 0 })],
      [{ article: 'Article 1', sort: 'adopte', groupes: [groupe({ pour: 4, contre: 4, abstention: 0 })] }],
    );

    expect(prompt).not.toContain("sur l'ensemble, MAIS");
  });
});

// =============================================================================
// Injection du texte de l'article dans le prompt scrutin
// =============================================================================
//
// C'est la pièce dont l'absence faisait inventer au modèle le contenu des
// articles : un vote « l'article 15 de la PPL … » ne lui offrait que le numéro.
// Ce qui se joue ici n'est pas un format mais la véracité de ce qui sera publié,
// d'où des tests sur la consigne elle-même autant que sur le contenu injecté.

describe('buildScrutinResumePrompt — texte de l’article', () => {
  const base = {
    titre: "l'article 15 de la proposition de loi relative au droit à l'aide à mourir (première lecture).",
    sort: 'adopte',
    typeVote: 'ordinaire',
  };
  const article = {
    numero: '15',
    libelle: 'Article 15',
    contenu: 'Une commission de contrôle et d’évaluation assure le contrôle a posteriori.',
  };

  it("injecte le texte de l'article pour un vote sur article", () => {
    const prompt = buildScrutinResumePrompt({ ...base, article, porteSurArticleEntier: true });
    expect(prompt).toContain('Une commission de contrôle et d’évaluation');
    expect(prompt).toContain("Texte de l'article 15, tel que soumis au vote");
  });

  it("demande d'expliquer l'article, en s'en tenant au texte fourni", () => {
    const prompt = buildScrutinResumePrompt({ ...base, article, porteSurArticleEntier: true });
    expect(prompt).toContain('ce que dit cet article');
    expect(prompt).toContain('sans extrapoler');
  });

  it("pour un amendement, demande ce que le changement implique", () => {
    const prompt = buildScrutinResumePrompt({
      titre: "l'amendement n° 74 de M. Hetzel à l'article 15 de la proposition de loi.",
      sort: 'adopte',
      typeVote: 'ordinaire',
      amendements: [{ numero: '74', dispositif: 'À l’alinéa 8, substituer « saisit » à « peut saisir ».' }],
      article,
      porteSurArticleEntier: false,
    });
    expect(prompt).toContain('substituer');
    expect(prompt).toContain('Une commission de contrôle');
    expect(prompt).toContain("cet amendement change dans l'article");
  });

  it("place l'amendement avant l'article qu'il modifie", () => {
    const prompt = buildScrutinResumePrompt({
      titre: "l'amendement n° 74 à l'article 15.",
      sort: 'adopte',
      typeVote: 'ordinaire',
      amendements: [{ numero: '74', dispositif: 'DISPOSITIF_AMENDEMENT' }],
      article,
      porteSurArticleEntier: false,
    });
    expect(prompt.indexOf('DISPOSITIF_AMENDEMENT')).toBeLessThan(
      prompt.indexOf('Une commission de contrôle')
    );
  });

  it("sans article, cadre la consigne sans parler de ce qui manque", () => {
    const prompt = buildScrutinResumePrompt({ ...base, porteSurArticleEntier: true });
    expect(prompt).toContain("Tiens-toi à ce qu'établissent le libellé");
    // La consigne ne doit pas décrire le contexte comme lacunaire : le modèle
    // recopie ces tournures et le lecteur y lit « le site ne sait pas ».
    expect(prompt).not.toMatch(/n'est pas fourni|non fourni|absence/i);
    expect(prompt).not.toContain('sans extrapoler');
  });

  it('tronque les articles-fleuves plutôt que de les envoyer entiers', () => {
    const long = 'A'.repeat(9000);
    const prompt = buildScrutinResumePrompt({
      ...base,
      article: { ...article, contenu: long },
      porteSurArticleEntier: true,
    });
    expect(prompt).toContain('…');
    expect(prompt.length).toBeLessThan(7000);
  });
});

describe('buildSujetResumePrompt — chambres réellement pourvues en votes', () => {
  const base = {
    label: 'Lutte contre les installations illicites',
    description: null,
    category: null,
    status: 'en_cours',
    dossiersResumes: [
      { titre: 'Proposition de loi (AN)', chambre: 'assemblee', etat: 'adopte', resumeIA: null },
      { titre: 'Proposition de loi (Sénat)', chambre: 'senat', etat: 'en_cours', resumeIA: null },
    ],
    positionsEnsemble: [
      { nom: 'UMP', nomComplet: 'Les Républicains', slug: 'ump', pour: 129, contre: 0, abstention: 0, orientation: 'droite' },
    ],
    votesArticles: [],
  };

  it('interdit de parler de l’Assemblée quand seuls des votes du Sénat existent', () => {
    const prompt = buildSujetResumePrompt({ ...base, chambresAvecVotes: ['senat'] });
    expect(prompt).toContain('ne concernent QUE le Sénat');
    expect(prompt).toContain("N'écris rien sur un vote, une position ou un groupe de l'Assemblée nationale");
    expect(prompt).toContain("qu'est-ce qui a été voté au Sénat");
    expect(prompt).not.toContain("qu'est-ce qui a été voté à l'Assemblée et au Sénat");
  });

  it('interdit de parler du Sénat quand seuls des votes de l’Assemblée existent', () => {
    const prompt = buildSujetResumePrompt({ ...base, chambresAvecVotes: ['assemblee'] });
    expect(prompt).toContain("ne concernent QUE l'Assemblée nationale");
    expect(prompt).toContain("N'écris rien sur un vote, une position ou un groupe du Sénat");
  });

  it('laisse les deux chambres ouvertes quand les deux ont voté', () => {
    const prompt = buildSujetResumePrompt({ ...base, chambresAvecVotes: ['assemblee', 'senat'] });
    expect(prompt).toContain('couvrent les deux chambres');
    expect(prompt).toContain("qu'est-ce qui a été voté à l'Assemblée et au Sénat");
  });

  it('interdit toute position quand aucune chambre n’a voté', () => {
    // Sans vote, la consigne « ENJEUX » bascule sur sa variante sans positions :
    // la contrainte de chambre n'a pas à s'y ajouter, elle serait redondante.
    const prompt = buildSujetResumePrompt({ ...base, positionsEnsemble: [], chambresAvecVotes: [] });
    expect(prompt).toContain('Ne décris AUCUNE position de groupe politique');
    expect(prompt).toContain("qu'est-ce qui a été voté sur ce sujet");
    expect(prompt).not.toContain("qu'est-ce qui a été voté à l'Assemblée et au Sénat");
  });
});

describe('buildSujetResumePrompt — mêmes sigles dans les deux chambres', () => {
  // PLFSS 2026 : les socialistes de l'Assemblée ont voté pour, ceux du Sénat contre.
  const socAN = { nom: 'SOC', nomComplet: 'Socialistes et apparentés', slug: 'soc-an', chambre: 'assemblee' as const, pour: 125, contre: 0, abstention: 11, orientation: 'centre_gauche' };
  const socSenat = { nom: 'SOC', nomComplet: 'Groupe Socialiste, Écologiste et Républicain', slug: 'soc-senat', chambre: 'senat' as const, pour: 0, contre: 127, abstention: 0, orientation: 'centre_gauche' };
  const base = {
    label: 'Financement de la sécurité sociale pour 2026',
    description: null,
    category: null,
    status: 'promulgue',
    dossiersResumes: [],
    positionsEnsemble: [socAN, socSenat],
    votesArticles: [],
    chambresAvecVotes: ['assemblee', 'senat'] as ('assemblee' | 'senat')[],
  };

  it('présente les positions chambre par chambre et exige la chambre dans le texte', () => {
    const prompt = buildSujetResumePrompt(base);
    const an = prompt.indexOf("Assemblée nationale : positions des groupes sur l'ensemble du texte");
    const senat = prompt.indexOf("Sénat : positions des groupes sur l'ensemble du texte");
    expect(an).toBeGreaterThan(-1);
    expect(senat).toBeGreaterThan(an);
    expect(prompt.indexOf('125 pour')).toBeGreaterThan(an);
    expect(prompt.indexOf('125 pour')).toBeLessThan(senat);
    expect(prompt.indexOf('127 contre')).toBeGreaterThan(senat);
    expect(prompt).toContain('DEUX groupes distincts');
    expect(prompt).toContain('précise la chambre');
  });

  it('situe chaque vote par article dans sa chambre', () => {
    const prompt = buildSujetResumePrompt({
      ...base,
      votesArticles: [{ article: "l'article 45", sort: 'adopte', chambre: 'senat', groupes: [{ ...socSenat, pour: 60, contre: 0 }] }],
    });
    expect(prompt).toContain("l'article 45 (Adopté, Sénat) :");
  });

  it('calcule les divergences de chaque groupe dans sa chambre', () => {
    // Indexés sur le seul sigle, le SOC du Sénat écrasait celui de l'Assemblée :
    // le vote par article de l'Assemblée était comparé au vote d'ensemble du Sénat.
    const prompt = buildSujetResumePrompt({
      ...base,
      votesArticles: [{ article: "l'article 1er", sort: 'adopte', chambre: 'assemblee', groupes: [{ ...socAN, pour: 120, contre: 0, abstention: 0 }] }],
    });
    expect(prompt).not.toContain('SOC (Sénat) : CONTRE sur l\'ensemble, MAIS');
    expect(prompt).toContain("Aucune : chaque groupe a tenu la même position");
  });

  it('garde la présentation d’une seule chambre quand une seule a des positions', () => {
    const prompt = buildSujetResumePrompt({ ...base, positionsEnsemble: [socSenat] });
    expect(prompt).toContain("--- Positions des groupes sur l'ensemble du texte (données fiables) ---");
    expect(prompt).not.toContain('DEUX groupes distincts');
  });
});

describe('buildSujetResumePrompt — procédure close', () => {
  const base = {
    label: 'Aide à mourir',
    description: null,
    category: null,
    status: 'en_cours',
    dossiersResumes: [{ titre: 'PPL', chambre: 'assemblee', etat: 'adopte', resumeIA: null }],
    positionsEnsemble: [],
    votesArticles: [],
    chambresAvecVotes: ['assemblee'] as ('assemblee' | 'senat')[],
  };

  it('interdit d’annoncer une étape à venir sur une loi promulguée', () => {
    const prompt = buildSujetResumePrompt({ ...base, status: 'promulgue' });
    expect(prompt).toContain('La procédure est CLOSE (loi promulguée)');
    expect(prompt).toContain("N'annonce aucune étape à venir");
  });

  it('le dit aussi pour un texte rejeté', () => {
    const prompt = buildSujetResumePrompt({ ...base, status: 'rejete' });
    expect(prompt).toContain('La procédure est CLOSE (texte rejeté)');
  });

  it('reste muet quand la procédure court toujours', () => {
    for (const status of ['en_cours', 'adopte', 'caduc', 'retire']) {
      expect(buildSujetResumePrompt({ ...base, status })).not.toContain('La procédure est CLOSE');
    }
  });
});

describe('buildScrutinResumePrompt — chambre', () => {
  const base = { titre: "sur l'ensemble du projet de loi relative aux résultats de la gestion", sort: 'adopte', typeVote: 'ordinaire' };

  it('dit au modèle que les sénateurs ont voté', () => {
    // 1 664 résumés du Sénat commençaient par « Les députés ont… ».
    const prompt = buildScrutinResumePrompt({ ...base, chambre: 'senat' });
    expect(prompt).toContain('Chambre : Sénat');
    expect(prompt).toMatch(/ne parle jamais des députés/);
  });

  it('dit au modèle que les députés et les sénateurs, réunis en Congrès, ont voté', () => {
    // Le vote du Congrès du 04/03/2024 était résumé « Les députés ont adopté… ».
    const prompt = buildScrutinResumePrompt({ ...base, chambre: 'congres' });
    expect(prompt).toContain('Chambre : Congrès du Parlement');
    expect(prompt).toMatch(/ne parle jamais des seuls députés/);
    expect(prompt).not.toContain('Chambre : Assemblée nationale');
  });

  it("ne demande plus d'annoncer la suite du parcours", () => {
    const prompt = buildScrutinResumePrompt({ ...base, chambre: 'assemblee' });
    expect(prompt).not.toMatch(/implique pour la suite du parcours/);
    expect(prompt).toMatch(/N'annonce aucune étape à venir/);
  });
});

describe('articles de la Constitution cités (#149)', () => {
  const resolutions = explicationDe('34-1')!;
  const article493 = explicationDe('49', 3)!;
  const scrutin = {
    titre: "la proposition de résolution (article 34-1 de la Constitution) visant à protéger les océans",
    sort: 'adopte', typeVote: 'ordinaire', chambre: 'assemblee' as const,
  };

  it("donne au modèle l'explication du site, sans laquelle il décrivait l'article de mémoire", () => {
    // « l'article 34-1 de la Constitution, qui encadre le suivi des finances publiques »
    const prompt = buildScrutinResumePrompt({ ...scrutin, articlesConstitution: [resolutions] });
    expect(prompt).toContain(`Article 34-1 (Les résolutions) : ${resolutions.explication}`);
    expect(prompt).toMatch(/décris-le d'après cette explication/);
  });

  it("n'ajoute rien quand le titre ne cite aucun article expliqué", () => {
    expect(buildScrutinResumePrompt({ ...scrutin, articlesConstitution: [] }))
      .toBe(buildScrutinResumePrompt(scrutin));
  });

  it('fait de même pour un dossier, alinéa compris', () => {
    const prompt = buildDossierResumePrompt({
      titre: 'Projet de loi de finances pour 2026', scrutinsResumes: [], positionsEnsemble: [],
      votesArticles: [], amendementsClefs: [], articlesConstitution: [article493],
    });
    expect(prompt).toContain('Article 49, alinéa 3 (Le « 49.3 ») : ');
  });

  it('interdit de décrire de mémoire un article de la Constitution', () => {
    for (const p of [SYSTEM_PROMPT, SYSTEM_PROMPT_DOSSIER]) {
      expect(p).toMatch(/Ne décris jamais de mémoire un article de la Constitution/);
    }
  });
});

describe('buildDossierResumePrompt — parcours et votes datés', () => {
  it('transmet la navette datée et la chambre de chaque vote', () => {
    const prompt = buildDossierResumePrompt({
      titre: 'Projet de loi relative aux résultats de la gestion 2025',
      chambre: 'assemblee',
      etat: 'en_cours',
      parcours: ['09/06/2026 — Assemblée nationale, 1re lecture : rejeté', '22/06/2026 — Sénat, 1re lecture : modifié'],
      scrutinsResumes: [{ titre: 'la motion de rejet préalable', sort: 'adopte', typeVote: 'ordinaire', date: new Date('2026-06-09T12:00:00Z'), chambre: 'assemblee' }],
      positionsEnsemble: [],
      votesArticles: [],
      amendementsClefs: [],
    });
    expect(prompt).toContain('Parcours officiel');
    expect(prompt).toContain('22/06/2026 — Sénat, 1re lecture : modifié');
    expect(prompt).toContain('[ordinaire, Adopté, 09/06/2026, Assemblée nationale] la motion de rejet préalable');
    expect(prompt).toMatch(/N'annonce aucune étape/);
  });
});

describe('porteeMotionDeCensure', () => {
  it('dit que le rejet d’une motion sur un 49.3 vaut adoption du texte', () => {
    const p = porteeMotionDeCensure("la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Mathilde Panot et 90 députés.");
    expect(p).toMatch(/rejetée, le texte est considéré comme adopté/);
    expect(p).toMatch(/Seules les voix POUR/);
  });

  it('distingue la motion spontanée (49.2)', () => {
    expect(porteeMotionDeCensure("la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution par M. Boris Vallaud")).toMatch(/alinéa 2/);
  });

  it("ne s'applique pas aux autres scrutins", () => {
    expect(porteeMotionDeCensure('la motion de rejet préalable du projet de loi')).toBeNull();
  });
});

describe('buildDossierResumePrompt — motions de censure', () => {
  it('liste les seules voix POUR par groupe et interdit de prêter un vote contre', () => {
    const prompt = buildDossierResumePrompt({
      titre: 'Projet de loi de finances pour 2025',
      scrutinsResumes: [],
      positionsEnsemble: [],
      votesArticles: [],
      amendementsClefs: [],
      motionsCensure: [{
        date: new Date('2025-02-05T12:00:00Z'),
        titre: "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Mathilde Panot",
        sort: 'rejete',
        pourParGroupe: [{ nom: 'LFI-NFP', pour: 71 }, { nom: 'ECOS', pour: 37 }],
      }],
    });
    expect(prompt).toContain('Motion du 05/02/2025, REJETÉE faute de majorité absolue.');
    expect(prompt).toContain("Ont voté POUR la motion, donc l'ont SOUTENUE : LFI-NFP (71), ECOS (37).");
    expect(prompt).toMatch(/Ne parle PAS des motions de censure dans POSITIONS/);
  });
});

describe('buildDossierResumePrompt — groupes qui n’ont pas voté la motion', () => {
  it('les nomme pour que le modèle n’écrive pas « opposé »', () => {
    const prompt = buildDossierResumePrompt({
      titre: 'Projet de loi de finances pour 2025',
      scrutinsResumes: [],
      positionsEnsemble: [],
      votesArticles: [{ article: "l'article liminaire", sort: 'adopte', groupes: [
        { nom: 'RN', slug: 'rn', pour: 120, contre: 0, abstention: 0 },
        { nom: 'LFI-NFP', slug: 'lfi-nfp', pour: 0, contre: 70, abstention: 0 },
      ] }],
      amendementsClefs: [],
      motionsCensure: [{ date: new Date('2025-02-05T12:00:00Z'), titre: "la motion de censure … article 49, alinéa 3 …", sort: 'rejete', pourParGroupe: [{ nom: 'LFI-NFP', pour: 71 }] }],
    });
    expect(prompt).toContain("N'ont pas voté la motion (aucune voix pour, ce qui ne veut PAS dire contre) : RN.");
  });

  it('demande les seules voix pour quand le dossier n’a que la motion', () => {
    const prompt = buildDossierResumePrompt({
      titre: 'Motion de censure', scrutinsResumes: [], positionsEnsemble: [], votesArticles: [], amendementsClefs: [],
      motionsCensure: [{ date: new Date('2025-10-16T12:00:00Z'), titre: 'la motion de censure … alinéa 2 …', sort: 'rejete', pourParGroupe: [{ nom: 'RN', pour: 122 }] }],
    });
    expect(prompt).toMatch(/Voix sur la motion : voir ci-dessous/);
    expect(prompt).not.toMatch(/ne portent que sur des amendements/);
  });
});

describe('positionsAvecMotions', () => {
  const motions = [{
    date: new Date('2025-02-05T12:00:00Z'), titre: 'la motion de censure … alinéa 3 …', sort: 'rejete',
    pourParGroupe: [{ nom: 'LFI-NFP', pour: 71 }, { nom: 'ECOS', pour: 38 }],
  }];

  it('retire les phrases du modèle sur la motion et ajoute la phrase calculée', () => {
    const sortie = positionsAvecMotions(
      "Le RN a soutenu l'article liminaire. Il s'est opposé à la motion de censure. LFI a voté contre l'article 40.",
      motions,
    );
    expect(sortie).not.toMatch(/opposé à la motion/);
    expect(sortie).toContain("Le RN a soutenu l'article liminaire. LFI a voté contre l'article 40.");
    expect(sortie).toContain('Motion de censure du 05/02/2025, rejetée : ont voté pour LFI-NFP (71), ECOS (38).');
  });

  it('laisse les positions intactes sans motion', () => {
    expect(positionsAvecMotions('Texte.', [])).toBe('Texte.');
  });
});

describe('separerResumePositions', () => {
  it('reconnaît les variantes de séparateur observées', () => {
    for (const r of ['Résumé.\n---POSITIONS---\nPos.', 'Résumé.\n\n---\nPOSITIONS\n\nPos.', 'Résumé.\n\nPOSITIONS ---\nPos.']) {
      expect(separerResumePositions(r)).toEqual({ resume: 'Résumé.', positions: 'Pos.' });
    }
  });

  it('sans séparateur, prend le premier paragraphe comme résumé', () => {
    expect(separerResumePositions('Résumé.\n\nPos 1.\n\nPos 2.')).toEqual({ resume: 'Résumé.', positions: 'Pos 1.\n\nPos 2.' });
  });
});

// =============================================================================
// Fiche d'un ancien parlementaire
// =============================================================================
//
// La fiche de David Guiraud, régénérée après son départ de l'Assemblée,
// s'ouvrait sur « est un député français » : l'en-tête « (ancien) » ne suffisait
// pas à faire écrire le mandat au passé.

describe('buildParlementaireResumePrompt — ancien parlementaire', () => {
  const parl = (over: Partial<Parameters<typeof buildParlementaireResumePrompt>[0]> = {}) =>
    buildParlementaireResumePrompt({
      prenom: 'David',
      nom: 'Guiraud',
      chambre: 'assemblee',
      groupe: 'LFI-NFP',
      actif: false,
      stats: { presence: null, loyaute: null, participation: null, interventions: null, amendements: null, amendementsAdoptes: null },
      mandats: [
        { typeOrgane: 'COMPER', institution: 'Commission permanente', qualite: 'Membre', dateDebut: '2024-07-18' },
      ],
      declarations: [],
      ...over,
    });

  it('ne propose pas « a présidé » pour une seule vice-présidence', () => {
    const avec = (libelle: string) => parl({ chambre: 'senat', actif: true, fonctionsCommission: [{ libelle, anneeDebut: 2023, anneeFin: 2026 }] });
    expect(avec('Vice-Président — Commission des lois (Sénat)')).toContain('(jamais « a présidé »)');
    expect(avec('Président — Commission des lois (Sénat)')).toContain('« a présidé » ou « a été vice-président »');
  });

  it('donne les mandats de conseiller en cours, à écrire en faits datés, et les élections de 2026 passées', () => {
    const prompt = parl({
      actif: true,
      autresMandatsLocaux: [{ libelle: 'Conseillère municipale de Lyon', anneeDebut: 2026 }],
      wikipediaBio: 'Elle prépare sa candidature aux élections municipales de 2026 à Lyon.',
    });
    expect(prompt).toContain('Conseillère municipale de Lyon : élection ou réélection en 2026');
    expect(prompt).toContain("s'écrit au passé (« a été candidate aux municipales de 2026 »)");
    expect(parl()).not.toContain('municipales de mars 2026');
  });

  it('énonce en toutes lettres que le mandat est terminé', () => {
    expect(parl()).toContain("Statut : mandat de député terminé — n'est plus député aujourd'hui.");
  });

  it("sépare les élections au Sénat d'un siège retrouvé, et tait un renouvellement où la personne n'a pas été élue", () => {
    const prompt = parl({
      chambre: 'senat', actif: true,
      mandatsParlementaires: [
        { chambre: 'senat', mandature: 2020, anneeDebut: 2020, anneeFin: 2024 },
        { chambre: 'senat', mandature: 2023, anneeDebut: 2025, anneeFin: 2026, reprise: true, entreeEnCours: true },
        { chambre: 'senat', mandature: 2026, anneeDebut: 2026, anneeFin: null },
      ],
    });
    expect(prompt).not.toContain('2023');
    expect(prompt).toContain("seules années d'élection à citer, toutes ou aucune : 2020, 2026. Pour 2025, écris que la personne a retrouvé son siège");
  });

  it('donne les fonctions en commission, et dit qu’il n’y en a pas d’autre au Sénat', () => {
    const vice = { libelle: 'Vice-Président — Commission de la culture (Sénat)', anneeDebut: 2021, anneeFin: 2026 };
    const prompt = parl({ chambre: 'senat', fonctionsCommission: [vice], presidencesCompletes: true });
    expect(prompt).toContain('Vice-Président — Commission de la culture (Sénat) : 2021 → 2026, terminée : au passé');
    expect(prompt).toContain('ne confonds pas vice-présidence et présidence');
    expect(parl({ chambre: 'senat', presidencesCompletes: true })).toContain('ne lui prête aucune autre fonction');
    expect(parl()).not.toContain('--- Commission permanente');
  });

  it("nomme la commission d'un député, et tait l'année où sa présidence commence dans nos tables", () => {
    const prompt = parl({
      actif: true, commissionHabituelle: 'Commission des affaires étrangères',
      fonctionsCommission: [{ libelle: 'Président — Commission des affaires étrangères (Assemblée nationale)', anneeDebut: null, anneeFin: null }],
    });
    expect(prompt).toContain('Siège à la commission des affaires étrangères.');
    expect(prompt).toContain('Président — Commission des affaires étrangères (Assemblée nationale) : en cours');
    expect(prompt).toContain('Année de début non fournie');
  });

  it("demande le passé pour une fonction que l'article garde et que nos tables ne donnent plus, et n'en parle pas sinon", () => {
    const article = (wikipediaBio: string) => parl({ actif: true, wikipediaBio });
    expect(article('Il est élu vice-président de la commission des Affaires culturelles.')).toContain('Ni présidente ni vice-présidente');
    expect(article('Il préside le groupe Agir ensemble.')).toContain('Ne préside pas de groupe politique');
    expect(article('Il est élu député.')).not.toMatch(/Ni présidente|Ne préside pas/);
    expect(parl({ actif: true, presideGroupe: true, wikipediaBio: 'Il préside le groupe.' })).toContain("Préside aujourd'hui son groupe politique");
  });

  it('ne date pas une appartenance que la source ne date pas', () => {
    expect(parl({ actif: true, mandats: [{ typeOrgane: 'COMMISSION', institution: 'Commission des lois', qualite: 'Membre', dateDebut: '' }] }))
      .toContain('\nen cours : Membre — Commission des lois');
  });

  it("donne l'année de fin du dernier mandat quand elle est connue", () => {
    const prompt = parl({
      mandatsParlementaires: [
        { chambre: 'assemblee', legislature: 15, anneeDebut: 2017, anneeFin: 2022 },
        { chambre: 'assemblee', legislature: 17, anneeDebut: 2024, anneeFin: 2026 },
      ],
    });
    expect(prompt).toContain('Statut : mandat de député terminé en 2026 —');
  });

  it('dit sénateur pour un ancien sénateur', () => {
    expect(parl({ chambre: 'senat' })).toContain('Statut : mandat de sénateur terminé');
  });

  it("donne l'intitulé complet du groupe et sa chambre (Kervran présenté « Renaissance au Sénat »)", () => {
    const prompt = parl({ chambre: 'senat', actif: true, groupe: 'RTLI', groupeIntitule: 'Les Indépendants - République et Territoires' });
    expect(prompt).toContain('Groupe politique actuel au Sénat : RTLI (Les Indépendants - République et Territoires)');
  });

  it('présente le groupe comme le dernier', () => {
    expect(parl()).toContain("Dernier groupe politique à l'Assemblée nationale : LFI-NFP");
  });

  it("ne laisse pas « en cours » un organe de la chambre que la source n'a pas clos", () => {
    expect(parl()).toContain('2024-07-18 → terminé (date non publiée) : Membre — Commission permanente');
  });

  it('donne une mairie en cours sans date, et ne dit rien des autres fiches', () => {
    const fonctionsLocales = [{ libelle: 'Maire de Roubaix' }];
    const ancien = parl({ fonctionsLocales });
    expect(ancien).toContain('--- Fonctions locales en cours (Répertoire national des élus, font foi) ---\nMaire de Roubaix\n');
    expect(ancien).toContain("N'écris pas qu'elle a quitté le Parlement pour les exercer");
    expect(ancien).toContain("Elle n'est plus parlementaire : n'écris ni qu'elle cumule");
    expect(ancien).toContain('présente les deux périodes séparément');
    const enExercice = parl({ actif: true, fonctionsLocales });
    expect(enExercice).toContain('La personne est toujours député');
    expect(enExercice).not.toContain("Elle n'est plus parlementaire");
    expect(parl()).not.toContain('Fonctions locales');
  });

  it('ne dit pas « depuis 2008 » une mairie quittée puis reprise, que Wikidata n’a pas close (Jérôme Nury)', () => {
    const prompt = parl({
      fonctionsLocales: [{ libelle: 'Maire de Tinchebray Bocage' }],
      wikidataFacts: {
        partis: [],
        fonctions: [
          { label: 'maire de Tinchebray-Bocage', debut: '2008' },
          { label: "conseiller départemental de l'Orne", debut: '2015' },
          { label: 'maire de Tinchebray-Bocage', debut: '2026' },
        ],
      },
    });
    expect(prompt).toContain(
      'maire de Tinchebray-Bocage (mandat antérieur commencé en 2008, fin non renseignée) ; '
      + "conseiller départemental de l'Orne (commencé en 2015, fin non renseignée : n'écris ni « depuis 2015 » ni qu'elle l'exerce encore) ; "
      + 'maire de Tinchebray-Bocage (depuis 2026)',
    );
  });

  it('dit terminée une mairie que Wikidata n’a pas close et que le répertoire ne connaît plus (Philippe Paul)', () => {
    const wikidataFacts = { partis: [], fonctions: [{ label: 'maire de Douarnenez', debut: '2008' }] };
    expect(parl({ wikidataFacts })).toContain("maire de Douarnenez (commencé en 2008, terminé depuis, année de fin inconnue : n'en donne aucune)");
    expect(parl({ wikidataFacts, fonctionsLocales: [{ libelle: 'Maire de Douarnenez' }] })).toContain('maire de Douarnenez (depuis 2008)');
  });

  it('garde en cours une fonction au gouvernement, qui survit au mandat, avec son portefeuille et son gouvernement', () => {
    const prompt = parl({
      fonctionsHorsChambre: [
        { libelle: "Ministre de l'intérieur", gouvernement: 'Lecornu II', dateDebut: '2025-10-12', dateFin: null },
        { libelle: 'Président de la République', gouvernement: null, dateDebut: '2012-05-15', dateFin: '2017-05-14' },
      ],
    });
    expect(prompt).toContain('--- Fonctions gouvernementales et présidences (données CLAIR, font foi) ---');
    expect(prompt).toContain("Ministre de l'intérieur, gouvernement Lecornu II : 2025-10-12 → en cours");
    expect(prompt).toContain('Président de la République : 2012-05-15 → 2017-05-14');
  });

  it("n'ouvre pas la section sans fonction hors de la chambre", () => {
    expect(parl()).not.toContain('Fonctions gouvernementales');
  });

  it("ne demande plus son « rôle actuel » comme s'il siégeait encore", () => {
    const prompt = parl();
    expect(prompt).not.toContain('son rôle actuel');
    expect(prompt).toContain('Qui est cet ancien député ?');
  });

  it("ne change rien pour un parlementaire en exercice", () => {
    const prompt = parl({ actif: true });
    expect(prompt).not.toContain('Statut :');
    expect(prompt).toContain("Groupe politique actuel à l'Assemblée nationale : LFI-NFP");
    expect(prompt).toContain('2024-07-18 → en cours : Membre');
    expect(prompt).toContain('son rôle actuel');
  });

  it("n'expose pas au modèle le code brut de l'organe", () => {
    const prompt = parl({
      mandats: [{ typeOrgane: 'CNPE', institution: "Commission d'enquête", qualite: 'Membre', dateDebut: '2021-01-01', dateFin: '2021-06-30' }],
    });
    expect(prompt).toContain("2021-01-01 → 2021-06-30 : Membre — Commission d'enquête");
    expect(prompt).not.toContain('CNPE');
  });

  it('donne au modèle chaque mandat parlementaire, réélection comprise', () => {
    const prompt = parl({
      mandatsParlementaires: [
        { chambre: 'assemblee', legislature: 16, anneeDebut: 2022, anneeFin: 2024 },
        { chambre: 'assemblee', legislature: 17, anneeDebut: 2024, anneeFin: 2026 },
      ],
    });
    expect(prompt).toContain('Député, 16e législature : 2022 → 2024');
    expect(prompt).toContain('Député, 17e législature : 2024 → 2026');
  });

  it("ne déclare pas en cours le mandat sans fin d'un ancien", () => {
    const prompt = parl({
      chambre: 'senat',
      mandatsParlementaires: [{ chambre: 'senat', mandature: 2020, anneeDebut: 2020, anneeFin: null }],
    });
    expect(prompt).toContain('Sénateur, renouvellement de 2020 : 2020 → terminé (année non publiée)');
  });

  it("ne transmet pas la date de naissance, dont le modèle tirait des âges", () => {
    const prompt = parl({
      wikidataFacts: { description: 'homme politique français', partis: [], fonctions: [] },
    });
    expect(prompt).not.toMatch(/naissance/i);
  });

  it("la consigne système interdit les chiffres d'activité, périmés au scrutin suivant", () => {
    expect(SYSTEM_PROMPT_PARLEMENTAIRE).toContain("N'écris AUCUN chiffre d'activité");
  });

  it('la consigne système impose le passé pour un mandat terminé', () => {
    expect(SYSTEM_PROMPT_PARLEMENTAIRE).toContain('jamais au présent (« est député »');
  });
});
