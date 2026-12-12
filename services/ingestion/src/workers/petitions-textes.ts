// =============================================================================
// Pétitions suivies → textes parlementaires (`petitions_textes`)
// =============================================================================
//
// Cf. `petitions-textes-regles.ts` pour les deux sortes de liens. Pour chaque
// pétition suivie :
//
// 1. `cite` : références explicites (loi n°, texte n°, lien officiel), résolues
//    en dossiers. Du SQL seul : recalculé chaque nuit, une référence encore
//    introuvable se résout d'elle-même quand son dossier arrive ;
// 2. `designe` : candidats (textes cités ; textes dont le PREMIER auteur est
//    nommé, « loi Duplomb », noms lus dans l'archive AMO30 ; les plus proches
//    par `mistral-embed` de la pétition entière, puis d'un de ses passages),
//    puis Mistral dit lesquels la pétition désigne, phrase
//    à l'appui. Gardes : phrase retrouvée mot pour mot, texte déposé avant la
//    pétition sauf s'il est cité, et pour un candidat venu de la seule
//    similarité, une seconde question fermée. Le modèle n'est pas déterministe :
//    ce jugement n'est refait que si la pétition ou les règles changent
//    (`textes_empreinte`), pour qu'un lien ne clignote pas d'une nuit à l'autre.
//
// Un « texte » est un sujet CLAIR s'il en a un, sinon le groupe des dossiers AN
// et Sénat d'un même texte (même signet Sénat) : beaucoup de textes visés par
// des pétitions n'ont pas de sujet (un sujet suppose un scrutin public). Le lien
// pointe le dossier principal du texte (AN d'abord), le sujet se lit à travers.
// =============================================================================

import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { empreinte } from '../utils/empreinte';
import { logger } from '../utils/logger';
import { embedTexts, cosineSim } from '../sources/mistral/embeddings';
import { CLAIRMistralClient } from '../llm/mistral-client';
import { repertoireAMO30 } from '../sources/assemblee-nationale/amo30-archive';
import {
  citationRetrouvee,
  legislatureAN,
  lireReponseLiens,
  nomsDUsage,
  normaliserNom,
  passageExact,
  passagesPetition,
  referencesCitees,
  sessionSenat,
  type ReferenceCitee,
} from './petitions-textes-regles';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

/** Procédures qui ne sont pas des textes qu'une pétition peut viser. */
const PROCEDURES_EXCLUES = ['19', '10', 'MREF', '20', '12', '16', 'DAPE', 'REFE', '11', '13', '33', 'PJLR', 'PFSR'];
/**
 * Version des règles du rapprochement : la changer fait rejuger toutes les
 * pétitions suivies la nuit suivante (prompts, gardes, candidats).
 */
export const VERSION_RAPPROCHEMENT = 1;
/** `mistral-small` prêtait des désignations inventées ; `large` raisonne avant de répondre. */
export const MODELE_RAPPROCHEMENT = 'mistral-large-latest';
const CANDIDATS_SIMILARITE = 8;
/** En plus : les textes les plus proches d'un passage de la pétition (cf. `passagesPetition`). */
const CANDIDATS_PASSAGE = 4;
const CANDIDATS_PAR_NOM = 4;
const LONGUEUR_PETITION_PROMPT = 6000;
const PERIODES_LEGISLATURES: Record<number, string> = {
  15: 'juin 2017 - juin 2022, close',
  16: 'juin 2022 - juin 2024, close par la dissolution',
  17: 'depuis juillet 2024, en cours',
};

interface DossierLu {
  id: string;
  uid: string;
  legislature: number;
  titre: string;
  procedure_libelle: string | null;
  url_an: string | null;
  url_senat: string | null;
  etat: string | null;
  date_depot: Date | null;
  date_adoption: Date | null;
  loi_numero: string | null;
  loi_titre: string | null;
  sujet_id: string | null;
  sujet_slug: string | null;
  sujet_label: string | null;
  sujet_resume: string | null;
  initiateurs: string[] | null;
}

export interface TexteCandidat {
  id: string;
  /** Sujet CLAIR, s'il y en a un */
  sujet: { slug: string; label: string } | null;
  dossiers: string[];
  /** id du dossier principal (AN d'abord) : celui que pointe le lien */
  dossierPrincipal: string;
  intitule: string;
  titresOfficiels: string[];
  auteurs: string[];
  depot: string | null;
  adoption: string | null;
  etat: string | null;
  loiNumero: string | null;
  resume: string | null;
  /** Législature AN du dossier principal (null : dossier du Sénat seul) */
  legislature: number | null;
}

