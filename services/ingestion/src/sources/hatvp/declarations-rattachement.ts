// =============================================================================
// Déclarations HATVP (G4, #127) : à quelle fiche appartient une personne
// =============================================================================
//
// Jamais par un nom porté par plusieurs personnes (SPEC §5, D5). Mesuré sur la
// liste du 02/12/2026 et la prod du 06/12/2026 :
//  - parlementaires : l'identifiant AN (`PA…`) ou le matricule Sénat publié par
//    la HATVP retrouve 3 692 lignes sur 3 734, sans un seul désaccord avec le
//    nom. Sans identifiant (déclarations de fin de mandat en cours, Élisabeth
//    Borne), le nom exact, s'il est seul parmi les élus de la chambre dont le
//    mandat court ou a fini depuis moins de deux ans, et du même département ;
//  - membres du Gouvernement : aucun identifiant ; le nom exact, s'il est seul
//    parmi les membres en fonction ou partis depuis moins de deux ans (36 sur
//    36, chacun unique). La HATVP garde un ancien ministre le temps de sa
//    déclaration de fin de fonctions.
// La date de naissance du XML n'est pas une clé : saisie par le déclarant, elle
// est parfois fausse (jour et mois inversés).
// =============================================================================

import { cleNom, TYPES_PARLEMENTAIRES, type DeclarationListee } from './declarations-normalisation';

/** Un mandat ou un poste fini depuis moins longtemps compte encore pour le rapprochement par nom. */
export const RECUL_JOURS = 730;

export interface ParlementaireConnu {
  id: string;
  prenom: string;
  nom: string;
  mandats: Array<{ chambre: string; dateFin: string | null; departement: string | null }>;
}

export interface MembreConnu {
  id: string;
  prenom: string;
  nom: string;
  parlementaireId: string | null;
  /** Fins des postes ministériels (null : en fonction) */
  finsPostes: Array<string | null>;
}

export interface IndexRattachement {
  /** Identifiant AN ou matricule Sénat (fiche ou `parlementaires_identifiants`) → fiche */
  parIdentifiant: Map<string, string>;
  parlementairesParNom: Map<string, ParlementaireConnu[]>;
  membresParNom: Map<string, MembreConnu[]>;
  membreParParlementaire: Map<string, string>;
  /** Le jour du calcul, AAAA-MM-JJ */
  aujourdhui: string;
}

export const clePersonne = (prenom: string, nom: string): string => `${cleNom(prenom)} ${cleNom(nom)}`;

function grouper<T>(liste: readonly T[], cle: (t: T) => string): Map<string, T[]> {
  const r = new Map<string, T[]>();
  for (const t of liste) {
    const k = cle(t);
    const l = r.get(k) ?? [];
    l.push(t);
    r.set(k, l);
  }
  return r;
}

export function indexRattachement(donnees: {
  parlementaires: readonly (ParlementaireConnu & { sourceId: string | null })[];
  identifiants: ReadonlyArray<{ sourceId: string; parlementaireId: string }>;
  membres: readonly MembreConnu[];
  aujourdhui: string;
}): IndexRattachement {
  const parIdentifiant = new Map<string, string>();
  for (const p of donnees.parlementaires) if (p.sourceId) parIdentifiant.set(p.sourceId, p.id);
  for (const i of donnees.identifiants) if (!parIdentifiant.has(i.sourceId)) parIdentifiant.set(i.sourceId, i.parlementaireId);
  const membreParParlementaire = new Map<string, string>();
  for (const m of donnees.membres) if (m.parlementaireId) membreParParlementaire.set(m.parlementaireId, m.id);
  return {
    parIdentifiant,
    parlementairesParNom: grouper(donnees.parlementaires, (p) => clePersonne(p.prenom, p.nom)),
    membresParNom: grouper(donnees.membres, (m) => clePersonne(m.prenom, m.nom)),
    membreParParlementaire,
    aujourdhui: donnees.aujourdhui,
  };
}

const CHAMBRE: Record<string, string> = { depute: 'assemblee', senateur: 'senat' };

/** « 069 », « 69 » → « 69 » ; les codes à lettres (2A) restent. */
const codeDepartement = (d: string | null): string | null => (d ? d.trim().toUpperCase().replace(/^0+(?=\w)/, '') : null);

