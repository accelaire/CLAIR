import { Prisma, type PrismaClient } from '@prisma/client';
import { contientTousLesMots, motifSansAccent, motsUtiles } from './termes';

/** Les textes cherchés mot à mot : table et colonnes, écrites ici et jamais reçues d'une requête. */
const TEXTES = {
  scrutins: Prisma.sql`SELECT id, titre AS texte FROM scrutins WHERE titre`,
  dossiers: Prisma.sql`SELECT id, titre AS texte FROM dossiers_legislatifs WHERE titre`,
  petitions: Prisma.sql`SELECT id, titre AS texte FROM petitions WHERE titre`,
  sujets: Prisma.sql`SELECT id, concat_ws(' ', label, description) AS texte FROM sujets WHERE concat_ws(' ', label, description)`,
  lobbyistes: Prisma.sql`SELECT id, nom AS texte FROM lobbyistes WHERE nom`,
  commissions: Prisma.sql`SELECT id, concat_ws(' ', nom, nom_court) AS texte FROM commissions WHERE concat_ws(' ', nom, nom_court)`,
} as const;

/** Au-delà, la recherche est trop vague pour servir, et la liste d'ids trop longue pour une requête. */
const MAX_IDS = 5000;

/** Les ids des textes qui contiennent tous les mots utiles de la recherche, dans n'importe quel ordre et sans égard aux accents. */
export async function idsParMots(prisma: Pick<PrismaClient, '$queryRaw'>, ou: keyof typeof TEXTES, recherche: string): Promise<string[]> {
  const mots = motsUtiles(recherche);
  if (mots.length === 0) return [];
  const lignes = await prisma.$queryRaw<Array<{ id: string; texte: string }>>(
    Prisma.sql`${TEXTES[ou]} ILIKE ALL(${mots.map(motifSansAccent)})`,
  );
  const ids = lignes.filter((l) => contientTousLesMots(l.texte, mots)).map((l) => l.id);
  return ids.length > MAX_IDS ? [] : ids;
}
