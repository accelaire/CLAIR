import { describe, it, expect } from 'vitest';
import {
  parseCompteRendu,
  normaliserArticle,
  numerosAmendement,
  numeroTexte,
  dateDeSeance,
  decouperNom,
  resultatProclame,
  nettoyer,
  estPresidenceDeSeance,
  cibleDeLAnnonce,
  estSortDAmendement,
  ordreDeLecture,
} from './syceron-parser';

// Reproduit la structure réelle d'un compte rendu : <point> imbriqués sur
// plusieurs niveaux, l'article n'étant déclaré qu'au niveau intermédiaire.
const SEANCE = `<?xml version='1.0' encoding='UTF-8'?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L17S2025O1N214</uid>
  <seanceRef>RUANR5L17S2025IDS29400</seanceRef>
  <metadonnees>
    <dateSeance>20250523213000000</dateSeance>
    <legislature>17</legislature>
    <etat>provisoire</etat>
  </metadonnees>
  <contenu>
    <point nivpoint="2" code_grammaire="DISC_ARTICLES_1_1" bibard=" (n[[o]]&#160;1364)" art="">
      <point nivpoint="3" code_grammaire="DISC_ARTICLES_2_4" art=" 15" valeur=" 15">
        <paragraphe ordre_absolu_seance="331" id_acteur="PA795228" code_grammaire="PAROLE_GENERIQUE" id_syceron="3767287" valeur="">
          <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
          <texte>La parole est à M. Yannick Monnet.</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="332" id_acteur="PA793174" code_grammaire="PAROLE_GENERIQUE" id_syceron="3767289" valeur="">
          <orateurs><orateur><nom>M. Yannick Monnet</nom><id>793174</id><qualite/></orateur></orateurs>
          <texte>Cet article n[[o]]&#160;15 mérite un débat.</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="333" id_acteur="PA721202" code_grammaire="PAROLE_GENERIQUE" id_syceron="3767290" valeur="">
          <orateurs><orateur><nom>M. Éric Coquerel</nom><id>721202</id><qualite>président de la commission des finances</qualite></orateur></orateurs>
          <texte>Cet amendement pose un vrai problème de recevabilité financière.</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="653" id_acteur="PA795228" code_grammaire="SCRUT_PUB_ADT_1_2" id_syceron="3767650" valeur="2407">
          <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
          <texte>Je mets aux voix l'amendement no 2407.</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="655" id_acteur="PA795228" code_grammaire="SCRUT_PUB_ADT_1_4" id_syceron="3767652" valeur="">
          <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
          <texte>Voici le résultat du scrutin : Nombre de votants 125 Nombre de suffrages exprimés 125 Majorité absolue 63 Pour l'adoption 37 Contre 88</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="662" id_acteur="PA795228" code_grammaire="SCRUT_ART_PUB_1_6" id_syceron="3767660" valeur=" 15">
          <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
          <texte>Je mets aux voix l'article 15.</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="664" id_acteur="PA267797" code_grammaire="SCRUT_ART_PUB_1_8" id_syceron="3767662" valeur="">
          <orateurs><orateur><nom>Mme Catherine Vautrin</nom><id>267797</id><qualite>ministre</qualite></orateur></orateurs>
          <texte>Voici le résultat du scrutin : Nombre de votants 130 Nombre de suffrages exprimés 98 Majorité absolue 50 Pour l'adoption 75 Contre 23</texte>
        </paragraphe>
      </point>
    </point>
  </contenu>
</compteRendu>`;