export interface ResultatPetition {
  petitionId: string;
  chambre: string;
  numero: number;
  titre: string;
  datePublication: string;
  signatures: number | null;
  citations: { reference: ReferenceCitee; textes: string[] }[];
  nomsDUsage: { nom: string; textes: number }[];
  candidats: { id: string; intitule: string; similarite: number; origines: string[] }[];
  liens: { id: string; intitule: string; sujet: string | null; provenance: 'citation' | 'auteur' | 'similarite'; citation: string; raison: string; citationRetrouvee: boolean }[];
  /** Retenus par Mistral mais déposés après la pétition sans y être cités */
  ecartesApres: { id: string; intitule: string; depot: string }[];
  /** Retenus par similarité seule, puis refusés à la question de confirmation */
  nonConfirmes: { id: string; intitule: string; raison: string }[];
  erreur?: string;
}

const jour = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function titreOfficiel(d: DossierLu): string {
  const t = d.titre.trim();
  if (/^(proposition|projet|résolution|convention|accord)/i.test(t)) return t;
  return d.procedure_libelle ? `${d.procedure_libelle} : ${t}` : t;
}

function signetSenat(url: string | null): string | null {
  return url?.match(/\/dossier-legislatif\/([a-z]+\d{2}-\d+)\.html/i)?.[1]?.toLowerCase() ?? null;
}

/** Un libellé de sujet resté en slug (« acces emploi experimentation tzcld 17 ») ne se montre pas. */
const libelleLisible = (label: string) => label !== label.toLowerCase() || /[à-ÿ]/.test(label);

// -----------------------------------------------------------------------------
// Textes : dossiers regroupés par sujet ou par signet Sénat
// -----------------------------------------------------------------------------

/**
 * Les textes : dossiers regroupés par sujet ou par signet Sénat. Sert aussi à
 * la une (`workers/a-la-une`), qui y rattache ses signaux.
 *
 * @param avecAuteurs lire les noms des auteurs (archive AMO30), utiles au seul
 * jugement de Mistral. Sans eux, `source_data` n'est pas lu du tout.
 */
export async function lireTextes(avecAuteurs: boolean): Promise<{ textes: TexteCandidat[]; parDossier: Map<string, string> }> {
  const dossiers = await db().$queryRawUnsafe<DossierLu[]>(`
    SELECT d.id, d.uid, d.legislature, d.titre, d.procedure_libelle, d.url_an, d.url_senat, d.etat,
           d.date_depot, d.date_adoption, d.loi_numero, d.loi_titre, d.sujet_id,
           s.slug AS sujet_slug, s.label AS sujet_label, s.resume AS sujet_resume,
           CASE WHEN $2::boolean
                THEN jsonb_path_query_array(d.source_data, '$.initiateur.acteurs.acteur[*].acteurRef')
           END AS initiateurs
    FROM dossiers_legislatifs d
    LEFT JOIN sujets s ON s.id = d.sujet_id AND s.actif
    WHERE coalesce(d.procedure_code, '') <> ALL($1::text[])
      AND (d.legislature >= 15
           OR (d.legislature = 0 AND coalesce(d.date_depot, d.date_adoption) >= '2017-06-01')
           OR s.id IS NOT NULL)`, PROCEDURES_EXCLUES, avecAuteurs);

  // Union-find : même sujet, même signet Sénat.
  const parent = new Map<string, string>();
  const racine = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const unir = (a: string, b: string) => parent.set(racine(a), racine(b));
  const premierPar = new Map<string, string>();
  for (const d of dossiers) parent.set(d.uid, d.uid);
  for (const d of dossiers) {
    const cles = [d.sujet_id ? `sujet:${d.sujet_id}` : null, signetSenat(d.url_senat) ? `signet:${signetSenat(d.url_senat)}` : null];
    for (const cle of cles) {
      if (!cle) continue;
      const premier = premierPar.get(cle);
      if (premier) unir(d.uid, premier);
      else premierPar.set(cle, d.uid);
    }
  }
  const groupes = new Map<string, DossierLu[]>();
  for (const d of dossiers) {
    const r = racine(d.uid);
    groupes.set(r, [...(groupes.get(r) ?? []), d]);
  }

  const noms = avecAuteurs ? await nomsDesActeurs(new Set(dossiers.flatMap((d) => d.initiateurs ?? []))) : new Map<string, string>();

  const textes: TexteCandidat[] = [];
  const parDossier = new Map<string, string>();
  for (const groupe of groupes.values()) {
    // Le dossier AN d'abord : intitulé complet et auteurs.
    groupe.sort((a, b) => Number(a.uid.startsWith('SENAT-')) - Number(b.uid.startsWith('SENAT-')) || a.uid.localeCompare(b.uid));
    const avecSujet = groupe.find((d) => d.sujet_slug);
    const principal = groupe[0]!;
    const id = avecSujet ? `sujet:${avecSujet.sujet_slug}` : `dossier:${principal.uid}`;
    const titres = [...new Set(groupe.map(titreOfficiel))];
    const dates = (f: (d: DossierLu) => Date | null) => groupe.map(f).filter((x): x is Date => !!x).sort((a, b) => +a - +b);
    textes.push({
      id,
      sujet: avecSujet ? { slug: avecSujet.sujet_slug!, label: avecSujet.sujet_label! } : null,
      dossiers: groupe.map((d) => d.uid),
      dossierPrincipal: principal.id,
      intitule: avecSujet && libelleLisible(avecSujet.sujet_label!) ? avecSujet.sujet_label! : titres[0]!,
      titresOfficiels: titres,
      auteurs: [...new Set(groupe.flatMap((d) => d.initiateurs ?? []).map((pa) => noms.get(pa)).filter((n): n is string => !!n))],
      depot: jour(dates((d) => d.date_depot)[0] ?? null),
      adoption: jour(dates((d) => d.date_adoption).at(-1) ?? null),
      etat: principal.etat,
      loiNumero: groupe.find((d) => d.loi_numero)?.loi_numero ?? null,
      resume: avecSujet?.sujet_resume ?? null,
      legislature: principal.uid.startsWith('SENAT-') ? null : principal.legislature,
    });
    for (const d of groupe) parDossier.set(d.uid, id);
  }
  return { textes, parDossier };
}

