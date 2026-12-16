import { describe, it, expect } from 'vitest';
import { urlUneConnexion } from './verrou';

describe('urlUneConnexion', () => {
  it('limite le pool à une connexion en gardant les autres paramètres', () => {
    const u = new URL(urlUneConnexion('postgresql://u:p@hote:5432/base?connect_timeout=60'));
    expect(u.searchParams.get('connection_limit')).toBe('1');
    expect(u.searchParams.get('connect_timeout')).toBe('60');
    expect(u.pathname).toBe('/base');
  });

  it('remplace une limite déjà posée', () => {
    expect(new URL(urlUneConnexion('postgresql://u:p@hote/base?connection_limit=9')).searchParams.getAll('connection_limit')).toEqual(['1']);
  });
});
