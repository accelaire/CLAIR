import { describe, expect, it } from 'vitest';
import { textesVises, type LigneTexteVise } from './textes-vises';

const DUPLOMB = { uid: 'DLR5L17N50819', titre: 'Lever les contraintes', sujet: { slug: 'agriculteurs', label: 'Simplification', actif: true } };
const ZFE = { uid: 'DLR5L17N51451', titre: 'Supprimer les ZFE', sujet: null };

describe('textesVises', () => {
  it('fusionne la citation et la désignation d’un même texte', () => {
    const lignes: LigneTexteVise[] = [
      { relation: 'cite', provenance: null, extrait: 'proposition de loi n°902', dossier: ZFE },
      { relation: 'designe', provenance: 'citation', extrait: 'à l’instar de la proposition de loi n°902', dossier: ZFE },
    ];
    expect(textesVises(lignes)).toEqual([{
      dossier: { uid: ZFE.uid, titre: ZFE.titre },
      sujet: null,
      cite: 'proposition de loi n°902',
      designe: { extrait: 'à l’instar de la proposition de loi n°902', provenance: 'citation' },
    }]);
  });

  it('place les textes désignés avant ceux seulement cités', () => {
    const lignes: LigneTexteVise[] = [
      { relation: 'cite', provenance: null, extrait: 'loi n° 2021-1465', dossier: ZFE },
      { relation: 'designe', provenance: 'auteur', extrait: 'Non à la loi Duplomb', dossier: DUPLOMB },
    ];
    expect(textesVises(lignes).map((t) => t.dossier.uid)).toEqual([DUPLOMB.uid, ZFE.uid]);
    expect(textesVises(lignes)[0]!.sujet).toEqual({ slug: 'agriculteurs', label: 'Simplification' });
  });

  it('tait un sujet désactivé', () => {
    const lignes: LigneTexteVise[] = [
      { relation: 'cite', provenance: null, extrait: 'loi n° 2025-794', dossier: { ...DUPLOMB, sujet: { ...DUPLOMB.sujet, actif: false } } },
    ];
    expect(textesVises(lignes)[0]!.sujet).toBeNull();
  });
});
