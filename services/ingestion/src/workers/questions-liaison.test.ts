import { describe, it, expect } from 'vitest';
import {
  dateDeReference,
  IndexPostes,
  intituleCorrespond,
  nomCorrespond,
  normaliserLibelle,
  echangesDesSeances,
  rattacherAttribution,
  rattacherQuestion,
  relierQG,
  texteCorrespond,
  veille,
  type InterventionSeance,
  type AttributionPourLiaison,
  type PostePourQuestion,
  type QuestionPourLiaison,
} from './questions-liaison';

const poste = (p: Partial<PostePourQuestion> & Pick<PostePourQuestion, 'id' | 'organeUid' | 'dateDebut'>): PostePourQuestion => ({
  intitule: 'Ministère', intituleCourt: null, prenom: 'Prénom', nom: 'Nom', rangProtocolaire: 10, dateFin: null, ...p,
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
    expect(r.sansEchange).toEqual(['qg-amblard-autre-jour', 'qg-sans-fiche']);
    expect(r.ambigues).toEqual([]);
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

  it('texteCorrespond : sans casse, accents ni ponctuation ; un extrait trop court ne prouve rien', () => {
    expect(texteCorrespond('… Mme Blin . LE SALON DE L’AGRICULTURE, qui vient', 'Le Salon de l\'agriculture qui vient')).toBe(true);
    expect(texteCorrespond('Merci.', 'Merci.')).toBe(false);
  });

  it('veille', () => {
    expect(veille('2026-03-01')).toBe('2026-02-28');
    expect(veille('2024-03-01')).toBe('2024-02-29');
  });
});
