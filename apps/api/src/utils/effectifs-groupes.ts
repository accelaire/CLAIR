import type { PrismaClient } from '@prisma/client';

/**
 * Effectif de groupes de l'Assemblée : les PERSONNES qui y ont eu un mandat
 * dans leur législature, et non les lignes de mandat. Un député parti au
 * Gouvernement puis revenu dans le même groupe a deux périodes, donc deux
 * lignes : `_count.mandatsParlementaires` le comptait deux fois.
 */
export async function personnesParGroupe(prisma: PrismaClient, groupeIds: readonly string[]): Promise<Map<string, number>> {
  if (groupeIds.length === 0) return new Map();
  const lignes = await prisma.$queryRaw<Array<{ groupeId: string; n: number }>>`
    SELECT groupe_id AS "groupeId", COUNT(DISTINCT personne_id)::int AS n
    FROM mandats_parlementaires
    WHERE groupe_id = ANY(${[...groupeIds]}::text[])
    GROUP BY groupe_id`;
  return new Map(lignes.map((l) => [l.groupeId, l.n]));
}

/**
 * Une entrée par personne parmi ses mandats d'une période : la plus récente
 * (le député revenu apparaît une fois, avec sa dernière période).
 */
export function uneParPersonne<M extends { personne: { id: string }; dateDebut: Date }>(mandats: readonly M[]): M[] {
  const parPersonne = new Map<string, M>();
  for (const m of mandats) {
    const deja = parPersonne.get(m.personne.id);
    if (!deja || m.dateDebut.getTime() > deja.dateDebut.getTime()) parPersonne.set(m.personne.id, m);
  }
  // Ordre d'entrée conservé (la requête trie par nom).
  return mandats.filter((m) => parPersonne.get(m.personne.id) === m);
}
