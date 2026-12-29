import { fonctionsEnVue, type FonctionEnCours } from './fonctions-en-vue';
import { fonctionEnCours, regrouperPostes, type FonctionGouvernementale } from './gouvernements';
import { enumererFonctions, fonctionsLocalesEnVue, type MandatLocal } from './mandats-locaux';
import type { Chambre } from './meta-parlementaire';
import { datesDuFait, type FaitParcours } from './parcours';
import { locutionDuDepartement } from './locutions-departements';

// =============================================================================
// « En clair » : deux ou trois phrases écrites par le code, jamais par un modèle
// =============================================================================
//
// La fonction d'aujourd'hui la plus importante d'abord (Gouvernement, mairie ou
// présidence locale, Parlement), puis le mandat parlementaire, puis ce que la
// personne a été. Chaque phrase dit un fait de nos tables ou un fait prouvé et
// TERMINÉ du parcours : « a été » reste vrai quand la page vieillit.
// =============================================================================

export interface PersonneEnClair {
  prenom: string;
  nom: string;
  sexe: string | null;
  chambre: Chambre;
  actif?: boolean | null;
  groupe?: { nom: string; nomComplet?: string | null } | null;
  circonscription?: { departement: string; numero: number; nom: string } | null;
  mandatsParlementaires?: ReadonlyArray<{ chambre?: string; dateDebut: string; dateFin: string | null }>;
  mandats?: readonly FonctionEnCours[];
  fonctionsGouvernementales?: readonly FonctionGouvernementale[];
  mandatsLocaux?: readonly MandatLocal[];
  parcours?: readonly FaitParcours[];
}

const JOUR_MS = 86_400_000;
/** Une dissolution ou un renouvellement laisse quelques semaines entre deux mandats. */
const MANDATS_QUI_SE_SUIVENT_JOURS = 120;
/**
 * Nos mandats de député commencent à la 14e législature, et ceux de sénateur
 * finis avant octobre 2004 manquent (Roger Karoutchi siège depuis 1999) : une
 * période ouverte à cette date peut en prolonger une autre, on n'en donne pas le début.
 */
const debutIncertain = (debut: string, chambre: Chambre) =>
  chambre === 'assemblee' ? debut < '2012-07-01' : debut.startsWith('2004-10-01');

const annee = (d: string) => d.slice(0, 4);
const minuscule = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** « Premier ministre » garde sa majuscule dans une phrase. */
const dansLaPhrase = (s: string) => (/^premi(?:er|ère) ministre/i.test(s) ? s : minuscule(s));
const enumerer = (l: readonly string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);

type MandatDate = { chambre?: string; dateDebut: string; dateFin: string | null };
interface Periode { debut: string; fin: string | null }

/** Les mandats d'une chambre, ceux qui se suivent réunis en une période. */
export function periodesDeMandat(mandats: readonly MandatDate[], chambre: Chambre): Periode[] {
  const periodes: Periode[] = [];
  for (const m of [...mandats].filter((x) => x.chambre === chambre).sort((a, b) => a.dateDebut.localeCompare(b.dateDebut))) {
    // Un ministre élu ne siège qu'un jour : son suppléant prend le mandat.
    if (m.dateFin && Date.parse(m.dateFin) - Date.parse(m.dateDebut) < 2 * JOUR_MS) continue;
    const p = periodes[periodes.length - 1];
    if (p?.fin && Date.parse(m.dateDebut) - Date.parse(p.fin) < MANDATS_QUI_SE_SUIVENT_JOURS * JOUR_MS) p.fin = m.dateFin;
    else periodes.push({ debut: m.dateDebut, fin: m.dateFin });
  }
  return periodes;
}

/** « depuis 2024 », « de 2012 à 2017 », « jusqu’en 2017 » quand le début est hors de nos données. */
function direPeriode({ debut, fin }: Periode, chambre: Chambre): string {
  const tronque = debutIncertain(debut, chambre);
  if (!fin) return tronque ? `depuis ${annee(debut)} au moins` : `depuis ${annee(debut)}`;
  if (tronque) return `jusqu’en ${annee(fin)}`;
  return annee(debut) === annee(fin) ? `en ${annee(debut)}` : `de ${annee(debut)} à ${annee(fin)}`;
}
const direPeriodes = (l: readonly Periode[], chambre: Chambre) => l.map((x) => direPeriode(x, chambre)).join(', puis ');

/** Un nom de fonction, qui suit « a été » : « Maire de Meuzac », « Directeur de l'IUT ». */
const NOM_DE_FONCTION =
  /^(?:maire|(?:première? )?adjointe?|(?:vice-)?présidente?|conseill(?:er|ère)|directeur|directrice|enseignante?|professeure?|avocate?|journaliste|médecin|cadre|ingénieure?|chef|cheffe|secrétaire générale?|délégué|déléguée|responsable|collaborat(?:eur|rice)|attachée?|assistante?|fonctionnaire|policier|policière|magistrate?|chargée? d)/i;

/**
 * Un ou deux postes du parcours dont la fin est datée : un exécutif local d'abord,
 * puis le métier. `actuelles` : une mairie retrouvée est déjà dite au présent.
 */