/** Noms des acteurs AN (députés ET sénateurs) d'après l'archive AMO30. */
async function nomsDesActeurs(pas: Set<string>): Promise<Map<string, string>> {
  const noms = new Map<string, string>();
  const json = await repertoireAMO30();
  for (const pa of pas) {
    try {
      const brut = JSON.parse(await fs.promises.readFile(path.join(json, 'acteur', `${pa}.json`), 'utf8'));
      const ident = brut.acteur?.etatCivil?.ident;
      if (ident?.nom) noms.set(pa, `${ident.prenom ?? ''} ${ident.nom}`.trim());
    } catch {
      // acteur absent de l'archive : pas de nom
    }
  }
  logger.info({ acteurs: pas.size, nommes: noms.size }, 'Auteurs des dossiers nommés');
  return noms;
}

// -----------------------------------------------------------------------------
// Références citées → dossiers
// -----------------------------------------------------------------------------

async function resoudreReference(
  ref: ReferenceCitee,
  petition: { chambre: string; datePublication: Date; legislature: number | null },
): Promise<string[]> {
  const q = <T>(sql: string, ...p: unknown[]) => db().$queryRawUnsafe<T[]>(sql, ...p);
  switch (ref.type) {
    case 'loi':
      return (await q<{ uid: string }>(`SELECT uid FROM dossiers_legislatifs WHERE loi_numero = $1`, ref.numero)).map((r) => r.uid);
    case 'legifrance': {
      const lois = await q<{ titre: string }>(`SELECT titre FROM legi_textes WHERE cid = $1 LIMIT 1`, ref.cid);
      const numero = lois[0]?.titre.match(/n°\s*(\d{4}-\d+)/)?.[1];
      const parUrl = (await q<{ uid: string }>(`SELECT uid FROM dossiers_legislatifs WHERE url_legifrance LIKE $1`, `%${ref.cid}%`)).map((r) => r.uid);
      if (!numero) return parUrl;
      return [...new Set([...parUrl, ...(await resoudreReference({ type: 'loi', numero, extrait: ref.extrait }, petition))])];
    }
    case 'signet_senat':
      return (await q<{ uid: string }>(
        `SELECT uid FROM dossiers_legislatifs WHERE uid = $1 OR url_senat ~* $2`,
        `SENAT-${ref.signet}`, `/${ref.signet}\\.html$`,
      )).map((r) => r.uid);
    case 'dossier_an':
      return (await q<{ uid: string }>(
        `SELECT uid FROM dossiers_legislatifs WHERE uid = $1 OR url_an ~* $2`,
        ref.chemin, `/dossiers/${ref.chemin.replace(/[^\w-]/g, '')}$`,
      )).map((r) => r.uid);
    case 'texte': {
      // Numéro de l'Assemblée si la pétition est à l'Assemblée ou si le lien le
      // dit ; numéro du Sénat (session du dépôt de la pétition ou la précédente)
      // pour une pétition du Sénat.
      if (petition.chambre === 'assemblee' || ref.legislature !== null) {
        const leg = ref.legislature ?? petition.legislature ?? legislatureAN(petition.datePublication);
        return (await q<{ uid: string }>(
          `SELECT uid FROM dossiers_legislatifs WHERE source_data::text ~ $1`,
          `ANR5L${leg}B0*${ref.numero}"`,
        )).map((r) => r.uid);
      }
      const session = sessionSenat(petition.datePublication);
      const signets = await q<{ signet: string; session_depot: number }>(
        `SELECT DISTINCT signet, session_depot FROM textes_senat
         WHERE signet IS NOT NULL AND session_depot IN ($1, $2) AND (numero = $3 OR numero LIKE $3 || ' %')
         ORDER BY session_depot DESC`,
        session, session - 1, String(ref.numero),
      );
      const signet = signets[0]?.signet;
      return signet ? resoudreReference({ type: 'signet_senat', signet, extrait: ref.extrait }, petition) : [];
    }
  }
}

