// =============================================================================
// Réduire un article de Wikipédia à ce qui sert à une fiche de parlementaire
// =============================================================================
//
// L'article arrive en texte brut, titres de section en `== Titre ==`. Un article
// long ne tient pas dans le prompt : l'introduction d'abord, puis la section qui
// date les mandats (« Détail des mandats et fonctions »), presque toujours en
// fin d'article, puis le reste dans l'ordre jusqu'à la taille permise.
// =============================================================================

interface Section {
  titre: string;
  /** Titres des sections qui la contiennent. */
  parents: string[];
  texte: string;
}

const TITRE = /^(={2,6})\s*(.+?)\s*\1\s*$/;

// Sections sans intérêt pour une fiche (appareil de l'article), ou qu'un résumé
// automatique ne doit pas reprendre : famille, affaires, polémiques, et prises de
// position, que la fiche tire des votes et non du choix des rédacteurs de
// Wikipédia. Une procédure résumée sans sa suite (appel, relaxe) serait fausse
// et grave.
const SECTIONS_ECARTEES =
  /^(?:notes?|références?|voir aussi|liens? externes?|articles? connexes?|annexes?|bibliographie|publications?|ouvrages?|œuvres?|filmographie|décorations?|distinctions?|sources?)(?![\p{L}])|vie privée|famille|affaires? (?:judiciaire|fiscale|et)|judiciaire|condamnation|mise en examen|controverse|polémique|accusation|enquêtes? |violences|(?<![\p{L}])VSS(?![\p{L}])|signalement|proximité avec|jeunesse|origines|enfance|prises? de position|positionnement|positions |opinions|idées|thèmes|climato|critiques|image |réception|propos /iu;

