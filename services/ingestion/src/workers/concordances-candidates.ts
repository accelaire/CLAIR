// =============================================================================
// Worker : passages communs à relire
// =============================================================================
//
// Cherche les passages communs aux déclarations HATVP et aux amendements
// (`concordances-regle.ts`), et range les nouveaux dans `concordances` sans
// verdict (`sens` nul). Rien n'est publié ici : l'API ne sert que `sens` = 'meme',
// que seule la relecture pose (`relecture-concordances.ts`).
//
// Recalcul complet : la rareté d'un passage dépend de tout le corpus. Une ligne
// déjà relue n'est pas touchée, sauf si son texte a changé depuis et qu'un autre
// passage est commun : elle repart à la relecture. Un retrait à la main reste.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { tranches } from '../utils/synchro-differentielle';
import { chercherCandidats, extraire, METHODE_CONCORDANCES, type Candidat, type Fiche, type TexteAmendement } from './concordances-regle';
import { TEXTE_CHANGE } from './preuves-lobbying';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

const LECTURE = 5000;
const TAILLE_LOT = 1000;
/** Au-delà d'un tel afflux, c'est la règle ou une source qui a cassé : rien n'est écrit. */
const NOUVEAUX_MAX = 3000;

/** Les mêmes amendements que les citations : l'Assemblée depuis la 17e législature, et le Sénat. */
const PERIMETRE = Prisma.sql`(a.chambre = 'senat' OR a.legislature >= 17)`;

async function* lireAmendements(depuis: string): AsyncGenerator<TexteAmendement[]> {
  let dernier = '';
  for (;;) {
    const lot = await db().$queryRaw<TexteAmendement[]>`
      SELECT a.id, a.date_depot::date::text AS "dateDepot", a.dossier_id AS "dossierId", a.dispositif, a.expose_sommaire AS expose
      FROM amendements a
      WHERE a.id > ${dernier} AND ${PERIMETRE} AND a.date_depot >= ${depuis}::date
      ORDER BY a.id LIMIT ${LECTURE}`;
    if (lot.length === 0) return;
    yield lot;
    dernier = lot[lot.length - 1]!.id;
  }
}

/** Calcule les couples candidats, sans rien écrire. */
export async function calculerCandidats(): Promise<Awaited<ReturnType<typeof chercherCandidats>> & { fiches: number }> {
  // Une fiche retirée par la HATVP reste affichée dans CLAIR : elle compte. Un doublon masqué, non.
  const fiches = await db().$queryRaw<Fiche[]>`
    SELECT f.id, f.lobbyiste_id AS organisation, f.objet, f.observation, e.date_debut::text AS debut, e.date_fin::text AS fin
    FROM activites_lobby f JOIN exercices_lobby e ON e.id = f.exercice_id
    WHERE f.masquee IS NULL ORDER BY f.id`;
  // Les titres qu'un passage peut recopier : textes en discussion, et lois, ordonnances et codes de l'index LEGI.
  const titres = await db().$queryRaw<{ titre: string }[]>`
    SELECT d.titre FROM dossiers_legislatifs d WHERE EXISTS (SELECT 1 FROM amendements a WHERE a.dossier_id = d.id AND ${PERIMETRE})
    UNION
    SELECT titre FROM legi_textes WHERE nature IN ('LOI', 'LOI_ORGANIQUE', 'LOI_CONSTIT', 'ORDONNANCE', 'CODE')`;
  const depuis = fiches.reduce((min, f) => (f.debut < min ? f.debut : min), '9999-12-31');
  const resultat = await chercherCandidats(fiches, lireAmendements(depuis), titres.map((t) => t.titre));
  return { ...resultat, fiches: fiches.length };
}

export interface BilanCandidats {
  fiches: number;
  amendementsLus: number;
  candidats: number;
  /** Déjà relus, ou retirés à la main : laissés tels quels. */
  dejaJuges: number;
  nouveaux: number;
  /** Relus autrefois, dont le texte a changé : à relire de nouveau. */
  aRejuger: number;
  /** Encore à relire, avec un passage différent. */
  modifies: number;
  /** Jamais relus, et plus candidats : supprimés. */
  abandonnes: number;
  aRelire: number;
}

