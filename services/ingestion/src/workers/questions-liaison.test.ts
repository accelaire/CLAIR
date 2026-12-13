import { describe, it, expect } from 'vitest';
import {
  clesDuTheme,
  coeurDuMinistere,
  dateDeReference,
  IndexPostes,
  motsDuLibelle,
  parIntituleDate,
  parTheme,
  rangDeQualite,
  intituleCorrespond,
  nomCorrespond,
  normaliserLibelle,
  echangesDesSeances,
  rattacherAttribution,
  rattacherQuestion,
  relierQG,
  relierQGSenat,
  texteCorrespond,
  veille,
  type InterventionSeance,
  type PriseSenat,
  type AttributionPourLiaison,
  type PostePourQuestion,
  type QuestionPourLiaison,
} from './questions-liaison';

const poste = (p: Partial<PostePourQuestion> & Pick<PostePourQuestion, 'id' | 'organeUid' | 'dateDebut'>): PostePourQuestion => ({
  intitule: 'Ministère', intituleCourt: null, qualite: 'Ministre', prenom: 'Prénom', nom: 'Nom', rangProtocolaire: 10, dateFin: null,
  membreId: `${p.prenom ?? 'Prénom'} ${p.nom ?? 'Nom'}`, ...p,
});

// Gouvernements Barnier (21/09/2024 → 23/12/2024) et Bayrou (23/12/2024 → …).
const postes = [
  poste({ id: 'travail-barnier', organeUid: 'PO847666', intitule: 'Ministère du travail et de l’emploi', intituleCourt: 'Travail et emploi', prenom: 'Astrid', nom: 'Panosyan-Bouvet', dateDebut: '2024-09-21', dateFin: '2024-12-23' }),
  poste({ id: 'travail-bayrou', organeUid: 'PO855059', intitule: 'Ministère auprès de la ministre du travail, chargé du travail et de l’emploi', intituleCourt: 'Travail et emploi', prenom: 'Astrid', nom: 'Panosyan-Bouvet', dateDebut: '2024-12-24', dateFin: '2025-10-05' }),
  poste({ id: 'interieur-barnier', organeUid: 'PO847600', intitule: 'Ministère de l’intérieur', intituleCourt: 'Intérieur', prenom: 'Bruno', nom: 'Retailleau', dateDebut: '2024-09-21', dateFin: '2024-12-23' }),
  poste({ id: 'interieur-bayrou', organeUid: 'PO855000', intitule: 'Ministère de l’intérieur', intituleCourt: 'Intérieur', prenom: 'Bruno', nom: 'Retailleau', dateDebut: '2024-12-24', dateFin: '2025-10-05' }),
  poste({ id: 'pp-retailleau', organeUid: 'PO855001', intitule: 'Porte-parole du Gouvernement', intituleCourt: 'Porte-parole', prenom: 'Bruno', nom: 'Retailleau', dateDebut: '2024-12-24', dateFin: '2025-10-05' }),
  poste({ id: 'interieur-castaner', organeUid: 'PO760000', intitule: 'Ministère de l’intérieur', intituleCourt: 'Intérieur', prenom: 'Christophe', nom: 'Castaner', dateDebut: '2018-10-16', dateFin: '2020-07-06' }),
  poste({ id: 'interieur-darmanin', organeUid: 'PO760001', intitule: 'Ministère de l’intérieur', intituleCourt: 'Intérieur', prenom: 'Gérald', nom: 'Darmanin', dateDebut: '2020-07-06', dateFin: '2022-05-16' }),
];
const index = new IndexPostes(postes);

const attribution = (a: Partial<AttributionPourLiaison>): AttributionPourLiaison => ({
  rang: 0, ministereRef: null, libelle: 'Ministère', libelleCourt: null, nomMinistre: null, dateJo: null, ...a,
});
const question = (q: Partial<QuestionPourLiaison>): QuestionPourLiaison => ({
  chambre: 'assemblee', statut: 'repondue', dateDepot: '2024-10-15', dateReponse: null, dateCloture: null, attributions: [], ...q,
});

describe('normaliserLibelle', () => {
  it('sans accents, ligatures ni ponctuation', () => {
    expect(normaliserLibelle('Ministère de l’Œuvre « sociale »')).toBe('ministere de l oeuvre sociale');
  });
});

