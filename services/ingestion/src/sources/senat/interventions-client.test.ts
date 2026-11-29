import { describe, it, expect } from 'vitest';
import { matriculeDepuisLien, dateDeSeanceSenat, urlCompteRenduIntegralSenat } from './interventions-client';

describe('matriculeDepuisLien', () => {
  it('extrait le matricule du lien vers la fiche du sénateur', () => {
    const html = '<a class="lien_senfic" href="/senateur/narassiguin_corinne18231d.html">Mme Corinne Narassiguin</a>';
    expect(matriculeDepuisLien(html)).toBe('18231D');
  });

  it('met le matricule en majuscules, comme parlementaires.source_id', () => {
    // La table est indexée sur `18231D` ; renvoyer `18231d` ne correspondrait à rien.
    expect(matriculeDepuisLien('<a href="/senateur/mandelli_didier14031r.html">x</a>')).toBe('14031R');
  });

  it('accepte les matricules courts des sénateurs les plus anciens', () => {
    expect(matriculeDepuisLien('<a href="/senateur/dupont_jean1234a.html">x</a>')).toBe('1234A');
  });

  it('ne renvoie rien quand le lien ne porte pas de matricule', () => {
    // Mieux vaut laisser le repli par le nom opérer que d'inventer une clé.
    expect(matriculeDepuisLien('<a href="/senateur/ancien_senateur.html">x</a>')).toBeUndefined();
  });

  it('ne renvoie rien en l\'absence de lien', () => {
    expect(matriculeDepuisLien('<span class="orateur_nom">M. le président.</span>')).toBeUndefined();
  });

  it('ignore les liens qui ne pointent pas vers une fiche de sénateur', () => {
    expect(matriculeDepuisLien('<a href="/dossier-legislatif/pjl25-123.html">texte</a>')).toBeUndefined();
  });
});

describe('dateDeSeanceSenat', () => {
  it('lit la date en UTC, pas dans le fuseau local', () => {
    // `new Date(2026, 1, 25)` donnerait minuit à Paris, enregistré
    // `2026-02-24T23:00:00Z` : la séance daterait de la veille.
    expect(dateDeSeanceSenat('d20260225.xml')?.toISOString()).toBe('2026-02-25T00:00:00.000Z');
  });

  it("ne décale pas davantage en heure d'été", () => {
    expect(dateDeSeanceSenat('d20260624.xml')?.toISOString()).toBe('2026-06-24T00:00:00.000Z');
  });

  it('accepte la casse du nom de fichier', () => {
    expect(dateDeSeanceSenat('D20250217.XML')?.toISOString()).toBe('2025-02-17T00:00:00.000Z');
  });

  it('ignore un fichier qui ne porte pas de date de séance', () => {
    expect(dateDeSeanceSenat('sommaire.xml')).toBeNull();
    expect(dateDeSeanceSenat('d2026.xml')).toBeNull();
  });
});

describe('urlCompteRenduIntegralSenat', () => {
  // Les ancres par_N des prises viennent de l'intégral : le compte rendu
  // analytique (/cra/) numérote d'autres paragraphes. Le 21 octobre 2026,
  // par_335 est la question de M. Margueritte dans l'intégral, un passage du
  // débat sur l'encadrement des loyers dans l'analytique.
  it("pointe le compte rendu intégral de la journée, rangé par mois", () => {
    expect(urlCompteRenduIntegralSenat(dateDeSeanceSenat('d20261021.xml')!)).toBe(
      'https://www.senat.fr/seances/s202610/s20261021/s20261021_mono.html',
    );
  });

  it('garde le jour de la séance quel que soit le fuseau', () => {
    expect(urlCompteRenduIntegralSenat(new Date('2017-01-10T00:00:00Z'))).toBe(
      'https://www.senat.fr/seances/s201701/s20170110/s20170110_mono.html',
    );
  });
});