/** Cherche les candidats et met à jour la file de relecture. `dryRun` : compte sans écrire. */
export async function rechercherConcordances(options: { dryRun?: boolean } = {}): Promise<BilanCandidats> {
  const { candidats, amendementsLus, fiches } = await calculerCandidats();
  const cle = (c: { activiteId: string; amendementId: string }) => `${c.activiteId}|${c.amendementId}`;
  const existantes = new Map((await db().concordance.findMany()).map((c) => [cle(c), c]));

  const passages = await lirePassages(candidats);
  const ligne = (c: Candidat) => ({
    activiteId: c.activiteId,
    amendementId: c.amendementId,
    champHatvp: c.champHatvp,
    passageHatvp: c.passageHatvp,
    champAmendement: c.champAmendement,
    passageAmendement: passages.get(cle(c))!,
    motsPropres: c.motsPropres,
    nbOrganisations: c.nbOrganisations,
    methode: METHODE_CONCORDANCES,
  });

  const aCreer: ReturnType<typeof ligne>[] = [];
  const aModifier: { id: string; data: Prisma.ConcordanceUpdateInput }[] = [];
  let dejaJuges = 0;
  let aRejuger = 0;
  let modifies = 0;
  for (const c of candidats) {
    const e = existantes.get(cle(c));
    const { activiteId: _a, amendementId: _b, ...voulu } = ligne(c);
    if (!e) {
      aCreer.push(ligne(c));
    } else if (e.sens === null && e.retireLe === null) {
      if (e.passageHatvp === voulu.passageHatvp && e.passageAmendement === voulu.passageAmendement && e.nbOrganisations === voulu.nbOrganisations && e.motsPropres === voulu.motsPropres) continue;
      modifies++;
      aModifier.push({ id: e.id, data: voulu });
    } else if (e.motifRetrait === TEXTE_CHANGE) {
      aRejuger++;
      aModifier.push({ id: e.id, data: { ...voulu, sens: null, relecture: null, retireLe: null, motifRetrait: null } });
    } else {
      dejaJuges++;
    }
  }
  const voulues = new Set(candidats.map(cle));
  const abandonnees = [...existantes.values()].filter((e) => e.sens === null && e.retireLe === null && !voulues.has(cle(e)));
  if (aCreer.length > NOUVEAUX_MAX) throw new Error(`Recherche refusée : ${aCreer.length} nouveaux candidats d'un coup (au plus ${NOUVEAUX_MAX})`);

  if (!options.dryRun) {
    await db().$transaction(
      async (tx) => {
        for (const lot of tranches(aCreer, TAILLE_LOT)) await tx.concordance.createMany({ data: lot });
        for (const { id, data } of aModifier) await tx.concordance.update({ where: { id }, data });
        if (abandonnees.length > 0) await tx.concordance.deleteMany({ where: { id: { in: abandonnees.map((a) => a.id) }, sens: null } });
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }
  const enAttente = [...existantes.values()].filter((e) => e.sens === null && e.retireLe === null).length;
  const bilan: BilanCandidats = {
    fiches,
    amendementsLus,
    candidats: candidats.length,
    dejaJuges,
    nouveaux: aCreer.length,
    aRejuger,
    modifies,
    abandonnes: abandonnees.length,
    aRelire: enAttente - abandonnees.length + aCreer.length + aRejuger,
  };
  logger.info({ ...bilan, dryRun: options.dryRun ?? false }, 'Concordances : candidats');
  return bilan;
}

/** Le passage tel que l'amendement l'écrit : les textes ne sont pas gardés pendant la recherche. */
async function lirePassages(candidats: readonly Candidat[]): Promise<Map<string, string>> {
  const textes = new Map<string, { dispositif: string | null; expose: string | null }>();
  for (const lot of tranches([...new Set(candidats.map((c) => c.amendementId))], 2000)) {
    const lignes = await db().amendement.findMany({ where: { id: { in: lot } }, select: { id: true, dispositif: true, exposeSommaire: true } });
    for (const a of lignes) textes.set(a.id, { dispositif: a.dispositif, expose: a.exposeSommaire });
  }
  return new Map(candidats.map((c) => [`${c.activiteId}|${c.amendementId}`, extraire(textes.get(c.amendementId)![c.champAmendement]!, c.debut, c.mots)]));
}