describe('normalisation syceron', () => {
  it('remplace le tiret bas des articles par une espace', () => {
    expect(normaliserArticle(' 15')).toBe('15');
    expect(normaliserArticle('Après_ 9')).toBe('Après 9');
    expect(normaliserArticle('')).toBeNull();
    expect(normaliserArticle(undefined)).toBeNull();
  });

  it('extrait tous les amendements mis aux voix ensemble', () => {
    expect(numerosAmendement(' 74, 1300 et 2598')).toEqual(['74', '1300', '2598']);
    expect(numerosAmendement(' 2407')).toEqual(['2407']);
    expect(numerosAmendement(undefined)).toEqual([]);
  });

  it("ignore la mention de rectification, qui ne fait pas partie du numéro", () => {
    expect(numerosAmendement(' 2066 rectifié')).toEqual(['2066']);
    expect(numerosAmendement(' 262 rectifié, 653 rectifié, 1204 ')).toEqual(['262', '653', '1204']);
  });

  it('lit le numéro de texte sous la notation en exposant', () => {
    expect(numeroTexte(' (n[[o]] 1364)')).toBe('1364');
    expect(numeroTexte(undefined)).toBeNull();
  });

  it('lit la date de séance et son heure', () => {
    const date = dateDeSeance('20250523213000000');
    expect(date?.toISOString()).toBe('2025-05-23T21:30:00.000Z');
    expect(dateDeSeance('pas une date')).toBeNull();
  });

  it('sépare la civilité du nom', () => {
    expect(decouperNom('M. Yannick Monnet')).toEqual({ prenom: 'Yannick', nom: 'Monnet' });
    expect(decouperNom('Mme Catherine Vautrin')).toEqual({ prenom: 'Catherine', nom: 'Vautrin' });
    expect(decouperNom('Mme la présidente')).toEqual({ prenom: 'la', nom: 'présidente' });
  });

  it('rend lisibles les exposants et les insécables', () => {
    expect(nettoyer('article n[[o]] 15')).toBe('article no 15');
  });

  it('reconnaît la présidence de séance à son nom générique', () => {
    // L'AN anonymise systématiquement le perchoir : quel que soit qui préside,
    // le nom reste « le président »/« la présidente » (jamais le nom réel).
    expect(estPresidenceDeSeance('président')).toBe(true);
    expect(estPresidenceDeSeance('présidente')).toBe(true);
  });

  it('ne prend pas un président de commission pour la présidence de séance', () => {
    // Un président de commission qui parle sur le fond est nommé par son nom
    // réel : « qualité » ne doit jamais entrer dans ce calcul, sous peine de
    // faire disparaître ces parlementaires de l'affichage.
    expect(estPresidenceDeSeance('Coquerel')).toBe(false);
    expect(estPresidenceDeSeance('Boudié')).toBe(false);
  });

  it('lit les chiffres proclamés au perchoir', () => {
    expect(
      resultatProclame(
        "Nombre de votants 130 Nombre de suffrages exprimés 98 Majorité absolue 50 Pour l'adoption 75 Contre 23",
      ),
    ).toEqual({ votants: 130, exprimes: 98, pour: 75, contre: 23 });
  });

  it('ne proclame rien quand le texte ne porte pas de résultat', () => {
    expect(resultatProclame('Il est procédé au scrutin.')).toBeNull();
  });
});

describe('parseCompteRendu', () => {
  const seance = parseCompteRendu(SEANCE);

  it('lit les métadonnées de la séance', () => {
    expect(seance).not.toBeNull();
    expect(seance?.uid).toBe('CRSANR5L17S2025O1N214');
    expect(seance?.seanceRef).toBe('RUANR5L17S2025IDS29400');
    expect(seance?.legislature).toBe(17);
    expect(seance?.date.toISOString()).toBe('2025-05-23T21:30:00.000Z');
  });

  it("lit l'état du compte rendu, provisoire ou complet", () => {
    expect(seance?.etat).toBe('provisoire');
  });

  it("fait hériter l'article et le texte des <point> englobants", () => {
    // `art` est porté par le point de niveau 3, `bibard` par celui de niveau 2 :
    // sans héritage, un paragraphe n'aurait ni l'un ni l'autre.
    const monnet = seance?.prises.find((p) => p.orateurRef === 'PA793174');
    expect(monnet?.articleVise).toBe('15');
    expect(monnet?.texteNumero).toBe('1364');
  });

  it("identifie l'orateur par son identifiant, jamais par son nom", () => {
    const monnet = seance?.prises.find((p) => p.ordreAbsolu === 332);
    expect(monnet?.orateurRef).toBe('PA793174');
    expect(monnet?.orateurPrenom).toBe('Yannick');
    expect(monnet?.orateurNom).toBe('Monnet');
  });

  it('distingue la mécanique de séance des prises de parole de fond', () => {
    const presidence = seance?.prises.filter((p) => p.estPresidence) ?? [];
    const fond = seance?.prises.filter((p) => !p.estPresidence) ?? [];
    expect(presidence.length).toBeGreaterThan(0);
    expect(fond.map((p) => p.orateurNom)).toContain('Monnet');
    expect(fond.map((p) => p.orateurNom)).not.toContain('présidente');
  });

  it('ne marque pas un président de commission comme présidence de séance', () => {
    // Éric Coquerel parle sur le fond (recevabilité financière) avec sa
    // qualité de président de la commission des finances : ce n'est pas de la
    // mécanique de séance et il doit rester affiché comme n'importe quelle
    // autre prise de parole de fond.
    const coquerel = seance?.prises.find((p) => p.orateurRef === 'PA721202');
    expect(coquerel?.orateurNom).toBe('Coquerel');
    expect(coquerel?.orateurQualite).toBe('président de la commission des finances');
    expect(coquerel?.estPresidence).toBe(false);
  });

  it('lit la qualité déclarée plutôt que de la deviner dans le nom', () => {
    const ministre = seance?.prises.find((p) => p.orateurRef === 'PA267797');
    expect(ministre?.orateurQualite).toBe('ministre');
    expect(ministre?.orateurNom).toBe('Vautrin');
  });

  it('relève les deux mises aux voix avec leur cible', () => {
    expect(seance?.votes).toHaveLength(2);
    const [amendement, article] = seance!.votes;
    expect(amendement?.cible).toBe('amendement');
    expect(amendement?.numeros).toEqual(['2407']);
    expect(article?.cible).toBe('article');
    expect(article?.numeros).toEqual(['15']);
  });

  it('rattache à chaque annonce la proclamation qui la suit', () => {
    const [amendement, article] = seance!.votes;
    expect(amendement?.resultat).toEqual({ votants: 125, exprimes: 125, pour: 37, contre: 88 });
    expect(article?.resultat).toEqual({ votants: 130, exprimes: 98, pour: 75, contre: 23 });
  });

  it('situe chaque vote dans son article et son texte', () => {
    expect(seance?.votes.every((v) => v.articleVise === '15')).toBe(true);
    expect(seance?.votes.every((v) => v.texteNumero === '1364')).toBe(true);
  });

  it("laisse l'état à null quand le compte rendu ne le déclare pas", () => {
    expect(parseCompteRendu(SEANCE.replace('<etat>provisoire</etat>', ''))?.etat).toBeNull();
  });

  it('refuse un document sans métadonnées exploitables', () => {
    expect(parseCompteRendu('<compteRendu><contenu/></compteRendu>')).toBeNull();
  });
});

