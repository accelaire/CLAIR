// =============================================================================
// Construit les fichiers JSON de l'historique des gouvernements (1959-2007)
// =============================================================================
//
// Lancé à la main, en local, une fois (puis à chaque correction) ; jamais en
// prod, jamais la nuit. Lit le relevé data.gouv.fr (trois CSV, sha256
// vérifiés), la base locale (membres de l'AMO30, pour reprendre les personnes
// déjà connues par leur PA) et Wikidata (date de naissance et genre des
// autres, rapprochement prouvé), puis écrit les fichiers de ce dossier.
//
//   pnpm --filter @clair/ingestion exec tsx \
//     src/sources/gouvernements-historiques/construire.ts \
//     --csv <dossier des trois CSV> --cache <fichier JSON de cache Wikidata> \
//     [--rapport <fichier>]
//
// Les identifiants déjà attribués sont relus dans les fichiers existants et ne
// changent jamais : un poste est reconnu à sa ligne du relevé, une personne à
// son prénom et son nom normalisés, un portefeuille à son gouvernement et son
// intitulé court.
// =============================================================================

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { normaliserNom as normaliserNomFiche } from '../../utils/rapprochement-fiche';
import { wikidataGet } from '../wikidata/client';
import { candidatDepuisEntite, type WbEntite } from '../../workers/photos-gouvernement';
import {
  appliquerCorrections,
  clePersonne,
  construireGouvernements,
  construirePostes,
  construirePresidences,
  GENRES,
  LIBELLE_MINISTERIEL,
  LIBELLE_POLITIQUE,
  jsonParLigne,
  lireMembres,
  lirePersonnesDatees,
  naissanceUnique,
  nomUsuel,
  qualiteAccordee,
  rapprocherPersonne,
  type CandidatPersonne,
  type PosteConstruit,
  type RapprochementPersonne,
} from './construction';
import { ALIAS_AMO30, CORRECTIONS, NOMS_REDECOUPES, PERSONNES_REVUES } from './corrections';
import type { GouvernementHistorique, PersonneHistorique, PosteHistorique, PresidenceHistorique } from './historique';

const FICHIERS = {
  membres: { nom: 'liste-membres-gouvernements-5eme-republique.csv', sha256: '3fbc4ea5' },
  premiersMinistres: { nom: 'liste-premiers-ministres-5eme-republique.csv', sha256: '71dac971' },
  presidents: { nom: 'liste-presidents-5eme-republique.csv', sha256: '140e6391' },
} as const;
/** Lignes du fichier des présidents qui sont des intérims (Alain Poher, président du Sénat) */
const INTERIMS_PRESIDENCE = new Set([53, 55]);
const DOSSIER = __dirname;

