// =============================================================================
// Worker — Renvois au droit en vigueur dans le texte des amendements
// =============================================================================
//
// Repère dans le dispositif d'un amendement et dans son exposé sommaire les
// textes et articles du droit français cités (« l'article L. 121-1 du code de
// la consommation ») et les rattache à l'index LEGI (`legi_textes`,
// `legi_articles`, workers/index-legi.ts) : identifiant Légifrance de
// l'article, dans sa version en vigueur à la date de dépôt (T5, ticket #46).
// Le résultat va dans `amendements_renvois`, une ligne par amendement traité,
// renvois en positions dans `amendements.dispositif` (`renvois`) et dans
// `amendements.expose_sommaire` (`renvois_expose`).
//
// La grammaire est celle de @tricoteuses/tisseuse ; la résolution, la nôtre,
// adossée à l'index LEGI (`ResolveurLegi`). Deux écarts assumés avec le
// résolveur de référence :
//  - pas de devinette par numéro seul (`getUniqueActiveArticlesByNum`) : un
//    « article 3 » sans texte désigne presque toujours un article du texte en
//    discussion, que la devinette envoyait vers un décret au hasard (essai du
//    25/10/2026) ;
//  - pas de sections (titres, chapitres) : l'index n'en garde pas.
//
// Contexte : un dispositif dit souvent « À l'alinéa 3, … l'article L. 632-1 … »
// sans nommer le code, que nomme l'article du projet amendé. Pour un amendement
// AN sur un article (pas « après l'article »), le texte de cet article
// (`textes_articles`) est lu d'abord, et le dernier texte qu'il cite sert de
// texte courant au dispositif. L'exposé est lu avec le même contexte, mais
// n'en garde que les articles dont le texte est nommé (`texteNomme`).
// =============================================================================

import { createHash } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import type {
  LegiArticleInfo,
  LegiResolver,
  LegiSectionInfo,
  TextAstText,
  TextTitlesInfoRow,
} from '@tricoteuses/tisseuse';
import { articleKeyFromArticleVise } from '../sources/assemblee-nationale/textes-client.js';
import { articleLookupKeys } from '../utils/article-scrutin.js';
import { logger } from '../utils/logger.js';
import {
  VERSION_DETECTION, VERSION_DETECTION_RESUMES, VERSION_DETECTION_TITRES,
} from '../utils/version-renvois-legi.js';

const prisma = new PrismaClient();

type Tisseuse = typeof import('@tricoteuses/tisseuse');


/**
 * La DILA consolide un texte publié au Journal officiel avec quelques jours ou
 * semaines de retard : un amendement récent qui cite une loi toute neuve est
 * recalculé chaque nuit pendant cette durée.
 */
const JOURS_RECALCUL_RECENTS = 45;

/** Amendements lus, analysés et écrits par lot. */
const TAILLE_LOT = 500;

/**
 * Identifiants choisis par lecture de la table. Une nuit ordinaire (16 000
 * amendements en décembre 2026) tient dans une seule ; la borne ne sert qu'à
 * `--tout`, pour ne pas garder un million d'identifiants en mémoire.
 */
const TAILLE_CHOIX = 50_000;

/**
 * Amendements calculés par une version antérieure de la détection, et qui
 * n'ont pas d'autre raison d'être recalculés, repris par un passage sans
 * `--tout`. Une nouvelle version recalcule ainsi toute la base en quelques
 * nuits (535 000 amendements en novembre 2026) au lieu d'allonger une seule
 * nuit de plusieurs heures. `sync-renvois-legi --tout` va plus vite.
 */
const RATTRAPAGE_PAR_PASSAGE = 60_000;

/**
 * Natures dont les titres ne sont pas chargés. Les arrêtés font 60 % des
 * titres de l'index (92 000) : sans eux, mesuré sur 3 000 amendements le
 * 31/10/2026, le chargement passe de 75 s à 6 s et de 1,85 à 0,89 Go, pour un
 * lien de moins sur 2 840. Les 12 titres que tisseuse ne sait pas lire en
 * sont tous.
 */
const NATURES_TITRES_IGNOREES: ReadonlySet<string> = new Set(['ARRETE']);

/** Fin de vigueur des versions sans fin connue, comme la DILA l'écrit. */
const FIN_OUVERTE = '2999-01-01';

export interface RenvoiLegi {
  /** Positions dans le texte analysé (dispositif ou exposé), en unités de code UTF-16 (`String#slice`). */
  debut: number;
  fin: number;
  type: 'article' | 'texte';
  /** LEGIARTI de la version citée (article seulement). */
  article?: string;
  /** CID du texte : LEGITEXT d'un code, JORFTEXT d'un texte publié au JO. */
  cid: string;
  /** Nature LEGI du texte (CODE, LOI…), si l'index la connaît. */
  nature: string | null;
  /** Numéro de l'article cité (« 49 », « L121-1 ») : titres des scrutins seulement (`precis`). */
  num?: string;
  /** Alinéa cité de l'article (3 pour « article 49, alinéa 3 ») : titres des scrutins seulement (`precis`). */
  alinea?: number;
}

// =============================================================================
// RÉSOLVEUR
// =============================================================================

interface VersionArticle {
  id: string;
  num: string;
  dateDebut: string;
  dateFin: string;
}

/** La version était-elle en vigueur ce jour-là ? Bornes de la DILA : début inclus, fin exclue. */
export function enVigueur(v: { dateDebut: string; dateFin: string }, date: string): boolean {
  return v.dateDebut <= date && date < v.dateFin;
}

/** Date LEGI → date de titre pour tisseuse : la fin ouverte n'est pas une date. */
function dateTitre(d: string | null): string | null {
  return d && d !== FIN_OUVERTE ? d : null;
}

export interface ResolveurLegi extends LegiResolver {
  /** Nature du texte, d'après les titres chargés. */
  natureDe(cid: string): string | null;
  /** Date du texte (signature), d'après les titres chargés. */
  dateDe(cid: string): string | null;
  /** CID du texte d'un article déjà rencontré. */
  cidDeLArticle(id: string): string | undefined;
  /** Titres écartés parce que tisseuse ne sait pas les lire. */
  titresEcartes: string[];
}

/**
 * Résolveur adossé à l'index LEGI. Les articles d'un texte sont lus une fois,
 * à la première citation de ce texte, puis gardés en mémoire : un passage cite
 * quelques milliers de textes, pas les 150 000 de l'index.
 */
