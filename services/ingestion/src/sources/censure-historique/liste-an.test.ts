import { describe, expect, it } from 'vitest';
import {
  dateListe,
  lireBilanEngagements,
  lireBilanMotionsSpontanees,
  lireEngagements,
  lireMotionsSpontanees,
  numeroLegislature,
  prenomNom,
} from './liste-an';

const tableEngagements = (titre: string, lignes: string): string => `
<p style="text-align:center;"><strong>${titre}</strong></p>
<table class="table"><tbody>
<tr><td rowspan="2"><strong>Gouvernement</strong></td><td rowspan="2"><strong>Projet de loi</strong></td><td rowspan="2"><strong>Date d'engagement</strong><br><strong>&nbsp;de la responsabilité</strong></td><td rowspan="2"><strong>Date de dépôt de la</strong><br><strong>&nbsp;motion de censure</strong></td><td rowspan="2"><strong>Date du vote de la</strong><br><strong>&nbsp;motion de censure</strong></td><td colspan="2"><strong>Suffrages</strong></td></tr>
<tr><td><strong>Requis</strong></td><td><strong>Obtenus</strong></td></tr>
${lignes}
</tbody></table>`;

const bilanEngagements = (lignes: string): string => `
<h2 id="par_premier_ministre"><strong>Bilan par Premier ministre</strong></h2>
<table class="table"><tbody>
<tr><td><strong>Premier ministre</strong></td><td><strong>Nombre d'engagements de responsabilité</strong></td><td><strong>Nombre de textes concernés</strong></td><td><strong>Nombre de motions de censure</strong></td></tr>
${lignes}
<tr><td><strong>Total</strong></td><td><strong>124</strong></td><td><strong>63</strong></td><td><strong>103</strong></td></tr>
</tbody></table>`;

const tableMotionsSpontanees = (titre: string, lignes: string): string => `
<p style="text-align:center;"><strong>${titre}</strong></p>
<table class="table"><tbody>
<tr><td><strong>Dépôt</strong></td><td><strong>Auteurs</strong></td><td><strong>Interpellations</strong><br><strong>&nbsp;(art. 156</strong><br><strong>&nbsp;Règlement AN)</strong></td><td><strong>Objet</strong></td><td><strong>Date du vote</strong></td><td><strong>Majorité</strong><br><strong>&nbsp;requise</strong></td><td><strong>Pour</strong></td></tr>
${lignes}
</tbody></table>`;

const bilanMotionsSpontanees = (lignes: string): string => `
<h2 id="par_premier_ministre"><strong>Bilan par Premier ministre</strong></h2>
<table class="table"><tbody>
<tr><td><strong>Premier ministre</strong></td><td><strong>Nombre de motions de censure "spontanées"</strong></td></tr>
${lignes}
<tr><td><strong>Total</strong></td><td><strong>72</strong></td></tr>
</tbody></table>`;

describe('dateListe', () => {
  it('convertit une date jj.mm.aaaa en ISO', () => {
    expect(dateListe('17.11.1979')).toBe('1979-11-17');
    expect(dateListe('5.02.2025')).toBe('2025-02-05');
  });

  it('rend null pour une date impossible ou un texte sans date', () => {
    expect(dateListe('31.02.2020')).toBeNull();
    expect(dateListe('Pas de vote')).toBeNull();
  });
});

describe('numeroLegislature', () => {
  it('lit les titres de législature en chiffres romains', () => {
    expect(numeroLegislature('Ière législature')).toBe(1);
    expect(numeroLegislature('XIVème législature')).toBe(14);
    expect(numeroLegislature('XVIIème législature')).toBe(17);
  });

  it('rend null pour un texte quelconque', () => {
    expect(numeroLegislature('Bilan par Premier ministre')).toBeNull();
  });
});

describe('prenomNom', () => {
  it('inverse Nom Prénom (Grp.) et retire le groupe', () => {
    expect(prenomNom('Bayou Raoul (Soc.)')).toBe('Raoul Bayou');
    expect(prenomNom('Le Pen Jean-Marie (FN)')).toBe('Jean-Marie Le Pen');
    expect(prenomNom("d'Ornano Michel (UDF)")).toBe("Michel d'Ornano");
  });

  it('conserve Prénom Nom sans étiquette et normalise les espaces insécables', () => {
    expect(prenomNom('Mathilde Panot')).toBe('Mathilde Panot');
    expect(prenomNom('Mathilde\u00A0Panot')).toBe('Mathilde Panot');
  });
});