describe('dateDeReference', () => {
  it('réponse, sinon aujourd’hui pour une question en attente, sinon la clôture', () => {
    expect(dateDeReference(question({ dateReponse: '2025-06-03' }), '2026-11-22')).toBe('2025-06-03');
    expect(dateDeReference(question({ statut: 'en_attente' }), '2026-11-22')).toBe('2026-11-22');
    expect(dateDeReference(question({ statut: 'caduque', dateCloture: '2022-06-21' }), '2026-11-22')).toBe('2022-06-21');
  });
});

describe('rattacherQuestion : Assemblée par organe', () => {
  const attributions = [
    attribution({ rang: 0, ministereRef: 'PO847666', dateJo: '2024-10-15' }),
    attribution({ rang: 1, ministereRef: 'PO855059', dateJo: '2024-12-24' }),
  ];

  it('le poste actif à la date de réponse, de l’attribution la plus récente', () => {
    expect(rattacherQuestion(question({ dateReponse: '2025-06-03', attributions }), index, '2026-11-22')).toEqual({ posteId: 'travail-bayrou', liaison: 'organe' });
  });

  it('réponse publiée après le départ du ministre : apres_depart jusqu’à 31 jours', () => {
    expect(rattacherQuestion(question({ dateReponse: '2025-10-14', attributions }), index, '2026-11-22')).toEqual({ posteId: 'travail-bayrou', liaison: 'apres_depart' });
    expect(rattacherQuestion(question({ dateReponse: '2025-11-05', attributions }), index, '2026-11-22')).toEqual({ posteId: 'travail-bayrou', liaison: 'apres_depart' });
    expect(rattacherQuestion(question({ dateReponse: '2025-11-06', attributions }), index, '2026-11-22')).toBeNull();
  });

  it('une QG reliée à sa séance prend le poste de la réponse', () => {
    expect(rattacherQuestion(question({ dateReponse: '2025-06-03', attributions }), index, '2026-11-22', 'pp-retailleau')).toEqual({ posteId: 'pp-retailleau', liaison: 'seance' });
  });
});

describe('rattacherQuestion : Assemblée 15e par libellé', () => {
  const attributions = [attribution({ libelle: 'Ministère de l’intérieur', libelleCourt: 'Intérieur' })];

  it('l’unique poste du même intitulé actif à la date', () => {
    expect(rattacherQuestion(question({ dateReponse: '2019-03-05', attributions }), index, '2026-11-22')).toEqual({ posteId: 'interieur-castaner', liaison: 'libelle' });
    expect(rattacherQuestion(question({ dateReponse: '2021-03-05', attributions }), index, '2026-11-22')).toEqual({ posteId: 'interieur-darmanin', liaison: 'libelle' });
  });

  it('aucun poste de cet intitulé à la date : pas de rattachement', () => {
    expect(rattacherQuestion(question({ dateReponse: '2023-03-05', attributions }), index, '2026-11-22')).toBeNull();
  });
});

describe('rattacherQuestion : Sénat par nom et intitulé', () => {
  const senat = (a: Partial<AttributionPourLiaison>, q: Partial<QuestionPourLiaison>) =>
    question({ chambre: 'senat', attributions: [attribution({ rang: 0, ministereRef: '972', ...a })], ...q });

  it('le nom et la date suffisent quand la personne n’a qu’un poste', () => {
    expect(rattacherQuestion(senat({ nomMinistre: 'M. Bruno RETAILLEAU', libelleCourt: 'Intérieur', libelle: 'Ministère de l’intérieur' }, { dateReponse: '2024-11-14' }), index, '2026-11-22'))
      .toEqual({ posteId: 'interieur-barnier', liaison: 'nom_intitule' });
  });

  it('deux postes actifs : l’intitulé départage', () => {
    expect(rattacherQuestion(senat({ nomMinistre: 'M. Bruno RETAILLEAU', libelleCourt: 'Intérieur', libelle: 'Ministère de l’intérieur' }, { dateReponse: '2025-03-14' }), index, '2026-11-22'))
      .toEqual({ posteId: 'interieur-bayrou', liaison: 'nom_intitule' });
    expect(rattacherQuestion(senat({ nomMinistre: 'M. Bruno RETAILLEAU', libelleCourt: 'Porte-parole', libelle: 'Porte-parole du Gouvernement' }, { dateReponse: '2025-03-14' }), index, '2026-11-22'))
      .toEqual({ posteId: 'pp-retailleau', liaison: 'nom_intitule' });
  });

  it('deux postes actifs et aucun intitulé qui départage : pas de choix', () => {
    expect(rattacherQuestion(senat({ nomMinistre: 'M. Bruno RETAILLEAU', libelleCourt: 'Autre', libelle: 'Ministère d’autre chose' }, { dateReponse: '2025-03-14' }), index, '2026-11-22')).toBeNull();
  });

  it('réponse au JO après le départ : apres_depart', () => {
    expect(rattacherQuestion(senat({ nomMinistre: 'M. Bruno RETAILLEAU', libelleCourt: 'Intérieur', libelle: 'Ministère de l’intérieur' }, { dateReponse: '2025-10-20' }), index, '2026-11-22'))
      .toEqual({ posteId: 'interieur-bayrou', liaison: 'apres_depart' });
  });

  it('le prénom compte : un homonyme de nom ne suffit pas', () => {
    expect(nomCorrespond('M. Bruno RETAILLEAU', { prenom: 'Bruno', nom: 'Retailleau' })).toBe(true);
    expect(nomCorrespond('M. Jean RETAILLEAU', { prenom: 'Bruno', nom: 'Retailleau' })).toBe(false);
    expect(nomCorrespond('Mme Astrid PANOSYAN-BOUVET', { prenom: 'Astrid', nom: 'Panosyan-Bouvet' })).toBe(true);
  });

  it('intituleCorrespond : libellé court égal, ou intitulé contenu dans le libellé long', () => {
    expect(intituleCorrespond({ libelleCourt: 'Intérieur', libelle: 'x' }, postes[2]!)).toBe(true);
    expect(intituleCorrespond({ libelleCourt: null, libelle: 'Ministère de l’intérieur (M. le ministre)' }, postes[2]!)).toBe(true);
    expect(intituleCorrespond({ libelleCourt: 'Justice', libelle: 'Ministère de la justice' }, postes[2]!)).toBe(false);
  });
});