export function creerResolveur(t: Tisseuse, db: PrismaClient = prisma): ResolveurLegi {
  class Resolveur extends t.LegiResolver implements ResolveurLegi {
    private articlesParCid = new Map<string, Promise<Map<string, VersionArticle[]>>>();
    private cidParArticle = new Map<string, string>();
    private natureParCid = new Map<string, string>();
    private dateParCid = new Map<string, string>();
    private titres: Promise<void> | undefined;
    titresEcartes: string[] = [];

    natureDe(cid: string): string | null {
      return this.natureParCid.get(cid) ?? null;
    }

    dateDe(cid: string): string | null {
      return this.dateParCid.get(cid) ?? null;
    }

    cidDeLArticle(id: string): string | undefined {
      return this.cidParArticle.get(id);
    }

    private articlesDuTexte(cid: string): Promise<Map<string, VersionArticle[]>> {
      let p = this.articlesParCid.get(cid);
      if (!p) {
        p = (async () => {
          const lignes = await db.$queryRaw<VersionArticle[]>`
            SELECT id, num,
              coalesce(date_debut::text, '0001-01-01') AS "dateDebut",
              coalesce(date_fin::text, ${FIN_OUVERTE}) AS "dateFin"
            FROM legi_articles WHERE cid = ${cid} AND num IS NOT NULL`;
          const parNum = new Map<string, VersionArticle[]>();
          for (const l of lignes) {
            this.cidParArticle.set(l.id, cid);
            const versions = parNum.get(l.num);
            if (versions) versions.push(l);
            else parNum.set(l.num, [l]);
          }
          return parNum;
        })();
        this.articlesParCid.set(cid, p);
      }
      return p;
    }

    async getActiveArticlesByTextAndNum({ date, num, textId }: {
      date: string; num: string | undefined; textId: string;
    }): Promise<LegiArticleInfo[]> {
      if (!num) return [];
      const versions = (await this.articlesDuTexte(textId)).get(num) ?? [];
      return versions
        .filter((v) => enVigueur(v, date))
        .map((v) => ({ id: v.id, num: v.num, textId, dateDebut: v.dateDebut, dateFin: v.dateFin }));
    }

    async getDirectSectionChildren(): Promise<LegiSectionInfo[]> {
      return [];
    }

    async getTextIdFromSegmentId(): Promise<string | undefined> {
      return undefined;
    }

    async getUniqueActiveArticlesByNum(): Promise<LegiArticleInfo[]> {
      return [];
    }

    async preloadUniqueActiveArticlesByNums(): Promise<void> {}

    preloadTextTitlesInfos(): Promise<void> {
      this.titres ??= this.chargerTitres();
      return this.titres;
    }

    private async chargerTitres(): Promise<void> {
      const natures = [...t.frenchLawNatures].filter((n) => !NATURES_TITRES_IGNOREES.has(n));
      const lignes = await db.$queryRaw<Array<{
        id: string; cid: string; nature: string; num: string | null;
        dateTexte: string | null; dateDebut: string | null; dateFin: string | null; titre: string;
      }>>`
        SELECT id, cid, nature, num, date_texte::text AS "dateTexte", date_debut::text AS "dateDebut",
          date_fin::text AS "dateFin", titre
        FROM legi_textes WHERE nature = ANY(${natures}::text[]) AND titre <> ''`;
      let rows: TextTitlesInfoRow[] = lignes.map((l) => {
        this.natureParCid.set(l.cid, l.nature);
        // Les codes sont datés de la fin ouverte : pas une date.
        const date = dateTitre(l.dateTexte);
        if (date) this.dateParCid.set(l.cid, date);
        return {
          cid: l.cid, id: l.id, nature: l.nature, num: l.num, title: l.titre,
          dateTexte: dateTitre(l.dateTexte), dateDebut: dateTitre(l.dateDebut), dateFin: l.dateFin,
        };
      });
      // tisseuse 0.21 lève sur le premier titre qu'elle ne sait pas lire au lieu
      // de l'écarter (13 titres sur 150 000) : on l'écarte et on recommence.
      for (;;) {
        try {
          await t.buildAndInstallTextTitlesInfos(rows);
          return;
        } catch (e) {
          const id = /\((\w+TEXT\d+)\): /.exec(String(e))?.[1];
          if (!id || this.titresEcartes.length >= 100) throw e;
          this.titresEcartes.push(id);
          rows = rows.filter((r) => r.id !== id && r.cid !== id);
        }
      }
    }
  }
  return new Resolveur();
}

// =============================================================================
// DÉTECTION
// =============================================================================

/**
 * Texte courant à la fin de l'article amendé : celui que le dispositif modifie
 * quand il cite un article sans nommer le code.
 */
export async function texteCourant(
  t: Tisseuse, resolveur: ResolveurLegi, contenu: string, date: string,
): Promise<TextAstText | undefined> {
  const transformation = t.simplifyPlainText(contenu);
  const context = new t.TextParserContext(transformation.output);
  for await (const _ of t.extractTextLinks({ context, date, legiResolver: resolveur, transformation })) {
    // On ne garde que l'état du contexte.
  }
  // Un texte sans CID (« la présente loi », texte non identifié) n'aide pas.
  return context.currentText?.cid ? context.currentText : undefined;
}

/**
 * Renvois d'un texte, en positions dans ce texte, sans chevauchement.
 *
 * Un texte daté d'après `date` n'existait pas encore : « la loi de finances
 * pour 2026 » d'un amendement déposé en octobre 2025 est le projet en
 * discussion, que tisseuse rattache pourtant, par son titre, à la loi qui en
 * est sortie en février 2026.
 *
 * `texteNomme` ne garde un article que si son texte est nommé dans la
 * citation, ou dans le passage qui l'énumère avec d'autres : sans lui,
 * tisseuse prend le dernier texte cité ou le contexte. C'est juste dans un
 * dispositif, qui modifie un texte à la fois ; faux dans un exposé, où
 * « l'article 3 » désigne le plus souvent un article du texte en discussion
 * (essai du 21/11/2026 : « L'article 19 du PLF » relié à la Constitution
 * citée plus haut).
 */
export async function detecterRenvois(
  t: Tisseuse,
  resolveur: ResolveurLegi,
  { texte, date, contexte, texteNomme = false, precis = false }: {
    texte: string; date: string; contexte?: TextAstText; texteNomme?: boolean;
    /** Garder le numéro et l'alinéa de l'article cité (`num`, `alinea`). */
    precis?: boolean;
  },
): Promise<RenvoiLegi[]> {
  const transformation = t.simplifyPlainText(texte);
  const context = new t.TextParserContext(transformation.output);
  context.currentText = contexte;
  const renvois: RenvoiLegi[] = [];
  for await (const lien of t.extractTextLinks({ context, date, legiResolver: resolveur, transformation })) {
    const position = lien.originalTransformation?.position;
    if (!position) continue;
    let renvoi: RenvoiLegi | undefined;
    if (lien.type === 'external_article' && lien.articleId) {
      if (texteNomme && lien.article.implicitText) continue;
      const cid = resolveur.cidDeLArticle(lien.articleId);
      if (cid) {
        renvoi = {
          debut: position.start, fin: position.stop, type: 'article', article: lien.articleId,
          cid, nature: resolveur.natureDe(cid),
        };
        if (precis) {
          if (lien.article.num) renvoi.num = lien.article.num;
          const alinea = alineaCite(lien.reference);
          if (alinea !== undefined) renvoi.alinea = alinea;
        }
      }
    } else if (lien.type === 'external_text' && lien.text.cid) {
      const cid = lien.text.cid;
      const dateTexte = resolveur.dateDe(cid);
      if (dateTexte && dateTexte > date) continue;
      renvoi = { debut: position.start, fin: position.stop, type: 'texte', cid, nature: resolveur.natureDe(cid) };
    }
    if (renvoi && renvoi.fin > renvoi.debut) renvois.push(renvoi);
  }
  return sansChevauchement(renvois);
}

/**
 * Alinéa cité dans une référence de tisseuse : un nœud `{ type: 'alinéa',
 * index }` sous l'article (« l'article 49, alinéa 3, de la Constitution »).
 * Un seul : « alinéas 2 et 3 » ne désigne pas un alinéa.
 */
export function alineaCite(reference: unknown): number | undefined {
  const trouves: number[] = [];
  const parcourir = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(parcourir); return; }
    const o = n as Record<string, unknown>;
    if (o.type === 'alinéa' && Number.isInteger(o.index)) trouves.push(o.index as number);
    for (const [cle, v] of Object.entries(o)) if (cle !== 'position') parcourir(v);
  };
  parcourir(reference);
  return trouves.length === 1 && trouves[0]! > 0 ? trouves[0] : undefined;
}