// -----------------------------------------------------------------------------
// Embeddings (cache sur disque, clé = empreinte du texte embarqué)
// -----------------------------------------------------------------------------

class CacheEmbeddings {
  private vecteurs = new Map<string, number[]>();
  constructor(private fichier: string | null) {
    if (fichier && fs.existsSync(fichier)) {
      const brut = JSON.parse(fs.readFileSync(fichier, 'utf8')) as Record<string, string>;
      for (const [k, v] of Object.entries(brut)) {
        const buf = Buffer.from(v, 'base64');
        this.vecteurs.set(k, Array.from(new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)));
      }
    }
  }

  async vecteursDe(entrees: string[]): Promise<number[][]> {
    const cle = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 32);
    const manquants = [...new Set(entrees.filter((t) => !this.vecteurs.has(cle(t))))];
    for (let i = 0; i < manquants.length; i += 32) {
      const lot = manquants.slice(i, i + 32);
      const v = await embedTexts(lot, { timeoutMs: 60_000 });
      if (!v) throw new Error('mistral-embed indisponible');
      lot.forEach((t, j) => this.vecteurs.set(cle(t), v[j]!));
      if ((i / 32) % 20 === 19) {
        logger.info({ faits: i + lot.length, total: manquants.length }, 'Embeddings');
        this.enregistrer();
      }
    }
    if (manquants.length > 0) this.enregistrer();
    return entrees.map((t) => this.vecteurs.get(cle(t))!);
  }

  private enregistrer() {
    if (!this.fichier) return;
    const out: Record<string, string> = {};
    for (const [k, v] of this.vecteurs) out[k] = Buffer.from(new Float32Array(v).buffer).toString('base64');
    fs.writeFileSync(this.fichier, JSON.stringify(out));
  }
}

function norme(v: number[]): Float32Array {
  const n = Math.sqrt(v.reduce((acc, x) => acc + x * x, 0)) || 1;
  return Float32Array.from(v, (x) => x / n);
}

function produitScalaire(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let k = 0; k < a.length; k++) s += a[k]! * b[k]!;
  return s;
}

export function texteAEmbarquer(t: TexteCandidat): string {
  return [t.intitule, ...t.titresOfficiels, t.resume ?? ''].join('\n').slice(0, 1500);
}

// -----------------------------------------------------------------------------
// Vérification par Mistral
// -----------------------------------------------------------------------------

const SYSTEME = `Tu relies des pétitions citoyennes adressées au Parlement français aux textes parlementaires qu'elles visent.

Une pétition PORTE SUR un texte quand elle DÉSIGNE ce texte précis : par son numéro, par son intitulé, par le nom de son auteur (« loi Untel ») ou en le présentant comme un texte existant, en cours d'examen ou annoncé, dont elle décrit l'objet. Elle peut demander son adoption, son rejet, son retrait, sa modification, son examen ou l'abrogation de la loi qui en est issue.

Ne retiens PAS :
- un texte qui traite seulement du même thème que la pétition ;
- un texte qui irait dans le sens de la pétition sans qu'elle le désigne, par exemple une proposition de loi déposée après elle pour satisfaire sa demande ;
- un autre texte du même auteur que celui qu'elle désigne ;
- un texte qu'elle évoque comme un précédent (rejeté, abandonné, d'une législature passée) pour appuyer sa demande, sauf si elle en demande expressément l'examen ou l'adoption ;
- quand la pétition date un événement du texte qu'elle vise (dépôt, adoption, vote), un texte dont la fiche ne porte pas cette date.
Dans le doute, ne retiens pas le texte.

Tu ne t'appuies que sur le texte de la pétition et sur les fiches des textes fournies, jamais sur des connaissances extérieures.

Réponds uniquement par un objet JSON.`;

function promptPetition(p: { titre: string; texte: string; datePublication: Date; chambre: string }, candidats: { cle: string; t: TexteCandidat; cite: string[] }[]): string {
  const fiches = candidats.map(({ cle, t, cite }) => {
    const lignes = [`[${cle}] ${t.intitule}`];
    for (const titre of t.titresOfficiels.slice(0, 3)) if (titre !== t.intitule) lignes.push(`  Intitulé officiel : ${titre}`);
    if (t.auteurs.length) lignes.push(`  Auteurs : ${t.auteurs.slice(0, 6).join(', ')}${t.auteurs.length > 6 ? '…' : ''}`);
    const etapes = [t.depot ? `déposé le ${t.depot}` : null, t.etat ? `état : ${t.etat}` : null, t.loiNumero ? `devenu la loi n° ${t.loiNumero}` : null].filter(Boolean);
    if (etapes.length) lignes.push(`  ${etapes.join(' ; ')}`);
    if (t.legislature) lignes.push(`  Assemblée nationale, ${t.legislature}e législature (${PERIODES_LEGISLATURES[t.legislature] ?? 'législature ancienne'})`);
    if (t.resume) lignes.push(`  Résumé : ${t.resume.slice(0, 400)}`);
    if (cite.length) lignes.push(`  La pétition cite ce texte : ${cite.join(' ; ')}`);
    return lignes.join('\n');
  });
  const texte = p.texte.length > LONGUEUR_PETITION_PROMPT ? `${p.texte.slice(0, LONGUEUR_PETITION_PROMPT)} […]` : p.texte;
  return `PÉTITION (${p.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}, mise en ligne le ${jour(p.datePublication)})
Titre : ${p.titre}
Texte :
${texte}

TEXTES CANDIDATS
${fiches.join('\n\n')}

Pour chaque texte candidat sur lequel la pétition porte, donne son identifiant, une citation EXACTE de la pétition (titre ou texte, copiée mot pour mot, 300 caractères au plus) qui le montre, et la raison en une phrase.
Format : {"liens":[{"id":"T1","citation":"…","raison":"…"}]}
Si la pétition ne porte sur aucun de ces textes : {"liens":[]}`;
}