describe('lireEngagements', () => {
  it('lit une ligne Debré réelle avec séance de la veille', () => {
    const html = tableEngagements(
      'Ière législature',
      '<tr><td>Debré</td><td>Loi de finances pour 1960</td><td>25.11.1959<br>(séance du 24)</td><td>25.11.1959</td><td>27.11.1959</td><td>277</td><td>109</td></tr>',
    );

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 1,
        rang: 0,
        premierMinistre: 'Debré',
        texteLignes: ['Loi de finances pour 1960'],
        texteTitre: 'Loi de finances pour 1960',
        date: '1959-11-25',
        seance: '1959-11-24',
        motions: [
          { dateDepot: '1959-11-25', dateVote: '1959-11-27', requis: 277, obtenus: 109 },
        ],
        anomalies: [],
      },
    ]);
  });

  it('apparie deux motions par position et joint les lignes du projet de loi', () => {
    const html = tableEngagements(
      'VIème législature',
      '<tr><td>Barre</td><td>Loi de finances pour 1980<br>Texte de la CMP</td><td>13.12.1979</td><td>14.12.1979<br>14.12.1979</td><td>17.12.1979<br>17.12.1979</td><td>246<br>246</td><td>197<br>196</td></tr>',
    );

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 6,
        rang: 0,
        premierMinistre: 'Barre',
        texteLignes: ['Loi de finances pour 1980', 'Texte de la CMP'],
        texteTitre: 'Loi de finances pour 1980 Texte de la CMP',
        date: '1979-12-13',
        seance: null,
        motions: [
          { dateDepot: '1979-12-14', dateVote: '1979-12-17', requis: 246, obtenus: 197 },
          { dateDepot: '1979-12-14', dateVote: '1979-12-17', requis: 246, obtenus: 196 },
        ],
        anomalies: [],
      },
    ]);
  });

  it('rend une liste de motions vide quand les cellules valent &nbsp;', () => {
    const html = tableEngagements(
      'Ière législature',
      '<tr><td>Pompidou</td><td>Loi de finances rectificative pour 1962<br>2ème lecture</td><td>23.07.1962</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>',
    );

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 1,
        rang: 0,
        premierMinistre: 'Pompidou',
        texteLignes: ['Loi de finances rectificative pour 1962', '2ème lecture'],
        texteTitre: 'Loi de finances rectificative pour 1962 2ème lecture',
        date: '1962-07-23',
        seance: null,
        motions: [],
        anomalies: [],
      },
    ]);
  });

  it('rattache une séance ouverte la veille au mois précédent', () => {
    const html = tableEngagements(
      'IXème législature',
      '<tr><td>Rocard</td><td>Loi de finances rectificative pour 1990</td><td>01.12.1990<br>(séance du 30)</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>',
    );

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 9,
        rang: 0,
        premierMinistre: 'Rocard',
        texteLignes: ['Loi de finances rectificative pour 1990'],
        texteTitre: 'Loi de finances rectificative pour 1990',
        date: '1990-12-01',
        seance: '1990-11-30',
        motions: [],
        anomalies: [],
      },
    ]);
  });

  it('ignore une table Néant', () => {
    const html = [
      tableEngagements('XIIIème législature', '<tr><td colspan="7">Néant</td></tr>'),
      tableEngagements(
        'XIVème législature',
        '<tr><td>Valls</td><td>Croissance et activité<br>1ère lecture</td><td>17.02.2015</td><td>17.02.2015</td><td>19.02.2015</td><td>289</td><td>234</td></tr>',
      ),
    ].join('');

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 14,
        rang: 0,
        premierMinistre: 'Valls',
        texteLignes: ['Croissance et activité', '1ère lecture'],
        texteTitre: 'Croissance et activité 1ère lecture',
        date: '2015-02-17',
        seance: null,
        motions: [
          { dateDepot: '2015-02-17', dateVote: '2015-02-19', requis: 289, obtenus: 234 },
        ],
        anomalies: [],
      },
    ]);
  });

  it('consigne une anomalie sans exception sur la ligne Barnier avec Pas de vote et -', () => {
    const html = tableEngagements(
      'XVIIème législature',
      '<tr><td>Barnier</td><td>Projet de loi de financement de la sécurité sociale pour 2025 (ensemble du texte) - Commission mixte paritaire</td><td>02.12.2024</td><td>02.12.2024<br>02.12.2024</td><td><p>04.12.2024</p><p>Pas de vote</p></td><td>288<br>-</td><td>331<br>-</td></tr>',
    );

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 17,
        rang: 0,
        premierMinistre: 'Barnier',
        texteLignes: ['Projet de loi de financement de la sécurité sociale pour 2025 (ensemble du texte) - Commission mixte paritaire'],
        texteTitre: 'Projet de loi de financement de la sécurité sociale pour 2025 (ensemble du texte) - Commission mixte paritaire',
        date: '2024-12-02',
        seance: null,
        motions: [
          { dateDepot: '2024-12-02', dateVote: '2024-12-04', requis: 288, obtenus: 331 },
          { dateDepot: '2024-12-02', dateVote: null, requis: null, obtenus: null },
        ],
        anomalies: ['motion 2 : pas de vote'],
      },
    ]);
  });

  it('consigne une anomalie pour 2 dépôts et 1 vote', () => {
    const html = tableEngagements(
      'XVIème législature',
      '<tr><td>Borne</td><td>Projet de loi de finances pour 2024 (1ère partie) - Première lecture</td><td>18.10.2023</td><td>18.10.2023<br>18.10.2023</td><td>20.10.2023</td><td><p>289</p><p>289</p></td><td><p>89</p><p>219</p></td></tr>',
    );

    expect(lireEngagements(html)).toEqual([
      {
        legislature: 16,
        rang: 0,
        premierMinistre: 'Borne',
        texteLignes: ['Projet de loi de finances pour 2024 (1ère partie) - Première lecture'],
        texteTitre: 'Projet de loi de finances pour 2024 (1ère partie) - Première lecture',
        date: '2023-10-18',
        seance: null,
        motions: [
          { dateDepot: '2023-10-18', dateVote: '2023-10-20', requis: 289, obtenus: 89 },
          { dateDepot: '2023-10-18', dateVote: null, requis: 289, obtenus: 219 },
        ],
        anomalies: ['nombres de valeurs différents : 2 dépôt(s), 1 vote(s), 2 requis, 2 obtenus'],
      },
    ]);
  });

  it('ne lit jamais le bilan comme des engagements et lireBilanEngagements le lit séparément', () => {
    const html = [
      tableEngagements(
        'Ière législature',
        '<tr><td>Debré</td><td>Loi de finances pour 1960</td><td>25.11.1959<br>(séance du 24)</td><td>25.11.1959</td><td>27.11.1959</td><td>277</td><td>109</td></tr>',
      ),
      bilanEngagements('<tr><td>Raymond Barre<br>(1976-1981)</td><td>8</td><td>5</td><td>13</td></tr>'),
    ].join('');

    expect(lireEngagements(html)).toHaveLength(1);
    expect(lireBilanEngagements(html)).toEqual([
      { premierMinistre: 'Raymond Barre', engagements: 8, textes: 5, motions: 13 },
    ]);
  });

  it('lève une exception sur une page sans aucune ligne de données', () => {
    expect(() => lireEngagements('<html><body><p>Page vide</p></body></html>')).toThrow(/aucune ligne de données/);
    expect(() => lireEngagements(tableEngagements('XIIIème législature', '<tr><td colspan="7">Néant</td></tr>'))).toThrow(/aucune ligne de données/);
  });
});

