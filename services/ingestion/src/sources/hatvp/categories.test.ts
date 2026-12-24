import { describe, expect, it } from 'vitest';
import { typeDeCategorie } from './categories';

describe('typeDeCategorie', () => {
  it('range les cabinets, dans les deux graphies du registre', () => {
    expect(typeDeCategorie('Cabinet de conseil')).toBe('cabinet');
    expect(typeDeCategorie('Cabinet de conseils')).toBe('cabinet');
    expect(typeDeCategorie("Cabinet d'avocats")).toBe('cabinet');
    expect(typeDeCategorie('Cabinet d’avocats')).toBe('cabinet');
  });
  it('ne prend plus une organisation professionnelle pour une entreprise', () => {
    expect(typeDeCategorie('Organisation syndicale et professionnelle')).toBe('organisation_pro');
    expect(typeDeCategorie('Fédération professionnelle')).toBe('organisation_pro');
    expect(typeDeCategorie("Société commerciale et civile (autre que cabinet d'avocats et société de conseil)")).toBe('entreprise');
    expect(typeDeCategorie('Etablissement public exerçant une activité industrielle et commerciale')).toBe('entreprise');
  });
  it('ne devine rien pour une catégorie inconnue', () => {
    expect(typeDeCategorie('Cabinet')).toBeNull();
    expect(typeDeCategorie('')).toBeNull();
  });
});