describe('rattacherAttribution', () => {
  it('le poste de l’organe à la date de l’attribution ; sans date, aucun', () => {
    expect(rattacherAttribution('assemblee', attribution({ ministereRef: 'PO847666', dateJo: '2024-10-15' }), index)).toBe('travail-barnier');
    expect(rattacherAttribution('assemblee', attribution({ libelleCourt: 'Intérieur', libelle: 'Ministère de l’intérieur' }), index)).toBeNull();
    expect(rattacherAttribution('senat', attribution({ nomMinistre: 'M. Bruno RETAILLEAU', libelleCourt: 'Intérieur', dateJo: '2025-01-15' }), index)).toBe('interieur-bayrou');
  });
});

describe('échanges des séances de questions', () => {
  // Séance du 24/02/2026 (CRSANR5L17S2026O1N166), ordres réels.
  const i = (ordre: number, type: InterventionSeance['type'], parlementaireId: string | null, extra: Partial<InterventionSeance> = {}): InterventionSeance => ({
    id: `i${ordre}`, seanceUid: 'CRSANR5L17S2026O1N166', jour: '2026-02-24', ordre, type, parlementaireId, estPresidence: false, posteId: null, ...extra,
  });
  const seance = [
    i(12, 'question', 'presidente', { estPresidence: true }),
    i(13, 'question', 'blin'),
    i(23, 'question', 'presidente', { estPresidence: true }),
    i(24, 'reponse_gouvernement', 'panifous', { posteId: 'poste-panifous' }),
    i(30, 'question', 'blin'), // réplique
    i(33, 'question', 'presidente', { estPresidence: true }),
    i(34, 'question', 'amblard'),
    i(41, 'reponse_gouvernement', 'lescure', { posteId: 'poste-lescure' }),
    i(59, 'question', 'bernalicis'),
    i(78, 'reponse_gouvernement', null, { posteId: null }),
    i(80, 'reponse_gouvernement', null, { posteId: 'poste-nunez' }),
  ];

  it('un échange par question : réponses et répliques comprises, présidence exclue', () => {
    const e = echangesDesSeances(seance);
    expect(e.map((x) => [x.auteurId, x.interventions.map((y) => `${y.id}:${y.role}`), x.posteId])).toEqual([
      ['blin', ['i13:question', 'i24:reponse', 'i30:question'], 'poste-panifous'],
      ['amblard', ['i34:question', 'i41:reponse'], 'poste-lescure'],
      ['bernalicis', ['i59:question', 'i78:reponse', 'i80:reponse'], 'poste-nunez'],
    ]);
  });

  it('une question sans fiche clôt l’échange en cours', () => {
    const e = echangesDesSeances([i(13, 'question', 'blin'), i(20, 'question', null), i(24, 'reponse_gouvernement', 'x')]);
    expect(e.map((x) => x.interventions.map((y) => y.id))).toEqual([['i13']]);
  });

  it('relierQG : l’échange de l’auteur dans la séance de la veille du JO', () => {
    const echanges = echangesDesSeances(seance);
    const r = relierQG(
      [
        { id: 'qg-blin', parlementaireId: 'blin', dateDepot: '2026-02-25' },
        { id: 'qg-amblard-autre-jour', parlementaireId: 'amblard', dateDepot: '2026-02-26' },
        { id: 'qg-sans-fiche', parlementaireId: null, dateDepot: '2026-02-25' },
      ],
      echanges,
    );
    expect(r.echanges.get('qg-blin')?.posteId).toBe('poste-panifous');
    expect(r.sansEchange).toEqual(['qg-sans-fiche']);
    // JO deux jours après la séance : seul le texte peut trancher.
    expect(r.ambigues).toEqual(['qg-amblard-autre-jour']);
  });

  it('relierQG : deux échanges du même auteur la veille, ou deux QG le même jour : aucun choix', () => {
    const deuxSeances = echangesDesSeances([
      ...seance,
      i(5, 'question', 'blin', { seanceUid: 'AUTRE', id: 'x5' }),
    ]);
    expect(relierQG([{ id: 'q', parlementaireId: 'blin', dateDepot: '2026-02-25' }], deuxSeances).ambigues).toEqual(['q']);
    expect(
      relierQG(
        [
          { id: 'q1', parlementaireId: 'amblard', dateDepot: '2026-02-25' },
          { id: 'q2', parlementaireId: 'amblard', dateDepot: '2026-02-25' },
        ],
        echangesDesSeances(seance),
      ).ambigues,
    ).toEqual(['q1', 'q2']);
  });

  it('relierQG : le texte de la QG départage une orale du matin et une QG de l’après-midi', () => {
    const echanges = echangesDesSeances([
      i(10, 'question', 'blin', { seanceUid: 'MATIN', id: 'm10' }),
      i(11, 'reponse_gouvernement', 'x', { seanceUid: 'MATIN', id: 'm11' }),
      ...seance,
    ]);
    const premiere: Record<string, string> = { m10: 'Ma question porte sur la route nationale 12.', i13: 'Le Salon de l’agriculture, qui vient d’ouvrir, est une vraie fête.' };
    const textes: Record<string, string> = { q: "Mme la présidente. La parole est à Mme Anne-Laure Blin. Mme Anne-Laure Blin. Le Salon de l'agriculture, qui vient d'ouvrir, est une vraie fête. M. le ministre…" };
    const r = relierQG([{ id: 'q', parlementaireId: 'blin', dateDepot: '2026-02-25' }], echanges, (qg, e) =>
      texteCorrespond(textes[qg]!, premiere[e.interventions[0]!.id] ?? ''),
    );
    expect(r.echanges.get('q')?.seanceUid).toBe('CRSANR5L17S2026O1N166');
    expect(r.ambigues).toEqual([]);
  });

  it('relierQG : JO paru deux jours après la séance, ou le jour même : le texte seul désigne l’échange', () => {
    // Séance du mardi 24/02, JO du jeudi 26 ; une autre question de Blin le mardi précédent.
    const echanges = echangesDesSeances([
      i(5, 'question', 'blin', { seanceUid: 'SEMAINE-AVANT', jour: '2026-02-17', id: 'avant' }),
      ...seance,
    ]);
    const premiere: Record<string, string> = {
      avant: 'Ma question porte sur la fermeture des classes rurales.',
      i13: 'Le Salon de l’agriculture, qui vient d’ouvrir, est une vraie fête.',
    };
    const texte = "Mme la présidente. La parole est à Mme Anne-Laure Blin. Mme Anne-Laure Blin. Le Salon de l'agriculture, qui vient d'ouvrir, est une vraie fête.";
    const departager = (_: string, e: { interventions: Array<{ id: string }> }) => texteCorrespond(texte, premiere[e.interventions[0]!.id] ?? '');
    const qg = [{ id: 'q', parlementaireId: 'blin', dateDepot: '2026-02-26' }];
    // Sans les textes : à départager.
    expect(relierQG(qg, echanges).ambigues).toEqual(['q']);
    expect(relierQG(qg, echanges, departager).echanges.get('q')?.seanceUid).toBe('CRSANR5L17S2026O1N166');
    // Le jour même du JO, aussi.
    expect(relierQG([{ ...qg[0]!, dateDepot: '2026-02-24' }], echanges, departager).echanges.get('q')?.seanceUid).toBe('CRSANR5L17S2026O1N166');
    // Aucun texte ne correspond : sans échange, jamais l’échange le plus proche par défaut.
    expect(relierQG(qg, echanges, () => false).sansEchange).toEqual(['q']);
    // Au-delà de huit jours : rien.
    expect(relierQG([{ ...qg[0]!, dateDepot: '2026-03-05' }], echanges, departager).sansEchange).toEqual(['q']);
  });

  it('relierQG : échange unique la veille, mais la QG est celle du jour même du JO (QANR5L15QG2004)', () => {
    // Mardi matin : orale sans débat ; QG le mercredi après-midi, publiée au JO du mercredi.
    const echanges = echangesDesSeances([
      i(32, 'question', 'firmin', { seanceUid: 'MARDI-MATIN', jour: '2019-05-28', id: 'osd' }),
      i(34, 'reponse_gouvernement', 'nunez', { seanceUid: 'MARDI-MATIN', jour: '2019-05-28', id: 'osd-rep' }),
      i(103, 'question', 'firmin', { seanceUid: 'MERCREDI', jour: '2019-05-29', id: 'qg' }),
      i(104, 'reponse_gouvernement', 'buzyn', { seanceUid: 'MERCREDI', jour: '2019-05-29', id: 'qg-rep' }),
    ]);
    const premiere: Record<string, string> = {
      osd: 'En février 2018 était officiellement lancée la police de sécurité du quotidien.',
      qg: 'Madame la ministre des solidarités et de la santé, manquer parfois de médicaments est compréhensible.',
    };
    const texte = "PÉNURIE DE MÉDICAMENTS M. le président. La parole est à Mme Agnès Firmin Le Bodo. Madame la ministre des solidarités et de la santé, manquer parfois de médicaments est compréhensible, quoique.";
    const departager = (_: string, e: { interventions: Array<{ id: string }> }) => texteCorrespond(texte, premiere[e.interventions[0]!.id] ?? '');
    const qg = [{ id: 'q', parlementaireId: 'firmin', dateDepot: '2019-05-29' }];
    // Sans les textes : à vérifier.
    expect(relierQG(qg, echanges).ambigues).toEqual(['q']);
    expect(relierQG(qg, echanges, departager).echanges.get('q')?.seanceUid).toBe('MERCREDI');
    // La veille concorde : elle reste.
    const texteVeille = 'M. le président. En février 2018 était officiellement lancée la police de sécurité du quotidien.';
    expect(relierQG(qg, echanges, (_, e) => texteCorrespond(texteVeille, premiere[e.interventions[0]!.id] ?? '')).echanges.get('q')?.seanceUid).toBe('MARDI-MATIN');
    // Aucun texte ne concorde (apostrophes, coupures) : la veille reste, la QG n'est pas perdue.
    expect(relierQG(qg, echanges, () => false).echanges.get('q')?.seanceUid).toBe('MARDI-MATIN');
  });

  it('texteCorrespond : sans casse, accents ni ponctuation ; un extrait trop court ne prouve rien', () => {
    expect(texteCorrespond('… Mme Blin . LE SALON DE L’AGRICULTURE, qui vient', 'Le Salon de l\'agriculture qui vient')).toBe(true);
    expect(texteCorrespond('Merci.', 'Merci.')).toBe(false);
  });

  it('veille', () => {
    expect(veille('2026-03-01')).toBe('2026-02-28');
    expect(veille('2024-03-01')).toBe('2024-02-29');
  });
});