/**
 * Un lien ne peut pas en contenir un autre : à recouvrement, le plus précis
 * (l'article plutôt que son texte), puis le premier, l'emporte.
 */
export function sansChevauchement(renvois: RenvoiLegi[]): RenvoiLegi[] {
  const tries = [...renvois].sort(
    (a, b) => (a.type === b.type ? 0 : a.type === 'article' ? -1 : 1) || a.debut - b.debut,
  );
  const gardes: RenvoiLegi[] = [];
  for (const r of tries) {
    if (gardes.every((g) => r.fin <= g.debut || r.debut >= g.fin)) gardes.push(r);
  }
  return gardes.sort((a, b) => a.debut - b.debut);
}

// =============================================================================
// AMENDEMENTS
// =============================================================================

interface AmendementATraiter {
  id: string;
  /** NULL pour une ligne de renvois dont l'amendement a perdu son dispositif. */
  dispositif: string | null;
  expose: string | null;
  date: string | null;
  texteRef: string | null;
  articleVise: string | null;
}

/**
 * Quels amendements un passage reprend :
 *  - `courant` : jamais traités, modifiés depuis, dont le texte amendé a reçu
 *    ses articles depuis, ou trop récents pour que la DILA ait tout
 *    consolidé ;
 *  - `rattrapage` : les autres, calculés par une version antérieure de la
 *    détection ;
 *  - `tout` : tous.
 */
type Selection = 'courant' | 'rattrapage' | 'tout';

/**
 * Identifiants des amendements à (re)calculer, selon la sélection, dans l'ordre.
 *
 * Choisis d'un coup, puis lus lot par lot (`lireLot`) : chercher chaque lot de
 * 500 dans la table la reparcourait en entier au fil des lots, dans l'ordre
 * des identifiants, donc page par page au hasard (390 000 pages de la table
 * lues pour 11 000 amendements, contre 135 000 ; mesuré en local le
 * 25/12/2026). Le `MATERIALIZED` est un garde-fou : il interdit à
 * Postgres de revenir à ce parcours pour servir l'`ORDER BY … LIMIT`, ce que
 * ses estimations peuvent lui faire préférer sur une autre base.
 *
 * Le passage courant ramène aussi les amendements calculés dont le dispositif
 * a disparu depuis (107 à l'Assemblée le 11/11/2026) : leurs renvois pointent
 * dans un texte qui n'existe plus, la ligne est effacée.
 */