// Reproduit la discussion d'un amendement puis une séquence d'explications de
// vote : deux contextes que rien ne signale sur le paragraphe lui-même.
const SEANCE_AMENDEMENT_ET_EXPLICATIONS = `<?xml version='1.0' encoding='UTF-8'?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L17S2025E1N003</uid>
  <metadonnees>
    <dateSeance>20250115150000000</dateSeance>
    <legislature>17</legislature>
  </metadonnees>
  <contenu>
    <point nivpoint="3" code_grammaire="DISC_ARTICLES_2_4" art=" 1er" bibard=" (n[[o]]&#160;1640)">
      <point nivpoint="4" code_grammaire="DISC_ARTICLES_3_1" art=" 1er" adt=" 13">
        <paragraphe ordre_absolu_seance="520" id_acteur="PA795228" code_grammaire="PAROLE_GENERIQUE" id_syceron="1">
          <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
          <texte>La parole est à M. Antoine Léaument, pour soutenir l'amendement no 13.</texte>
        </paragraphe>
        <paragraphe ordre_absolu_seance="521" id_acteur="PA794022" code_grammaire="PAROLE_GENERIQUE" id_syceron="2" adt=" 13">
          <orateurs><orateur><nom>M. Antoine Léaument</nom><id>794022</id><qualite/></orateur></orateurs>
          <texte>Cet amendement vise à rétablir une garantie essentielle pour les justiciables.</texte>
        </paragraphe>
      </point>
    </point>
    <point nivpoint="2" code_grammaire="MOTION_RP_1_1" bibard=" (n[[o]]&#160;1640)">
      <paragraphe ordre_absolu_seance="600" id_acteur="PA795228" code_grammaire="PAROLE_GENERIQUE" id_syceron="3">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Dans les explications de vote, la parole est à M. Alexandre Portier.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="601" id_acteur="PA794994" code_grammaire="PAROLE_GENERIQUE" id_syceron="4">
        <orateurs><orateur><nom>M. Alexandre Portier</nom><id>794994</id><qualite/></orateur></orateurs>
        <texte>Notre groupe votera contre cette motion, et voici pourquoi.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="602" id_acteur="PA700000" code_grammaire="INTERRUPTION_1_10" id_syceron="5">
        <orateurs><orateur><nom>Mme Andrée Taurinya</nom><id>700000</id><qualite/></orateur></orateurs>
        <texte>On en a connu d'autres, des discours comme celui-là !</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="603" id_acteur="PA795228" code_grammaire="PAROLE_GENERIQUE" id_syceron="6">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>La parole est à Mme Géraldine Bannier.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="604" id_acteur="PA794995" code_grammaire="PAROLE_GENERIQUE" id_syceron="7">
        <orateurs><orateur><nom>Mme Géraldine Bannier</nom><id>794995</id><qualite/></orateur></orateurs>
        <texte>Le groupe Les Démocrates ne votera pas cette motion de rejet.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="605" id_acteur="PA795228" code_grammaire="SCR_MRJ_1_4" id_syceron="8">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Voici le résultat du scrutin : Nombre de votants 561 Nombre de suffrages exprimés 504 Majorité absolue 253 Pour l'adoption 199 Contre 305</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="606" id_acteur="PA794996" code_grammaire="PAROLE_GENERIQUE" id_syceron="9">
        <orateurs><orateur><nom>M. Charles Rodwell</nom><id>794996</id><qualite/></orateur></orateurs>
        <texte>J'en viens maintenant au fond du texte que nous examinons.</texte>
      </paragraphe>
    </point>
  </contenu>
</compteRendu>`;