const SYSTEME_CONFIRMATION = `Tu vérifies un lien entre une pétition citoyenne et un texte parlementaire. Tu réponds OUI seulement si la pétition DÉSIGNE ce texte précis : par son numéro, son intitulé, le nom de son auteur, ou en le présentant comme un texte existant dont elle décrit l'objet. Une pétition qui demande une mesure, sans désigner ce texte, alors que ce texte va dans son sens : NON. Un texte qu'elle évoque comme précédent : NON. Tu ne t'appuies que sur la pétition et la fiche. Réponds uniquement par un objet JSON.`;

/**
 * Lien trouvé par la seule similarité : seconde question, fermée et ciblée.
 * Le prompt général laissait passer des textes « qui vont dans le sens » de la
 * pétition sans qu'elle les désigne (résolutions sur la destitution, sur le
 * contrôle technique des motos).
 */
async function confirmerDesignation(
  mistral: CLAIRMistralClient,
  p: { titre: string; texte: string; datePublication: Date; chambre: string },
  t: TexteCandidat,
): Promise<boolean> {
  const fiche = promptPetition(p, [{ cle: 'T1', t, cite: [] }]).split('TEXTES CANDIDATS')[1]!.split('\n\nPour chaque')[0]!.trim();
  const texte = p.texte.length > LONGUEUR_PETITION_PROMPT ? `${p.texte.slice(0, LONGUEUR_PETITION_PROMPT)} […]` : p.texte;
  const brut = await mistral.complete(
    SYSTEME_CONFIRMATION,
    `PÉTITION (mise en ligne le ${jour(p.datePublication)})\nTitre : ${p.titre}\nTexte :\n${texte}\n\nFICHE DU TEXTE\n${fiche}\n\nLa pétition désigne-t-elle ce texte précis ? Format : {"designe": true|false}`,
  );
  try {
    return (JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1)) as { designe?: unknown }).designe === true;
  } catch {
    return false;
  }
}

/** Seconde chance quand la citation n'est pas recopiée mot pour mot. */
async function recopierCitation(mistral: CLAIRMistralClient, p: { titre: string; texte: string }, t: TexteCandidat): Promise<string | null> {
  const texte = p.texte.length > LONGUEUR_PETITION_PROMPT ? p.texte.slice(0, LONGUEUR_PETITION_PROMPT) : p.texte;
  const brut = await mistral.complete(
    'Tu recopies des passages de textes caractère pour caractère, sans rien couper, corriger ni reformuler. Réponds uniquement par un objet JSON.',
    `Titre : ${p.titre}\nTexte :\n${texte}\n\nRecopie mot pour mot, sans coupe, une phrase de ce titre ou de ce texte (300 caractères au plus) qui désigne le texte parlementaire suivant : ${t.titresOfficiels[0]}\nFormat : {"citation":"…"}`,
  );
  try {
    const c = (JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1)) as { citation?: unknown }).citation;
    return typeof c === 'string' ? c.trim() : null;
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// Orchestration
// -----------------------------------------------------------------------------

interface PetitionLue {
  id: string;
  chambre: string;
  numero: number;
  titre: string;
  texte: string;
  datePublication: Date;
  legislature: number | null;
  signatures: number | null;
  textesEmpreinte: string | null;
}

/** Ce que le jugement a lu : le refaire seulement si cela change. */
export function empreinteRapprochement(p: { titre: string; texte: string }, modele: string): string {
  return empreinte({ version: VERSION_RAPPROCHEMENT, modele, titre: p.titre, texte: p.texte });
}

export interface LienVoulu {
  dossierId: string;
  provenance: string | null;
  extrait: string;
  raison: string | null;
  modele: string | null;
}

export interface BilanRapprochement {
  petitions: number;
  citations: { liens: number; crees: number; modifies: number; supprimes: number; nonResolues: number };
  designations: { jugees: number; liens: number; crees: number; modifies: number; supprimes: number; erreurs: number; sautees: boolean };
  resultats: ResultatPetition[];
}

