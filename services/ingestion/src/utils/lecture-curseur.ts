import { Prisma, type PrismaClient } from '@prisma/client';

const LOT = 5000;
/** Lecture et calcul compris : une minute ou deux d'ordinaire, dix quand le disque est lent. */
const DUREE_MAX_MS = 20 * 60_000;

/**
 * Lit une grande partie d'une table par lots, dans l'ordre que Postgres choisit :
 * celui du disque. Paginer par `id` (un uuid) fait sauter d'un bout à l'autre du
 * disque : 10 à 13 s par lot de 5 000 amendements en production, contre 1 s ainsi.
 *
 * L'ordre des lignes n'est donc pas garanti : `traiter` ne doit pas en dépendre.
 * Le curseur voit la table telle qu'elle était à son ouverture : une ligne modifiée
 * pendant la lecture n'est ni sautée ni lue deux fois.
 */
export async function lireParCurseur<T, R>(db: PrismaClient, requete: Prisma.Sql, traiter: (lots: AsyncIterable<T[]>) => Promise<R>): Promise<R> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`DECLARE lecture NO SCROLL CURSOR FOR ${requete}`;
      async function* lots(): AsyncGenerator<T[]> {
        for (;;) {
          const lot = await tx.$queryRaw<T[]>`FETCH ${Prisma.raw(String(LOT))} FROM lecture`;
          if (lot.length === 0) break;
          yield lot;
        }
        await tx.$executeRaw`CLOSE lecture`;
      }
      return traiter(lots());
    },
    { timeout: DUREE_MAX_MS, maxWait: 10_000 },
  );
}