describe('amendements visés', () => {
  const seance = parseCompteRendu(SEANCE_AMENDEMENT_ET_EXPLICATIONS);

  it("lit le numéro sur l'attribut `adt` du paragraphe", () => {
    const soutien = seance?.prises.find((p) => p.ordreAbsolu === 521);
    expect(soutien?.amendementsVises).toEqual(['13']);
  });

  it("n'hérite pas l'amendement du <point> englobant", () => {
    // Le <point> déclare adt=" 13", mais la distribution de parole qui l'ouvre
    // ne le déclare pas : un point couvre la discussion commune de plusieurs
    // amendements, et hériter prêterait à l'un ce qui se dit d'un autre.
    const annonce = seance?.prises.find((p) => p.ordreAbsolu === 520);
    expect(annonce?.amendementsVises).toEqual([]);
  });

  it("ne prête aucun amendement aux prises de parole hors d'une discussion d'amendement", () => {
    const explication = seance?.prises.find((p) => p.ordreAbsolu === 601);
    expect(explication?.amendementsVises).toEqual([]);
  });
});

describe('séquences d’explications de vote', () => {
  const seance = parseCompteRendu(SEANCE_AMENDEMENT_ET_EXPLICATIONS);
  const marque = (ordre: number): boolean | undefined =>
    seance?.prises.find((p) => p.ordreAbsolu === ordre)?.dansExplicationDeVote;

  it("marque l'orateur appelé par l'annonce", () => {
    expect(marque(601)).toBe(true);
  });

  it('marque les orateurs suivants, que la présidence appelle sans le redire', () => {
    expect(marque(604)).toBe(true);
  });

  it("ne marque pas la mécanique de séance, qui n'explique aucun vote", () => {
    expect(marque(600)).toBe(false);
    expect(marque(603)).toBe(false);
  });

  it('ferme la séquence au scrutin', () => {
    expect(marque(606)).toBe(false);
  });

  it("ne marque rien avant l'annonce", () => {
    expect(marque(521)).toBe(false);
  });
});

// Reproduit les familles de votes que la lecture par le seul `code_grammaire`
// laissait tomber : l'ensemble d'un texte et la motion de rejet, dont la cible
// n'est pas un numéro et n'est donc jamais portée par l'attribut `valeur`.
const SEANCE_ENSEMBLE_ET_MOTION = `<?xml version='1.0' encoding='UTF-8'?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L17S2025E1N002</uid>
  <seanceRef>RUANR5L17S2025IDS29598</seanceRef>
  <metadonnees>
    <dateSeance>20250612150000000</dateSeance>
    <legislature>17</legislature>
  </metadonnees>
  <contenu>
    <point nivpoint="2" code_grammaire="DISC_GENERALE_1_1" bibard=" (n[[o]]&#160;1364)" art="">
      <paragraphe ordre_absolu_seance="148" id_acteur="PA793174" code_grammaire="PAROLE_GENERIQUE" id_syceron="1" valeur="">
        <orateurs><orateur><nom>M. Yannick Monnet</nom><id>793174</id><qualite/></orateur></orateurs>
        <texte>Votre défense de cette motion ne tient pas.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="149" id_acteur="PA795228" code_grammaire="SCR_MRJ_1_2" id_syceron="2" valeur="">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Je mets aux voix la motion de rejet préalable.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="150" code_grammaire="SCR_MRJ_1_3" id_syceron="3" valeur="">
        <orateurs/>
        <texte>(Il est procédé au scrutin.)</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="151" id_acteur="PA795228" code_grammaire="SCR_MRJ_1_4" id_syceron="4" valeur="">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Voici le résultat du scrutin : Nombre de votants 218 Nombre de suffrages exprimés 215 Majorité absolue 108 Pour l'adoption 54 Contre 161</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="256" id_acteur="PA795228" code_grammaire="VOTE_ENS_PJL_S_2_20" id_syceron="5" valeur="">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Je mets aux voix l'ensemble du projet de loi de programmation pour la refondation de Mayotte.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="257" code_grammaire="VOTE_ENS_PJL_S_2_30" id_syceron="6" valeur="">
        <orateurs/>
        <texte>(Il est procédé au scrutin.)</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="258" id_acteur="PA795228" code_grammaire="VOTE_ENS_PJL_S_2_40" id_syceron="7" valeur="">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Voici le résultat du scrutin : Nombre de votants 540 Nombre de suffrages exprimés 520 Majorité absolue 261 Pour l'adoption 310 Contre 210</texte>
      </paragraphe>
    </point>
  </contenu>
</compteRendu>`;

