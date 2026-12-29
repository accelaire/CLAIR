// =============================================================================
// Auteurs des propositions de loi et de résolution (`dossiers_auteurs`)
// =============================================================================
//
// Ce qu'un parlementaire a déposé dit mieux ses sujets que sa commission. Deux
// sources, sans IA ni rapprochement par le nom :
//
//  - Assemblée : l'`initiateur` du dossier (`source_data`), un à trois auteurs.
//    Au-delà, c'est une initiative collective (destitution, référendum
//    d'initiative partagée) : la montrer sur 185 fiches n'apprend rien de
//    chacune. Un dossier qui commence au Sénat (`SN1`) y est écarté : son auteur
//    est lu sur le dossier du Sénat, sinon le texte compterait deux fois.
//  - Sénat : le premier signataire du texte de dépôt dans DOSLEG
//    (`ecr.ecrnumtri`), par son matricule. Les suivants cosignent.
//
// Écrit par différence, chaque nuit.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import { DUMP_DOSLEG } from '../sources/senat/dosleg-depots';
import { telechargerTablesDump, type LigneDump } from '../sources/senat/sens-client';
import { logger } from '../utils/logger';
import { differencier, tranches } from '../utils/synchro-differentielle';

const TABLES = ['loi', 'lecture', 'lecass', 'texte', 'ecr', 'auteur'] as const;
/** Origine « déposé au Sénat » d'un texte (`oritxt`). */
const DEPOSE_AU_SENAT = '1';
/** DOSLEG en donne plus de 2 000 depuis 2017 : beaucoup moins, le dump est tronqué. */
const PROPOSITIONS_SENAT_MINIMUM = 1500;

export type Nature = 'proposition_loi' | 'proposition_resolution';

export interface PropositionSenat {
  signet: string;
  nature: Nature;
  /** YYYY-MM-DD */
  dateDepot: string;
  /** Matricule du premier signataire */
  matricule: string;
}

const t = (v: string | null | undefined): string => (v ?? '').trim();

function grouper(lignes: readonly LigneDump[] | undefined, colonne: string): Map<string, LigneDump[]> {
  const r = new Map<string, LigneDump[]>();
  for (const l of lignes ?? []) {
    const liste = r.get(t(l[colonne]));
    if (liste) liste.push(l);
    else r.set(t(l[colonne]), [l]);
  }
  return r;
}

/** Les propositions déposées au Sénat, avec leur premier signataire. */
export function propositionsSenat(tables: ReadonlyMap<string, LigneDump[]>): PropositionSenat[] {
  const lectures = grouper(tables.get('lecture'), 'loicod');
  const lecass = grouper(tables.get('lecass'), 'lecidt');
  const textes = grouper(tables.get('texte'), 'lecassidt');
  const signataires = grouper(tables.get('ecr'), 'texcod');
  const auteurs = new Map((tables.get('auteur') ?? []).map((a) => [t(a.autcod), a]));

  const r: PropositionSenat[] = [];
  for (const loi of tables.get('loi') ?? []) {
    const type = t(loi.typloicod);
    const signet = t(loi.signet).toLowerCase();
    if (!/^pp/.test(type) || !signet) continue;
    const depot = (lectures.get(t(loi.loicod)) ?? [])
      .flatMap((l) => lecass.get(t(l.lecidt)) ?? [])
      .flatMap((l) => textes.get(t(l.lecassidt)) ?? [])
      .filter((x) => t(x.oritxtcod) === DEPOSE_AU_SENAT && /^\d{4}-\d\d-\d\d/.test(t(x.txtoritxtdat)))
      .sort((a, b) => t(a.txtoritxtdat).localeCompare(t(b.txtoritxtdat)) || Number(a.texcod) - Number(b.texcod))[0];
    if (!depot) continue;
    const premier = [...(signataires.get(t(depot.texcod)) ?? [])].sort((a, b) => Number(a.ecrnumtri) - Number(b.ecrnumtri))[0];
    const matricule = t(auteurs.get(t(premier?.autcod))?.autmat);
    if (!matricule) continue;
    r.push({
      signet,
      // Résolutions : `ppre`, `pprp`, `ppra`… ; `ppro` est une loi de programmation.
      nature: /^ppr[^o]/.test(type) ? 'proposition_resolution' : 'proposition_loi',
      dateDepot: t(depot.txtoritxtdat).slice(0, 10),
      matricule,
    });
  }
  return r;
}

export interface LigneAuteur {
  dossierId: string;
  parlementaireId: string;
  nature: Nature;
  dateDepot: Date;
}

