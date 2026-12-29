// =============================================================================
// Parcours d'un parlementaire : des faits relevés dans Wikipédia, avec preuve
// =============================================================================
//
// Le modèle ne rédige rien. Il relève des faits courts et recopie, pour chacun,
// la phrase de l'article qui le prouve ; `verifierFait` contrôle cette preuve.
//
// Les fiches étaient auparavant des textes libres, relus après coup par des
// règles (dates, présidences, mandats finis…) : 1 000 lignes de code, une fiche
// sur deux encore réécrite, et 7 fiches fausses sur 25 à la lecture du
// 2026-12-28. Ici un fait mal prouvé est retiré seul, sans nouvel essai, et ce
// que nos tables savent (mandats, commissions, Gouvernement) n'est jamais
// demandé au modèle. Avant d'ajouter une règle : le fait en cause était-il dans
// sa preuve ? Si oui, c'est la consigne qu'il faut revoir.
// =============================================================================

export const TYPES_FAIT = ['formation', 'profession', 'engagement', 'parti', 'mandat_local', 'fonction', 'candidature'] as const;
export type TypeFait = (typeof TYPES_FAIT)[number];

export interface FaitParcours {
  type: TypeFait;
  /** « Maire de Meuzac », sans sujet, sans verbe, sans année */
  texte: string;
  debut: number | null;
  fin: number | null;
  /** Fini, même quand la preuve ne donne pas l'année */
  termine: boolean;
  /** Phrases de l'article, présentes mot pour mot */
  preuves: string[];
}

/** Entre dans l'empreinte : la changer fait relire tout le parc. */
export const VERSION_PARCOURS = 1;

export const SYSTEM_PROMPT_PARCOURS = `Tu relèves dans un article de Wikipédia les étapes du parcours d'une personne politique, en dehors de ses mandats nationaux. Tu ne rédiges pas un portrait et tu ne déduis rien.
Réponds par un objet JSON {"faits":[{"type","texte","debut","fin","preuves"}]}.
- type, l'un de : "formation" (études, diplômes), "profession" (métiers exercés), "engagement" (responsabilité dans une association ou un syndicat), "parti" (adhésion ou responsabilité dans un parti), "mandat_local" (commune, intercommunalité, département, région), "fonction" (cabinet, collaborateur d'élu, organisme public), "candidature" (élection perdue, ou dont l'article ne donne pas le résultat).
- texte : un groupe nominal en bon français, avec ses articles, sans verbe conjugué ni participe présent, sans année, sans qualificatif ("Candidat", et non "Candidat malheureux"), compréhensible sans l'article, avec les mots mêmes de l'article (ses sigles seulement s'il les emploie). Il commence par ce que la personne a été ou a fait, jamais par le nom d'un employeur, d'un parti ou d'un lieu : "Membre de La France insoumise", et non "Parti La France insoumise" ; "Maire de Reignier", et non "Mandat de maire". Exemples : "Adjointe au maire du Château-d'Olonne, chargée de l'urbanisme" ; "Candidat aux élections législatives dans la 7e circonscription du Rhône" ; "Enseignant d'économie-gestion au lycée professionnel Les Canuts". N'écris "tête de liste" que si l'article le dit.
- debut, fin : années à quatre chiffres données par l'article pour ce fait, sinon null. "fin" seulement si l'article dit que ce fait a pris fin cette année-là. Deux périodes séparées pour une même fonction font deux faits.
- preuves : liste de une à trois phrases de l'article, recopiées au caractère près, qui contiennent ensemble le fait et ses années. Une phrase par élément, sans "[...]".
Un fait par étape, 14 au plus, sans deux fois la même chose. D'abord les études, les métiers, puis tous les mandats locaux de maire, de président ou d'adjoint, puis le reste. Ne relève une adhésion à un parti que si l'article la date, et une candidature que si elle est précise (quelle élection, où).
Ne relève jamais : ses mandats, candidatures gagnées et activités de député, de sénateur ou de ministre ; ses actions, prises de position, signatures de textes ou de manifestes, soutiens ou invitations ; sa famille, sa vie privée, sa santé ; les affaires, plaintes, sanctions, rémunérations ou polémiques ; les jugements portés sur elle. S'il n'y a rien, rends {"faits":[]}.`;