// Les mêmes sujets, phrase par phrase, dans les sections gardées.
const PHRASE_ECARTEE =
  /(?<![\p{L}])(?:condamn|mise? en examen|tribuna|prud['’]hom|plainte|polémi|controvers|scandal|accus|racis|antisémit|diffam|garde à vue|perquisition|détournement|harcèlement|ivresse|alcool|stupéfiant|néo-?(?:fasci|nazi)|complotis|islamophob|homophob|interpell|menott|mise? en cause|suspendue? (?:par|de) son (?:parti|groupe)|(?:extrême|ultra)[- ](?:droite|gauche)|(?:gauche|droite) radicale|(?<!commission d['’])enquête|(?:fait|faire) l['’]objet d['’]un (?:rapport|signalement)|ingérence|propagande|tous frais payés|comportements? (?:problématiques?|inappropriés?|déplacés?)|(?:victime|plainte) (?:d['’]un |de |pour )viol|violée?s?(?![\p{L}]))/iu;

// « Depuis 1983 : conseiller municipal de Rouillac » date de la dernière mise à
// jour de l'article, souvent antérieure aux dernières élections locales. Seul le
// Répertoire national des élus, donné à part au modèle, dit ce qui est en cours.
const MANDAT_LOCAL = /(?<![\p{L}])(?:maire|adjoint|conseill(?:er|ère)|communautaire|métropolitain)/iu;
const MANDAT_NATIONAL = /(?<![\p{L}])(?:déput|sénat|ministre|secrétaire d['’]État)/iu;

function sansDepuisLocal(phrase: string): string {
  // « conseiller municipal depuis 2020, il est élu député » : proposition par
  // proposition dès que la phrase cite aussi un mandat national.
  const morceaux = MANDAT_NATIONAL.test(phrase) ? phrase.split(/(?<=[,;])/) : [phrase];
  return morceaux
    .map(m => !MANDAT_LOCAL.test(m) || MANDAT_NATIONAL.test(m) ? m : m
      .replace(/(?<![\p{L}])depuis le(?=\s+\d)/giu, 'à partir du')
      .replace(/(?<![\p{L}])depuis(?=\s+(?:\p{L}+\s+)?\d{4})/giu, 'à partir de'))
    .join('');
}

// « Depuis octobre 2024, il est membre de la commission… » : nos tables ne confirment pas
// ces dates à l'Assemblée, et le modèle les recopiait trois essais sur trois malgré la
// consigne (Jean-Marie Fiévet, 2026-12-28). L'appartenance reste, sans sa date.
const SIEGE_EN_COMMISSION = /(?<![\p{L}])(?:est\s+(?:\p{L}+\s+)?membre|siège)\s[^.;]{0,40}commission/iu;
const DEPUIS_DATE = /,?\s*(?<![\p{L}])depuis\s+(?:le\s+\d{1,2}(?:er)?\s+)?(?:\p{L}+\s+)?\d{4}(?:,\s*)?/giu;

function sansDateDeCommission(phrase: string): string {
  if (!SIEGE_EN_COMMISSION.test(phrase) || /présid|déput|sénat(?:eur|rice)/iu.test(phrase)) return phrase;
  const sans = phrase.replace(DEPUIS_DATE, ' ').replace(/\s+([.,;])/g, '$1').trim();
  return sans.charAt(0).toUpperCase() + sans.slice(1);
}

function sansPhrasesEcartees(texte: string): string {
  return texte
    .split('\n')
    // Fin de phrase : ponctuation, espace, majuscule ou guillemet ouvrant.
    .map(ligne => ligne.split(/(?<=[.!?]["»]?)\s+(?=[\p{Lu}«"])/u).filter(p => !PHRASE_ECARTEE.test(p)).map(sansDepuisLocal).map(sansDateDeCommission).join(' '))
    .filter(Boolean)
    .join('\n');
}

const SECTION_DES_MANDATS = /mandats|fonctions (?:politiques|électives|gouvernementales)/iu;

function decouper(article: string): Section[] {
  const sections: Section[] = [{ titre: '', parents: [], texte: '' }];
  const pile: { niveau: number; titre: string }[] = [];
  for (const ligne of article.split('\n')) {
    const m = TITRE.exec(ligne.trim());
    if (!m) {
      sections[sections.length - 1]!.texte += `${ligne}\n`;
      continue;
    }
    const niveau = m[1]!.length;
    while (pile.length > 0 && pile[pile.length - 1]!.niveau >= niveau) pile.pop();
    sections.push({ titre: m[2]!, parents: pile.map(p => p.titre), texte: '' });
    pile.push({ niveau, titre: m[2]! });
  }
  return sections.map(s => ({ ...s, texte: sansPhrasesEcartees(s.texte.trim()) }));
}

/** Coupe à la dernière fin de phrase ou de ligne qui tient dans `max`. */
function couper(texte: string, max: number): string {
  if (max <= 0) return '';
  if (texte.length <= max) return texte;
  const debut = texte.slice(0, max);
  const fin = Math.max(debut.lastIndexOf('. ') + 1, debut.lastIndexOf('\n'));
  return fin > 0 ? debut.slice(0, fin).trim() : '';
}

export function introduction(article: string): string {
  return decouper(article)[0]!.texte;
}

export function extraitUtile(article: string, max: number): string {
  const [intro, ...reste] = decouper(article);
  const gardees = reste.filter(s =>
    s.texte && ![s.titre, ...s.parents].some(t => SECTIONS_ECARTEES.test(t)));
  const desMandats = (s: Section) => [s.titre, ...s.parents].some(t => SECTION_DES_MANDATS.test(t));
  const parPriorite = [...gardees.filter(desMandats), ...gardees.filter(s => !desMandats(s))];

  let place = max - intro!.texte.length;
  const retenues = new Map<Section, string>();
  for (const s of parPriorite) {
    const enTete = `\n${s.titre} :\n`;
    const texte = couper(s.texte, place - enTete.length);
    // Une section coupée après une phrase ou deux n'apprend rien.
    if (!texte || (texte.length < s.texte.length && texte.length < 200)) continue;
    retenues.set(s, enTete + texte);
    place -= enTete.length + texte.length;
  }
  // Rendu dans l'ordre de l'article, quelle que soit la priorité.
  return couper(intro!.texte, max) + gardees.map(s => retenues.get(s) ?? '').join('');
}

/** Année de « né le 25 janvier 1965 » ou « née en 1965 », cherchée au début de l'article. */
export function anneeDeNaissance(article: string): number | null {
  const m = /(?<![\p{L}])née?s?\s(?:[^.()\d]{0,60}?\s)?(?:le\s+\d{1,2}(?:er)?\s+\p{L}+|en)\s+(\d{4})(?!\d)/iu
    .exec(article.slice(0, 1500).replace(/\u00a0/g, ' '));
  return m ? Number(m[1]) : null;
}
