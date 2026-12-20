// =============================================================================
// Titre d'un scrutin affiché sous son dossier
// =============================================================================

/** « … du projet de loi », « … de la proposition de loi organique », « … de la proposition de résolution ». */
const RENVOI_AU_TEXTE = /\s(?:du|de la|de l['’])\s?(?:projet|proposition)\s/i;
const LECTURE = /\(([^()]*lecture[^()]*)\)\.?\s*$/i;

/**
 * Le titre d'un scrutin sans l'intitulé de son texte, que le bloc du dossier
 * affiche déjà : « l'amendement n° 1146 de M. Balanant à l'article 30 de la
 * proposition de loi apportant une réponse… (première lecture). » devient
 * « L'amendement n° 1146 de M. Balanant à l'article 30 · première lecture ».
 *
 * Le titre complet reste celui de la page du scrutin. Un titre où l'intitulé
 * ne se repère pas (vote sur le texte lui-même, motion) est rendu tel quel.
 */
export function titreDansLeDossier(titre: string): string {
  const net = titre.trim();
  const i = net.search(RENVOI_AU_TEXTE);
  if (i <= 0) return majuscule(net.replace(/\.$/, ''));

  // Sénat : « sur l'amendement n° 304… », « sur l'ensemble du projet de loi… ».
  let tete = net.slice(0, i).replace(/^sur\s+/i, '').replace(/,\s*$/, '');
  if (/^l['’]ensemble$/i.test(tete)) tete = "l'ensemble du texte";
  const lecture = net.match(LECTURE)?.[1];
  return majuscule(tete) + (lecture ? ` · ${lecture}` : '');
}

// -----------------------------------------------------------------------------
// Libellé court d'un vote, pour une liste où le dossier est déjà nommé
// -----------------------------------------------------------------------------
//
// Le sommaire d'une séance coupait le titre à une ligne : « sur les amendements
// identiques n° I-200, présenté par M. Pierre Barros et les membres du groupe
// Communiste Républicain… » — on ne voyait ni lesquels, ni sur quel article. Le
// libellé court remet dans l'ordre ce qui distingue deux votes d'une même
// journée : quel amendement, de qui, sur quoi.
//
//   « Amendement I-2269 rect. bis · Mme Sophie Primas · article additionnel après l'art. 7 »
//   « Sous-amendement 313 à l'amendement 112 · Mme Carteron · art. 7 »
//
// Seuls les votes sur des amendements sont réécrits. Le reste (un article,
// l'ensemble, une motion, des crédits) a déjà un titre court, rendu par
// `titreDansLeDossier`, qui sert aussi de repli quand le titre ne se lit pas.

const NUMERO =
  /n°\s*((?:[A-Z]{1,3}-)?\d+)(\s*\(rect\.\)|\s+rectifiée?(?:\s+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?)?/gi;

/** « n° I-2269 rectifié bis » → « I-2269 rect. bis », « n° 278 (rect.) » → « 278 rect. ». */
function numerosDe(texte: string): string[] {
  return [...texte.matchAll(NUMERO)].map(([, numero, rect]) => {
    if (!rect) return numero;
    const suite = rect.trim().replace(/^\(rect\.\)$|^rectifiée?/i, '').trim();
    return `${numero} rect.${suite ? ` ${suite}` : ''}`;
  });
}

function enumerer(numeros: string[]): string {
  if (numeros.length <= 1) return numeros[0] ?? '';
  // Au-delà de quatre, la liste reprend la longueur qu'on voulait éviter.
  if (numeros.length > 4) return `${numeros.slice(0, 3).join(', ')} et ${numeros.length - 3} autres`;
  return `${numeros.slice(0, -1).join(', ')} et ${numeros[numeros.length - 1]}`;
}

/** L'auteur d'un amendement seul : « Mme Sophie Primas », « commission des finances », « Gouvernement ». */
function auteurDe(tete: string): string | null {
  // Sénat : « …, présenté par Mme X et plusieurs de ses collègues, … », ou
  // « repris par » quand un autre sénateur reprend l'amendement retiré.
  const senat = tete.match(/(?:présentée?|reprise?) (?:en seconde délibération )?par (.+?)(?:,|$)/i);
  if (senat) {
    const qui = senat[1];
    const commission = qui.match(/au nom de la (commission .+)$/i);
    if (commission) return commission[1];
    if (/^le Gouvernement$/i.test(qui)) return 'Gouvernement';
    return qui.replace(/\s+et (?:les membres du groupe|l['’]ensemble des membres du groupe|plusieurs de ses collègues).*$/i, '').trim();
  }
  // Assemblée : « l'amendement n° 274 de Mme Bentorki à l'article 6 ».
  const an = tete.match(
    /^(?:l['’]amendement|le sous-amendement) n°\s*\S+(?:\s*\(rect\.\))? de ((?:M\.|Mme|MM\.|Mmes) .+?)(?= à l['’]| après l['’]| avant l['’]| de suppression | et l['’]amendement| et les amendements|$)/i,
  );
  return an ? an[1] : null;
}

/** Ce que vise l'amendement, en fin de phrase : « art. 3 », « suppression de l'art. 6 bis »… */
function cibleDe(tete: string): string | null {
  const article = (a: string) => `l'art. ${a.replace(/^premier\b/i, '1er')}`;
  let m = tete.match(/tendant à insérer un article additionnel (après|avant) l['’]article (.+)$/i);
  if (m) return `article additionnel ${m[1].toLowerCase()} ${article(m[2])}`;
  m = tete.match(/(?:tendant à supprimer|de suppression de) l['’]article (.+)$/i);
  if (m) return `suppression de ${article(m[1])}`;
  m = tete.match(/tendant à rétablir l['’]article (.+)$/i);
  if (m) return `rétablissement de ${article(m[1])}`;
  m = tete.match(/(?:^|\s)(après|avant) l['’]article (.+)$/i);
  if (m) return `${m[1].toLowerCase()} ${article(m[2])}`;
  // Pas de `\b` devant « à » : hors ASCII, ce n'est pas un caractère de mot.
  m = tete.match(/(?:^|\s)à l['’]article (.+)$/i);
  if (m) return `art. ${m[1].replace(/^premier\b/i, '1er')}`;
  if (/(?:^|\s)à l['’]intitulé$/i.test(tete)) return 'intitulé du texte';
  m = tete.match(/sur les crédits de la mission « ([^»]+?) »/i);
  if (m) return `crédits « ${m[1]} »`;
  return null;
}

/**
 * Le libellé court d'un vote sur un amendement, dans une liste qui nomme déjà
 * son texte ; tout autre vote garde le titre de `titreDansLeDossier`.
 */
export function libelleCourtDuVote(titre: string): string {
  const net = titre.trim().replace(/\s+/g, ' ');

  // Les votes de procédure, que leur titre noie sous le nom du texte.
  const motion = net.match(
    /^(?:sur )?la motion n°\s*\S+(?: rectifiée?(?: [a-z]+)?)?, présentée par (.+?), tendant (?:à opposer (l['’]exception d['’]irrecevabilité|la question préalable)|(au renvoi en commission))/i,
  );
  if (motion) {
    const nature = (motion[2] ?? motion[3]).replace(/^(?:l['’]|la |au )/i, '');
    return `${majuscule(nature)} · ${auteurDe(`présentée par ${motion[1]}`) ?? motion[1]}`;
  }
  const censure = net.match(
    /^(?:sur )?la motion de censure déposée en application de l['’]article 49, alinéa (\d), de la Constitution par (.+?)\.?$/i,
  );
  if (censure) return `Motion de censure (art. 49.${censure[1]}) · ${censure[2]}`;
  if (/^(?:sur )?l['’]ensemble du texte élaboré par la commission mixte paritaire\b/i.test(net)) {
    return 'Ensemble du texte de la commission mixte paritaire';
  }

  const i = net.search(RENVOI_AU_TEXTE);
  // Sans renvoi au texte, on ne sait pas où s'arrête l'objet du vote.
  if (i <= 0) return titreDansLeDossier(titre);
  const tete = net.slice(0, i).replace(/^sur\s+/i, '').replace(/,\s*$/, '');

  const numeros = numerosDe(tete);
  if (numeros.length === 0) return titreDansLeDossier(titre);

  let objet: string;
  let auteur: string | null = null;
  if (/^le sous-amendement\b/i.test(tete)) {
    // Le numéro du sous-amendement, puis celui de l'amendement qu'il modifie.
    objet = `Sous-amendement ${numeros[0]}${numeros[1] ? ` à l'amendement ${numeros[1]}` : ''}`;
    auteur = auteurDe(tete);
  } else if (/^les sous-amendements identiques\b/i.test(tete) && numeros.length >= 2) {
    // Le dernier numéro est celui de l'amendement sous-amendé.
    objet = `Sous-amendements identiques ${enumerer(numeros.slice(0, -1))} à l'amendement ${numeros[numeros.length - 1]}`;
  } else if (/^les amendements identiques\b/i.test(tete)) {
    objet = `Amendements identiques ${enumerer(numeros)}`;
  } else if (/^l['’]amendement\b/i.test(tete)) {
    // Assemblée : « l'amendement n° 170 de M. Tavernier et les amendements
    // identiques suivants » ne numérote que le premier.
    const identiques = /et les amendements identiques suivants/i.test(tete)
      ? ' et ses identiques'
      : /et l['’]amendement identique suivant/i.test(tete)
        ? ' et son identique'
        : '';
    objet = `Amendement ${numeros[0]}${identiques}`;
    auteur = auteurDe(tete);
  } else if (/^les amendements\b/i.test(tete)) {
    objet = `Amendements ${enumerer(numeros)}`;
  } else {
    return titreDansLeDossier(titre);
  }

  return [objet, auteur, cibleDe(tete)].filter(Boolean).join(' · ');
}

function majuscule(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