// Deux formulations que l'ancre « je mets aux voix » seule ne verrait pas, et
// une annonce logée dans le paragraphe même de la proclamation.
const SEANCE_FORMULATIONS = `<?xml version='1.0' encoding='UTF-8'?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L17S2025O1N010</uid>
  <seanceRef>RUANR5L17S2025IDS29600</seanceRef>
  <metadonnees>
    <dateSeance>20250612150000000</dateSeance>
    <legislature>17</legislature>
  </metadonnees>
  <contenu>
    <point nivpoint="2" code_grammaire="DISC_ARTICLES_1_1" bibard=" (n[[o]]&#160;1364)" art=" 3">
      <paragraphe ordre_absolu_seance="276" id_acteur="PA795228" code_grammaire="SCRUT_PUB_ADT_1_2" id_syceron="1" valeur=" 479">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Je le mets donc aux voix.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="278" id_acteur="PA795228" code_grammaire="SCRUT_PUB_ADT_1_4" id_syceron="2" valeur="">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Voici le résultat du scrutin : Nombre de votants 63 Nombre de suffrages exprimés 62 Majorité absolue 32 Pour l'adoption 20 Contre 42</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="421" id_acteur="PA795228" code_grammaire="SCRUT_PUB_ADT_1_2" id_syceron="3" valeur=" 24">
        <orateurs><orateur><nom>Mme la présidente</nom><id>795228</id><qualite/></orateur></orateurs>
        <texte>Je mets aux voix l'amendement no 24. (Le vote à main levée n'ayant pas été concluant, il est procédé à un scrutin public.) Voici le résultat du scrutin : Nombre de votants 70 Nombre de suffrages exprimés 70 Majorité absolue 36 Pour l'adoption 12 Contre 58</texte>
      </paragraphe>
    </point>
  </contenu>
</compteRendu>`;

describe('mises aux voix sans numéro', () => {
  const seance = parseCompteRendu(SEANCE_ENSEMBLE_ET_MOTION);

  it("relève la motion de rejet, dont le code ne commence pas par SCRUT_", () => {
    const motion = seance?.votes.find((v) => v.cible === 'motion');
    expect(motion).toBeDefined();
    expect(motion?.numeros).toEqual([]);
    expect(motion?.resultat).toEqual({ votants: 218, exprimes: 215, pour: 54, contre: 161 });
  });

  it("relève le vote sur l'ensemble du texte", () => {
    const ensemble = seance?.votes.find((v) => v.cible === 'ensemble');
    expect(ensemble).toBeDefined();
    expect(ensemble?.numeros).toEqual([]);
    expect(ensemble?.resultat?.votants).toBe(540);
  });

  it("ancre chaque vote sur son annonce, pas sur le « il est procédé au scrutin »", () => {
    expect(seance?.votes.map((v) => v.ordreAbsolu)).toEqual([149, 256]);
  });
});

describe('formulations de l’annonce', () => {
  const seance = parseCompteRendu(SEANCE_FORMULATIONS);

  it("apparie une annonce que la phrase seule ne désignerait pas", () => {
    const vote = seance?.votes.find((v) => v.ordreAbsolu === 276);
    expect(vote?.numeros).toEqual(['479']);
  });

  it('apparie une annonce logée dans le paragraphe de la proclamation', () => {
    const vote = seance?.votes.find((v) => v.ordreAbsolu === 421);
    expect(vote?.numeros).toEqual(['24']);
    expect(vote?.resultat?.votants).toBe(70);
  });

  it('ne relève aucun vote en trop', () => {
    expect(seance?.votes).toHaveLength(2);
  });
});

