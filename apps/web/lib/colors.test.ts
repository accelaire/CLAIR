import { describe, expect, it } from 'vitest';
import { couleurDeTexteSur } from './colors';

describe('couleurDeTexteSur', () => {
  it('écrit en foncé sur les couleurs claires des groupes', () => {
    // LIOT, DR, SOC, LREM : le blanc y était illisible.
    for (const fond of ['#FFD96F', '#8CB0DC', '#FF8080', '#FFCC00', '#CCCCCC']) {
      expect(couleurDeTexteSur(fond)).toBe('#0f172a');
    }
  });

  it('garde le blanc sur les couleurs foncées', () => {
    // RN, LFI-NFP, EPR, GDR.
    for (const fond of ['#313567', '#C00D0D', '#7B4591', '#A41914']) {
      expect(couleurDeTexteSur(fond)).toBe('#ffffff');
    }
  });

  it('lit la notation courte et ignore la casse', () => {
    expect(couleurDeTexteSur('#fff')).toBe('#0f172a');
    expect(couleurDeTexteSur('000')).toBe('#ffffff');
  });

  it('garde le blanc quand la couleur est absente ou illisible', () => {
    expect(couleurDeTexteSur(null)).toBe('#ffffff');
    expect(couleurDeTexteSur(undefined)).toBe('#ffffff');
    expect(couleurDeTexteSur('')).toBe('#ffffff');
    expect(couleurDeTexteSur('rgb(0, 0, 0)')).toBe('#ffffff');
  });
});
