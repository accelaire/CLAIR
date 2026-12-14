import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { archivesQuestionsAN, lireArchiveQuestionsAN, parserQuestionAN, statutAN } from './questions-client';
import type { QuestionSource } from '../questions-source';
import { dateJo, QuestionIllisible } from '../questions-source';

// Fichiers réels des archives du 22/11/2026, textes longs raccourcis.
const fixtures = JSON.parse(
  readFileSync(path.join(__dirname, '__fixtures__', 'questions-an.json'), 'utf-8'),
) as Record<string, { question: Record<string, unknown> & { textesQuestion?: unknown; type?: string } }>;
const q = (cle: string) => parserQuestionAN(fixtures[cle]);

describe('dateJo', () => {
  it('lit l’ISO, avec ou sans heure, et le JJ/MM/AAAA de la 15e', () => {
    expect(dateJo('2025-06-03')).toBe('2025-06-03');
    expect(dateJo('2024-10-03 00:00:00')).toBe('2024-10-03');
    expect(dateJo('2024-10-03T00:00:00.000+02:00')).toBe('2024-10-03');
    expect(dateJo('05/12/2017')).toBe('2017-12-05');
  });

  it('rejette une date hors calendrier ou un autre format', () => {
    expect(dateJo('31/02/2020')).toBeNull();
    expect(dateJo('2020-13-01')).toBeNull();
    expect(dateJo('5/12/2017')).toBeNull();
    expect(dateJo(null)).toBeNull();
  });
});

describe('archivesQuestionsAN', () => {
  it('suffixe _XV en 15e, aucun en 16e et 17e', () => {
    expect(archivesQuestionsAN(15).map((a) => a.url.split('/').pop())).toEqual([
      'Questions_ecrites_XV.json.zip',
      'Questions_gouvernement_XV.json.zip',
      'Questions_orales_sans_debat_XV.json.zip',
    ]);
    expect(archivesQuestionsAN(16)[0]!.url).toBe(
      'https://data.assemblee-nationale.fr/static/openData/repository/16/questions/questions_ecrites/Questions_ecrites.json.zip',
    );
  });
});

describe('statutAN', () => {
  it('un FM clos à la fin de la législature est une caduque, avant c’est un départ', () => {
    expect(statutAN('FM', 15, '2022-06-21', false)).toBe('caduque');
    expect(statutAN('FM', 16, '2024-06-11', false)).toBe('caduque');
    expect(statutAN('FM', 15, '2022-01-18', false)).toBe('fin_mandat');
    // Législature en cours : pas de date de fin, donc jamais caduque.
    expect(statutAN('FM', 17, '2026-10-01', false)).toBe('fin_mandat');
  });

  it('lève une erreur sur un code inconnu plutôt que de deviner', () => {
    expect(() => statutAN('XYZ', 17, null, false)).toThrow(/inconnu/);
  });
});