export async function rapprocherPetitionsTextes(options: {
  /** `assemblee:3014`, … ; défaut : les pétitions suivies */
  petitions?: string[];
  /** Rejuger même si l'empreinte n'a pas changé */
  force?: boolean;
  /** Ne rien écrire */
  dryRun?: boolean;
  modele?: string;
  /** Fichier de cache des embeddings (développement) */
  cacheEmbeddings?: string | null;
} = {}): Promise<BilanRapprochement> {
  const modele = options.modele ?? MODELE_RAPPROCHEMENT;
  const petitions: PetitionLue[] = await db().petition.findMany({
    where: options.petitions?.length
      ? { OR: options.petitions.map((p) => ({ chambre: p.split(':')[0]!, numero: Number(p.split(':')[1]) })) }
      : { suivie: true },
    select: { id: true, chambre: true, numero: true, titre: true, texte: true, datePublication: true, legislature: true, signatures: true, textesEmpreinte: true },
    orderBy: [{ signatures: { sort: 'desc', nulls: 'last' } }, { chambre: 'asc' }, { numero: 'asc' }],
  });

  const mistralDisponible = !!process.env.MISTRAL_API_KEY;
  const aJuger = petitions.filter((p) => options.force || p.textesEmpreinte !== empreinteRapprochement(p, modele));
  const jugement = mistralDisponible && aJuger.length > 0;
  if (!mistralDisponible && aJuger.length > 0) logger.warn({ aJuger: aJuger.length }, 'MISTRAL_API_KEY absente : pétitions non jugées');

  const { textes, parDossier } = await lireTextes(jugement);
  const parId = new Map(textes.map((t) => [t.id, t]));
  logger.info({ textes: textes.length, petitions: petitions.length, aJuger: jugement ? aJuger.length : 0 }, 'Rapprochement des pétitions');

  const bilan: BilanRapprochement = {
    petitions: petitions.length,
    citations: { liens: 0, crees: 0, modifies: 0, supprimes: 0, nonResolues: 0 },
    designations: { jugees: 0, liens: 0, crees: 0, modifies: 0, supprimes: 0, erreurs: 0, sautees: !jugement && aJuger.length > 0 },
    resultats: [],
  };

  // 1. Citations, pour toutes les pétitions.
  const citationsDe = new Map<string, ResultatPetition['citations']>();
  for (const p of petitions) {
    const citations: ResultatPetition['citations'] = [];
    for (const ref of referencesCitees(`${p.titre}\n${p.texte}`)) {
      const uids = await resoudreReference(ref, { chambre: p.chambre, datePublication: p.datePublication, legislature: p.legislature });
      const ids = [...new Set(uids.map((u) => parDossier.get(u)).filter((x): x is string => !!x))];
      if (ids.length === 0) bilan.citations.nonResolues++;
      citations.push({ reference: ref, textes: ids });
    }
    citationsDe.set(p.id, citations);
    const voulus = new Map<string, LienVoulu>();
    for (const c of citations) {
      for (const id of c.textes) {
        const dossierId = parId.get(id)!.dossierPrincipal;
        if (!voulus.has(dossierId)) voulus.set(dossierId, { dossierId, provenance: null, extrait: c.reference.extrait, raison: null, modele: null });
      }
    }
    bilan.citations.liens += voulus.size;
    if (!options.dryRun) ajouter(bilan.citations, await ecrireLiens(p.id, 'cite', [...voulus.values()]));
  }

  // 2. Désignations, pour les pétitions dont l'empreinte a changé.
  if (jugement) {
    const resultats = await jugerPetitions(aJuger, textes, parId, citationsDe, modele, options.cacheEmbeddings ?? null);
    for (const r of resultats) {
      bilan.resultats.push(r);
      bilan.designations.jugees++;
      // Une erreur garde les liens d'avant et laisse l'empreinte : rejugée la nuit suivante.
      if (r.erreur) {
        bilan.designations.erreurs++;
        continue;
      }
      const voulus = r.liens
        .filter((l) => l.citationRetrouvee)
        .map((l): LienVoulu => ({ dossierId: parId.get(l.id)!.dossierPrincipal, provenance: l.provenance, extrait: l.citation, raison: l.raison, modele }));
      bilan.designations.liens += voulus.length;
      if (options.dryRun) continue;
      ajouter(bilan.designations, await ecrireLiens(r.petitionId, 'designe', voulus));
      await db().petition.update({ where: { id: r.petitionId }, data: { textesEmpreinte: empreinteRapprochement(aJuger.find((p) => p.id === r.petitionId)!, modele) } });
    }
  }

  return bilan;
}

function ajouter(cible: { crees: number; modifies: number; supprimes: number }, e: { crees: number; modifies: number; supprimes: number }) {
  cible.crees += e.crees;
  cible.modifies += e.modifies;
  cible.supprimes += e.supprimes;
}

