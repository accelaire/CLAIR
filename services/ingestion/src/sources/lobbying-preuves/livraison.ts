// =============================================================================
// D'où vient le texte d'un amendement : la livraison relue de décembre 2026
// =============================================================================
//
// Quatre fichiers produits et relus hors de CLAIR (voir le README du dossier).
// Rien n'est lu tant que l'empreinte de chacun n'est pas celle du manifeste.
// Les fichiers ne se corrigent pas ici : ce qui doit l'être passe par
// `depublier-preuve-lobbying`, ou par une nouvelle livraison.
// =============================================================================

import { createHash } from 'crypto';
import { readFile } from 'fs/promises';
import path from 'path';
import { suiteDeMots, telQuEcrit } from '../../utils/passage';

export const DOSSIER_LIVRAISON = path.join('src', 'sources', 'lobbying-preuves', 'livraison-2026-12-24');

export interface ActeurLivre {
  slug: string;
  nom: string;
  identifiantNational: string | null;
  ecritures: string[];
}

export interface SourceLivree {
  uid: string;
  acteur: string;
  antenneLocale: boolean;
  relation: 'source' | 'soutenu' | 'demande';
  phrase: string;
}

export interface JumeauLivre {
  uid: string;
  uidSource: string;
  niveau: 'copie' | 'mesure' | 'officiel';
  recouvrement: number;
}

export interface ConcordanceLivree {
  identifiantNational: string;
  fiche: string;
  uid: string;
  sens: 'meme' | 'voisin' | 'oppose' | 'bruit';
  publiable: boolean;
  /** « X (en propre) » désigne l'organisation elle-même : lire plutôt `tiers` et `enPropre` de la fiche en base. */
  tiers: string[];
  champHatvp: 'objet' | 'observation';
  champAmendement: 'expose' | 'dispositif';
  motsPropres: number;
  nbOrganisations: number;
  passageHatvp: string;
  passageAmendement: string;
  relecture: 'aveugle' | 'ouverte';
}

interface Manifeste {
  fichiers: Record<string, { lignes: number; sha256: string } | undefined>;
}

export interface Livraison {
  acteurs: ActeurLivre[];
  sources: SourceLivree[];
  jumeaux: JumeauLivre[];
  concordances: ConcordanceLivree[];
}

export async function lireLivraison(dossier: string): Promise<Livraison> {
  const attendu = JSON.parse(await readFile(path.join(dossier, 'manifeste.json'), 'utf-8')) as Manifeste;
  const lire = async <T>(nom: string): Promise<T[]> => {
    const octets = await readFile(path.join(dossier, nom));
    const annonce = attendu.fichiers[nom];
    const sha256 = createHash('sha256').update(octets).digest('hex');
    if (!annonce || annonce.sha256 !== sha256) throw new Error(`${nom} : empreinte ${sha256}, le manifeste annonce ${annonce?.sha256 ?? 'rien'}`);
    const lignes = JSON.parse(octets.toString('utf-8')) as T[];
    if (lignes.length !== annonce.lignes) throw new Error(`${nom} : ${lignes.length} lignes, le manifeste en annonce ${annonce.lignes}`);
    return lignes;
  };
  const [acteurs, sources, jumeaux, concordances] = await Promise.all([
    lire<ActeurLivre>('acteurs.json'),
    lire<SourceLivree>('sources_citees.json'),
    lire<JumeauLivre>('jumeaux.json'),
    lire<ConcordanceLivree>('concordances.json'),
  ]);
  return { acteurs, sources, jumeaux, concordances };
}

/** Ce qu'une relecture contre le registre a corrigé dans la livraison (`corrections.json`, voir le README). */
export interface Corrections {
  /** Acteurs livrés comme non inscrits, et leur identifiant au répertoire. */
  inscriptions: Record<string, { identifiantNational: string; preuve: string }>;
  /** Antennes locales qui ont leur propre fiche : des acteurs à part entière. */
  antennesInscrites: Array<{ antenneDe: string; slug: string; nom: string; identifiantNational: string; ecritures: string[] }>;
  /** Noms des autres antennes, tels qu'écrits dans les phrases. */
  antennes: Record<string, string[]>;
}

export interface SourceCorrigee {
  uid: string;
  acteur: string;
  relation: SourceLivree['relation'];
  phrase: string;
  /** Antenne locale sans fiche : son nom tel que la phrase l'écrit. */
  nomTelQuel: string | null;
}

/**
 * Applique les corrections. Une antenne se reconnaît à son nom dans la phrase,
 * que la livraison l'ait signalée ou non : trois ne l'étaient pas, et reliaient
 * l'UNICEM Occitanie et le Mouvement associatif de La Réunion au national.
 */
export function corriger(livraison: Livraison, corrections: Corrections): { acteurs: ActeurLivre[]; sources: SourceCorrigee[]; antennesSansNom: string[] } {
  const acteurs = new Map(livraison.acteurs.map((a) => [a.slug, { ...a, identifiantNational: a.identifiantNational ?? corrections.inscriptions[a.slug]?.identifiantNational ?? null }]));
  for (const { slug, nom, identifiantNational, ecritures } of corrections.antennesInscrites) {
    const livre = acteurs.get(slug);
    if (livre && livre.identifiantNational !== identifiantNational) throw new Error(`${slug} : deux identifiants, ${livre.identifiantNational} et ${identifiantNational}`);
    acteurs.set(slug, livre ? { ...livre, ecritures: [...livre.ecritures, ...ecritures] } : { slug, nom, identifiantNational, ecritures });
  }

  const antennesSansNom: string[] = [];
  const sources = livraison.sources.flatMap(({ antenneLocale, ...s }): SourceCorrigee[] => {
    const inscrite = corrections.antennesInscrites.find((a) => a.antenneDe === s.acteur && nomDeLAntenne(s.phrase, a.ecritures));
    if (inscrite) return [{ ...s, acteur: inscrite.slug, nomTelQuel: null }];
    const nom = nomDeLAntenne(s.phrase, corrections.antennes[s.acteur] ?? []);
    if (antenneLocale && !nom) {
      antennesSansNom.push(`${s.uid} (${s.acteur})`);
      return [];
    }
    // « Prom'Haies Nouvelle-Aquitaine » est l'acteur lui-même, pas son antenne.
    return [{ ...s, nomTelQuel: nom && !memeNom(nom, acteurs.get(s.acteur)?.nom ?? '') ? nom : null }];
  });
  return { acteurs: [...acteurs.values()], sources, antennesSansNom };
}

/**
 * Nom d'une antenne locale tel que la phrase l'écrit, d'après la liste relue
 * (`corrections.json`) : le plus long l'emporte. `null` s'il n'y est pas.
 */
export function nomDeLAntenne(phrase: string, noms: readonly string[]): string | null {
  for (const nom of [...noms].sort((a, b) => b.length - a.length)) {
    const ecrit = telQuEcrit(phrase, nom);
    if (ecrit) return ecrit;
  }
  return null;
}

/** Deux noms sont le même aux accents, à la casse et à la ponctuation près. */
export const memeNom = (a: string, b: string): boolean => suiteDeMots(a) === suiteDeMots(b);

/**
 * Deux passages de la livraison enjambent `objet` et `observation`, mis bout à
 * bout avec « ¦ » pour la recherche. Un passage affiché vient d'un seul champ :
 * on en garde le plus long morceau.
 */
export function morceauPrincipal(passage: string): string {
  const morceaux = passage.split('¦').map((m) => m.trim());
  return morceaux.reduce((long, m) => (m.length > long.length ? m : long));
}
