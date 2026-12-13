import { describe, it, expect } from 'vitest';
import { dansLaPeriode, questionSenat, reponseVide, statutSenat, type ContexteSenat } from './questions-client';
import { QuestionIllisible } from '../questions-source';
import type { LigneDump } from './sens-client';

// Valeurs relevées dans le dump du 22/11/2026 (SEQ250303984 et voisines).
const ministeres = new Map<string, LigneDump>([
  ['1036', {
    minid: '1036', libelle: 'Transports',
    libellelong: "Ministère auprès du ministre de l'aménagement du territoire et de la décentralisation, chargé des transports",
    nomministre: 'M. Philippe TABAROT',
  }],
  ['972', { minid: '972', libelle: 'Intérieur', libellelong: "Ministère de l'intérieur", nomministre: 'M. Bruno RETAILLEAU' }],
  ['1046', { minid: '1046', libelle: 'Intérieur', libellelong: "Ministère de l'intérieur", nomministre: 'M. Bruno RETAILLEAU' }],
]);
const ctx: ContexteSenat = { ministeres, referenceParUuid: new Map([['uuid-qosd', 'SEQ25010042S']]) };

function ligne(champs: Partial<LigneDump> = {}): LigneDump {
  return {
    id: '480001', reference: 'SEQ250303984', natquecod: 'QE', legislature: '17', numero: '03984',
    matricule: '08047A', groupe: 'Les Républicains', titre: 'Foudroiement des équipements aéroportuaires',
    rubrique: 'Transports', txtque: "M. Philippe Paul rappelle à M. le ministre l&#39;objet de sa question.",
    txterrque: null, datejodepot: '2025-03-27 00:00:00', sorquecod: '0', datecloture: null,
    mindepotid: '1036', mindepotlib: 'Transports', mintranid: null, mintranlib: null, datejotran: null,
    uuidtrans: null, refquerappelee: null, uuidquerappelee: null, datesignal: null,
    ...champs,
  };
}
const reponse = (champs: Partial<LigneDump> = {}): LigneDump => ({
  idque: '480001', datejorep: '2025-05-08 00:00:00', txtrep: '<p>La direction générale</p><p>de l’aviation civile.</p>',
  minrepid: '1036', minreplib: 'Transports', txterrrep: null, ...champs,
});

describe('statutSenat', () => {
  it('une réponse fait une question répondue, quel que soit le sort', () => {
    expect(statutSenat('0', true)).toBe('repondue');
    expect(statutSenat('70', true)).toBe('repondue');
  });

  it('traduit les sorts sans réponse', () => {
    expect(statutSenat('0', false)).toBe('en_attente');
    expect(statutSenat('100', false)).toBe('caduque');
    expect(statutSenat('70', false)).toBe('fin_mandat');
    expect(statutSenat('20', false)).toBe('transformee');
    expect(statutSenat('30', false)).toBe('transformee');
    for (const s of ['50', '60', '80']) expect(statutSenat(s, false)).toBe('retiree');
  });

  it('refuse « réponse reçue » sans réponse et un sort inconnu', () => {
    expect(() => statutSenat('10', false)).toThrow(/sans réponse/);
    expect(() => statutSenat('200', false)).toThrow(/inconnu/);
  });
});