describe('lireMotionsSpontanees', () => {
  it('lit une ligne réelle de 1960 (Bayou)', () => {
    const html = tableMotionsSpontanees(
      'Ière législature',
      "<tr><td>28.04.1960</td><td>Bayou Raoul (Soc.)<br>et 56 membres</td><td>&nbsp;</td><td>Refus de convocation de l'AN<br>(crise agricole)<br>(Michel Debré)</td><td>05.05.1960</td><td>276</td><td>122</td></tr>",
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 1,
        rang: 0,
        dateDepot: '1960-04-28',
        auteursBruts: 'Bayou Raoul (Soc.) et 56 membres',
        premierSignataire: 'Raoul Bayou',
        nombreSignataires: 57,
        interpellations: null,
        objet: "Refus de convocation de l'AN (crise agricole)",
        premierMinistre: 'Michel Debré',
        dateVote: '1960-05-05',
        majoriteRequise: 276,
        pour: 122,
        marqueeAdoptee: false,
        anomalies: [],
      },
    ]);
  });

  it('lit la ligne réelle adoptée de 1962', () => {
    const html = tableMotionsSpontanees(
      'Ière législature',
      '<tr><td>02.10.1962</td><td>Reynaud Paul (IPAS)<br>et 52 membres</td><td>&nbsp;</td><td>Élection du Président de la République<br>(Georges Pompidou)</td><td>04.10.1962</td><td>241</td><td><strong>280</strong><br><strong>&nbsp;adoptée</strong></td></tr>',
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 1,
        rang: 0,
        dateDepot: '1962-10-02',
        auteursBruts: 'Reynaud Paul (IPAS) et 52 membres',
        premierSignataire: 'Paul Reynaud',
        nombreSignataires: 53,
        interpellations: null,
        objet: 'Élection du Président de la République',
        premierMinistre: 'Georges Pompidou',
        dateVote: '1962-10-04',
        majoriteRequise: 241,
        pour: 280,
        marqueeAdoptee: true,
        anomalies: [],
      },
    ]);
  });

  it('compte plusieurs auteurs nommés avec et N membres', () => {
    const html = tableMotionsSpontanees(
      'XIIIème législature',
      '<tr><td>03.04.2008</td><td>Ayrault Jean-Marc (SRC)<br>Hollande François (SRC)<br>et 226 membres</td><td>&nbsp;</td><td>Politique étrangère du Gouvernement<br>(François Fillon)</td><td>08.04.2008</td><td>288</td><td>227</td></tr>',
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 13,
        rang: 0,
        dateDepot: '2008-04-03',
        auteursBruts: 'Ayrault Jean-Marc (SRC) Hollande François (SRC) et 226 membres',
        premierSignataire: 'Jean-Marc Ayrault',
        nombreSignataires: 228,
        interpellations: null,
        objet: 'Politique étrangère du Gouvernement',
        premierMinistre: 'François Fillon',
        dateVote: '2008-04-08',
        majoriteRequise: 288,
        pour: 227,
        marqueeAdoptee: false,
        anomalies: [],
      },
    ]);
  });

  it('lit un auteur sous forme de groupe parlementaire', () => {
    const html = tableMotionsSpontanees(
      'Vème législature',
      '<tr><td>05.10.1973</td><td>Groupe socialiste<br>(49 membres)</td><td>&nbsp;</td><td>Politique générale<br>(Pierre Messmer)</td><td>09.10.1973</td><td>246</td><td>181</td></tr>',
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 5,
        rang: 0,
        dateDepot: '1973-10-05',
        auteursBruts: 'Groupe socialiste (49 membres)',
        premierSignataire: null,
        nombreSignataires: 49,
        interpellations: null,
        objet: 'Politique générale',
        premierMinistre: 'Pierre Messmer',
        dateVote: '1973-10-09',
        majoriteRequise: 246,
        pour: 181,
        marqueeAdoptee: false,
        anomalies: [],
      },
    ]);
  });

  it('lit les auteurs récents séparés par virgules avec espace insécable', () => {
    const html = tableMotionsSpontanees(
      'XVIIème législature',
      "<tr><td>04.10.2024</td><td>Boris Vallaud, Mathilde&nbsp;Panot, Cyrielle Chatelain, André Chassaigne et 188 membres de l'Assemblée</td><td>&nbsp;</td><td>Politique générale du Gouvernement<br>(Michel Barnier)</td><td>08.10.2024</td><td>289</td><td>197</td></tr>",
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 17,
        rang: 0,
        dateDepot: '2024-10-04',
        auteursBruts: "Boris Vallaud, Mathilde Panot, Cyrielle Chatelain, André Chassaigne et 188 membres de l'Assemblée",
        premierSignataire: 'Boris Vallaud',
        nombreSignataires: 192,
        interpellations: null,
        objet: 'Politique générale du Gouvernement',
        premierMinistre: 'Michel Barnier',
        dateVote: '2024-10-08',
        majoriteRequise: 289,
        pour: 197,
        marqueeAdoptee: false,
        anomalies: [],
      },
    ]);
  });

  it('consigne une anomalie si le Premier ministre est absent de l’objet', () => {
    const html = tableMotionsSpontanees(
      'XVIème législature',
      [
        "<tr><td>15.02.2023</td><td>Mme Marine Le Pen et 87 membres de l'Assemblée</td><td>&nbsp;</td><td>Politique générale du Gouvernement</td><td>17.02.2023</td><td>287</td><td>89</td></tr>",
        "<tr><td>15.02.2023</td><td>Mme Marine Le Pen et 87 membres de l'Assemblée</td><td>&nbsp;</td><td>&nbsp;</td><td>17.02.2023</td><td>287</td><td>89</td></tr>",
      ].join(''),
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 16,
        rang: 0,
        dateDepot: '2023-02-15',
        auteursBruts: "Mme Marine Le Pen et 87 membres de l'Assemblée",
        premierSignataire: 'Marine Le Pen',
        nombreSignataires: 88,
        interpellations: null,
        objet: 'Politique générale du Gouvernement',
        premierMinistre: null,
        dateVote: '2023-02-17',
        majoriteRequise: 287,
        pour: 89,
        marqueeAdoptee: false,
        anomalies: ["Premier ministre absent de l'objet"],
      },
      {
        legislature: 16,
        rang: 1,
        dateDepot: '2023-02-15',
        auteursBruts: "Mme Marine Le Pen et 87 membres de l'Assemblée",
        premierSignataire: 'Marine Le Pen',
        nombreSignataires: 88,
        interpellations: null,
        objet: null,
        premierMinistre: null,
        dateVote: '2023-02-17',
        majoriteRequise: 287,
        pour: 89,
        marqueeAdoptee: false,
        anomalies: ['objet et Premier ministre absents'],
      },
    ]);
  });

  it('conserve les interpellations', () => {
    const html = tableMotionsSpontanees(
      'VIIème législature',
      '<tr><td>08.09.1981</td><td>Labbé Claude (RPR)<br>et 58 membres</td><td>Labbé Claude</td><td>Politique générale du Gouvernement<br>(Pierre Mauroy)</td><td>15.09.1981</td><td>246</td><td>154</td></tr>',
    );

    expect(lireMotionsSpontanees(html)).toEqual([
      {
        legislature: 7,
        rang: 0,
        dateDepot: '1981-09-08',
        auteursBruts: 'Labbé Claude (RPR) et 58 membres',
        premierSignataire: 'Claude Labbé',
        nombreSignataires: 59,
        interpellations: 'Labbé Claude',
        objet: 'Politique générale du Gouvernement',
        premierMinistre: 'Pierre Mauroy',
        dateVote: '1981-09-15',
        majoriteRequise: 246,
        pour: 154,
        marqueeAdoptee: false,
        anomalies: [],
      },
    ]);
  });

  it('lit le bilan par Premier ministre en retirant les années', () => {
    const html = [
      tableMotionsSpontanees(
        'Ière législature',
        "<tr><td>28.04.1960</td><td>Bayou Raoul (Soc.)<br>et 56 membres</td><td>&nbsp;</td><td>Refus de convocation de l'AN<br>(crise agricole)<br>(Michel Debré)</td><td>05.05.1960</td><td>276</td><td>122</td></tr>",
      ),
      bilanMotionsSpontanees('<tr><td>Michel Debré (1959-1962)</td><td>2</td></tr>'),
    ].join('');

    expect(lireMotionsSpontanees(html)).toHaveLength(1);
    expect(lireBilanMotionsSpontanees(html)).toEqual([
      { premierMinistre: 'Michel Debré', motions: 2 },
    ]);
  });

  it('lève une exception sur une page sans aucune ligne de données', () => {
    expect(() => lireMotionsSpontanees('<html><body><p>Page vide</p></body></html>')).toThrow(/aucune ligne de données/);
  });
});