describe('parserQuestionAN', () => {
  it('lit une QE de la 17e : auteur, attributions datées, signalement, renouvellement, réponse', () => {
    const r = q('qe17_signalement');
    expect(r).toMatchObject({
      uid: 'QANR5L17QE1009',
      chambre: 'assemblee',
      nature: 'ecrite',
      legislature: 17,
      numero: '1009',
      auteurRef: 'PA794798',
      groupeSource: 'EPR',
      titre: 'Versement des pensions de réversion pour les défunts du secteur privé',
      rubrique: 'retraites : généralités',
      dateDepot: '2024-10-15',
      statut: 'repondue',
      codeCloture: 'REP_PUB',
      dateCloture: '2025-06-03',
      dateReponse: '2025-06-03',
      dateSignalement: '2025-05-20',
      renouvellements: ['2025-03-11'],
      urlSource: 'https://www.assemblee-nationale.fr/dyn/17/questions/QANR5L17QE1009',
    });
    expect(r.attributions).toEqual([
      { rang: 0, ministereRef: 'PO847666', libelle: 'Ministère du travail et de l’emploi', libelleCourt: 'Travail et emploi', nomMinistre: null, dateJo: '2024-10-15' },
      expect.objectContaining({ rang: 1, ministereRef: 'PO855059', libelleCourt: 'Travail et emploi', dateJo: '2024-12-24' }),
    ]);
    // Le ministère qui répond est le dernier attributaire.
    expect(r.ministereReponse).toBe(r.attributions[1]!.libelle);
    expect(r.texte).toMatch(/^Mme Françoise Buffet attire l'attention/);
    expect(r.reponseTexte).toMatch(/^La pension de réversion/);
  });

  it('erratum : texte de la dernière entrée, date de la première', () => {
    const question = q('qe17_erratum_question');
    const entrees = (fixtures.qe17_erratum_question!.question.textesQuestion as { texteQuestion: { texte: string }[] })
      .texteQuestion;
    expect(question.dateDepot).toBe('2026-04-14');
    expect(question.texte).toBe(entrees[1]!.texte.trim());

    const reponse = q('qe17_erratum_reponse');
    expect(reponse.dateReponse).toBe('2026-01-13');
    // La version corrigée est en HTML : réduite en texte.
    expect(reponse.reponseTexte).toMatch(/^Le service industriel de l’aéronautique/);
    expect(reponse.reponseTexte).not.toMatch(/<p>/);
  });

  it('QG : pas de texte de question, l’échange en texte, datée du JO des débats', () => {
    const r = q('qg17');
    expect(r.nature).toBe('gouvernement');
    expect(r.texte).toBeNull();
    expect(r.dateDepot).toBe('2026-02-25');
    expect(r.dateReponse).toBe('2026-02-25');
    // Espaces insécables du compte rendu entre « à », « Mme » et le prénom.
    expect(r.reponseTexte).toMatch(/^SOUTIEN À L'UKRAINE ET LPM\n\nMme la présidente \. La parole est à\sMme\sJosy Poueyto\./);
  });

  it('15e : dates JJ/MM/AAAA, attributions sans organe ni date', () => {
    const r = q('qe15_repondue');
    // Le titre de la 15e est sous `ANALYSE.ANA`, pas sous `analyses.analyse`.
    expect(r.titre).toBe('Difficultés administratives liées à internet');
    expect(r.rubrique).toBe('administration');
    expect(r.dateDepot).toBe('2017-07-04');
    expect(r.dateReponse).toBe('2017-12-05');
    expect(r.attributions).toEqual([
      { rang: 0, ministereRef: null, libelle: 'Ministère de l’intérieur', libelleCourt: 'Intérieur', nomMinistre: null, dateJo: null },
    ]);
  });

  it('15e : FM du 21/06/2022 = caduque, FM en cours de législature = fin de mandat', () => {
    expect(q('qe15_caduque')).toMatchObject({ statut: 'caduque', codeCloture: 'FM', dateCloture: '2022-06-21', dateReponse: null });
    expect(q('qe15_fin_mandat')).toMatchObject({ statut: 'fin_mandat', codeCloture: 'FM', dateCloture: '2022-01-18' });
  });

  it('réponse publiée sans texte dans la source : répondue, datée de la clôture', () => {
    expect(q('qe15_repondue_sans_texte')).toMatchObject({ statut: 'repondue', reponseTexte: null, dateReponse: '2017-10-10' });
  });

  it('en attente et séance annulée', () => {
    expect(q('qe17_en_attente')).toMatchObject({ statut: 'en_attente', codeCloture: null, dateCloture: null, dateReponse: null, ministereReponse: null });
    expect(q('qosd17_annulee')).toMatchObject({ nature: 'orale', statut: 'annulee', codeCloture: 'ANSE', dateCloture: '2025-01-14' });
  });

  it('lève QuestionIllisible sur une question sans date ou d’un type inconnu', () => {
    const sansDate = structuredClone(fixtures.qe17_en_attente!);
    delete sansDate.question.textesQuestion;
    expect(() => parserQuestionAN(sansDate)).toThrow(QuestionIllisible);

    const typeInconnu = structuredClone(fixtures.qe17_en_attente!);
    typeInconnu.question.type = 'QC';
    expect(() => parserQuestionAN(typeInconnu)).toThrow(/type inconnu/);
  });
});

// Questions réelles de la 14e (archives figées d'avril 2018), textes raccourcis.
const fixtures14 = JSON.parse(
  readFileSync(path.join(__dirname, '__fixtures__', 'questions-an-14.json'), 'utf-8'),
) as Record<string, { question: Record<string, unknown> }>;

describe('14e législature (G6, étape 4)', () => {
  it('archives suffixées _XIV', () => {
    expect(archivesQuestionsAN(14).map((a) => a.url.split('/').pop())).toEqual([
      'Questions_ecrites_XIV.json.zip',
      'Questions_gouvernement_XIV.json.zip',
      'Questions_orales_sans_debat_XIV.json.zip',
    ]);
  });

  it('un FM du 20/06/2017 est une caduque, un FM antérieur un départ', () => {
    expect(statutAN('FM', 14, '2017-06-20', false)).toBe('caduque');
    expect(statutAN('FM', 14, '2016-04-05', false)).toBe('fin_mandat');
    expect(parserQuestionAN(fixtures14.qe_fm_fin_legislature).statut).toBe('caduque');
  });

  it('lit une QE et une QG de la 14e : dates ISO, attributions par libellé seul', () => {
    const qe = parserQuestionAN(fixtures14.qe_repondue);
    expect(qe).toMatchObject({ uid: 'QANR5L14QE99317', legislature: 14, nature: 'ecrite', statut: 'repondue', dateReponse: '2017-01-24' });
    expect(qe.attributions.length).toBe(2);
    expect(qe.attributions.every((a) => a.ministereRef === null && a.libelle)).toBe(true);
    const qg = parserQuestionAN(fixtures14.qg);
    expect(qg).toMatchObject({ nature: 'gouvernement', texte: null, dateDepot: '2014-11-27', statut: 'repondue' });
  });

  it('lit une archive à JSON unique, en flux, et écarte ce qui est illisible', async () => {
    const dossier = mkdtempSync(path.join(os.tmpdir(), 'clair-test-q14-'));
    try {
      const sansAttribution = structuredClone(fixtures14.qe_repondue!.question);
      sansAttribution.uid = 'QANR5L14QE1';
      delete sansAttribution.minAttribs;
      const json = { questionsEcrites: { question: [fixtures14.qe_fm_fin_legislature!.question, fixtures14.qe_repondue!.question, sansAttribution] } };
      writeFileSync(path.join(dossier, 'Questions_ecrites_XIV.json'), JSON.stringify(json));
      execFileSync('zip', ['-q', '-j', path.join(dossier, 'a.zip'), path.join(dossier, 'Questions_ecrites_XIV.json')]);
      const lues: QuestionSource[] = [];
      const lecture = await lireArchiveQuestionsAN(archivesQuestionsAN(14)[0]!, async (lot) => { lues.push(...lot); }, {
        zip: path.join(dossier, 'a.zip'),
      });
      expect(lecture.fichiers).toBe(3);
      expect(lues.map((q) => q.uid)).toEqual(['QANR5L14QE75754', 'QANR5L14QE99317']);
      expect(lecture.illisibles).toEqual([{ fichier: 'QANR5L14QE1', raison: 'QANR5L14QE1 : aucun ministère attributaire' }]);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});
