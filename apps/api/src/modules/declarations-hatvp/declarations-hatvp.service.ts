import type { Prisma, PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';

// =============================================================================
// Déclarations HATVP (G4, #127) : ce que la HATVP publie sur un parlementaire
// ou un membre du Gouvernement (SPEC-DECLARATIONS-HATVP).
//
// - Le patrimoine d'un parlementaire n'est pas publié : il se consulte en
//   préfecture (Code électoral, art. LO 135-2). Ni date de publication, ni
//   document, ni contenu.
// - Le patrimoine d'un membre du Gouvernement est publié par la HATVP (loi
//   2013-907, art. 5) : son document, pas son contenu, dont la loi ne prévoit
//   pas la réutilisation.
// - Le contenu des déclarations d'intérêts est celui que le déclarant a saisi,
//   tel quel. « [Données non publiées] » marque ce que la HATVP ne publie pas.
// - Une déclaration que la HATVP retire (fin des fonctions) disparaît d'ici à
//   la synchronisation suivante.
// =============================================================================

export const SOURCE_DECLARATIONS = {
  nom: 'Haute Autorité pour la transparence de la vie publique (HATVP), open data des déclarations',
  url: 'https://www.hatvp.fr/open-data/',
  licence: 'Licence Ouverte',
} as const;

export const HATVP = 'https://www.hatvp.fr';

/** Les définitions, telles que les routes les donnent dans leur description OpenAPI. */
export const DEFINITIONS_DECLARATIONS =
  'Source : l’open data de la HATVP (Licence Ouverte), relu chaque nuit. CLAIR ne montre que ce que la HATVP ' +
  'publie aujourd’hui : une déclaration retirée par la HATVP (fin des fonctions) disparaît. `publication` : ' +
  '`publiee` (document en ligne sur hatvp.fr), `prefecture` (patrimoine d’un parlementaire : consultable en ' +
  'préfecture seulement, Code électoral art. LO 135-2), `a_venir`, `prefecture_a_venir`, `en_cours` (déposée, ' +
  'pas encore publiée), `autre`. `document` : le PDF publié. `contenu` (déclarations d’intérêts publiées ' +
  'seulement) : section par section, les textes tels que saisis par le déclarant ; « [Données non publiées] » ' +
  'marque ce que la HATVP ne publie pas (adresses, noms des proches). Le patrimoine d’un membre du Gouvernement ' +
  'est listé avec son document, sans contenu : la loi n’en prévoit pas la réutilisation (loi 2013-907, art. 5 IV).';

export const LIBELLES_DOCUMENT: Record<string, string> = {
  dia: 'Déclaration d’intérêts et d’activités',
  diam: 'Déclaration d’intérêts et d’activités (modification)',
  di: 'Déclaration d’intérêts',
  dim: 'Déclaration d’intérêts (modification)',
  dsp: 'Déclaration de situation patrimoniale',
  dspm: 'Déclaration de situation patrimoniale (modification)',
  dspfm: 'Déclaration de situation patrimoniale de fin de mandat',
  appreciation: 'Appréciation de la Haute Autorité',
};

export type Publication = 'publiee' | 'prefecture' | 'a_venir' | 'prefecture_a_venir' | 'en_cours' | 'autre';

const PARLEMENTAIRES = ['depute', 'senateur'];

/** L'état de publication d'une déclaration, lu dans le statut de la liste. */
export function publication(d: { statut: string; typeMandat: string; typeDocument: string; document: string | null }): Publication {
  if (d.statut === 'Livrée') {
    if (PARLEMENTAIRES.includes(d.typeMandat) && d.typeDocument.startsWith('dsp')) return 'prefecture';
    return d.document ? 'publiee' : 'autre';
  }
  if (d.statut === 'Déclaration déposée - publication à venir') return 'a_venir';
  if (d.statut === 'Déclaration déposée - publication en préfecture à venir') return 'prefecture_a_venir';
  if (d.statut === 'En cours') return 'en_cours';
  // L'appréciation de la Haute Autorité n'a pas de statut, mais un document
  return d.document ? 'publiee' : 'autre';
}

const jour = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

const SELECT_DECLARATION = {
  id: true,
  typeMandat: true,
  typeDocument: true,
  qualite: true,
  dateDepot: true,
  datePublication: true,
  statut: true,
  document: true,
  contenu: true,
  declarant: { select: { urlDossier: true } },
} as const satisfies Prisma.HatvpDeclarationSelect;

type LigneDeclaration = Prisma.HatvpDeclarationGetPayload<{ select: typeof SELECT_DECLARATION }>;

/** Une déclaration, telle que l'API la sert. `avecContenu` : le contenu, sinon sa seule présence. */
export function versDeclaration(d: LigneDeclaration, avecContenu: boolean) {
  const etat = publication(d);
  const contenu = etat === 'publiee' ? d.contenu : null;
  return {
    id: d.id,
    typeDocument: d.typeDocument,
    libelle: LIBELLES_DOCUMENT[d.typeDocument] ?? d.typeDocument,
    /** 'depute' | 'senateur' | 'gouvernement' : le mandat ou la fonction déclarée */
    typeMandat: d.typeMandat,
    qualite: d.qualite,
    dateDepot: jour(d.dateDepot),
    /** Seulement pour une déclaration publiée en ligne */
    datePublication: etat === 'publiee' ? jour(d.datePublication) : null,
    publication: etat,
    /** Statut tel que la HATVP l'écrit */
    statut: d.statut,
    /** PDF publié sur hatvp.fr */
    document: etat === 'publiee' && d.document ? `${HATVP}/livraison/dossiers/${encodeURIComponent(d.document)}` : null,
    /** Page de la personne sur hatvp.fr */
    urlDossier: `${HATVP}${d.declarant.urlDossier}`,
    contenuDisponible: contenu !== null,
    ...(avecContenu ? { contenu } : {}),
  };
}

export type DeclarationServie = ReturnType<typeof versDeclaration>;

/**
 * `tous` : le contenu de chaque déclaration d'intérêts publiée ; `dernier` :
 * seulement celui de la plus récente de chaque fonction (mandat, Gouvernement),
 * les autres gardent `contenuDisponible`. Toutes les versions d'une fiche
 * pèsent jusqu'à 137 Ko, la dernière 4 Ko en médiane (décembre 2026).
 */
export type PorteeContenu = 'tous' | 'dernier';

/** Ne garde que le contenu de la déclaration la plus récente de chaque fonction (liste triée, plus récentes d'abord). */
export function garderDernierContenu(declarations: DeclarationServie[]): DeclarationServie[] {
  const vus = new Set<string>();
  return declarations.map((d) => {
    if (!('contenu' in d) || d.contenu === null) return d;
    if (vus.has(d.typeMandat)) return { ...d, contenu: null };
    vus.add(d.typeMandat);
    return d;
  });
}

/** Plus récentes d'abord ; les déclarations sans date de dépôt (en cours) en tête. Tri total. */
const ORDRE: Prisma.HatvpDeclarationOrderByWithRelationInput[] = [
  { dateDepot: { sort: 'desc', nulls: 'first' } },
  { typeDocument: 'asc' },
  { id: 'asc' },
];

export class DeclarationsHatvpService {
  private readonly CACHE_TTL = 3600;

  constructor(private prisma: PrismaClient, private redis?: Redis) {}

  private async lire(where: Prisma.HatvpDeclarationWhereInput, avecContenu: boolean) {
    const lignes = await this.prisma.hatvpDeclaration.findMany({ where, select: SELECT_DECLARATION, orderBy: ORDRE });
    return lignes.map((l) => versDeclaration(l, avecContenu));
  }

  /** La liste, sans le contenu : le bloc `declarations` de la fiche d'un parlementaire. */
  async resumeDuParlementaire(parlementaireId: string): Promise<DeclarationServie[]> {
    return this.lire({ declarant: { parlementaireId } }, false);
  }

  /** Date du fichier de la HATVP lu par la dernière synchronisation (`source_states`). */
  private async source() {
    const s = await this.prisma.sourceState.findUnique({
      where: { source_dataType: { source: 'hatvp', dataType: 'declarations' } },
      select: { lastModified: true, lastSyncAt: true },
    });
    return { ...SOURCE_DECLARATIONS, miseAJour: jour(s?.lastModified ?? s?.lastSyncAt ?? null) };
  }

  private async avecCache<T>(cle: string, calcul: () => Promise<T>): Promise<T> {
    const cache = await this.redis?.get(cle);
    if (cache) return JSON.parse(cache) as T;
    const r = await calcul();
    await this.redis?.setex(cle, this.CACHE_TTL, JSON.stringify(r));
    return r;
  }

  /** Les déclarations d'un parlementaire, avec le contenu des déclarations d'intérêts. */
  async duParlementaire(parlementaireId: string, portee: PorteeContenu = 'tous') {
    return this.avecCache(`declarations-hatvp:parlementaire:${parlementaireId}:${portee}`, async () => {
      const declarations = await this.lire({ declarant: { parlementaireId } }, true);
      return { data: { declarations: portee === 'dernier' ? garderDernierContenu(declarations) : declarations }, source: await this.source() };
    });
  }

  /**
   * Les déclarations d'un membre du Gouvernement : celles de sa fonction et,
   * s'il est parlementaire, celles de son mandat (la même personne).
   */
  async duMembre(membre: { id: string; parlementaireId: string | null }, portee: PorteeContenu = 'tous') {
    return this.avecCache(`declarations-hatvp:membre:${membre.id}:${portee}`, async () => {
      const declarations = await this.lire(
        {
          declarant: membre.parlementaireId
            ? { OR: [{ membreGouvernementId: membre.id }, { parlementaireId: membre.parlementaireId }] }
            : { membreGouvernementId: membre.id },
        },
        true,
      );
      return { data: { declarations: portee === 'dernier' ? garderDernierContenu(declarations) : declarations }, source: await this.source() };
    });
  }
}