describe('QG du Sénat ↔ séance, par le texte', () => {
  // Séance du 22/01/2025 (JO du 23), ordres et débuts de prises réels.
  const p = (ordre: number, parlementaireId: string | null, contenu: string, extra: Partial<PriseSenat> = {}): PriseSenat => ({
    id: `p${ordre}`, jour: '2025-01-22', ordre, parlementaireId, gouvernement: false, posteId: null, contenu, ...extra,
  });
  const gouv = { gouvernement: true } as const;
  const journee = [
    p(90, 'cukierman', 'Monsieur le Premier ministre, lors de votre première intervention devant notre assemblée, vous avez dit'),
    p(91, null, 'Madame la présidente Cukierman, nous avons une différence d’appréciation. Je ne nie pas les difficultés', gouv),
    p(93, 'puissat', 'Ce n’est pas assez !'),
    p(94, null, 'Nous avons relevé l’objectif national de dépenses d’assurance maladie de manière importante', { ...gouv, posteId: 'pm-bayrou' }),
    p(95, 'demilly', 'Ma question s’adresse à Mme la ministre de la transition écologique, de la biodiversité, de la forêt'),
    p(96, null, 'Monsieur le sénateur Demilly, vous avez raison de souligner l’importance de ces enjeux pour nos territoires', { ...gouv, posteId: 'ecologie' }),
    p(97, 'cukierman', 'Je reprends la parole sur un tout autre sujet, qui n’a rien à voir avec ma question de tout à l’heure'),
  ];
  const parJour = new Map([['2025-01-22', journee]]);
  const qgCukierman = {
    id: 'qg-cukierman', parlementaireId: 'cukierman', dateDepot: '2025-01-23',
    texte: 'Mme Cécile Cukierman. Monsieur le Premier ministre, lors de votre première intervention devant notre assemblée, vous avez dit… ' +
      'M. le président. La parole est à M. le Premier ministre. M. François Bayrou, Premier ministre. Madame la présidente Cukierman, nous avons une ' +
      'différence d’appréciation. Je ne nie pas les difficultés… Mme Frédérique Puissat. Ce n’est pas assez ! M. François Bayrou, Premier ministre. ' +
      'Nous avons relevé l’objectif national de dépenses d’assurance maladie de manière importante…',
  };
  const qgDemilly = {
    id: 'qg-demilly', parlementaireId: 'demilly', dateDepot: '2025-01-23',
    texte: 'M. Stéphane Demilly. Ma question s’adresse à Mme la ministre de la transition écologique, de la biodiversité, de la forêt… ' +
      'Mme Agnès Pannier-Runacher, ministre. Monsieur le sénateur Demilly, vous avez raison de souligner l’importance de ces enjeux pour nos territoires.',
  };

  it('l’échange : question de l’auteur, réponses du Gouvernement retrouvées dans le texte, ni interruption ni autre sujet', () => {
    const r = relierQGSenat([qgCukierman, qgDemilly], parJour);
    expect(r.echanges.get('qg-cukierman')?.interventions).toEqual([
      { id: 'p90', role: 'question' },
      { id: 'p91', role: 'reponse' },
      { id: 'p94', role: 'reponse' },
    ]);
    expect(r.echanges.get('qg-cukierman')?.posteId).toBe('pm-bayrou');
    // Le début de l'échange suivant borne le précédent : la réponse à Demilly n'est pas à Cukierman.
    expect(r.echanges.get('qg-demilly')?.interventions.map((x) => x.id)).toEqual(['p95', 'p96']);
    expect(r.sansEchange).toEqual([]);
  });

  it('sans fiche, sans prise de l’auteur la veille du JO, ou texte qui ne correspond pas : sans échange', () => {
    const r = relierQGSenat(
      [
        { ...qgDemilly, id: 'sans-fiche', parlementaireId: null },
        { ...qgDemilly, id: 'autre-jour', dateDepot: '2025-01-24' },
        { ...qgDemilly, id: 'autre-texte', texte: 'M. Stéphane Demilly. Ma question porte sur la ligne ferroviaire Amiens-Paris.' },
      ],
      parJour,
    );
    expect(r.sansEchange).toEqual(['sans-fiche', 'autre-jour', 'autre-texte']);
  });

  it('deux QG qui revendiquent la même première prise : aucune', () => {
    const r = relierQGSenat([qgDemilly, { ...qgDemilly, id: 'doublon' }], parJour);
    expect(r.ambigues.sort()).toEqual(['doublon', 'qg-demilly']);
    expect(r.echanges.size).toBe(0);
  });
});