describe('cibleDeLAnnonce', () => {
  const cible = (texte: string) => cibleDeLAnnonce(texte);

  it("lit l'ensemble d'un texte", () => {
    expect(cible('Je mets aux voix l’ensemble de la proposition de loi.')?.cible).toBe('ensemble');
    expect(cible('Je mets aux voix la proposition de résolution.')?.cible).toBe('ensemble');
    expect(cible('Je mets aux voix l’ensemble de la première partie du projet de loi.')?.cible).toBe(
      'ensemble',
    );
  });

  it('lit une motion', () => {
    expect(cible('Je mets aux voix la motion de rejet préalable.')?.cible).toBe('motion');
  });

  it("distingue le sous-amendement de l'amendement qu'il porte", () => {
    expect(cible('Je mets aux voix le sous-amendement no 52.')).toEqual({
      cible: 'sous-amendement',
      numeros: ['52'],
    });
    expect(cible('Je mets aux voix les amendements identiques nos 255 et 286.')).toEqual({
      cible: 'amendement',
      numeros: ['255', '286'],
    });
  });

  it("lit le rang de l'article, « unique » compris", () => {
    expect(cible('Je mets aux voix l’article unique de la proposition de loi.')).toEqual({
      cible: 'article',
      numeros: ['unique'],
    });
    expect(cible('Je mets aux voix l’article 4 bis, tel qu’il a été amendé.')).toEqual({
      cible: 'article',
      numeros: ['4 bis'],
    });
  });

  it('range à part ce qui ne porte pas sur le texte', () => {
    expect(cible('Je mets aux voix la demande de suspension de séance.')?.cible).toBe('autre');
  });

  it("ne lit rien dans une phrase qui n'annonce pas de vote", () => {
    expect(cible('La parole est à M. Yannick Monnet.')).toBeNull();
  });
});

// Reproduit la structure de l'archive de la 15e législature : la proclamation
// du scrutin est portée par un élément <vote>, non par un <paragraphe>, son
// texte vit dans <texteBrut> avec des <br/> en guise de retours à la ligne, et
// le compte rendu ne déclare pas de <seanceRef>.
const SEANCE_15E = `<?xml version='1.0' encoding='UTF-8'?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L15S2017E1N009</uid>
  <metadonnees>
    <dateSeance>20170712150000000</dateSeance>
    <legislature>15</legislature>
  </metadonnees>
  <contenu>
    <point nivpoint="2" code_grammaire="DISC_ARTICLES_1_1" bibard=" (n[[o]]&#160;19)" art=" 3">
      <paragraphe ordre_absolu_seance="912" id_acteur="PA793174" code_grammaire="PAROLE_GENERIQUE" id_syceron="989390" valeur="">
        <orateurs><orateur><nom>M. Jean-Louis Bourlanges</nom><id>793174</id><qualite/></orateur></orateurs>
        <texte>Cet amendement n[[o]]&#160;466 me paraît essentiel.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="914" id_acteur="PA720746" code_grammaire="SCRUT_ADTS_1_6" id_syceron="989396" valeur="466">
        <orateurs><orateur><nom>M. le président</nom><id>720746</id><qualite/></orateur></orateurs>
        <texte>Je mets aux voix l'amendement n[[o]]&#160;466.</texte>
      </paragraphe>
      <vote id_acteur="PA720746" code_grammaire="SCRUT_ADTS_1_8" sens="Résultat du scrutin" art=" 3" adt="466" id_syceron="989398" valeur="">
        <orateurs><orateur><nom>M. le président</nom><id>720746</id><qualite/></orateur></orateurs>
        <texteBrut>Voici le résultat du scrutin :<br/>Nombre de votants 116<br/>Nombre de suffrages exprimés 114<br/>Majorité absolue 58<br/>Pour l[[o]]adoption 12<br/>Contre 102</texteBrut>
        <resultatVote>
          <annonceResultatVote>Voici le résultat du scrutin :</annonceResultatVote>
          <nombreVotants><libelle>Nombre de votants</libelle><valeur>116</valeur></nombreVotants>
        </resultatVote>
      </vote>
    </point>
  </contenu>
</compteRendu>`;

describe('proclamations portées par <vote> (archive de la 15e législature)', () => {
  it('relève la mise aux voix alors que le résultat vit hors des paragraphes', () => {
    const seance = parseCompteRendu(SEANCE_15E);
    expect(seance).not.toBeNull();
    expect(seance!.votes).toHaveLength(1);
    expect(seance!.votes[0]!.resultat).toEqual({
      votants: 116,
      exprimes: 114,
      pour: 12,
      contre: 102,
    });
  });

  it('situe le vote au rang de son annonce, la proclamation n’en portant pas', () => {
    const seance = parseCompteRendu(SEANCE_15E);
    expect(seance!.votes[0]!.ordreAbsolu).toBe(914);
    expect(seance!.votes[0]!.numeros).toEqual(['466']);
  });

  it('sépare les lignes du décompte, que les <br/> colleraient sinon', () => {
    const seance = parseCompteRendu(SEANCE_15E);
    // « 116Nombre » au lieu de « 116 Nombre » si les <br/> disparaissaient.
    expect(seance!.votes[0]!.resultat!.votants).toBe(116);
  });

  it('ne fait pas des proclamations des prises de parole supplémentaires', () => {
    const seance = parseCompteRendu(SEANCE_15E);
    // Le <vote> ne porte pas `ordre_absolu_seance` : il ne peut pas être situé
    // dans la séance, donc il n'entre pas dans le fil du débat.
    expect(seance!.prises.map((p) => p.ordreAbsolu)).toEqual([912, 914]);
  });

  it('ne déclare aucune séance quand l’archive n’en nomme pas', () => {
    expect(parseCompteRendu(SEANCE_15E)!.seanceRef).toBeNull();
  });
});