export function buildParcoursPrompt(prenom: string, nom: string, article: string): string {
  return `Personne : ${prenom} ${nom}\n\nArticle :\n${article}`;
}

/** Espaces, apostrophes, guillemets et tirets rendus comparables. */
const norme = (s: string): string => s.normalize('NFC')
  .replace(/[\u00a0\u202f\s]+/g, ' ')
  .replace(/[’‘]/g, "'")
  .replace(/[«»“”"]/g, '"').replace(/" | "/g, '"')
  .replace(/[–—]/g, '-')
  .trim();
const nu = (s: string): string => norme(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').toLowerCase();

// Garde-fou de la consigne : un fait de ce genre n'est jamais une étape de parcours.
const HORS_SUJET = /condamn|mise? en examen|plainte|polémi|controvers|accus|garde à vue|harcèl|violences?|extrême[- ]|radical|sanction|indemnit|salaire|souti|exclu|(?:mari|épou[sx]e?|divorcée?|compagne|compagnon|parents|fils|fille|père|mère|naissance)(?![\p{L}])/iu;
/** Un conditionnel ou une affirmation rapportée ne prouve rien. */
const PREUVE_DOUTEUSE = /(?<![\p{L}])(?:aurait|auraient|affirme|condamnée?|mise? en examen)(?![\p{L}])/iu;
/** Mandats nationaux : nos tables les ont, datés. « Attaché parlementaire d'un député » reste un métier. */
const MANDAT_NATIONAL = /^(?:ancien(?:ne)? )?(?:députée?(?![\p{L}])|sénat(?:eur|rice)|(?:premi(?:er|ère) |vice-)?ministre|secrétaire d'état|(?:vice-)?présidente? (?:de l'assemblée|du sénat|de la république))/iu;
/** Mots que le relevé peut mettre à la place d'un verbe de l'article (« enseigne » → « enseignant »). */
const TOURNURES = /^(?:candid|elect|elu|cofondat|co-fondat|adher|adhes|membr|conseil|diplo|etud|formati|titul|respons|profes|premi|dans|pour|avec|puis|ancien|municip|departem|region|legisl|collabor|eleve|fondat|creat|direct|secret|travail|poste|charg|enseign|adjoint|liste|parti)/;

/** Le fait nettoyé, ou la raison de son rejet. */
export function verifierFait(brut: unknown, article: string, nom: string): { fait: FaitParcours } | { rejet: string } {
  if (typeof brut !== 'object' || brut === null) return { rejet: 'format' };
  const f = brut as { type?: unknown; texte?: unknown; debut?: unknown; fin?: unknown; preuves?: unknown };
  const type = TYPES_FAIT.find((t) => t === f.type);
  if (!type || typeof f.texte !== 'string') return { rejet: 'format' };

  // La preuve d'abord : des phrases de l'article, mot pour mot.
  const source = norme(article);
  const preuves = (Array.isArray(f.preuves) ? f.preuves : [f.preuves])
    .filter((p): p is string => typeof p === 'string')
    .flatMap((p) => p.split(/\[?(?:\.\.\.|…)\]?/))
    .map(norme)
    .filter((p) => p.length >= 12 && source.includes(p.replace(/[.,;]$/, '')));
  if (preuves.length === 0) return { rejet: 'preuve introuvable' };
  const preuve = preuves.join(' ');
  const appui = `${nu(preuve)} ${nu(nom)}`;
  const ailleurs = nu(article);

  const texte = norme(f.texte).replace(/\.$/, '');
  if (HORS_SUJET.test(texte) || PREUVE_DOUTEUSE.test(preuve)) return { rejet: 'sujet écarté' };
  if (MANDAT_NATIONAL.test(texte)) return { rejet: 'mandat national' };

  const nombre = (texte.match(/\d+/g) ?? []).find((n) => !preuve.includes(n) && !source.includes(n));
  if (nombre) return { rejet: `nombre absent : ${nombre}` };
  const absents = (nu(texte).match(/[a-z0-9]{4,}/g) ?? [])
    .filter((m) => !TOURNURES.test(m) && !appui.includes(m.slice(0, Math.max(4, Math.min(6, m.length - 2)))) && !ailleurs.includes(m));
  if (absents.length > 0) return { rejet: `mots absents : ${absents.join(', ')}` };
  // Un nom propre court (« RN », « PS ») échappe au contrôle des mots.
  const propre = texte.split(/[\s'(),]+/).slice(1).find((p) => /^\p{Lu}/u.test(p) && !appui.includes(nu(p)) && !ailleurs.includes(nu(p)));
  if (propre) return { rejet: `nom absent : ${propre}` };
  if (/tete de liste/.test(nu(texte)) && !/tete de liste|(?:mene|conduit) (?:la|une|sa) liste|liste qu'(?:il|elle) (?:mene|conduit)/.test(appui)) {
    return { rejet: 'tête de liste non prouvée' };
  }

  // Une année que la preuve ne porte pas est retirée ; le fait, lui, reste vrai.
  const annee = (v: unknown): number | null =>
    v != null && /^\d{4}$/.test(String(v)) && new RegExp(`(?<!\\d)${String(v)}(?!\\d)`).test(preuve) ? Number(v) : null;
  const debut = annee(f.debut);
  let fin = annee(f.fin);
  if (debut !== null && fin !== null && fin < debut) fin = null;
  // Sans date, « membre de l'UMP » se lirait au présent des années après.
  if (type === 'parti' && debut === null && fin === null && !/^ancien/i.test(texte)) return { rejet: 'adhésion sans date' };
  // `texte` sert aux comparaisons ; le fait publié garde ses guillemets et ses apostrophes.
  const publie = f.texte.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  return {
    fait: { type, texte: publie.charAt(0).toUpperCase() + publie.slice(1), debut, fin, termine: f.fin != null, preuves },
  };
}

/**
 * Un fait déjà publié, relu sur ses seules preuves par la règle d'aujourd'hui :
 * la raison de le refuser, ou `null`. L'article n'est pas gardé, un mot qu'il ne
 * porterait qu'ailleurs que dans la preuve n'est donc pas un motif ici.
 */
export function reverifierFait(fait: FaitParcours, nom: string): string | null {
  const r = verifierFait(fait, fait.preuves.join('\n'), nom);
  if ('rejet' in r) return /^(?:mots|nom|nombre) absent/.test(r.rejet) ? null : r.rejet;
  return r.fait.debut !== fait.debut || r.fait.fin !== fait.fin ? 'année sans preuve' : null;
}

const ORDRE_SANS_DATE: Partial<Record<TypeFait, number>> = { formation: 0, profession: 1 };

/** Les faits sans date d'abord (études, métiers), puis dans l'ordre du temps. */
export function ordonnerFaits(faits: readonly FaitParcours[]): FaitParcours[] {
  const annee = (f: FaitParcours) => f.debut ?? f.fin;
  return [...faits].sort((a, b) => {
    const [x, y] = [annee(a), annee(b)];
    if (x === null || y === null) {
      return x === y ? (ORDRE_SANS_DATE[a.type] ?? 2) - (ORDRE_SANS_DATE[b.type] ?? 2) : x === null ? -1 : 1;
    }
    return x - y || (a.fin ?? 9999) - (b.fin ?? 9999);
  });
}

/** La réponse du modèle, vérifiée : les faits prouvés dans l'ordre, et ce qui est écarté. Lève si ce n'est pas du JSON. */
export function lireFaits(reponse: string, article: string, nom: string): { faits: FaitParcours[]; rejets: { raison: string; brut: unknown }[] } {
  const json = JSON.parse(reponse.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { faits?: unknown };
  if (!Array.isArray(json.faits)) throw new Error('Réponse sans liste « faits »');
  const faits: FaitParcours[] = [];
  const rejets: { raison: string; brut: unknown }[] = [];
  const vus = new Set<string>();
  for (const brut of json.faits) {
    const r = verifierFait(brut, article, nom);
    if ('rejet' in r) {
      rejets.push({ raison: r.rejet, brut });
      continue;
    }
    const cle = `${nu(r.fait.texte)}|${r.fait.debut}`;
    if (!vus.has(cle)) faits.push(r.fait);
    vus.add(cle);
  }
  return { faits: ordonnerFaits(faits), rejets };
}