/** Auteurs des propositions nées à l'Assemblée, d'un à trois par dossier. */
async function auteursAssemblee(prisma: PrismaClient): Promise<LigneAuteur[]> {
  return prisma.$queryRaw<LigneAuteur[]>(Prisma.sql`
    WITH d AS (
      SELECT id, date_depot, procedure_libelle,
             CASE jsonb_typeof(source_data #> '{initiateur,acteurs,acteur}')
               WHEN 'array' THEN source_data #> '{initiateur,acteurs,acteur}'
               WHEN 'object' THEN jsonb_build_array(source_data #> '{initiateur,acteurs,acteur}')
               ELSE '[]'::jsonb END AS acteurs,
             COALESCE(source_data #>> '{actesLegislatifs,acteLegislatif,0,codeActe}',
                      source_data #>> '{actesLegislatifs,acteLegislatif,codeActe}') AS premier_acte
      FROM dossiers_legislatifs
      WHERE legislature > 0 AND date_depot IS NOT NULL
        AND procedure_libelle IN ('Proposition de loi ordinaire', 'Projet ou proposition de loi organique',
          'Projet ou proposition de loi constitutionnelle', 'Résolution', 'Résolution Article 34-1')
    ), personnes AS (
      SELECT source_id AS ref, id AS personne_id FROM parlementaires WHERE source_id LIKE 'PA%'
      UNION
      SELECT source_id, personne_id FROM parlementaires_identifiants WHERE chambre = 'assemblee'
    )
    SELECT DISTINCT d.id AS "dossierId", p.personne_id AS "parlementaireId", d.date_depot::date AS "dateDepot",
           CASE WHEN d.procedure_libelle LIKE 'Résolution%' THEN 'proposition_resolution' ELSE 'proposition_loi' END AS nature
    FROM d
    CROSS JOIN LATERAL jsonb_array_elements(d.acteurs) a
    JOIN personnes p ON p.ref = a ->> 'acteurRef'
    WHERE jsonb_array_length(d.acteurs) BETWEEN 1 AND 3
      AND d.premier_acte IS DISTINCT FROM 'SN1'
      -- « Projet ou proposition » : un projet a pour auteur un ministre, qui peut avoir une fiche.
      AND NOT EXISTS (SELECT 1 FROM projets_loi pl WHERE pl.dossier_id = d.id)`);
}

export interface RapportAuteursTextes {
  crees: number;
  modifies: number;
  supprimes: number;
  inchanges: number;
  senat: { propositions: number; sansDossier: number; sansFiche: number };
}

export async function syncAuteursTextes(options: { archive?: string; dryRun?: boolean } = {}): Promise<RapportAuteursTextes> {
  const prisma = new PrismaClient();
  try {
    const propositions = propositionsSenat(await telechargerTablesDump(DUMP_DOSLEG, TABLES, { archive: options.archive }));
    if (propositions.length < PROPOSITIONS_SENAT_MINIMUM) {
      throw new Error(`DOSLEG : ${propositions.length} propositions (au moins ${PROPOSITIONS_SENAT_MINIMUM} attendues) : rien n'est écrit`);
    }
    const [assemblee, dossiers, senateurs, existants] = await Promise.all([
      auteursAssemblee(prisma),
      prisma.dossierLegislatif.findMany({ where: { uid: { startsWith: 'SENAT-' } }, select: { id: true, uid: true } }),
      prisma.$queryRaw<{ ref: string; id: string }[]>`
        SELECT source_id AS ref, id FROM parlementaires WHERE chambre = 'senat' AND source_id IS NOT NULL
        UNION SELECT source_id, personne_id FROM parlementaires_identifiants WHERE chambre = 'senat'`,
      prisma.dossierAuteur.findMany({ select: { id: true, dossierId: true, parlementaireId: true, nature: true, dateDepot: true } }),
    ]);
    const dossierDe = new Map(dossiers.map((d) => [d.uid.slice('SENAT-'.length).toLowerCase(), d.id]));
    const ficheDe = new Map(senateurs.map((s) => [s.ref, s.id]));
    const senat = { propositions: propositions.length, sansDossier: 0, sansFiche: 0 };
    const voulus = new Map(assemblee.map((l) => [`${l.dossierId}|${l.parlementaireId}`, l]));
    for (const p of propositions) {
      const dossierId = dossierDe.get(p.signet);
      const parlementaireId = ficheDe.get(p.matricule);
      if (!dossierId) senat.sansDossier++;
      else if (!parlementaireId) senat.sansFiche++;
      else voulus.set(`${dossierId}|${parlementaireId}`, { dossierId, parlementaireId, nature: p.nature, dateDepot: new Date(p.dateDepot) });
    }

    const cle = (l: { dossierId: string; parlementaireId: string }) => `${l.dossierId}|${l.parlementaireId}`;
    const d = differencier(existants, [...voulus.values()], { existant: cle, voulu: cle }, ['nature', 'dateDepot']);
    const rapport = { crees: d.aCreer.length, modifies: d.aModifier.length, supprimes: d.aSupprimer.length, inchanges: d.inchanges, senat };
    if (!options.dryRun) {
      for (const lot of tranches(d.aCreer, 1000)) await prisma.dossierAuteur.createMany({ data: lot, skipDuplicates: true });
      for (const { existant, voulu } of d.aModifier) {
        await prisma.dossierAuteur.update({ where: { id: existant.id }, data: { nature: voulu.nature, dateDepot: voulu.dateDepot } });
      }
      for (const lot of tranches(d.aSupprimer, 1000)) await prisma.dossierAuteur.deleteMany({ where: { id: { in: lot.map((l) => l.id) } } });
    }
    logger.info({ ...rapport, dryRun: !!options.dryRun }, 'Auteurs des propositions à jour');
    return rapport;
  } finally {
    await prisma.$disconnect();
  }
}
