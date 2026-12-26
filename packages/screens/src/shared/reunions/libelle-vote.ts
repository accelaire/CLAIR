import { titreDansLeDossier } from "../fiche/titres.ts";
import { majuscule } from "../parlementaires/chambre.ts";

/**
 * Libellé court d'un vote (reprise de `libelleCourtDuVote`, `lib/titre-scrutin-dossier.ts` de
 * apps/web) : quel amendement, de qui, sur quel article, sans l'intitulé du texte.
 */
const RENVOI_AU_TEXTE = /\s(?:du|de la|de l['’])\s?(?:projet|proposition)\s/i;
const NUMERO =
  /n°\s*((?:[A-Z]{1,3}-)?\d+)(\s*\(rect\.\)|\s+rectifiée?(?:\s+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?)?/gi;

/** « n° I-2269 rectifié bis » → « I-2269 rect. bis », « n° 278 (rect.) » → « 278 rect. ». */
const numerosDe = (texte: string) =>
  [...texte.matchAll(NUMERO)].map(([, numero = "", rect]) => {
    if (!rect) return numero;
    const suite = rect
      .trim()
      .replace(/^\(rect\.\)$|^rectifiée?/i, "")
      .trim();
    return `${numero} rect.${suite ? ` ${suite}` : ""}`;
  });

const enumerer = (numeros: string[]) => {
  if (numeros.length <= 1) return numeros.join("");
  // Au-delà de quatre, la liste reprend la longueur qu'on voulait éviter.
  if (numeros.length > 4) {
    return `${numeros.slice(0, 3).join(", ")} et ${numeros.length - 3} autres`;
  }
  return `${numeros.slice(0, -1).join(", ")} et ${numeros.at(-1)}`;
};

/** « Mme Exemple et plusieurs de ses collègues » → « Mme Exemple » (forme du Sénat, « présenté par… »). */
const auteurSeul = (presente: string) => {
  const commission = /au nom de la (commission .+)$/i.exec(presente)?.[1];
  if (commission) return commission;
  if (/^le Gouvernement$/i.test(presente)) return "Gouvernement";
  return presente
    .replace(
      /\s+et (?:les membres du groupe|l['’]ensemble des membres du groupe|plusieurs de ses collègues).*$/i,
      "",
    )
    .trim();
};

/** Auteur de l'amendement seul : « Mme Exemple », « commission des finances », « Gouvernement ». */
const auteurDe = (tete: string): string | null => {
  const senat = /(?:présentée?|reprise?) (?:en seconde délibération )?par (.+?)(?:,|$)/i.exec(
    tete,
  )?.[1];
  if (senat) return auteurSeul(senat);
  return (
    /^(?:l['’]amendement|le sous-amendement) n°\s*\S+(?:\s*\(rect\.\))? de ((?:M\.|Mme|MM\.|Mmes) .+?)(?= à l['’]| après l['’]| avant l['’]| de suppression | et l['’]amendement| et les amendements|$)/i.exec(
      tete,
    )?.[1] ?? null
  );
};

const article = (rang: string) => `l'art. ${rang.replace(/^premier\b/i, "1er")}`;

/** Ce que vise l'amendement : « art. 3 », « suppression de l'art. 6 bis »… */
const cibleDe = (tete: string): string | null => {
  let m = /tendant à insérer un article additionnel (après|avant) l['’]article (.+)$/i.exec(tete);
  if (m?.[1] && m[2]) return `article additionnel ${m[1].toLowerCase()} ${article(m[2])}`;
  m = /(?:tendant à supprimer|de suppression de) l['’]article (.+)$/i.exec(tete);
  if (m?.[1]) return `suppression de ${article(m[1])}`;
  m = /tendant à rétablir l['’]article (.+)$/i.exec(tete);
  if (m?.[1]) return `rétablissement de ${article(m[1])}`;
  m = /(?:^|\s)(après|avant) l['’]article (.+)$/i.exec(tete);
  if (m?.[1] && m[2]) return `${m[1].toLowerCase()} ${article(m[2])}`;
  // Pas de `\b` devant « à » : hors ASCII, ce n'est pas un caractère de mot.
  m = /(?:^|\s)à l['’]article (.+)$/i.exec(tete);
  if (m?.[1]) return `art. ${m[1].replace(/^premier\b/i, "1er")}`;
  if (/(?:^|\s)à l['’]intitulé$/i.test(tete)) return "intitulé du texte";
  m = /sur les crédits de la mission « ([^»]+?) »/i.exec(tete);
  return m?.[1] ? `crédits « ${m[1]} »` : null;
};

/** Suffixe d'un amendement voté avec ses identiques, dont le titre ne numérote que le premier. */
const identiquesDe = (tete: string) => {
  if (/et les amendements identiques suivants/i.test(tete)) return " et ses identiques";
  return /et l['’]amendement identique suivant/i.test(tete) ? " et son identique" : "";
};

/** « Amendement I-200 », « Sous-amendement 12 à l'amendement 7 » ; `null` pour un autre objet. */
const objetDe = (tete: string, numeros: string[]): string | null => {
  const [premier, second] = numeros;
  if (/^le sous-amendement\b/i.test(tete)) {
    return `Sous-amendement ${premier}${second ? ` à l'amendement ${second}` : ""}`;
  }
  if (/^les sous-amendements identiques\b/i.test(tete) && numeros.length >= 2) {
    // Le dernier numéro est celui de l'amendement sous-amendé.
    return `Sous-amendements identiques ${enumerer(numeros.slice(0, -1))} à l'amendement ${numeros.at(-1)}`;
  }
  if (/^les amendements identiques\b/i.test(tete)) {
    return `Amendements identiques ${enumerer(numeros)}`;
  }
  if (/^l['’]amendement\b/i.test(tete)) return `Amendement ${premier}${identiquesDe(tete)}`;
  return /^les amendements\b/i.test(tete) ? `Amendements ${enumerer(numeros)}` : null;
};

export const libelleCourtDuVote = (titre: string): string => {
  const net = titre.trim().replace(/\s+/g, " ");
  const motion =
    /^(?:sur )?la motion n°\s*\S+(?: rectifiée?(?: [a-z]+)?)?, présentée par ([^,]+),(?:.*?,)? tendant (?:à opposer )?(l['’]exception d['’]irrecevabilité|la question préalable|au renvoi en commission)/i.exec(
      net,
    );
  if (motion?.[1] && motion[2]) {
    const nature = motion[2].replace(/^(?:l['’]|la |au )/i, "");
    return `${majuscule(nature)} · ${auteurSeul(motion[1])}`;
  }
  const censure =
    /^(?:sur )?la motion de censure déposée en application de l['’]article 49, alinéa (\d), de la Constitution par (.+?)\.?$/i.exec(
      net,
    );
  if (censure) return `Motion de censure (art. 49.${censure[1]}) · ${censure[2]}`;
  if (/^(?:sur )?l['’]ensemble du texte élaboré par la commission mixte paritaire\b/i.test(net)) {
    return "Ensemble du texte de la commission mixte paritaire";
  }

  const renvoi = net.search(RENVOI_AU_TEXTE);
  // Sans renvoi au texte, on ne sait pas où s'arrête l'objet du vote.
  if (renvoi <= 0) return titreDansLeDossier(titre);
  const tete = net
    .slice(0, renvoi)
    .replace(/^sur\s+/i, "")
    .replace(/,\s*$/, "");
  const numeros = numerosDe(tete);
  const objet = numeros.length > 0 ? objetDe(tete, numeros) : null;
  if (!objet) return titreDansLeDossier(titre);
  const auteur = /^(?:l['’]amendement|le sous-amendement)\b/i.test(tete) ? auteurDe(tete) : null;
  return [objet, auteur, cibleDe(tete)].filter(Boolean).join(" · ");
};