// La séquence du scrutin 9054 (22 octobre 2026) : deux amendements votés à main
// levée, que seule la ligne de leur sort clôt, puis celui mis au scrutin public.
const SEANCE_MAINS_LEVEES = `<?xml version='1.0' encoding='UTF-8'?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L17S2027O1N038</uid>
  <seanceRef>RUANR5L17S2027IDS30958</seanceRef>
  <metadonnees>
    <dateSeance>20261022213000000</dateSeance>
    <legislature>17</legislature>
  </metadonnees>
  <contenu>
    <point nivpoint="3" code_grammaire="DISC_ARTICLES_2_4" art=" Après 8" bibard=" (n[[o]]&#160;1907)">
      <paragraphe ordre_absolu_seance="343" code_grammaire="REJET_ADT" id_syceron="1" valeur=" 2235">
        <texte>(L’amendement n[[o]]&#160;2235 n’est pas adopté.)</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="345" id_acteur="PA841717" code_grammaire="DISC_ARTICLES_3_4_1" id_syceron="2" adt=" 2206">
        <orateurs><orateur><nom>Mme Sandrine Runel</nom><id>841717</id><qualite/></orateur></orateurs>
        <texte>Je vais faire plaisir au rapporteur général car il ne s’agit pas d’une taxe.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="365" code_grammaire="REJET_ADT" id_syceron="3" valeur=" 2206">
        <texte>(L’amendement n[[o]]&#160;2206 n’est pas adopté.)</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="372" code_grammaire="REJET_ADT" id_syceron="4" valeur=" 831">
        <texte>(L’amendement n[[o]]&#160;831, repoussé par le gouvernement, n’est pas adopté.)</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="374" id_acteur="PA794154" code_grammaire="DISC_ARTICLES_3_4_1" id_syceron="5" adt=" 1536">
        <orateurs><orateur><nom>M. Jean-Claude Raux</nom><id>794154</id><qualite/></orateur></orateurs>
        <texte>Grâce à notre collègue Nicolas Thierry, nous devrions enfin connaître une génération sans tabac.</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="380" id_acteur="PA642847" code_grammaire="PAROLE_GENERIQUE" id_syceron="6">
        <orateurs><orateur><nom>M. Thibault Bazin</nom><id>642847</id><qualite>rapporteur général</qualite></orateur></orateurs>
        <texte>(L’amendement no 1536 n’est pas sans intérêt), mais avis défavorable.</texte>
      </paragraphe>
    </point>
  </contenu>
</compteRendu>`;

describe('sorts des amendements votés à main levée', () => {
  it('relève le rang de chaque ligne qui clôt l’examen d’un amendement', () => {
    expect(parseCompteRendu(SEANCE_MAINS_LEVEES)?.sortsDAmendements).toEqual([343, 365, 372]);
  });

  it('ne prend jamais une prise de parole pour un sort, même entre parenthèses', () => {
    expect(parseCompteRendu(SEANCE_MAINS_LEVEES)?.sortsDAmendements).not.toContain(380);
  });

  it.each([
    '(L’amendement no 831 n’est pas adopté.)',
    "(L'amendement no 53 est adopté ; en conséquence, les amendements nos 14 et 15 tombent.)",
    '(Les amendements identiques nos 22, 37 et 48 ne sont pas adoptés.)',
    '(Le sous-amendement no 858 est retiré.)',
    '(Les sous-amendements identiques nos 2403 et 2431 ne sont pas adoptés.)',
    '(Après une épreuve à main levée déclarée douteuse, l’amendement no 181, mis aux voix par assis et levé, n’est pas adopté.)',
  ])('reconnaît « %s »', (texte) => {
    expect(estSortDAmendement(texte)).toBe(true);
  });

  it.each([
    '(Le vote à main levée n’ayant pas été concluant, il est procédé à un scrutin public.)',
    '(L’article 8 est adopté.)',
    '(La motion de rejet préalable, mise aux voix, n’est pas adoptée.)',
    'L’amendement no 831 est défendu.',
  ])('ignore « %s »', (texte) => {
    expect(estSortDAmendement(texte)).toBe(false);
  });
});