// -----------------------------------------------------------------------------
// Sénat avant 2017 : intitulé daté, puis thème et date (G6, D16.4)
// -----------------------------------------------------------------------------

// Postes historiques, inspirés de la composition réelle (Fabius, Chirac II, Jospin).
const anciens = [
  poste({ id: 'agri-nallet', organeUid: 'HIST-O-1', intitule: "Ministre de l'agriculture", intituleCourt: 'Agriculture', prenom: 'Henri', nom: 'Nallet', dateDebut: '1985-04-04', dateFin: '1986-03-20' }),
  poste({ id: 'agri-guillaume', organeUid: 'HIST-O-1', intitule: "Ministre de l'agriculture", intituleCourt: 'Agriculture', prenom: 'François', nom: 'Guillaume', dateDebut: '1986-03-20', dateFin: '1988-05-10' }),
  poste({ id: 'mer-lengagne', organeUid: 'HIST-O-2', qualite: "Secrétaire d'État", intitule: "Secrétaire d'État auprès du ministre de l'urbanisme, chargé de la mer", intituleCourt: 'Mer', prenom: 'Guy', nom: 'Lengagne', dateDebut: '1984-07-19', dateFin: '1986-03-20' }),
  poste({ id: 'domtom-lemoine', organeUid: 'HIST-O-3', qualite: "Secrétaire d'État", intitule: "Secrétaire d'État chargé des départements et territoires d'outre-mer", intituleCourt: "Départements et territoires d'outre-mer", prenom: 'Georges', nom: 'Lemoine', dateDebut: '1984-07-19', dateFin: '1986-03-20' }),
  poste({ id: 'eco-fabius', organeUid: 'HIST-O-4', intitule: "Ministre de l'économie, des finances et de l'industrie", intituleCourt: 'Économie, finances et industrie', prenom: 'Laurent', nom: 'Fabius', dateDebut: '2000-03-27', dateFin: '2002-05-06' }),
  poste({ id: 'budget-parly', organeUid: 'HIST-O-5', qualite: "Secrétaire d'État", intitule: "Secrétaire d'État auprès du ministre de l'économie, des finances et de l'industrie, chargée du budget", intituleCourt: 'Budget', prenom: 'Florence', nom: 'Parly', dateDebut: '2000-01-03', dateFin: '2002-05-06' }),
  poste({ id: 'industrie-pierret', organeUid: 'HIST-O-6', qualite: "Secrétaire d'État", intitule: "Secrétaire d'État auprès du ministre de l'économie, des finances et de l'industrie, chargé de l'industrie", intituleCourt: 'Industrie', prenom: 'Christian', nom: 'Pierret', dateDebut: '1997-06-04', dateFin: '2002-05-06' }),
  poste({ id: 'pm-jospin', organeUid: 'HIST-O-7', qualite: 'Premier ministre', intitule: 'Premier ministre', intituleCourt: 'Premier ministre', prenom: 'Lionel', nom: 'Jospin', dateDebut: '1997-06-02', dateFin: '2002-05-06' }),
  poste({ id: 'se-pm-a', organeUid: 'HIST-O-8', qualite: "Secrétaire d'État", intitule: "Secrétaire d'État auprès du Premier ministre, chargé de la fonction publique", intituleCourt: 'Fonction publique', prenom: 'Anne', nom: 'Un', dateDebut: '1997-06-04', dateFin: '2002-05-06' }),
  poste({ id: 'se-pm-b', organeUid: 'HIST-O-9', qualite: "Secrétaire d'État", intitule: "Secrétaire d'État auprès du Premier ministre, chargé du plan", intituleCourt: 'Plan', prenom: 'Bruno', nom: 'Deux', dateDebut: '1997-06-04', dateFin: '2002-05-06' }),
  poste({ id: 'sante-2005', organeUid: 'HIST-O-10', intitule: 'Ministre de la santé et des solidarités', intituleCourt: 'Santé et solidarités', prenom: 'Xavier', nom: 'Bertrand', dateDebut: '2005-06-02', dateFin: '2007-03-26' }),
];
const indexAncien = new IndexPostes(anciens);

