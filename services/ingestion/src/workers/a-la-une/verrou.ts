/**
 * Un seul passage d'« À la une » à la fois.
 *
 * Le nightly lance son passage en fin de synchronisation, l'intraday toutes les
 * deux heures : quand le nightly finit vers 6 h UTC, les deux se chevauchent
 * (16/12/2026, 06:02 et 06:04) et rédigent deux fois les mêmes sujets. Le
 * second passage voit le verrou pris et s'arrête sans rien écrire.
 *
 * Verrou consultatif de session Postgres, sur un client Prisma à une seule
 * connexion : prise et libération passent par la même session, et la mort du
 * processus le libère avec elle.
 */
import { PrismaClient } from '@prisma/client';

/** Le passage n'a pas eu lieu : un autre tient le verrou. */
export class PassageEnCours extends Error {
  constructor() {
    super('À la une : un autre passage est en cours, celui-ci est sauté');
    this.name = 'PassageEnCours';
  }
}

const CLE = 'clair:a-la-une';

/** L'URL de la base avec une seule connexion dans le pool. */
export function urlUneConnexion(url: string): string {
  const u = new URL(url);
  u.searchParams.set('connection_limit', '1');
  return u.toString();
}

/**
 * Exécute `passage` sous le verrou, ou lève `PassageEnCours` s'il est pris.
 */
export async function sousVerrou<T>(passage: () => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL absente');
  const session = new PrismaClient({ datasources: { db: { url: urlUneConnexion(url) } } });
  try {
    const [ligne] = await session.$queryRaw<{ pris: boolean }[]>`SELECT pg_try_advisory_lock(hashtext(${CLE})) AS pris`;
    if (!ligne?.pris) throw new PassageEnCours();
    try {
      return await passage();
    } finally {
      await session.$queryRaw`SELECT pg_advisory_unlock(hashtext(${CLE}))`.catch(() => undefined);
    }
  } finally {
    await session.$disconnect();
  }
}