// CRSANR5L15S2020O1N002 (1er octobre 2019), extrait réel : `ordre_absolu_seance`
// ne suit pas le document. La réponse d'Élisabeth Borne porte 303 et 305,
// l'interruption qui la suit 432, la réplique d'Orphelin 434, puis la question
// suivante repart de 1.
const SEANCE_15E_DESORDONNEE = `<?xml version="1.0" encoding="UTF-8"?>
<compteRendu xmlns="http://schemas.assemblee-nationale.fr/referentiel">
  <uid>CRSANR5L15S2020O1N002</uid>
  <metadonnees>
    <dateSeance>20191001150000000</dateSeance>
    <legislature>15</legislature>
  </metadonnees>
  <contenu>
    <point nivpoint="1" code_grammaire="QG_1_1">
      <paragraphe ordre_absolu_seance="297" id_acteur="PA720278" code_grammaire="QG_2_5" id_syceron="1840600">
        <orateurs><orateur><nom>M. Matthieu Orphelin</nom><id>720278</id><qualite/></orateur></orateurs>
        <texte>Madame la ministre de la transition écologique et solidaire, si le projet de loi de finances pour 2020…</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="303" id_acteur="PA717161" code_grammaire="QG_2_5" id_syceron="1840442">
        <orateurs><orateur><nom>Mme Élisabeth Borne</nom><id>717161</id><qualite>ministre de la transition écologique et solidaire</qualite></orateur></orateurs>
        <texte>Monsieur Orphelin, comme le Président de la République et le Premier ministre l'avaient annoncé…</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="305" id_acteur="PA717161" code_grammaire="QG_2_5" id_syceron="1840443">
        <orateurs><orateur><nom>Mme Élisabeth Borne</nom><id>717161</id><qualite>ministre</qualite></orateur></orateurs>
        <texte>Nous ne pourrons pas faire le tour du débat budgétaire en deux minutes…</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="432" id_acteur="PA719578" code_grammaire="INTERRUPTION_1_10" id_syceron="1840700">
        <orateurs><orateur><nom>M. Loïc Prud'homme</nom><id>719578</id><qualite/></orateur></orateurs>
        <texte>Les suppressions d'emploi augmentent !</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="434" id_acteur="PA720278" code_grammaire="QG_2_5" id_syceron="1840701">
        <orateurs><orateur><nom>M. Matthieu Orphelin</nom><id>720278</id><qualite/></orateur></orateurs>
        <texte>Si l'on veut faire plus pour la rénovation énergétique, il faudra y consacrer davantage de moyens…</texte>
      </paragraphe>
      <paragraphe ordre_absolu_seance="1" id_acteur="PA606171" code_grammaire="QG_2_5" id_syceron="1840455">
        <orateurs><orateur><nom>M. le président</nom><id>606171</id><qualite/></orateur></orateurs>
        <texte>La parole est à Mme Brigitte Kuster.</texte>
      </paragraphe>
    </point>
  </contenu>
</compteRendu>`;

describe('ordre de lecture', () => {
  it('un attribut qui ne suit pas le document : chaque paragraphe prend son rang dans le document', () => {
    const seance = parseCompteRendu(SEANCE_15E_DESORDONNEE);
    expect(seance?.prises.map((p) => [p.sourceUid, p.ordreAbsolu])).toEqual([
      ['1840600', 1],
      ['1840442', 2],
      ['1840443', 3],
      ['1840700', 4],
      ['1840701', 5],
      ['1840455', 6],
    ]);
  });

  it('un attribut croissant est gardé tel quel, trous compris', () => {
    const p = [{ ordreAbsolu: 520 }, { ordreAbsolu: Number.NaN }, { ordreAbsolu: 521 }, { ordreAbsolu: 600 }];
    expect(ordreDeLecture(p)).toBe(false);
    expect(p.map((x) => x.ordreAbsolu)).toEqual([520, Number.NaN, 521, 600]);
  });

  it('un rang répété est un désordre ; un élément sans rang le reste', () => {
    const p = [{ ordreAbsolu: 291 }, { ordreAbsolu: 291 }, { ordreAbsolu: Number.NaN }, { ordreAbsolu: 292 }];
    expect(ordreDeLecture(p)).toBe(true);
    expect(p.map((x) => x.ordreAbsolu)).toEqual([1, 2, Number.NaN, 3]);
  });
});