/** Synchronise par différence les liens d'une relation pour une pétition. */
async function ecrireLiens(petitionId: string, relation: 'cite' | 'designe', voulus: LienVoulu[]) {
  const existants = await db().petitionTexte.findMany({ where: { petitionId, relation } });
  const parDossierExistant = new Map(existants.map((e) => [e.dossierId, e]));
  const vouluIds = new Set(voulus.map((v) => v.dossierId));
  const aSupprimer = existants.filter((e) => !vouluIds.has(e.dossierId)).map((e) => e.id);
  let crees = 0;
  let modifies = 0;
  await db().$transaction(async (tx) => {
    if (aSupprimer.length) await tx.petitionTexte.deleteMany({ where: { id: { in: aSupprimer } } });
    for (const v of voulus) {
      const e = parDossierExistant.get(v.dossierId);
      if (!e) {
        await tx.petitionTexte.create({ data: { petitionId, relation, ...v } });
        crees++;
      } else if (e.provenance !== v.provenance || e.extrait !== v.extrait || e.raison !== v.raison || e.modele !== v.modele) {
        await tx.petitionTexte.update({ where: { id: e.id }, data: { provenance: v.provenance, extrait: v.extrait, raison: v.raison, modele: v.modele } });
        modifies++;
      }
    }
  });
  return { crees, modifies, supprimes: aSupprimer.length };
}

