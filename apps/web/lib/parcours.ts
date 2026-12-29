// Le parcours et les textes déposés d'un parlementaire, tels que l'API les sert.

export interface FaitParcours {
  type: string;
  texte: string;
  debut: number | null;
  fin: number | null;
  /** Fini, même quand l'article ne donne pas l'année */
  termine: boolean;
}

export interface Parcours {
  source: { nom: string; url: string; licence: string };
  verifieLe: string;
  faits: FaitParcours[];
}

export interface TexteDepose {
  uid: string;
  titre: string;
  titreCourt: string | null;
  procedureLibelle: string | null;
  nature: string;
  dateDepot: string;
  etat: string | null;
}

export interface TextesDeposes {
  total: number;
  textes: TexteDepose[];
}

/** Types qui durent : une seule année y est un début. Un diplôme ou une candidature n'a qu'une date. */
const DUREE = new Set(['profession', 'engagement', 'mandat_local', 'fonction']);

/** « 2008-2020 », « dès 2016 », « jusqu’en 2017 », « 1994 » ; `null` sans année. */
export function datesDuFait(f: FaitParcours): string | null {
  // Une candidature annoncée l'année d'avant porte l'année du vote.
  if (f.type === 'candidature' && f.debut !== null && f.fin === f.debut + 1) return String(f.fin);
  if (f.debut !== null && f.fin !== null) return f.debut === f.fin ? String(f.debut) : `${f.debut}-${f.fin}`;
  if (f.debut !== null) return DUREE.has(f.type) ? `dès ${f.debut}` : String(f.debut);
  if (f.fin === null) return null;
  return f.type === 'formation' ? String(f.fin) : `jusqu’en ${f.fin}`;
}

/** L'année qui place un fait dans la frise : son début, sinon sa fin. */
export const anneeDuFait = (f: FaitParcours): number | null => f.debut ?? f.fin;

/** « Visant à remobiliser le bâti rural » → « Remobiliser le bâti rural » : la nature est écrite à côté. */
export function titreDuTexteDepose(t: Pick<TexteDepose, 'titre' | 'titreCourt'>): string {
  const lisible = t.titreCourt && !t.titreCourt.includes('_') && !/^[A-Z0-9]{8,}$/.test(t.titreCourt) && /[ ’']/.test(t.titreCourt)
    ? t.titreCourt
    : t.titre.replace(/^propositions? de (?:loi|résolution)(?: européenne| constitutionnelle| organique)?,? (?=visant|relative|tendant|pour|portant)/i, '')
        .replace(/^(?:visant|tendant) (?:à |(?=au))/i, '');
  return lisible.charAt(0).toUpperCase() + lisible.slice(1);
}