async function choisirAmendements(
  apres: string, selection: Selection, limite: number, uid?: string,
): Promise<string[]> {
  const tout = selection === 'tout';
  const rattrapage = selection === 'rattrapage';
  const choisis = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH choisis AS MATERIALIZED (
      SELECT a.id
      FROM amendements a
      LEFT JOIN amendements_renvois r ON r.amendement_id = a.id
      WHERE a.id > ${apres}
        AND (${uid ?? null}::text IS NULL OR a.uid = ${uid ?? null})
        AND (
          NOT ${rattrapage} AND (a.dispositif IS NULL OR a.date_depot IS NULL) AND r.amendement_id IS NOT NULL
          OR a.dispositif IS NOT NULL AND a.date_depot IS NOT NULL AND (
            ${tout}
            OR ${rattrapage} AND r.version < ${VERSION_DETECTION}
            OR NOT ${rattrapage} AND (
              r.amendement_id IS NULL
              OR a.updated_at > r.calcule_le
              OR a.date_depot > now() - make_interval(days => ${JOURS_RECALCUL_RECENTS}::int)
              OR EXISTS (
                SELECT 1 FROM textes_articles ta WHERE ta.texte_ref = a.texte_ref AND ta.created_at > r.calcule_le)
            )
          )
        )
    )
    SELECT id FROM choisis ORDER BY id LIMIT ${limite}`;
  return choisis.map((a) => a.id);
}

async function lireLot(ids: string[]): Promise<AmendementATraiter[]> {
  return prisma.$queryRaw<AmendementATraiter[]>`
    SELECT a.id, a.dispositif, a.expose_sommaire AS expose, a.date_depot::date::text AS date,
      a.texte_ref AS "texteRef", a.article_vise AS "articleVise"
    FROM amendements a
    WHERE a.id = ANY(${ids}::text[])
    ORDER BY a.id`;
}

interface LigneRenvois {
  amendementId: string;
  renvois: RenvoiLegi[];
  renvoisExpose: RenvoiLegi[];
}

async function ecrireLot(lignes: LigneRenvois[]): Promise<void> {
  if (lignes.length === 0) return;
  // Un seul paramètre JSON (cf. workers/index-legi.ts).
  await prisma.$executeRaw`
    INSERT INTO amendements_renvois (amendement_id, version, renvois, renvois_expose)
    SELECT "amendementId", ${VERSION_DETECTION}, renvois, "renvoisExpose"
    FROM json_to_recordset(${JSON.stringify(lignes)}::json)
      AS x("amendementId" text, renvois jsonb, "renvoisExpose" jsonb)
    ON CONFLICT (amendement_id) DO UPDATE SET version = EXCLUDED.version, renvois = EXCLUDED.renvois,
      renvois_expose = EXCLUDED.renvois_expose, calcule_le = now()`;
}

async function effacerLot(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.$executeRaw`DELETE FROM amendements_renvois WHERE amendement_id = ANY(${ids}::text[])`;
}

/**
 * Article du projet amendé, s'il est en base (AN, amendement sur l'article
 * même) : sa clé par amendement, et son contenu par clé. Un article porte
 * parfois des milliers d'amendements (l'article 49 d'un PLF) : il n'est
 * analysé qu'une fois.
 */
async function articlesAmendes(lot: AmendementATraiter[]): Promise<{
  cleParAmendement: Map<string, string>;
  contenuParCle: Map<string, string>;
}> {
  const voulus = new Map<string, string[]>();
  for (const a of lot) {
    if (!a.texteRef || !a.articleVise) continue;
    const vise = articleKeyFromArticleVise(a.articleVise);
    if (!vise || vise.apres) continue;
    voulus.set(a.id, articleLookupKeys(vise.key).map((k) => `${a.texteRef}|${k}`));
  }
  const cleParAmendement = new Map<string, string>();
  const contenuParCle = new Map<string, string>();
  if (voulus.size === 0) return { cleParAmendement, contenuParCle };
  const texteRefs = [...new Set(lot.flatMap((a) => (voulus.has(a.id) ? [a.texteRef!] : [])))];
  const articles = await prisma.texteArticle.findMany({
    where: { texteRef: { in: texteRefs } },
    select: { texteRef: true, numero: true, contenu: true },
  });
  for (const a of articles) contenuParCle.set(`${a.texteRef}|${a.numero}`, a.contenu);
  for (const [id, cles] of voulus) {
    const cle = cles.find((c) => contenuParCle.has(c));
    if (cle) cleParAmendement.set(id, cle);
  }
  return { cleParAmendement, contenuParCle };
}

// =============================================================================
// TITRES DES SCRUTINS
// =============================================================================

/**
 * Natures dont un titre de scrutin peut citer le texte entier. Pas les codes
 * (« modifiant le code de la santé publique » : un lien vers tout le code
 * n'apprend rien au lecteur) ni la Constitution seule, dont seuls les articles
 * comptent.
 */
const NATURES_TEXTE_TITRE: ReadonlySet<string> = new Set([
  'LOI', 'LOI_ORGANIQUE', 'LOI_CONSTIT', 'ORDONNANCE', 'DECRET', 'DECRET_LOI',
]);

/** Une réécriture du titre avant analyse : `[debut, fin)` du titre devient `par`. */
interface Reecriture { debut: number; fin: number; par: string }

/**
 * Réécritures du titre qui le rendent lisible par tisseuse (mesuré le
 * 06/12/2026 sur les titres de la prod) :
 *  - elle ne lit « article 34-1 de la Constitution » que précédé d'un
 *    déterminant (« l'article ») et ne connaît pas l'abréviation « art. » :
 *    « (art. 34-1 de la Constitution) », fin habituelle des titres de
 *    résolution de l'Assemblée, ne donnait que la Constitution (146 titres) ;
 *  - sans virgule autour de l'alinéa (« l'article 49, alinéa 3 de la
 *    Constitution », « l'article 49 alinéa 3 »), elle ne lit rien (8 titres).
 * On garde de quoi ramener les positions dans le titre d'origine.
 */
const REECRITURES_TITRE: ReadonlyArray<{ motif: RegExp; par: string }> = [
  { motif: /(?<=(?:^|[([«,;:])\s*)(?:art\.|article)(?=\s+(?:\d|premier\b|1er\b))/giu, par: "l'article" },
  { motif: /(?<=\barticle\s+[\w-]+)(?=\s+alinéa\b)/giu, par: ',' },
  { motif: /(?<=\balinéa\s+(?:\d+|premier|[a-zé]+ième))(?=\s+de\s+la\s+Constitution\b)/giu, par: ',' },
];

export function preparerTitre(titre: string): { texte: string; reecritures: Reecriture[] } {
  const trouvees: Reecriture[] = [];
  for (const { motif, par } of REECRITURES_TITRE) {
    for (const m of titre.matchAll(motif)) trouvees.push({ debut: m.index, fin: m.index + m[0].length, par });
  }
  trouvees.sort((a, b) => a.debut - b.debut || a.fin - b.fin);
  const reecritures: Reecriture[] = [];
  let texte = '';
  let curseur = 0;
  for (const r of trouvees) {
    if (r.debut < curseur) continue;
    texte += titre.slice(curseur, r.debut) + r.par;
    reecritures.push(r);
    curseur = r.fin;
  }
  return { texte: texte + titre.slice(curseur), reecritures };
}

/**
 * Position dans le titre d'origine d'une position du texte réécrit. Un début
 * tombé dans une réécriture revient au début du passage réécrit ; une fin, à
 * sa fin.
 */
export function positionDOrigine(pos: number, reecritures: Reecriture[], cote: 'debut' | 'fin'): number {
  let decalage = 0;
  for (const r of reecritures) {
    const debutReecrit = r.debut + decalage;
    const finReecrite = debutReecrit + r.par.length;
    if (pos < debutReecrit || (cote === 'fin' && pos === debutReecrit)) break;
    if (pos < finReecrite || (cote === 'fin' && pos === finReecrite)) return cote === 'debut' ? r.debut : r.fin;
    decalage += r.par.length - (r.fin - r.debut);
  }
  return pos - decalage;
}

/**
 * Le passage souligné dans le titre : le mot « article » compris (tisseuse
 * commence parfois au numéro, « de l'article 49, alinéa 3 »), sans
 * déterminant (« la loi n° … » → « loi n° … »), et arrêté à la date d'un texte
 * numéroté : le titre d'une ordonnance court parfois sur trente mots, qui
 * suivent dans le titre du scrutin et n'ont pas à être soulignés.
 */
export function cadrerPassage(titre: string, debut: number, fin: number): { debut: number; fin: number } {
  const avant = /\b(?:articles?|art\.)\s+$/iu.exec(titre.slice(Math.max(0, debut - 12), debut));
  if (avant) debut -= avant[0].length;
  const determinant = /^(?:l['’]|la |le |les )/iu.exec(titre.slice(debut, fin));
  if (determinant) debut += determinant[0].length;
  const numerote = /\bn[°o]s?\s*[\w.-]*\d[\w.-]*(?:\s+du\s+\d{1,2}(?:er)?\s+\p{L}+\s+\d{4})?/iu
    .exec(titre.slice(debut, fin));
  if (numerote) fin = debut + numerote.index + numerote[0].length;
  return { debut, fin };
}

/**
 * Renvois du titre d'un scrutin, en positions dans ce titre : les articles
 * cités avec leur texte (« l'article 49, alinéa 3, de la Constitution »),
 * numéro et alinéa compris, et les lois, ordonnances et décrets cités par leur
 * numéro. Un article sans texte nommé (« l'article 12 du projet de loi ») est
 * un article du texte en discussion : il n'est pas relié.
 */
export async function renvoisDuTitre(
  t: Tisseuse, resolveur: ResolveurLegi, titre: string, date: string,
): Promise<RenvoiLegi[]> {
  const { texte, reecritures } = preparerTitre(titre);
  const trouves = await detecterRenvois(t, resolveur, { texte, date, texteNomme: true, precis: true });
  const renvois: RenvoiLegi[] = [];
  for (const r of trouves) {
    if (r.type === 'texte' && !NATURES_TEXTE_TITRE.has(r.nature ?? '')) continue;
    const finLue = positionDOrigine(r.fin, reecritures, 'fin');
    const { debut, fin } = cadrerPassage(titre, positionDOrigine(r.debut, reecritures, 'debut'), finLue);
    if (fin <= debut) continue;
    renvois.push({ ...r, debut, fin });
    // Le titre d'une loi citée peut citer à son tour (« loi organique n°
    // 2010-837 du 23 juillet 2010 relative à l'application du cinquième alinéa
    // de l'article 13 de la Constitution ») : tisseuse le lit comme un tout.
    // La fin du passage, qui n'est plus soulignée, est relue seule.
    if (finLue > fin) {
      for (const interne of await renvoisDuTitre(t, resolveur, titre.slice(fin, finLue), date)) {
        renvois.push({ ...interne, debut: interne.debut + fin, fin: interne.fin + fin });
      }
    }
  }
  return sansChevauchement(renvois);
}

/** Empreinte du titre analysé : l'API ne sert les renvois que d'un titre inchangé. */
export function empreinteTitre(titre: string): string {
  return createHash('md5').update(titre, 'utf8').digest('hex');
}

interface ScrutinATraiter { id: string; titre: string; date: string }

/**
 * Scrutins dont le titre est à (re)lire : jamais lus, titre changé depuis,
 * calculés par une version antérieure, ou de moins de 45 jours (la DILA
 * consolide une loi nouvelle avec retard) ; tous avec `tout`.
 */
async function lireLotScrutins(apres: string, tout: boolean): Promise<ScrutinATraiter[]> {
  return prisma.$queryRaw<ScrutinATraiter[]>`
    SELECT s.id, s.titre, s.date::date::text AS date
    FROM scrutins s
    LEFT JOIN scrutins_renvois r ON r.scrutin_id = s.id
    WHERE s.id > ${apres}
      AND (
        ${tout}
        OR r.scrutin_id IS NULL
        OR r.version < ${VERSION_DETECTION_TITRES}
        OR r.empreinte_titre <> md5(s.titre)
        OR s.date > now() - make_interval(days => ${JOURS_RECALCUL_RECENTS}::int)
      )
    ORDER BY s.id
    LIMIT ${TAILLE_LOT}`;
}

async function ecrireLotScrutins(
  lignes: Array<{ scrutinId: string; renvois: RenvoiLegi[]; empreinte: string }>,
): Promise<void> {
  if (lignes.length === 0) return;
  await prisma.$executeRaw`
    INSERT INTO scrutins_renvois (scrutin_id, version, renvois, empreinte_titre)
    SELECT "scrutinId", ${VERSION_DETECTION_TITRES}, renvois, empreinte
    FROM json_to_recordset(${JSON.stringify(lignes)}::json)
      AS x("scrutinId" text, renvois jsonb, empreinte text)
    ON CONFLICT (scrutin_id) DO UPDATE SET version = EXCLUDED.version, renvois = EXCLUDED.renvois,
      empreinte_titre = EXCLUDED.empreinte_titre, calcule_le = now()`;
}

// =============================================================================
// RÉSUMÉS IA (#149)
// =============================================================================
//
// Les résumés IA des scrutins, des dossiers et des sujets citent du droit en
// vigueur (« l'article L. 114-10 du code de la sécurité sociale »). Un lien
// Légifrance donnerait l'air officiel à une erreur du modèle : une référence du
// résumé n'est liée que si sa source la cite aussi. La source, c'est ce que le
// modèle a lu et le dossier dont il parle : titre et objet du vote, titre du
// dossier, renvois des amendements votés ; pour le dossier, les renvois de
// tous ses amendements, de ses articles, des titres de ses votes, et la loi qui
// en est issue ; pour un sujet, ses dossiers.
//
// Audit du 12/12/2026 sur la production : 91 % des 1 828 références des
// résumés de scrutins sont dans ce que le modèle a lu, 5 % ailleurs dans le
// dossier ; aucun numéro d'article inventé net. La règle écarte surtout les
// lois reconnues à tort par leur titre (« le décret de nationalisation »
// d'ArcelorMittal, relié à la loi de nationalisation de 1982).

/** Un résumé sans aucun de ces mots ne cite pas de droit : tisseuse n'est pas appelée. */
export const CANDIDAT_RESUME =
  /\b(?:(?:articles?|constitution|codes?|ordonnances?|décrets?|charte)\b|art\.|lois?\s+(?:organique\s+)?(?:n°|du\b))/iu;

/**
 * Textes liés même absents de la source, quand ils sont cités en entier : le
 * nom d'un code ou de la Constitution ne se prête à aucune méprise. Une loi
 * reconnue par son titre, si (« la loi relative à la consommation »).
 */
const NATURES_SANS_SOURCE: ReadonlySet<string> = new Set(['CODE', 'CONSTITUTION']);

export type EntiteResume = 'scrutin' | 'dossier' | 'sujet';
export type ChampResume = 'resume' | 'enjeux';

/** Ce que cite la source d'un résumé : articles par (cid, numéro LEGI), textes par cid. */
export interface SourceResume { articles: Set<string>; cids: Set<string> }

/**
 * Un article est comparé par son texte et son numéro, pas par l'identifiant de
 * sa version : la source et le résumé ne sont pas lus à la même date.
 */
export function cleArticle(cid: string, num: string): string {
  return `${cid}|${num}`;
}

export function sourceVide(): SourceResume {
  return { articles: new Set(), cids: new Set() };
}

function verserDans(source: SourceResume, refs: Array<{ type: string; cid: string; num: string | null }>): void {
  for (const r of refs) {
    source.cids.add(r.cid);
    if (r.type === 'article' && r.num) source.articles.add(cleArticle(r.cid, r.num));
  }
}

function reunir(...sources: SourceResume[]): SourceResume {
  const u = sourceVide();
  for (const s of sources) {
    s.articles.forEach((a) => u.articles.add(a));
    s.cids.forEach((c) => u.cids.add(c));
  }
  return u;
}

/**
 * La règle de #149. Un article : le même numéro du même texte dans la source.
 * Un texte : cité par la source, ou code et Constitution nommés en entier.
 */
export function confirmeParLaSource(
  r: { type: 'article' | 'texte'; cid: string; nature: string | null; num: string | null },
  source: SourceResume,
): boolean {
  if (r.type === 'texte') return NATURES_SANS_SOURCE.has(r.nature ?? '') || source.cids.has(r.cid);
  return r.num !== null && source.articles.has(cleArticle(r.cid, r.num));
}

/** Lecture des résumés : sources gardées le temps d'un passage, numéros des articles. */
class LectureResumes {
  private numParArticle = new Map<string, string | null>();
  private sourcesDossier = new Map<string, Promise<SourceResume>>();
  private sourcesTexte = new Map<string, Promise<SourceResume>>();

  constructor(private t: Tisseuse, private resolveur: ResolveurLegi) {}

  /** Numéro LEGI des articles cités, lu dans l'index. */
  private async nums(ids: string[]): Promise<void> {
    const manquants = [...new Set(ids)].filter((id) => !this.numParArticle.has(id));
    for (let i = 0; i < manquants.length; i += 5000) {
      const lot = manquants.slice(i, i + 5000);
      const lignes = await prisma.$queryRaw<Array<{ id: string; num: string | null }>>`
        SELECT id, num FROM legi_articles WHERE id = ANY(${lot}::text[])`;
      for (const id of lot) this.numParArticle.set(id, null);
      for (const l of lignes) this.numParArticle.set(l.id, l.num);
    }
  }

  async avecNums<T extends { type: string; article?: string | null }>(refs: T[]): Promise<Array<T & { num: string | null }>> {
    await this.nums(refs.filter((r) => r.type === 'article' && r.article).map((r) => r.article!));
    return refs.map((r) => ({ ...r, num: r.article ? this.numParArticle.get(r.article) ?? null : null }));
  }

  private async verserStockes(source: SourceResume, requete: Prisma.Sql): Promise<void> {
    const lignes = await prisma.$queryRaw<Array<{ type: string; cid: string; article: string | null }>>(requete);
    verserDans(source, await this.avecNums(lignes.filter((l) => l.cid)));
  }

  /** Renvois d'un titre (scrutin, dossier), lus comme ceux des titres de scrutins. */
  private async verserTitre(source: SourceResume, titre: string | null, date: string): Promise<void> {
    if (!titre) return;
    verserDans(source, await this.avecNums(await renvoisDuTitre(this.t, this.resolveur, titre, date)));
  }

  /** Source d'un dossier, calculée une fois par passage. */
  sourceDossier(dossierId: string, date: string): Promise<SourceResume> {
    let p = this.sourcesDossier.get(dossierId);
    if (!p) {
      p = (async () => {
        const s = sourceVide();
        await this.verserStockes(s, Prisma.sql`
          SELECT DISTINCT e->>'type' AS type, e->>'cid' AS cid, e->>'article' AS article
          FROM amendements a JOIN amendements_renvois ar ON ar.amendement_id = a.id,
            LATERAL jsonb_array_elements(ar.renvois || ar.renvois_expose) e
          WHERE a.dossier_id = ${dossierId}`);
        await this.verserStockes(s, Prisma.sql`
          SELECT DISTINCT e->>'type' AS type, e->>'cid' AS cid, e->>'article' AS article
          FROM scrutins sc JOIN scrutins_renvois sr ON sr.scrutin_id = sc.id,
            LATERAL jsonb_array_elements(sr.renvois) e
          WHERE sc.dossier_id = ${dossierId} AND sr.empreinte_titre = md5(sc.titre)`);
        // La loi issue du dossier, que son résumé nomme souvent par son titre.
        const loi = await prisma.$queryRaw<Array<{ cid: string }>>`
          SELECT DISTINCT t.cid FROM dossiers_legislatifs d
          JOIN legi_textes t ON t.num = d.loi_numero AND t.nature IN ('LOI', 'LOI_ORGANIQUE', 'LOI_CONSTIT')
          WHERE d.id = ${dossierId}`;
        loi.forEach((l) => s.cids.add(l.cid));
        await this.verserArticles(s, await prisma.$queryRaw<Array<{ contenu: string }>>`
          SELECT contenu FROM textes_articles WHERE dossier_id = ${dossierId} ORDER BY id`, date);
        const d = await prisma.$queryRaw<Array<{ titre: string }>>`
          SELECT titre FROM dossiers_legislatifs WHERE id = ${dossierId}`;
        await this.verserTitre(s, d[0]?.titre ?? null, date);
        return s;
      })();
      this.sourcesDossier.set(dossierId, p);
    }
    return p;
  }

  /** Renvois de chaque article lu. */
  private async verserArticles(s: SourceResume, articles: Array<{ contenu: string }>, date: string): Promise<void> {
    for (const a of articles) {
      verserDans(s, await this.avecNums(await detecterRenvois(this.t, this.resolveur, { texte: a.contenu, date })));
    }
  }

  /**
   * Articles d'un texte visé par un amendement : le prompt d'un vote reçoit
   * l'article visé, lu par la référence du texte et non par le dossier. Le
   * texte peut être rangé sous un autre dossier que le vote (texte de
   * commission d'une proposition déposée deux fois) : sans cela, l'article
   * L. 222-5 que le modèle lit dans l'article premier ne serait pas confirmé.
   * Calculée une fois par passage, comme celle d'un dossier.
   */
  private sourceTexte(texteRef: string, date: string): Promise<SourceResume> {
    let p = this.sourcesTexte.get(texteRef);
    if (!p) {
      p = (async () => {
        const s = sourceVide();
        await this.verserArticles(s, await prisma.$queryRaw<Array<{ contenu: string }>>`
          SELECT contenu FROM textes_articles WHERE texte_ref = ${texteRef} ORDER BY id`, date);
        return s;
      })();
      this.sourcesTexte.set(texteRef, p);
    }
    return p;
  }

  /** Source d'un scrutin : ce que son prompt contient, et son dossier. */
  async sourceScrutin(scrutinId: string, date: string): Promise<SourceResume> {
    const [s] = await prisma.$queryRaw<Array<{
      titre: string; objet: string | null; dossier_id: string | null; dossier_titre: string | null;
      amendements: string[]; textes: string[];
    }>>`
      SELECT s.titre, s.objet_libelle AS objet, s.dossier_id, d.titre AS dossier_titre,
        coalesce(array_agg(j."A") FILTER (WHERE j."A" IS NOT NULL), '{}') AS amendements,
        coalesce(array_agg(DISTINCT a.texte_ref) FILTER (WHERE a.texte_ref IS NOT NULL), '{}') AS textes
      FROM scrutins s
      LEFT JOIN dossiers_legislatifs d ON d.id = s.dossier_id
      LEFT JOIN "_AmendementToScrutin" j ON j."B" = s.id
      LEFT JOIN amendements a ON a.id = j."A"
      WHERE s.id = ${scrutinId}
      GROUP BY s.id, d.titre`;
    if (!s) return sourceVide();
    const propre = sourceVide();
    await this.verserTitre(propre, s.titre, date);
    if (s.objet !== s.titre) await this.verserTitre(propre, s.objet, date);
    await this.verserTitre(propre, s.dossier_titre, date);
    if (s.amendements.length) {
      await this.verserStockes(propre, Prisma.sql`
        SELECT DISTINCT e->>'type' AS type, e->>'cid' AS cid, e->>'article' AS article
        FROM amendements_renvois ar, LATERAL jsonb_array_elements(ar.renvois || ar.renvois_expose) e
        WHERE ar.amendement_id = ANY(${s.amendements}::text[])`);
    }
    const textes = await Promise.all(s.textes.map((ref) => this.sourceTexte(ref, date)));
    return reunir(propre, ...textes, ...(s.dossier_id ? [await this.sourceDossier(s.dossier_id, date)] : []));
  }

  /** Source d'un sujet : ses dossiers. */
  async sourceSujet(sujetId: string, date: string): Promise<SourceResume> {
    const dossiers = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM dossiers_legislatifs WHERE sujet_id = ${sujetId} ORDER BY id`;
    return reunir(...await Promise.all(dossiers.map((d) => this.sourceDossier(d.id, date))));
  }

  /**
   * Renvois d'un résumé que sa source confirme. Mêmes règles que l'exposé
   * sommaire : un article n'est lu que si son texte est nommé, un texte daté
   * d'après la date de référence n'est pas lié.
   */
  async renvois(
    entite: EntiteResume, id: string, texte: string, date: string,
  ): Promise<{ gardes: RenvoiLegi[]; ecartes: RenvoiLegi[] }> {
    if (!CANDIDAT_RESUME.test(texte)) return { gardes: [], ecartes: [] };
    const trouves = await detecterRenvois(this.t, this.resolveur, { texte, date, texteNomme: true });
    if (trouves.length === 0) return { gardes: [], ecartes: [] };
    const source = entite === 'scrutin'
      ? await this.sourceScrutin(id, date)
      : entite === 'dossier' ? await this.sourceDossier(id, date) : await this.sourceSujet(id, date);
    const gardes: RenvoiLegi[] = [];
    const ecartes: RenvoiLegi[] = [];
    for (const r of await this.avecNums(trouves)) {
      const { num, ...renvoi } = r;
      (confirmeParLaSource({ ...renvoi, num }, source) ? gardes : ecartes).push(renvoi);
    }
    return { gardes: premieresMentions(gardes), ecartes };
  }
}