const recent = (fin: string | null, aujourdhui: string): boolean =>
  fin === null || Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${fin.slice(0, 10)}T00:00:00Z`) <= RECUL_JOURS * 86_400_000;

export interface Rattachement {
  parlementaireId: string | null;
  membreGouvernementId: string | null;
  /** 'identifiant' | 'nom_unique' | null */
  liaison: string | null;
  /** Pourquoi une piste a été écartée, pour le rapport et les contrôles */
  conflit: string | null;
}

/** Le rattachement d'une personne, à partir de toutes ses lignes dans la liste. */
export function rattacher(lignes: readonly DeclarationListee[], index: IndexRattachement): Rattachement {
  let conflit: string | null = null;

  // 1. Parlementaire, par identifiant
  const identifiants = [...new Set(lignes.map((l) => l.identifiantParlementaire).filter((i): i is string => !!i))];
  const fiches = new Set(identifiants.map((i) => index.parIdentifiant.get(i)).filter((id): id is string => !!id));
  let parlementaireId: string | null = null;
  let parIdentifiant = false;
  if (fiches.size > 1) {
    conflit = `identifiants de plusieurs fiches (${identifiants.join(', ')})`;
  } else if (fiches.size === 1) {
    parlementaireId = [...fiches][0]!;
    parIdentifiant = true;
  } else if (identifiants.length > 0) {
    // Un identifiant que la base ne connaît pas : pas de repli sur le nom, qui
    // trouverait au mieux la même personne, au pire un homonyme.
    conflit = `identifiant inconnu (${identifiants.join(', ')})`;
  } else {
    // 2. Parlementaire, par le nom, sans identifiant nulle part
    const lignesParl = lignes.filter((l) => TYPES_PARLEMENTAIRES.includes(l.typeMandat));
    const candidats = new Set<string>();
    let examine = false;
    for (const l of lignesParl) {
      examine = true;
      const chambre = CHAMBRE[l.typeMandat]!;
      const dep = codeDepartement(l.departement);
      for (const p of index.parlementairesParNom.get(clePersonne(l.prenom, l.nom)) ?? []) {
        const ok = p.mandats.some(
          (m) => m.chambre === chambre && recent(m.dateFin, index.aujourdhui)
            && (!dep || !m.departement || codeDepartement(m.departement) === dep),
        );
        if (ok) candidats.add(p.id);
      }
    }
    if (candidats.size === 1) parlementaireId = [...candidats][0]!;
    else if (candidats.size > 1) conflit = `nom porté par ${candidats.size} parlementaires`;
    else if (examine) conflit = 'aucun parlementaire de ce nom dans la chambre';
  }

  // 3. Membre du Gouvernement, par le nom
  let membreGouvernementId: string | null = null;
  let conflitGouvernement: string | null = null;
  const lignesGouv = lignes.filter((l) => l.typeMandat === 'gouvernement');
  if (lignesGouv.length > 0) {
    const candidats = new Set<MembreConnu>();
    for (const l of lignesGouv) {
      for (const m of index.membresParNom.get(clePersonne(l.prenom, l.nom)) ?? []) {
        if (m.finsPostes.some((f) => recent(f, index.aujourdhui))) candidats.add(m);
      }
    }
    if (candidats.size === 1) {
      const m = [...candidats][0]!;
      if (m.parlementaireId && parlementaireId && m.parlementaireId !== parlementaireId) {
        conflitGouvernement = 'le membre du Gouvernement de ce nom a une autre fiche parlementaire';
      } else {
        membreGouvernementId = m.id;
        // Sa fiche, sauf si la liste désigne plusieurs fiches : rien n'est sûr.
        if (fiches.size <= 1) parlementaireId ??= m.parlementaireId;
      }
    } else if (candidats.size > 1) {
      conflitGouvernement = `nom porté par ${candidats.size} membres du Gouvernement`;
    } else {
      conflitGouvernement = 'aucun membre du Gouvernement de ce nom en fonction ou parti depuis moins de deux ans';
    }
  }

  // 4. La fiche d'un parlementaire qui est aussi membre du Gouvernement
  if (parlementaireId && !membreGouvernementId) membreGouvernementId = index.membreParParlementaire.get(parlementaireId) ?? null;

  // Ne garder que les pistes écartées qui expliquent un rattachement manquant
  const raisons = [!parlementaireId || fiches.size > 1 ? conflit : null, !membreGouvernementId ? conflitGouvernement : null];
  conflit = raisons.filter(Boolean).join(' ; ') || null;

  const liaison = parIdentifiant ? 'identifiant' : parlementaireId || membreGouvernementId ? 'nom_unique' : null;
  return { parlementaireId, membreGouvernementId, liaison, conflit };
}
