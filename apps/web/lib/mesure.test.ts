import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { issueRecherche, mesurer } from './mesure';

describe('mesurer', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {});
    vi.stubEnv('NEXT_PUBLIC_PLAUSIBLE_DOMAIN', 'exemple.test');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("n'envoie rien, et ne garde rien, sans mesure d'audience configurée", () => {
    vi.stubEnv('NEXT_PUBLIC_PLAUSIBLE_DOMAIN', '');
    mesurer('Onglet de fiche', { onglet: 'amendements' });
    expect(window.plausible).toBeUndefined();
  });

  it('passe les propriétés au script, sans toucher au taux de rebond', () => {
    const plausible = vi.fn();
    window.plausible = plausible;
    mesurer('Recherche', { resultat: 'sans' });
    expect(plausible).toHaveBeenCalledWith('Recherche', { props: { resultat: 'sans' }, interactive: false });
  });

  it('garde dans la file du script, dans l’ordre, ce qui part avant son chargement', () => {
    mesurer('Onglet de fiche', { onglet: 'votes' });
    mesurer('Invitation à donner son avis', {});
    expect((window.plausible?.q as unknown[][]).map((args) => args[0])).toEqual([
      'Onglet de fiche',
      'Invitation à donner son avis',
    ]);
  });
});

describe('issueRecherche', () => {
  it.each([
    [0, false, 'sans'],
    [0, true, 'sans'],
    [3, true, 'approchant'],
    [3, false, 'avec'],
  ] as const)('%i résultat(s), approximatif %s : %s', (total, approximatif, attendu) => {
    expect(issueRecherche({ counts: { total }, approximatif })).toBe(attendu);
  });
});