async function jugerPetitions(
  petitions: PetitionLue[],
  textes: TexteCandidat[],
  parId: Map<string, TexteCandidat>,
  citationsDe: Map<string, ResultatPetition['citations']>,
  modele: string,
  fichierCache: string | null,
): Promise<ResultatPetition[]> {
  const cache = new CacheEmbeddings(fichierCache);
  const vTextes = await cache.vecteursDe(textes.map(texteAEmbarquer));
  const vPetitions = await cache.vecteursDe(petitions.map((p) => `${p.titre}\n${p.texte}`.slice(0, 3000)));
  // Vecteurs normés : un produit scalaire par passage et par texte suffit.
  const passagesDe = petitions.map((p) => passagesPetition(`${p.titre}\n${p.texte}`));
  const vPassages = (await cache.vecteursDe(passagesDe.flat())).map(norme);
  const debutPassages = passagesDe.map((_, i) => passagesDe.slice(0, i).reduce((n, ps) => n + ps.length, 0));
  const vTextesNormes = vTextes.map(norme);

  // Seul le premier auteur donne son nom à une loi (« loi Duplomb ») :
  // « berge » → textes de Kasbarian-Bergé, « laurent duplomb » → « duplomb ».
  const parNomAuteur = new Map<string, Set<string>>();
  const nomsComplets = new Map<string, string>();
  for (const t of textes) {
    const premier = t.auteurs[0];
    if (!premier) continue;
    const nomDeFamille = premier.split(' ').slice(1).join(' ');
    for (const morceau of nomDeFamille.split(/[-\s]/)) {
      const n = normaliserNom(morceau);
      if (n.length >= 3) parNomAuteur.set(n, (parNomAuteur.get(n) ?? new Set()).add(t.id));
    }
    const nom = normaliserNom(nomDeFamille.split(/[-\s]/)[0] ?? '');
    if (nom.length >= 3) nomsComplets.set(` ${premier.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim()} `, nom);
  }

  const mistral = new CLAIRMistralClient({ model: modele, temperature: 0, maxTokens: 8000 });
  const resultats: ResultatPetition[] = [];

  for (const [i, p] of petitions.entries()) {
    const corps = `${p.titre}\n${p.texte}`;
    const sims = vTextes.map((v, j) => ({ id: textes[j]!.id, s: cosineSim(vPetitions[i]!, v) }));
    const simDe = new Map(sims.map((x) => [x.id, x.s]));
    sims.sort((a, b) => b.s - a.s);

    const origines = new Map<string, Set<string>>();
    const ajouterCandidat = (id: string, origine: string) => origines.set(id, (origines.get(id) ?? new Set()).add(origine));
    const citeDans = new Map<string, string[]>();
    const citations = citationsDe.get(p.id) ?? [];
    for (const c of citations) {
      for (const id of c.textes) {
        ajouterCandidat(id, 'citation');
        citeDans.set(id, [...(citeDans.get(id) ?? []), c.reference.extrait]);
      }
    }

    // Noms après « loi » ou une civilité, et noms complets des premiers auteurs
    // écrits tels quels. Une loi appelée du nom de son auteur existait à la
    // mise en ligne et a été débattue : textes déposés avant, votés d'abord.
    const publication = jour(p.datePublication)!;
    const noms: ResultatPetition['nomsDUsage'] = [];
    const corpsNormalise = ` ${corps.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ')} `;
    const nomsCites = new Set(nomsDUsage(corps));
    for (const [complet, nom] of nomsComplets) if (corpsNormalise.includes(complet)) nomsCites.add(nom);
    for (const nom of nomsCites) {
      const ids = [...(parNomAuteur.get(nom) ?? [])].filter((id) => (parId.get(id)!.depot ?? '') <= publication);
      noms.push({ nom, textes: ids.length });
      ids
        .sort((a, b) => Number(!!parId.get(b)!.sujet) - Number(!!parId.get(a)!.sujet) || simDe.get(b)! - simDe.get(a)!)
        .slice(0, CANDIDATS_PAR_NOM)
        .forEach((id) => ajouterCandidat(id, `auteur:${nom}`));
    }

    for (const { id } of sims.slice(0, CANDIDATS_SIMILARITE)) ajouterCandidat(id, 'similarite');

    // Le texte visé n'est parfois proche que d'une phrase de la pétition
    // (cf. `passagesPetition`) : les plus proches d'un passage, déposés avant
    // elle, qui ne sont pas déjà candidats.
    const vP = vPassages.slice(debutPassages[i]!, debutPassages[i]! + passagesDe[i]!.length);
    textes
      .map((t, j) => ({ t, j }))
      .filter(({ t }) => !origines.has(t.id) && (t.depot ?? '') <= publication)
      .map(({ t, j }) => ({ id: t.id, s: Math.max(-1, ...vP.map((v) => produitScalaire(v, vTextesNormes[j]!))) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, CANDIDATS_PASSAGE)
      .forEach(({ id }) => ajouterCandidat(id, 'passage'));

    const candidats = [...origines.keys()].map((id, k) => ({ cle: `T${k + 1}`, t: parId.get(id)!, cite: citeDans.get(id) ?? [] }));
    const resultat: ResultatPetition = {
      petitionId: p.id,
      chambre: p.chambre,
      numero: p.numero,
      titre: p.titre,
      datePublication: publication,
      signatures: p.signatures,
      citations,
      nomsDUsage: noms,
      candidats: candidats.map(({ t }) => ({ id: t.id, intitule: t.intitule, similarite: Math.round(simDe.get(t.id)! * 1000) / 1000, origines: [...origines.get(t.id)!] })),
      liens: [],
      ecartesApres: [],
      nonConfirmes: [],
    };

    try {
      // Le modèle raisonne avant de répondre et épuise parfois son budget sans
      // réponse (« Empty response ») : une seconde tentative avant l'erreur.
      let liens: ReturnType<typeof lireReponseLiens> = null;
      let derniere = '';
      for (let essai = 0; essai < 2 && !liens; essai++) {
        try {
          const brut = await mistral.complete(SYSTEME, promptPetition(p, candidats));
          liens = lireReponseLiens(brut, new Set(candidats.map((c) => c.cle)));
          if (!liens) derniere = `réponse illisible : ${brut.slice(0, 200)}`;
        } catch (e) {
          derniere = e instanceof Error ? e.message : String(e);
        }
      }
      if (!liens) throw new Error(derniere);
      for (const l of liens) {
        const { t, cite } = candidats.find((c) => c.cle === l.id)!;
        // Une pétition ne désigne pas un texte qui n'existait pas encore, sauf
        // à le citer (numéro, lien) : un texte déposé après elle tombe.
        if (cite.length === 0 && t.depot && t.depot > publication) {
          resultat.ecartesApres.push({ id: t.id, intitule: t.intitule, depot: t.depot });
          continue;
        }
        const o = [...(origines.get(t.id) ?? [])];
        const provenance = cite.length > 0 ? 'citation' : o.some((x) => x.startsWith('auteur')) ? 'auteur' : 'similarite';
        if (provenance === 'similarite' && !(await confirmerDesignation(mistral, p, t))) {
          resultat.nonConfirmes.push({ id: t.id, intitule: t.intitule, raison: l.raison });
          continue;
        }
        let citation = l.citation;
        if (!citationRetrouvee(citation, corps)) citation = (await recopierCitation(mistral, p, t)) ?? citation;
        // La fiche montre la phrase comme une citation de la pétition : le
        // passage tel qu'elle l'écrit, pas la recopie du modèle.
        const exact = passageExact(citation, corps);
        resultat.liens.push({ id: t.id, intitule: t.intitule, sujet: t.sujet?.slug ?? null, provenance, citation: exact ?? citation, raison: l.raison, citationRetrouvee: exact !== null });
      }
    } catch (e) {
      resultat.erreur = e instanceof Error ? e.message : String(e);
    }
    resultats.push(resultat);
    logger.info({ petition: `${p.chambre}:${p.numero}`, liens: resultat.liens.length, n: i + 1, total: petitions.length }, 'Pétition jugée');
  }

  logger.info({ tokensIn: mistral.totalTokensIn, tokensOut: mistral.totalTokensOut }, 'Mistral (rapprochement des pétitions)');
  return resultats;
}

export async function fermerRapprochement(): Promise<void> {
  await client?.$disconnect();
}