describe('questionSenat', () => {
  it('lit une QE répondue : texte décodé, réponse en texte, ministre nommé, URL de la page', () => {
    const q = questionSenat(ligne({ sorquecod: '10', datecloture: '2025-05-08 00:00:00', refquerappelee: 'SEQ241001001' }), reponse(), ctx);
    expect(q).toMatchObject({
      uid: 'SEQ250303984',
      chambre: 'senat',
      nature: 'ecrite',
      legislature: 17,
      numero: '03984',
      auteurRef: '08047A',
      groupeSource: 'Les Républicains',
      texte: "M. Philippe Paul rappelle à M. le ministre l'objet de sa question.",
      dateDepot: '2025-03-27',
      statut: 'repondue',
      codeCloture: '10',
      dateCloture: '2025-05-08',
      reponseTexte: 'La direction générale\n\nde l’aviation civile.',
      dateReponse: '2025-05-08',
      ministereReponse: "Ministère auprès du ministre de l'aménagement du territoire et de la décentralisation, chargé des transports",
      questionRappeleeUid: 'SEQ241001001',
      urlSource: 'https://www.senat.fr/questions/base/2025/qSEQ250303984.html',
    });
    // Dépôt et réponse au même ministère : une seule attribution.
    expect(q.attributions).toEqual([
      {
        rang: 0, ministereRef: '1036', libelle: ministeres.get('1036')!.libellelong, libelleCourt: 'Transports',
        nomMinistre: 'M. Philippe TABAROT', dateJo: '2025-03-27',
      },
    ]);
  });

  it('dépôt, transmission et réponse à des ministères différents : trois attributions datées', () => {
    const q = questionSenat(
      ligne({ mindepotid: '972', mindepotlib: 'Intérieur', mintranid: '1046', datejotran: '2025-01-02 00:00:00', sorquecod: '10', datejodepot: '2024-11-14 00:00:00' }),
      reponse({ minrepid: '1036', datejorep: '2025-05-08 00:00:00' }),
      ctx,
    );
    expect(q.attributions.map((a) => [a.rang, a.ministereRef, a.dateJo])).toEqual([
      [0, '972', '2024-11-14'],
      [1, '1046', '2025-01-02'],
      [2, '1036', '2025-05-08'],
    ]);
  });

  it('ajoute l’erratum à la suite du texte qu’il corrige', () => {
    const q = questionSenat(
      ligne({ txterrque: "Dans le titre, remplacer « A381 » par « A831 »." }),
      undefined,
      ctx,
    );
    expect(q.texte).toBe("M. Philippe Paul rappelle à M. le ministre l'objet de sa question.\n\nErratum : Dans le titre, remplacer « A381 » par « A831 ».");
  });

  it('une ligne de réponse vide (orale avant sa séance) n’est pas une réponse', () => {
    const vide = reponse({ datejorep: null, txtrep: null });
    expect(reponseVide(vide)).toBe(true);
    const q = questionSenat(ligne({ natquecod: 'QOSD', reference: 'SEQ26101307S' }), vide, ctx);
    expect(q).toMatchObject({ nature: 'orale', statut: 'en_attente', reponseTexte: null, dateReponse: null, ministereReponse: null });
    expect(q.attributions).toHaveLength(1);
  });

  it('QE transformée : la question orale qui la remplace', () => {
    const q = questionSenat(ligne({ sorquecod: '20', uuidtrans: 'uuid-qosd' }), undefined, ctx);
    expect(q).toMatchObject({ statut: 'transformee', transformeeEnUid: 'SEQ25010042S' });
  });

  it('caduque et fin de mandat, sans réponse', () => {
    expect(questionSenat(ligne({ sorquecod: '100' }), undefined, ctx)).toMatchObject({ statut: 'caduque', dateReponse: null });
    expect(questionSenat(ligne({ sorquecod: '70' }), undefined, ctx)).toMatchObject({ statut: 'fin_mandat' });
  });

  it('lève QuestionIllisible : nature disparue, réponse sans date, sort incohérent', () => {
    // QC (cribles) est lue depuis G6 : une nature inconnue reste illisible.
    expect(() => questionSenat(ligne({ natquecod: 'QX' }), undefined, ctx)).toThrow(QuestionIllisible);
    expect(() => questionSenat(ligne(), reponse({ datejorep: null }), ctx)).toThrow(/réponse sans date/);
    expect(() => questionSenat(ligne({ sorquecod: '10' }), undefined, ctx)).toThrow(/sans réponse/);
  });
});

describe('questions du Sénat d’avant 2017 (G6, D16)', () => {
  it('deux périmètres disjoints par la date de dépôt', () => {
    expect(dansLaPeriode('2017-06-21', 'nuit')).toBe(true);
    expect(dansLaPeriode('2017-06-20', 'nuit')).toBe(false);
    expect(dansLaPeriode('2017-06-20', 'historique')).toBe(true);
    expect(dansLaPeriode('1978-02-14', 'historique')).toBe(true);
    expect(dansLaPeriode(null, 'historique')).toBe(false);
  });
  it('cribles : au Gouvernement ; orales avec débat et européennes : orales', () => {
    expect(questionSenat(ligne({ natquecod: 'QC' }), undefined, ctx).nature).toBe('gouvernement');
    expect(questionSenat(ligne({ natquecod: 'QOAD' }), undefined, ctx).nature).toBe('orale');
    expect(questionSenat(ligne({ natquecod: 'QOAE' }), undefined, ctx).nature).toBe('orale');
  });
  it('sans texte : ni la question ni la réponse, le reste gardé', () => {
    const q = questionSenat(ligne(), reponse(), ctx, { sansTexte: true });
    expect(q.texte).toBeNull();
    expect(q.reponseTexte).toBeNull();
    expect(q.titre).toBe('Foudroiement des équipements aéroportuaires');
    expect(q.statut).toBe('repondue');
    expect(q.dateReponse).toBe('2025-05-08');
  });
});