describe('thème et date : les mots', () => {
  it('mots entiers au pluriel près, « outre-mer » d’un seul tenant', () => {
    expect(motsDuLibelle('Postes et télécommunications')).toEqual(['poste', 'telecommunication']);
    expect(motsDuLibelle("Départements et territoires d'outre-mer")).toEqual(['departement', 'territoire', 'outremer']);
    expect(clesDuTheme('Budget (M.D.)')).toEqual([['budget']]);
    expect(clesDuTheme('Postes')).toEqual([['poste'], ['p', 't'], ['telecommunication']]);
  });
  it('rang des qualités, du Premier ministre au secrétaire d’État', () => {
    expect(rangDeQualite('Premier ministre')).toBe(0);
    expect(rangDeQualite("Ministre d'État, ministre")).toBe(1);
    expect(rangDeQualite('Garde des sceaux, ministre de la justice')).toBe(2);
    expect(rangDeQualite('Ministre délégué')).toBe(3);
    expect(rangDeQualite("Secrétaire d'État")).toBe(4);
  });
  it('le cœur d’un ministère daté du Sénat est celui de l’intitulé du poste', () => {
    expect(coeurDuMinistere('Ministère de la santé et des solidarités')).toBe(coeurDuMinistere('Santé et solidarités'));
    expect(coeurDuMinistere("Ministère délégué à la ville et à la rénovation urbaine")).toBe('ville renovation urbaine');
  });
});