export function anciennesFonctions(faits: readonly FaitParcours[], actuelles: readonly string[] = []): string[] {
  const deja = new Set(actuelles.map((l) => l.toLowerCase()));
  const candidats = faits.filter((f) => f.fin !== null && !deja.has(f.texte.toLowerCase()) && NOM_DE_FONCTION.test(f.texte) && f.texte.length <= 90);
  const duree = (f: FaitParcours) => f.fin! - (f.debut ?? f.fin!);
  const executif = candidats
    .filter((f) => f.type === 'mandat_local' && /^(?:maire|présidente?) /i.test(f.texte))
    .sort((a, b) => duree(b) - duree(a))[0];
  const metier = candidats
    .filter((f) => f.type === 'profession' || f.type === 'fonction')
    .sort((a, b) => duree(b) - duree(a))[0];
  return [executif, metier]
    .filter((f): f is FaitParcours => !!f)
    .map((f) => `${minuscule(f.texte)} (${datesDuFait(f)})`);
}

export function enClair(p: PersonneEnClair): string {
  const nom = `${p.prenom} ${p.nom}`;
  const femme = p.sexe === 'F';
  const e = femme ? 'e' : '';
  const il = femme ? 'Elle' : p.sexe === 'M' ? 'Il' : nom;
  const parlementaire = (chambre: string) => (chambre === 'senat' ? (femme ? 'sénatrice' : 'sénateur') : `député${e}`);
  const actif = p.actif !== false;
  const phrases: string[] = [];
  // Le nom à la première phrase, le pronom ensuite.
  const sujet = () => (phrases.length === 0 ? nom : il);

  // 1. Ce que la personne fait aujourd'hui.
  const gouvernement = fonctionEnCours(p.fonctionsGouvernementales, p.sexe);
  const postes = regrouperPostes(p.fonctionsGouvernementales ?? []);
  if (gouvernement) {
    const entree = postes.find((x) => !x.dateFin && x.postes.some((q) => q.dateDebut === gouvernement.depuis));
    phrases.push(`${nom} est ${dansLaPhrase(gouvernement.titre)} depuis ${annee(entree?.dateDebut ?? gouvernement.depuis)}.`);
  }

  // 2. Le Parlement.
  const c = p.circonscription;
  const lieu = c ? locutionDuDepartement(c.departement) : null;
  const numero = c && c.numero > 0 && p.chambre === 'assemblee' ? ` (${c.numero}${c.numero === 1 ? 're' : 'e'} circonscription)` : '';
  const elu = lieu ? `, élu${e} ${lieu}${numero}` : '';
  const periodes = periodesDeMandat(p.mandatsParlementaires ?? [], p.chambre);
  const enCours = periodes.filter((x) => !x.fin);
  const avant = periodes.filter((x) => x.fin);
  const siege = parlementaire(p.chambre)
    + (enCours.length > 0 ? ` ${direPeriodes(enCours, p.chambre)}` : '')
    + (enCours.length > 0 && avant.length > 0 ? `, après l’avoir été ${direPeriodes(avant, p.chambre)}` : '')
    + elu;
  // Présider l'assemblée passe avant y siéger ; une commission ou un groupe, après.
  const enVue = actif ? fonctionsEnVue(p.mandats ?? []).map((f) => f.libelle) : [];
  const deLAssemblee = enVue.filter((l) => /^présidente? (?:du sénat|de l['’]assemblée)/i.test(l));
  const autres = [...fonctionsLocalesEnVue(p.mandatsLocaux).map((m) => m.libelle), ...enVue.filter((l) => !deLAssemblee.includes(l))];
  const actuelles = [...deLAssemblee, ...(actif ? [parlementaire(p.chambre)] : []), ...autres];
  const groupe = (p.groupe?.nomComplet || p.groupe?.nom || '').replace(/^groupe /i, '');
  const auGroupe = !actif || !groupe || autres.some((l) => / groupe /.test(l)) ? null
    : /non[- ]inscrit/i.test(groupe) ? 'siège sans groupe politique' : `siège dans le groupe ${groupe}`;
  if (actif && actuelles.length === 1) {
    phrases.push(`${sujet()} est ${gouvernement ? 'aussi ' : ''}${siege}.`);
    if (auGroupe) phrases.push(`${il} ${auGroupe}.`);
  } else if (actuelles.length > 0) {
    phrases.push(`${sujet()} est ${gouvernement ? 'aussi ' : ''}${dansLaPhrase(enumererFonctions(actuelles))}.`);
    if (actif) {
      const tete = `${siege.charAt(0).toUpperCase()}${siege.slice(1)}`;
      phrases.push(auGroupe ? `${tete}, ${il === nom ? nom : minuscule(il)} ${auGroupe}.` : `${il} est ${siege}.`);
    }
  }
  if (!actif && periodes.length > 0) phrases.push(`${sujet()} a été ${parlementaire(p.chambre)} ${direPeriodes(periodes, p.chambre)}${elu}.`);
  const autre: Chambre = p.chambre === 'senat' ? 'assemblee' : 'senat';
  const ailleurs = periodesDeMandat(p.mandatsParlementaires ?? [], autre);
  if (ailleurs.length > 0) phrases.push(`${il} a aussi été ${parlementaire(autre)} ${direPeriodes(ailleurs, autre)}.`);

  // 3. Ce que la personne a été.
  const passes = postes.filter((x) => x.dateFin);
  if (passes.length > 0) {
    const debut = passes.map((x) => annee(x.dateDebut)).sort()[0]!;
    const fin = passes.map((x) => annee(x.dateFin!)).sort().pop()!;
    const avant = gouvernement ? 'd’autres fonctions' : 'des fonctions';
    phrases.push(`${il} a exercé ${avant} au Gouvernement ${debut === fin ? `en ${debut}` : `entre ${debut} et ${fin}`}.`);
  }
  const anciennes = anciennesFonctions(p.parcours ?? [], actuelles);
  if (anciennes.length > 0) phrases.push(`${il} a notamment été ${enumerer(anciennes)}.`);
  return phrases.join(' ');
}