/**
 * Un résumé nomme souvent plusieurs fois le même texte (« la Constitution »
 * six fois dans celui d'une loi constitutionnelle) : seule la première
 * mention d'un article ou d'un texte est liée, comme dans une encyclopédie.
 */
export function premieresMentions(renvois: RenvoiLegi[]): RenvoiLegi[] {
  const vus = new Set<string>();
  return [...renvois].sort((a, b) => a.debut - b.debut).filter((r) => {
    const cle = r.type === 'article' ? `a|${r.article}` : `t|${r.cid}`;
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

interface ResumeATraiter { id: string; champ: ChampResume; texte: string; date: string }

/**
 * Un sujet a deux champs (résumé, enjeux) : le lot suivant reprend après
 * l'identifiant du dernier lu, un lot plein ne doit donc pas couper un sujet
 * entre ses deux champs. Ses lignes sont laissées au lot suivant.
 */
export function sansDernierePartielle<T extends { id: string }>(lot: T[], taille: number): T[] {
  if (lot.length < taille) return lot;
  const dernier = lot.at(-1)!.id;
  const avant = lot.filter((r) => r.id !== dernier);
  return avant.length > 0 ? avant : lot;
}

interface LigneResume {
  id: string; champ: ChampResume; renvois: RenvoiLegi[]; ecartes: RenvoiLegi[]; empreinte: string; date: string;
}

/**
 * Résumés à (re)lire : jamais lus, réécrits depuis, lus par une version
 * antérieure, ou dont la source bouge encore (vote de moins de 45 jours) ;
 * tous avec `tout`. La date de référence d'un dossier ou d'un sujet est celle
 * de son résumé : il décrit le texte à ce jour-là, loi promulguée comprise.
 */
function requeteResumes(entite: EntiteResume, tout: boolean, apres: string): Prisma.Sql {
  const recents = Prisma.sql`now() - make_interval(days => ${JOURS_RECALCUL_RECENTS}::int)`;
  const aLire = (texte: Prisma.Sql, date: Prisma.Sql, recent: Prisma.Sql) => Prisma.sql`
    ${tout} OR r.entite_id IS NULL OR r.version < ${VERSION_DETECTION_RESUMES}
    OR r.empreinte <> md5(${texte}) OR r.date_reference <> ${date} OR ${recent}`;
  if (entite === 'scrutin') {
    return Prisma.sql`
      SELECT s.id, 'resume' AS champ, s.resume_ia AS texte, s.date::date::text AS date
      FROM scrutins s
      LEFT JOIN resumes_renvois r ON r.entite = 'scrutin' AND r.entite_id = s.id AND r.champ = 'resume'
      WHERE s.resume_ia IS NOT NULL AND s.id > ${apres}
        AND (${aLire(Prisma.sql`s.resume_ia`, Prisma.sql`s.date::date`, Prisma.sql`s.date > ${recents}`)})
      ORDER BY s.id
      LIMIT ${TAILLE_LOT}`;
  }
  if (entite === 'dossier') {
    const date = Prisma.sql`coalesce(d.ia_generated_at, d.updated_at)::date`;
    return Prisma.sql`
      SELECT d.id, 'resume' AS champ, d.resume_ia AS texte, ${date}::text AS date
      FROM dossiers_legislatifs d
      LEFT JOIN resumes_renvois r ON r.entite = 'dossier' AND r.entite_id = d.id AND r.champ = 'resume'
      WHERE d.resume_ia IS NOT NULL AND d.id > ${apres}
        AND (${aLire(Prisma.sql`d.resume_ia`, date,
          Prisma.sql`EXISTS (SELECT 1 FROM scrutins s WHERE s.dossier_id = d.id AND s.date > ${recents})`)})
      ORDER BY d.id
      LIMIT ${TAILLE_LOT}`;
  }
  const date = Prisma.sql`coalesce(su.ia_generated_at, su.updated_at)::date`;
  return Prisma.sql`
    SELECT su.id, c.champ, c.texte, ${date}::text AS date
    FROM sujets su
    CROSS JOIN LATERAL (VALUES ('resume', su.resume), ('enjeux', su.enjeux)) AS c(champ, texte)
    LEFT JOIN resumes_renvois r ON r.entite = 'sujet' AND r.entite_id = su.id AND r.champ = c.champ
    WHERE c.texte IS NOT NULL AND su.id > ${apres}
      AND (${aLire(Prisma.sql`c.texte`, date, Prisma.sql`EXISTS (
        SELECT 1 FROM dossiers_legislatifs d JOIN scrutins s ON s.dossier_id = d.id
        WHERE d.sujet_id = su.id AND s.date > ${recents})`)})
    ORDER BY su.id, c.champ
    LIMIT ${TAILLE_LOT}`;
}

async function ecrireLotResumes(
  entite: EntiteResume,
  lignes: LigneResume[],
): Promise<void> {
  if (lignes.length === 0) return;
  await prisma.$executeRaw`
    INSERT INTO resumes_renvois (entite, entite_id, champ, version, renvois, ecartes, empreinte, date_reference)
    SELECT ${entite}, id, champ, ${VERSION_DETECTION_RESUMES}, renvois, ecartes, empreinte, date::date
    FROM json_to_recordset(${JSON.stringify(lignes)}::json)
      AS x(id text, champ text, renvois jsonb, ecartes jsonb, empreinte text, date text)
    ON CONFLICT (entite, entite_id, champ) DO UPDATE SET version = EXCLUDED.version,
      renvois = EXCLUDED.renvois, ecartes = EXCLUDED.ecartes, empreinte = EXCLUDED.empreinte,
      date_reference = EXCLUDED.date_reference, calcule_le = now()`;
}

/** Lignes d'un résumé disparu (entité supprimée, résumé effacé). */
async function effacerResumesDisparus(): Promise<number> {
  return prisma.$executeRaw`
    DELETE FROM resumes_renvois r
    WHERE (r.entite = 'scrutin' AND NOT EXISTS (
        SELECT 1 FROM scrutins s WHERE s.id = r.entite_id AND s.resume_ia IS NOT NULL))
      OR (r.entite = 'dossier' AND NOT EXISTS (
        SELECT 1 FROM dossiers_legislatifs d WHERE d.id = r.entite_id AND d.resume_ia IS NOT NULL))
      OR (r.entite = 'sujet' AND NOT EXISTS (
        SELECT 1 FROM sujets su WHERE su.id = r.entite_id
          AND CASE r.champ WHEN 'resume' THEN su.resume WHEN 'enjeux' THEN su.enjeux END IS NOT NULL))
      OR r.entite NOT IN ('scrutin', 'dossier', 'sujet')`;
}

interface CompteResumes extends CompteRenvois {
  lus: number;
  erreurs: number;
  /** Références du résumé que la source ne cite pas : non liées. */
  ecartes: number;
  effaces: number;
}

/** Résumés IA : 30 000 textes en décembre 2026, quelques minutes (tisseuse n'en lit qu'un sur deux). */
async function passerResumes(
  t: Tisseuse, resolveur: ResolveurLegi, options: RenvoisLegiOptions, compte: CompteResumes,
): Promise<void> {
  const lecture = new LectureResumes(t, resolveur);
  for (const entite of ['scrutin', 'dossier', 'sujet'] as const) {
    let apres = '';
    for (;;) {
      const lot = await prisma.$queryRaw<ResumeATraiter[]>(requeteResumes(entite, options.tout ?? false, apres));
      if (lot.length === 0) break;
      const complet = sansDernierePartielle(lot, TAILLE_LOT);
      apres = complet.at(-1)!.id;
      const lignes: LigneResume[] = [];
      for (const r of complet) {
        try {
          const { gardes, ecartes } = await lecture.renvois(entite, r.id, r.texte, r.date);
          // Même empreinte que celle d'un titre : md5 du texte lu.
          lignes.push({ id: r.id, champ: r.champ, renvois: gardes, ecartes, empreinte: empreinteTitre(r.texte), date: r.date });
          compter(compte, gardes);
          compte.ecartes += ecartes.length;
        } catch (e) {
          compte.erreurs++;
          logger.warn({ entite, id: r.id, champ: r.champ, erreur: String(e).slice(0, 300) }, 'Renvois LEGI : résumé illisible');
        }
      }
      if (!options.dryRun) await ecrireLotResumes(entite, lignes);
      compte.lus += lignes.length;
      if (lot.length < TAILLE_LOT) break;
    }
  }
  if (!options.dryRun) compte.effaces = await effacerResumesDisparus();
}

export interface RenvoisLegiOptions {
  /** Nombre maximum d'amendements traités. */
  limite?: number;
  /** Tout recalculer, même ce qui est à jour. */
  tout?: boolean;
  /**
   * Nombre maximum d'amendements d'une version antérieure de la détection
   * repris après le passage courant (`RATTRAPAGE_PAR_PASSAGE` par défaut,
   * 0 pour aucun). Sans effet avec `tout`.
   */
  rattrapage?: number;
  /** Ne traiter que cet amendement (uid), sans les titres des scrutins ni les résumés. */
  uid?: string;
  /** Ne traiter que les amendements, que les titres des scrutins, ou que les résumés IA. */
  seulement?: 'amendements' | 'scrutins' | 'resumes';
  /**
   * Sans `seulement`, lire aussi les résumés IA (oui par défaut). L'étape de
   * nuit d'avant l'enrichissement IA s'en passe : elle les relit après.
   */
  resumes?: boolean;
  /** Calculer sans écrire. */
  dryRun?: boolean;
}

interface CompteRenvois {
  /** Amendements avec au moins un lien dans ce texte. */
  avecRenvoi: number;
  renvois: { article: number; texte: number };
}

export interface RenvoisLegiResultat extends CompteRenvois {
  amendements: number;
  /** Dont amendements d'une version antérieure, repris par le rattrapage. */
  rattrapes: number;
  /** Les mêmes comptes, pour l'exposé sommaire. */
  expose: CompteRenvois;
  avecContexte: number;
  erreurs: number;
  titresEcartes: number;
  /** Lignes effacées : amendements qui n'ont plus de dispositif. */
  effaces: number;
  /** Titres de scrutins lus, et leurs liens. */
  scrutins: CompteRenvois & { lus: number; erreurs: number };
  /** Résumés IA lus, leurs liens, les références que la source ne confirme pas. */
  resumes: CompteResumes;
}

function compter(compte: CompteRenvois, renvois: RenvoiLegi[]): void {
  if (renvois.length) compte.avecRenvoi++;
  for (const r of renvois) compte.renvois[r.type]++;
}

export async function synchroniserRenvoisLegi(options: RenvoisLegiOptions = {}): Promise<RenvoisLegiResultat> {
  const t: Tisseuse = await import('@tricoteuses/tisseuse');
  const resolveur = creerResolveur(t);
  const debut = Date.now();
  await resolveur.preloadTextTitlesInfos();
  logger.info({ ms: Date.now() - debut, titresEcartes: resolveur.titresEcartes }, 'Renvois LEGI : titres chargés');

  const resultat: RenvoisLegiResultat = {
    amendements: 0, rattrapes: 0, avecRenvoi: 0, renvois: { article: 0, texte: 0 },
    expose: { avecRenvoi: 0, renvois: { article: 0, texte: 0 } },
    avecContexte: 0, erreurs: 0, titresEcartes: resolveur.titresEcartes.length, effaces: 0,
    scrutins: { lus: 0, erreurs: 0, avecRenvoi: 0, renvois: { article: 0, texte: 0 } },
    resumes: { lus: 0, erreurs: 0, avecRenvoi: 0, renvois: { article: 0, texte: 0 }, ecartes: 0, effaces: 0 },
  };
  // Texte courant de chaque article amendé, calculé une fois par article.
  const contextes = new Map<string, Promise<TextAstText | undefined>>();

  /** Un passage sur la sélection, `limite` amendements au plus. */
  const passer = async (selection: Selection, limite: number): Promise<number> => {
    let traites = 0;
    let choisis: string[] = [];
    let rang = 0;
    for (;;) {
      const restant = Math.min(limite - traites, (options.limite ?? Infinity) - resultat.amendements);
      if (restant <= 0) break;
      if (rang === choisis.length) {
        // Un choix incomplet est le dernier.
        if (choisis.length > 0 && choisis.length < TAILLE_CHOIX) break;
        choisis = await choisirAmendements(choisis.at(-1) ?? '', selection, TAILLE_CHOIX, options.uid);
        rang = 0;
        if (choisis.length === 0) break;
      }
      const ids = choisis.slice(rang, rang + Math.min(TAILLE_LOT, restant));
      rang += ids.length;
      const lus = await lireLot(ids);
      const aEffacer = lus.filter((a) => a.dispositif === null || a.date === null).map((a) => a.id);
      const lot = lus.filter((a): a is AmendementATraiter & { dispositif: string; date: string } =>
        a.dispositif !== null && a.date !== null);

      const { cleParAmendement, contenuParCle } = await articlesAmendes(lot);
      const lignes: LigneRenvois[] = [];
      for (const a of lot) {
        try {
          const cle = cleParAmendement.get(a.id);
          let contexte: TextAstText | undefined;
          if (cle) {
            let p = contextes.get(cle);
            if (!p) {
              p = texteCourant(t, resolveur, contenuParCle.get(cle)!, a.date);
              contextes.set(cle, p);
            }
            contexte = await p;
            if (contexte) resultat.avecContexte++;
          }
          const renvois = await detecterRenvois(t, resolveur, { texte: a.dispositif, date: a.date, contexte });
          const renvoisExpose = a.expose
            ? await detecterRenvois(t, resolveur, { texte: a.expose, date: a.date, contexte, texteNomme: true })
            : [];
          lignes.push({ amendementId: a.id, renvois, renvoisExpose });
          compter(resultat, renvois);
          compter(resultat.expose, renvoisExpose);
        } catch (e) {
          // Un texte que la grammaire ne sait pas lire ne bloque pas les autres.
          resultat.erreurs++;
          logger.warn({ amendementId: a.id, erreur: String(e).slice(0, 300) }, 'Renvois LEGI : texte illisible');
        }
      }
      if (!options.dryRun) {
        await ecrireLot(lignes);
        await effacerLot(aEffacer);
      }
      resultat.effaces += aEffacer.length;
      resultat.amendements += lot.length;
      traites += ids.length;
      if (selection === 'rattrapage') resultat.rattrapes += lot.length;
      if (resultat.amendements % 10_000 < TAILLE_LOT) {
        logger.info({ ...resultat, ms: Date.now() - debut }, 'Renvois LEGI : avancement');
      }
    }
    return traites;
  };

  if (!options.seulement || options.seulement === 'amendements') {
    if (options.tout) {
      await passer('tout', Infinity);
    } else {
      await passer('courant', Infinity);
      await passer('rattrapage', options.rattrapage ?? RATTRAPAGE_PAR_PASSAGE);
    }
  }
  if ((!options.seulement || options.seulement === 'scrutins') && !options.uid) {
    await passerScrutins(t, resolveur, options, resultat.scrutins);
    logger.info({ ...resultat.scrutins, ms: Date.now() - debut }, 'Renvois LEGI : titres des scrutins lus');
  }
  if (((!options.seulement && options.resumes !== false) || options.seulement === 'resumes') && !options.uid) {
    await passerResumes(t, resolveur, options, resultat.resumes);
    logger.info({ ...resultat.resumes, ms: Date.now() - debut }, 'Renvois LEGI : résumés IA lus');
  }
  return resultat;
}

/** Titres des scrutins : 24 000 en décembre 2026, une minute environ. */
async function passerScrutins(
  t: Tisseuse, resolveur: ResolveurLegi, options: RenvoisLegiOptions, compte: RenvoisLegiResultat['scrutins'],
): Promise<void> {
  let apres = '';
  for (;;) {
    const lot = await lireLotScrutins(apres, options.tout ?? false);
    if (lot.length === 0) break;
    apres = lot.at(-1)!.id;
    const lignes: Array<{ scrutinId: string; renvois: RenvoiLegi[]; empreinte: string }> = [];
    for (const s of lot) {
      try {
        const renvois = await renvoisDuTitre(t, resolveur, s.titre, s.date);
        lignes.push({ scrutinId: s.id, renvois, empreinte: empreinteTitre(s.titre) });
        compter(compte, renvois);
      } catch (e) {
        compte.erreurs++;
        logger.warn({ scrutinId: s.id, erreur: String(e).slice(0, 300) }, 'Renvois LEGI : titre illisible');
      }
    }
    if (!options.dryRun) await ecrireLotScrutins(lignes);
    compte.lus += lot.length;
  }
}