describe('parTheme : le ministre déduit du thème et de la date', () => {
  it('un seul poste au thème ce jour-là', () => {
    expect(parTheme('Agriculture', '1985-05-30', indexAncien)).toEqual({ posteId: 'agri-nallet', liaison: 'theme_date' });
  });
  it('« Mer » ne désigne pas l’outre-mer', () => {
    expect(parTheme('Mer', '1985-05-30', indexAncien)?.posteId).toBe('mer-lengagne');
  });
  it('le jour d’une passation, le sortant : la réponse a été signée avant', () => {
    expect(parTheme('Agriculture', '1986-03-20', indexAncien)?.posteId).toBe('agri-nallet');
  });
  it('plusieurs personnes : le plus haut rang (« Économie » : le ministre, pas ses secrétaires d’État)', () => {
    expect(parTheme('Économie', '2001-01-10', indexAncien)?.posteId).toBe('eco-fabius');
  });
  it('« (S.E.) » ne retient que les secrétaires d’État ; deux à égalité : aucun', () => {
    expect(parTheme('Premier ministre (S.E.)', '2001-01-10', indexAncien)).toBeNull();
  });
  it('« Premier ministre » seul : le Premier ministre', () => {
    expect(parTheme('Premier ministre', '2001-01-10', indexAncien)?.posteId).toBe('pm-jospin');
  });
  it('« Budget » : le seul poste au portefeuille du budget, même secrétaire d’État', () => {
    expect(parTheme('Budget', '2001-01-10', indexAncien)?.posteId).toBe('budget-parly');
  });
  it('aucun poste au thème : rien', () => {
    expect(parTheme('Commerce et artisanat', '2001-01-10', indexAncien)).toBeNull();
  });
});