function argument(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function lireCsv(dossier: string, f: (typeof FICHIERS)[keyof typeof FICHIERS]): string {
  const brut = readFileSync(join(dossier, f.nom));
  const empreinte = createHash('sha256').update(brut).digest('hex');
  if (!empreinte.startsWith(f.sha256)) throw new Error(`${f.nom} : sha256 ${empreinte}, attendu ${f.sha256}… (fichier changé)`);
  return brut.toString('utf8');
}

function lireJson<T>(nom: string): T[] {
  const chemin = join(DOSSIER, nom);
  return existsSync(chemin) ? (JSON.parse(readFileSync(chemin, 'utf8')) as T[]) : [];
}

/** Attribue `PREFIXE-0001`… aux clés nouvelles, après les numéros déjà pris. */
function numeroteur(prefixe: string, existants: ReadonlyMap<string, string>): (cle: string) => string {
  const pris = new Map(existants);
  let max = Math.max(0, ...[...pris.values()].map((v) => Number(v.slice(prefixe.length + 1)) || 0));
  return (cle) => {
    const deja = pris.get(cle);
    if (deja) return deja;
    max += 1;
    const id = `${prefixe}-${String(max).padStart(4, '0')}`;
    pris.set(cle, id);
    return id;
  };
}

// -----------------------------------------------------------------------------
// Wikidata
// -----------------------------------------------------------------------------

type Cache = Record<string, CandidatPersonne[]>;

/** Début d'une fonction à sa précision : YYYY-MM-DD (11), YYYY-MM (10), YYYY (9). */
function debutAPrecision(snak: { datavalue?: { value?: unknown } } | undefined): string | null {
  const v = snak?.datavalue?.value as { time?: string; precision?: number } | undefined;
  const m = /^[+]?(\d{4})-(\d{2})-(\d{2})/.exec(v?.time ?? '');
  if (!m || v?.precision === undefined) return null;
  if (v.precision >= 11 && m[3] !== '00') return `${m[1]}-${m[2]}-${m[3]}`;
  if (v.precision >= 10 && m[2] !== '00') return `${m[1]}-${m[2]}`;
  return v.precision >= 9 ? m[1]! : null;
}

function candidatPersonne(e: WbEntite): CandidatPersonne {
  const c = candidatDepuisEntite(e);
  const fonctions = (e.claims?.P39 ?? [])
    .filter((d) => d.rank !== 'deprecated')
    .flatMap((d) => {
      const poste = (d.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id;
      if (!poste) return [];
      const debuts = (d.qualifiers?.P580 ?? []).map(debutAPrecision);
      return (debuts.length ? debuts : [null]).map((debut) => ({ poste, debut }));
    });
  const genres = (e.claims?.P21 ?? [])
    .filter((d) => d.rank !== 'deprecated')
    .map((d) => (d.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
    .filter((v): v is string => typeof v === 'string');
  return {
    qid: c.qid,
    humain: c.humain,
    noms: c.noms,
    naissances: c.naissances.map((n) => n.iso),
    genres,
    debutsFonctions: c.debutsFonctions,
    fonctions,
    deces: (e.claims?.P570 ?? [])
      .filter((d) => d.rank !== 'deprecated')
      .map((d) => debutAPrecision(d.mainsnak))
      .filter((d): d is string => d !== null),
  };
}

async function entites(ids: readonly string[], props: string, langues = 'fr|mul|en'): Promise<Map<string, WbEntite>> {
  const resultat = new Map<string, WbEntite>();
  for (let i = 0; i < ids.length; i += 50) {
    const lot = ids.slice(i, i + 50);
    const json = await wikidataGet<{ entities?: Record<string, WbEntite> }>(
      { action: 'wbgetentities', ids: lot.join('|'), props, languages: langues },
      { reprises: 3 },
    );
    if (!json?.entities) throw new Error('Wikidata indisponible (wbgetentities)');
    for (const [id, e] of Object.entries(json.entities)) resultat.set(id, e);
  }
  return resultat;
}

async function chercherCandidats(prenom: string, nom: string): Promise<CandidatPersonne[]> {
  const recherche = await wikidataGet<{ search?: Array<{ id: string }> }>(
    { action: 'wbsearchentities', search: `${prenom} ${nom}`, language: 'fr', uselang: 'fr', type: 'item', limit: '10' },
    { reprises: 3 },
  );
  if (!recherche || 'error' in recherche) throw new Error(`Wikidata indisponible (recherche de ${prenom} ${nom})`);
  const ids = (recherche.search ?? []).map((s) => s.id);
  if (ids.length === 0) return [];
  const json = await wikidataGet<{ entities?: Record<string, WbEntite> }>(
    { action: 'wbgetentities', ids: ids.join('|'), props: 'labels|aliases|claims', languages: 'fr|mul|en' },
    { reprises: 3 },
  );
  if (!json?.entities) throw new Error(`Wikidata indisponible (entités de ${prenom} ${nom})`);
  return ids
    .map((id) => json.entities![id])
    .filter((e): e is WbEntite => !!e && !e.missing && !!e.id)
    .map(candidatPersonne);
}

// -----------------------------------------------------------------------------
// Programme
// -----------------------------------------------------------------------------

interface PersonneVue {
  cle: string;
  orthographes: Map<string, number>; // « prénom|nom » → occurrences
  feminin: boolean;
  masculin: boolean;
  debutsPostes: string[];
}

async function main(): Promise<void> {
  const dossierCsv = argument('csv');
  const fichierCache = argument('cache');
  const fichierRapport = argument('rapport');
  if (!dossierCsv || !fichierCache) throw new Error('Usage : construire.ts --csv <dossier> --cache <fichier.json> [--rapport <fichier>]');

  const lignes = appliquerCorrections(lireMembres(lireCsv(dossierCsv, FICHIERS.membres)), CORRECTIONS, NOMS_REDECOUPES);
  const pms = lirePersonnesDatees(lireCsv(dossierCsv, FICHIERS.premiersMinistres), 'date_debut_fonction', 'date_fin_fonction');
  const presidents = lirePersonnesDatees(lireCsv(dossierCsv, FICHIERS.presidents), 'date_debut_mandat', 'date_fin_mandat');

  const gouvernements = construireGouvernements(pms);
  const { postes, anomalies } = construirePostes(lignes, gouvernements);
  if (anomalies.length > 0) {
    for (const a of anomalies) console.error(`ligne ${a.ligne} : ${a.motif}`);
    throw new Error(`${anomalies.length} anomalies dans le relevé : à corriger dans corrections.ts`);
  }
  const presidences = construirePresidences(presidents, INTERIMS_PRESIDENCE);

  // --- Personnes vues dans le relevé -----------------------------------------
  const vues = new Map<string, PersonneVue>();
  const voir = (prenom: string, nom: string, debut: string, texte: string) => {
    const cle = clePersonne(prenom, nom);
    const v: PersonneVue = vues.get(cle) ?? { cle, orthographes: new Map(), feminin: false, masculin: false, debutsPostes: [] };
    const o = `${prenom.trim()}|${nomUsuel(nom)}`;
    v.orthographes.set(o, (v.orthographes.get(o) ?? 0) + 1);
    // « déléguée » ne vaut que pour la qualité du titulaire (pas « auprès de la
    // ministre déléguée ») ; « chargée » est toujours le titulaire.
    if (/^Ministre d[ée]l[ée]gu[ée]e(?!\p{L})|(?<!\p{L})charg[ée]e(?!\p{L})/u.test(texte)) v.feminin = true;
    if (/^Ministre d[ée]l[ée]gu[ée](?!\p{L})|(?<!\p{L})charg[ée](?!\p{L})/u.test(texte)) v.masculin = true;
    v.debutsPostes.push(debut);
    vues.set(cle, v);
  };
  for (const l of lignes) if (gouvernements.some((g) => g.id === l.gouvernement)) voir(l.prenom, l.nom, l.debut, l.fonction);
  for (const g of gouvernements) voir(g.premierMinistre.prenom, g.premierMinistre.nom, g.dateDebut, '');
  for (const p of presidences) voir(p.prenom, p.nom, p.dateDebut, '');

  // --- Membres de l'AMO30 : la personne est reprise par son PA ----------------
  const prisma = new PrismaClient();
  const amo30 = await prisma.membreGouvernement.findMany({
    where: { acteurUid: { startsWith: 'PA' } },
    select: { acteurUid: true, civilite: true, prenom: true, nom: true, dateNaissance: true },
  });
  await prisma.$disconnect();
  const amo30ParCle = new Map(amo30.map((m) => [clePersonne(m.prenom, m.nom), m]));

  // --- Wikidata, avec cache ---------------------------------------------------
  const cache: Cache = existsSync(fichierCache) ? JSON.parse(readFileSync(fichierCache, 'utf8')) : {};
  let appels = 0;
  for (const v of vues.values()) {
    // Une recherche vide est refaite : Wikidata répond parfois vide sous la charge.
    if (amo30ParCle.has(ALIAS_AMO30[v.cle]?.cle ?? v.cle) || cache[v.cle]?.length) continue;
    const [prenom, nom] = [...v.orthographes.entries()].sort((a, b) => b[1] - a[1])[0]![0].split('|') as [string, string];
    cache[v.cle] = await chercherCandidats(prenom, nom);
    if (++appels % 25 === 0) {
      writeFileSync(fichierCache, JSON.stringify(cache));
      console.log(`Wikidata : ${appels} personnes cherchées`);
    }
  }
  writeFileSync(fichierCache, JSON.stringify(cache));

  // Candidats lus avant que le cache ne garde toutes les fonctions : relus.
  const aRelire = [...new Set(Object.values(cache).flat().filter((c) => !c.fonctions || !c.deces).map((c) => c.qid))];
  if (aRelire.length > 0) {
    const relus = await entites(aRelire, 'labels|aliases|claims');
    for (const liste of Object.values(cache)) {
      liste.forEach((c, i) => {
        const e = relus.get(c.qid);
        if ((!c.fonctions || !c.deces) && e && !e.missing) liste[i] = candidatPersonne(e);
      });
    }
    writeFileSync(fichierCache, JSON.stringify(cache));
  }
  // Les postes de Wikidata occupés par les candidats : lesquels sont ministériels (libellé).
  const fichierPostes = `${fichierCache.replace(/\.json$/, '')}.postes.json`;
  const libelles: Record<string, string> = existsSync(fichierPostes) ? JSON.parse(readFileSync(fichierPostes, 'utf8')) : {};
  const postesInconnus = [...new Set(Object.values(cache).flat().flatMap((c) => c.fonctions.map((f) => f.poste)))].filter((q) => !(q in libelles));
  if (postesInconnus.length > 0) {
    const lus = await entites(postesInconnus, 'labels', 'fr|en');
    for (const q of postesInconnus) {
      const e = lus.get(q);
      libelles[q] = [e?.labels?.fr?.value, e?.labels?.en?.value].filter(Boolean).join(' | ');
    }
    writeFileSync(fichierPostes, JSON.stringify(libelles));
  }
  const postesWikidata = {
    ministeriels: new Set(Object.entries(libelles).filter(([, l]) => LIBELLE_MINISTERIEL.test(l)).map(([q]) => q)),
    politiques: new Set(Object.entries(libelles).filter(([, l]) => LIBELLE_POLITIQUE.test(l)).map(([q]) => q)),
  };

  // --- Identifiants stables -----------------------------------------------------
  const anciennesPersonnes = lireJson<PersonneHistorique & { cle: string }>('personnes.json');
  const anciensPostes = lireJson<PosteHistorique & { cle: string }>('postes.json');
  const idPersonne = numeroteur('HIST-M', new Map(anciennesPersonnes.filter((p) => p.id.startsWith('HIST-M-')).map((p) => [p.cle, p.id])));
  const uidPoste = numeroteur('HIST-P', new Map(anciensPostes.map((p) => [p.cle, p.uid])));
  const uidOrgane = numeroteur(
    'HIST-O',
    new Map(anciensPostes.map((p) => [`${p.gouvernement}|${normaliserNomFiche(p.intituleCourt ?? p.intitule)}`, p.organe])),
  );

  // --- Personnes -----------------------------------------------------------------
  const rapport: string[] = [];
  const personnes = new Map<string, PersonneHistorique & { cle: string }>();
  const ordre = [...vues.values()].sort(
    (a, b) => [...a.debutsPostes].sort()[0]!.localeCompare([...b.debutsPostes].sort()[0]!) || a.cle.localeCompare(b.cle),
  );
  for (const v of ordre) {
    const [prenom, nom] = [...v.orthographes.entries()].sort((a, b) => b[1] - a[1])[0]![0].split('|') as [string, string];
    const partage = amo30ParCle.get(ALIAS_AMO30[v.cle]?.cle ?? v.cle);
    if (partage) {
      personnes.set(v.cle, {
        cle: v.cle,
        id: partage.acteurUid,
        amo30: true,
        civilite: partage.civilite,
        prenom: partage.prenom,
        nom: partage.nom,
        dateNaissance: partage.dateNaissance?.toISOString().slice(0, 10) ?? null,
        wikidata: null,
        preuveWikidata: null,
        source: `AMO30 (${partage.acteurUid})`,
      });
      continue;
    }
    const revue = PERSONNES_REVUES[v.cle];
    const candidats = cache[v.cle] ?? [];
    const noms = [...new Set([normaliserNomFiche(`${prenom} ${nom}`), ...[...v.orthographes.keys()].map((o) => normaliserNomFiche(o.replace('|', ' ')))])];
    const r: RapprochementPersonne =
      revue?.qid !== undefined
        ? revue.qid === null
          ? { qid: null, motif: 'aucun', candidats: [] }
          : { qid: revue.qid, preuve: 'debut_poste' as const }
        : rapprocherPersonne({ nomsNormalises: noms, debutsPostes: v.debutsPostes }, candidats, postesWikidata);
    const retenu = r.qid ? candidats.find((c) => c.qid === r.qid) : undefined;
    const genreWd = [...new Set((retenu?.genres ?? []).map((g) => GENRES[g]).filter(Boolean))];
    // Wikidata d'abord : le relevé accorde parfois de travers (« Ministre
    // déléguée » pour Hubert Curien). Le libellé ne sert qu'à défaut.
    const civiliteTexte = v.feminin && !v.masculin ? 'Mme' : null;
    const civilite = revue?.civilite ?? (genreWd.length === 1 ? genreWd[0]! : null) ?? civiliteTexte;
    if (genreWd.length === 1 && v.feminin !== v.masculin && (genreWd[0] === 'Mme') !== v.feminin) {
      rapport.push(`GENRE ${prenom} ${nom} : Wikidata ${genreWd[0]}, libellés ${v.feminin ? 'au féminin' : 'au masculin'} (Wikidata retenu)`);
    }
    const dateNaissance = revue?.dateNaissance !== undefined ? revue.dateNaissance : retenu ? naissanceUnique(retenu.naissances) : null;
    if (r.qid === null) rapport.push(`WIKIDATA ${prenom} ${nom} : ${r.motif}${r.candidats.length ? ` (${r.candidats.join(', ')})` : ''} ; candidats ${candidats.map((c) => c.qid).join(', ') || 'aucun'}`);
    if (r.qid && !dateNaissance) rapport.push(`NAISSANCE ${prenom} ${nom} (${r.qid}) : ${retenu?.naissances.join(', ') || 'absente'}`);
    if (!civilite) rapport.push(`CIVILITE ${prenom} ${nom} : inconnue`);
    personnes.set(v.cle, {
      cle: v.cle,
      id: idPersonne(v.cle),
      amo30: false,
      civilite,
      prenom,
      nom,
      dateNaissance,
      wikidata: r.qid,
      preuveWikidata: revue?.qid ? 'revue' : r.qid && 'preuve' in r ? r.preuve : null,
      source: revue ? `revue : ${revue.preuve}` : r.qid ? `Wikidata ${r.qid}` : 'relevé data.gouv.fr',
    });
  }

  // --- Gouvernements, postes, présidences ------------------------------------------
  const gouvernementsJson: GouvernementHistorique[] = gouvernements.map((g) => ({
    uid: g.uid,
    libelleSource: g.libelleSource,
    dateDebut: g.dateDebut,
    dateFin: g.dateFin,
    source: `data.gouv.fr, premiers ministres, id ${g.id}`,
  }));
  const postesTries = [...postes].sort(
    (a, b) => a.gouvernement.localeCompare(b.gouvernement) || a.rang - b.rang || a.dateDebut.localeCompare(b.dateDebut) || a.cle.localeCompare(b.cle),
  );
  const postesJson = postesTries.map((p: PosteConstruit): PosteHistorique & { cle: string } => {
    const personne = personnes.get(p.personne)!;
    return {
      cle: p.cle,
      uid: uidPoste(p.cle),
      gouvernement: p.gouvernement,
      personne: personne.id,
      organe: uidOrgane(`${p.gouvernement}|${normaliserNomFiche(p.intituleCourt ?? p.intitule)}`),
      qualite: p.qualite,
      qualiteAccordee: qualiteAccordee(p.qualite, personne.civilite === 'Mme', p.interim),
      rangProtocolaire: p.rang,
      intitule: p.intitule,
      intituleCourt: p.intituleCourt,
      intituleComplement: p.intituleComplement,
      dateDebut: p.dateDebut,
      dateFin: p.dateFin,
      source: p.lignes.length ? `data.gouv.fr, membres, ligne ${p.lignes.join(', ')}` : 'data.gouv.fr, premiers ministres',
    };
  });
  const presidencesJson: PresidenceHistorique[] = presidences.map((p) => {
    const personne = personnes.get(clePersonne(p.prenom, p.nom))!;
    const membre = postesJson.some((x) => x.personne === personne.id);
    return {
      uid: p.uid,
      personne: membre ? personne.id : null,
      civilite: personne.civilite,
      prenom: personne.prenom,
      nom: personne.nom,
      dateNaissance: personne.dateNaissance,
      wikidata: personne.wikidata,
      preuveWikidata: personne.preuveWikidata,
      dateDebut: p.dateDebut,
      dateFin: p.dateFin,
      interim: p.interim,
      source: `data.gouv.fr, présidents, id ${p.ids.join(', ')}`,
    };
  });
  // Les présidents qui n'ont pas été membres ne sont pas des personnes du fichier.
  const membres = new Set(postesJson.map((p) => p.personne));
  const personnesJson = [...personnes.values()].filter((p) => membres.has(p.id));

  writeFileSync(join(DOSSIER, 'gouvernements.json'), jsonParLigne(gouvernementsJson));
  writeFileSync(join(DOSSIER, 'personnes.json'), jsonParLigne(personnesJson));
  writeFileSync(join(DOSSIER, 'postes.json'), jsonParLigne(postesJson));
  writeFileSync(join(DOSSIER, 'presidences.json'), jsonParLigne(presidencesJson));

  const resume = [
    `${gouvernementsJson.length} gouvernements, ${postesJson.length} postes, ${personnesJson.length} personnes ` +
      `(${personnesJson.filter((p) => p.amo30).length} de l'AMO30), ${presidencesJson.length} présidences`,
    `Wikidata : ${personnesJson.filter((p) => p.wikidata).length} rapprochées (` +
      ['debut_poste', 'fonction_ministerielle', 'seul_politique', 'revue'].map((k) => `${k} ${personnesJson.filter((p) => p.preuveWikidata === k).length}`).join(', ') +
      '), ' +
      `${personnesJson.filter((p) => !p.amo30 && p.dateNaissance).length} dates de naissance, ` +
      `${personnesJson.filter((p) => !p.civilite).length} civilités inconnues`,
  ];
  console.log(resume.join('\n'));
  if (fichierRapport) writeFileSync(fichierRapport, [...resume, '', ...rapport.sort()].join('\n'));
  else console.log(rapport.sort().join('\n'));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