describe('parIntituleDate : le ministère daté de 2002 à 2017', () => {
  it('l’intitulé du ministère désigne un seul ministre en fonction', () => {
    expect(parIntituleDate({ libelle: 'Ministère de la santé et des solidarités' }, '2006-01-12', indexAncien)).toEqual({
      posteId: 'sante-2005',
      liaison: 'libelle',
    });
  });
});

describe('rattacherQuestion : Sénat sans nom de ministre', () => {
  const question = (dateDepot: string, dateReponse: string, libelle: string, libelleCourt: string): QuestionPourLiaison => ({
    chambre: 'senat',
    statut: 'repondue',
    dateDepot,
    dateReponse,
    dateCloture: null,
    attributions: [{ rang: 0, ministereRef: '1', libelle, libelleCourt, nomMinistre: null, dateJo: dateReponse }],
  });
  it('avant 2002 : le thème', () => {
    expect(rattacherQuestion(question('2000-11-02', '2001-01-10', 'Économie', 'Économie'), indexAncien, '2026-12-13')?.liaison).toBe('theme_date');
  });
  it('de 2002 à 2017 : l’intitulé daté d’abord', () => {
    expect(
      rattacherQuestion(question('2005-10-06', '2006-01-12', 'Ministère de la santé et des solidarités', 'Santé et solidarités'), indexAncien, '2026-12-13'),
    ).toEqual({ posteId: 'sante-2005', liaison: 'libelle' });
  });
  it('depuis le 21/06/2017, la nuit ne déduit rien : sans nom, pas de poste', () => {
    const recent = new IndexPostes([poste({ id: 'agri-2020', organeUid: 'PO1', intitule: "Ministère de l'agriculture", intituleCourt: 'Agriculture', dateDebut: '2020-07-06' })]);
    expect(rattacherQuestion(question('2021-01-07', '2021-03-04', 'Agriculture', 'Agriculture'), recent, '2026-12-13')).toBeNull();
  });
  it('une attribution d’avant 2002 n’est jamais rattachée par déduction', () => {
    const a = { rang: 0, ministereRef: '1', libelle: 'Économie', libelleCourt: 'Économie', nomMinistre: null, dateJo: '2001-01-10' };
    expect(rattacherAttribution('senat', a, indexAncien, '2000-11-02')).toBeNull();
    const b = { ...a, libelle: 'Ministère de la santé et des solidarités', libelleCourt: 'Santé et solidarités', dateJo: '2006-01-12' };
    expect(rattacherAttribution('senat', b, indexAncien, '2005-10-06')).toBe('sante-2005');
  });
});
