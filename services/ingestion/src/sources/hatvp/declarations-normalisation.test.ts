import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { parseStringPromise } from 'xml2js';

import { declarationsBrutes, lireDeclarationsXml } from './declarations-client';
import {
  cleNom,
  clesSource,
  dansLePerimetreXml,
  documentPublic,
  joindreContenus,
  LigneInvalide,
  lireDateDepotXml,
  MARQUE_NON_PUBLIE,
  memePersonne,
  normaliserDeclarationXml,
  normaliserLigneListe,
  numeroFichier,
  texte,
  type DeclarationListee,
  type DeclarationXml,
  type LigneListe,
} from './declarations-normalisation';

const ligne = (l: Partial<LigneListe>): LigneListe => ({
  civilite: 'M.', prenom: 'Abdelkader', nom: 'LAHMAR', type_mandat: 'depute', qualite: 'Député du Rhône',
  type_document: 'dia', departement: '69', date_publication: '2025-06-17', date_depot: '2024-08-04',
  nom_fichier: 'lahmar-abdelkader-dia31320-depute-69.pdf', url_dossier: '/pages_nominatives/lahmar-abdelkader-27452',
  statut_publication: 'Livrée', id_origine: '841729', ...l,
});

describe('cleNom', () => {
  it('ignore accents, casse, ponctuation et la précision des homonymes', () => {
    expect(cleNom('MARTIN (ALPES-MARITIMES)')).toBe('martin');
    expect(cleNom('Le Hénanff')).toBe(cleNom('LE HÉNANFF'));
    expect(cleNom('Jean-Noël')).toBe('jean noel');
    expect(cleNom('K/BIDI')).toBe('k bidi');
  });
});

describe('normaliserLigneListe', () => {
  it('garde députés, sénateurs et membres du Gouvernement, rien d’autre', () => {
    expect(normaliserLigneListe(ligne({ type_mandat: 'commune' }))).toBeNull();
    expect(normaliserLigneListe(ligne({ type_mandat: 'europe' }))).toBeNull();
    expect(normaliserLigneListe(ligne({}))?.typeMandat).toBe('depute');
  });

  it('lit l’identifiant AN et le matricule Sénat', () => {
    expect(normaliserLigneListe(ligne({}))?.identifiantParlementaire).toBe('PA841729');
    expect(normaliserLigneListe(ligne({ type_mandat: 'senateur', id_origine: '21077M' }))?.identifiantParlementaire).toBe('21077M');
    expect(normaliserLigneListe(ligne({ id_origine: '' }))?.identifiantParlementaire).toBeNull();
    expect(() => normaliserLigneListe(ligne({ id_origine: 'PA12' }))).toThrow(LigneInvalide);
  });

  it('refuse une ligne sans page, un type inconnu, une date illisible', () => {
    expect(() => normaliserLigneListe(ligne({ url_dossier: '' }))).toThrow(LigneInvalide);
    expect(() => normaliserLigneListe(ligne({ type_document: 'xyz' }))).toThrow(LigneInvalide);
    expect(() => normaliserLigneListe(ligne({ date_depot: '04/08/2024' }))).toThrow(LigneInvalide);
  });
});

describe('documentPublic', () => {
  const l = { typeMandat: 'depute', typeDocument: 'dia', statut: 'Livrée', nomFichier: 'x-dia1-depute-69.pdf' };
  it('donne le PDF d’une déclaration livrée', () => {
    expect(documentPublic(l)).toBe('x-dia1-depute-69.pdf');
  });
  it('jamais le patrimoine d’un parlementaire : consultable en préfecture seulement (LO 135-2)', () => {
    for (const typeDocument of ['dsp', 'dspm', 'dspfm']) {
      expect(documentPublic({ ...l, typeDocument })).toBeNull();
      expect(documentPublic({ ...l, typeMandat: 'senateur', typeDocument })).toBeNull();
    }
  });
  it('le patrimoine d’un ministre, publié par la HATVP (loi 2013-907, art. 5)', () => {
    expect(documentPublic({ ...l, typeMandat: 'gouvernement', typeDocument: 'dsp' })).toBe('x-dia1-depute-69.pdf');
  });
  it('rien tant que la déclaration n’est pas livrée', () => {
    expect(documentPublic({ ...l, statut: 'En cours' })).toBeNull();
    expect(documentPublic({ ...l, nomFichier: null })).toBeNull();
  });
});

describe('clesSource', () => {
  it('le nom du fichier, sinon type, date et rang parmi les lignes identiques', () => {
    const base = normaliserLigneListe(ligne({ type_mandat: 'senateur', id_origine: '', type_document: 'diam', date_depot: '2026-11-12', nom_fichier: '', statut_publication: 'Déclaration déposée - publication à venir', date_publication: '' }))!;
    const publiee = normaliserLigneListe(ligne({}))!;
    expect(clesSource([base, publiee, base])).toEqual(['senateur|diam|2026-11-12|1', 'lahmar-abdelkader-dia31320-depute-69.pdf', 'senateur|diam|2026-11-12|2']);
  });
});

describe('texte', () => {
  it('réduit les blancs de mise en page autour de la marque, garde les retours à la ligne', () => {
    expect(texte('SCEA \n        [Données non publiées]\n    ')).toBe(`SCEA ${MARQUE_NON_PUBLIE}`);
    expect(texte('ligne 1\n   ligne 2')).toBe('ligne 1\nligne 2');
    expect(texte('   ')).toBeNull();
    expect(texte(undefined)).toBeNull();
  });
});

const XML_DIA = `<declaration>
  <dateDepot>29/11/2024 18:54:22</dateDepot>
  <uuid>40c65083-094f-4170-9e21-b9c95f4390d6</uuid>
  <general>
    <typeDeclaration><id>DIA</id><label>Déclaration d'intérêts et d'activités</label></typeDeclaration>
    <qualiteMandat><codTypeMandatFichier>depute</codTypeMandatFichier></qualiteMandat>
    <declarant><civilite>Mme</civilite><nom>ABADIE-AMIEL</nom><prenom>AUDREY</prenom>
      <email>
            [Données non publiées]
        </email><dateNaissance>16/11/1974</dateNaissance></declarant>
  </general>
  <activConsultantDto><neant>true</neant></activConsultantDto>
  <activProfCinqDerniereDto><items><items><motif><id>CREATION</id><label/></motif>
    <commentaire>Fonction exercée du 20 Mai au 4 Juillet 2022
        [Données non publiées]
    </commentaire>
    <description>Ministre des Solidarités</description><employeur>MINISTERE</employeur>
    <remuneration><brutNet>Net</brutNet><montant><montant><annee>2022</annee><montant>10 312</montant></montant></montant></remuneration>
    <dateDebut>05/2022</dateDebut><dateFin>07/2022</dateFin></items></items><neant>false</neant></activProfCinqDerniereDto>
  <activProfConjointDto><items><items><motif><id>CREATION</id><label/></motif><commentaire/>
    <nomConjoint>
            [Données non publiées]
        </nomConjoint><employeurConjoint>CENTRE HOSPITALIER</employeurConjoint><activiteProf>Infirmière</activiteProf></items></items><neant>false</neant></activProfConjointDto>
  <participationFinanciereDto><items><items><motif><id>CREATION</id><label/></motif><commentaire/>
    <nomSociete>Selas Vogel &amp; Vogel</nomSociete><evaluation>2452241</evaluation>
    <remuneration>Salaire net : 227172 € en 2022.</remuneration><capitalDetenu>49</capitalDetenu><nombreParts>1249</nombreParts><actiConseil>Non</actiConseil></items></items><neant>false</neant></participationFinanciereDto>
  <mandatElectifDto><items><items><motif><id>CREATION</id><label/></motif><commentaire/><conservee>true</conservee>
    <descriptionMandat>DEPUTE</descriptionMandat><dateDebut>11/2019</dateDebut><dateFin/></items></items><neant>false</neant></mandatElectifDto>
</declaration>`;

const analyser = async (xml: string) => (await parseStringPromise(xml, { explicitArray: false, explicitRoot: true })) as Record<string, unknown>;

describe('normaliserDeclarationXml', () => {
  it('lit l’en-tête et le contenu d’une déclaration d’intérêts', async () => {
    const d = normaliserDeclarationXml(await analyser(XML_DIA));
    expect(d).toMatchObject({
      uuid: '40c65083-094f-4170-9e21-b9c95f4390d6', famille: 'dia', typeMandat: 'depute',
      dateDepot: '2024-11-29', horodatage: '2024-11-29T18:54:22', nom: 'ABADIE-AMIEL', prenom: 'AUDREY',
    });
    const s = d.contenu!.sections;
    expect(s.activitesConsultant).toEqual({ neant: true, elements: [] });
    expect(s.activitesProfessionnelles.elements[0]).toEqual({
      champs: { description: 'Ministre des Solidarités', employeur: 'MINISTERE', debut: '05/2022', fin: '07/2022' },
      remuneration: { brutNet: 'Net', montants: [{ annee: '2022', montant: '10 312' }], texte: null },
      conservee: null,
      commentaire: `Fonction exercée du 20 Mai au 4 Juillet 2022 ${MARQUE_NON_PUBLIE}`,
    });
    expect(s.participationsFinancieres.elements[0]!.champs.societe).toBe('Selas Vogel & Vogel');
    expect(s.participationsFinancieres.elements[0]!.remuneration).toEqual({ brutNet: null, montants: [], texte: 'Salaire net : 227172 € en 2022.' });
    expect(s.mandatsElectifs.elements[0]).toMatchObject({ conservee: true, champs: { mandat: 'DEPUTE', fin: null } });
    // Sections absentes du XML : ni néant, ni élément
    expect(s.observations).toEqual({ neant: false, elements: [] });
  });

  it('ne reprend jamais le nom du conjoint, que la loi exclut', async () => {
    const d = normaliserDeclarationXml(await analyser(XML_DIA));
    expect(d.contenu!.sections.activitesConjoint.elements[0]!.champs).toEqual({ employeur: 'CENTRE HOSPITALIER', activite: 'Infirmière' });
    expect(JSON.stringify(d.contenu)).not.toContain('nomConjoint');
  });

  it('pas de contenu pour le patrimoine', async () => {
    const d = normaliserDeclarationXml(await analyser(XML_DIA.replace('<id>DIA</id>', '<id>DSP</id>')));
    expect(d.famille).toBe('dsp');
    expect(d.contenu).toBeNull();
  });

  it('refuse une date de dépôt illisible', () => {
    expect(() => lireDateDepotXml('2024-11-29')).toThrow(LigneInvalide);
    expect(lireDateDepotXml('14/01/2026')).toEqual({ jour: '2026-01-14', horodatage: '2026-01-14T00:00:00' });
  });
});

describe('dansLePerimetreXml', () => {
  it('reconnaît le type de mandat sur le texte brut', () => {
    expect(dansLePerimetreXml(XML_DIA)).toBe(true);
    expect(dansLePerimetreXml(XML_DIA.replace('>depute<', '>commune<'))).toBe(false);
  });
});

describe('declarationsBrutes / lireDeclarationsXml', () => {
  it('découpe le fichier déclaration par déclaration, même à cheval sur deux morceaux', async () => {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'hatvp-test-'));
    const fichier = path.join(dossier, 'declarations.xml');
    const remplissage = 'x'.repeat(1 << 20); // force un découpage au milieu d'une déclaration
    fs.writeFileSync(fichier, `<?xml version="1.0"?>\n<declarations>${XML_DIA}<!-- ${remplissage} -->${XML_DIA.replace('>depute<', '>commune<')}${XML_DIA}</declarations>`);
    try {
      const brutes: string[] = [];
      for await (const b of declarationsBrutes(fichier)) brutes.push(b);
      expect(brutes).toHaveLength(3);
      const r = await lireDeclarationsXml(fichier);
      expect(r.total).toBe(3);
      expect(r.declarations).toHaveLength(2);
      expect(r.nbInvalides).toBe(0);
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  });
});

describe('memePersonne', () => {
  it('nom et prénom croisés, dans l’ordre ou inversés', () => {
    expect(memePersonne({ nom: 'MARTIN (ALPES-MARITIMES)', prenom: 'Alexandra' }, { nom: 'Martin', prenom: 'ALEXANDRA' })).toBe(true);
    expect(memePersonne({ nom: 'BARROS', prenom: 'Pierre' }, { nom: 'Pierre', prenom: 'BARROS' })).toBe(true);
    expect(memePersonne({ nom: 'BILONGO', prenom: 'Carlos Martens' }, { nom: 'BILONGO', prenom: 'Martens Carlos' })).toBe(true);
    expect(memePersonne({ nom: 'TANGUY', prenom: 'Liliana' }, { nom: 'TANGUY', prenom: 'Jean-Philippe' })).toBe(false);
    expect(memePersonne({ nom: 'MARTIN', prenom: 'Alexandra' }, { nom: 'MARTIN', prenom: 'Pierre' })).toBe(false);
  });
});

describe('numeroFichier', () => {
  it('lit le numéro d’ordre du fichier', () => {
    expect(numeroFichier('lahmar-abdelkader-dia31320-depute-69.pdf')).toBe(31320);
    expect(numeroFichier('rufo-alice-dsp34866-gouvernement.pdf')).toBe(34866);
    expect(numeroFichier(null)).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('joindreContenus', () => {
  const l = (p: Partial<DeclarationListee>): DeclarationListee => ({
    urlDossier: '/pages_nominatives/x', civilite: null, prenom: 'Charles', nom: 'SITZENSTUHL', typeMandat: 'depute',
    typeDocument: 'diam', qualite: null, departement: null, dateDepot: '2026-04-14', datePublication: '2026-05-01',
    statut: 'Livrée', nomFichier: 'x-diam100-depute-67.pdf', document: 'x-diam100-depute-67.pdf', identifiantParlementaire: null, ...p,
  });
  const x = (p: Partial<DeclarationXml>): DeclarationXml => ({
    uuid: 'u1', famille: 'dia', typeMandat: 'depute', dateDepot: '2026-04-14', horodatage: '2026-04-14T10:00:00',
    nom: 'Sitzenstuhl', prenom: 'Charles', contenu: null, ...p,
  });

  it('même jour d’abord, puis à un jour près (dépôt à cheval sur minuit)', () => {
    const r = joindreContenus([l({})], [x({ uuid: 'veille', dateDepot: '2026-04-13', horodatage: '2026-04-13T22:36:24' })]);
    expect(r.get(0)?.uuid).toBe('veille');
    const r2 = joindreContenus([l({})], [x({ uuid: 'veille', dateDepot: '2026-04-13' }), x({ uuid: 'jour' })]);
    expect(r2.get(0)?.uuid).toBe('jour');
  });

  it('apparie dans l’ordre les dépôts d’un même jour, chaque déclaration du XML une seule fois', () => {
    const r = joindreContenus(
      [l({ nomFichier: 'x-diam200-depute-67.pdf' }), l({ nomFichier: 'x-diam100-depute-67.pdf' })],
      [x({ uuid: 'tard', horodatage: '2026-04-14T18:00:00' }), x({ uuid: 'tot', horodatage: '2026-04-14T09:00:00' })],
    );
    expect(r.get(1)?.uuid).toBe('tot');
    expect(r.get(0)?.uuid).toBe('tard');
  });

  it('ni une autre famille, ni un autre type de mandat, ni une autre personne, ni à deux jours', () => {
    expect(joindreContenus([l({})], [x({ famille: 'di' })]).size).toBe(0);
    expect(joindreContenus([l({})], [x({ typeMandat: 'senateur' })]).size).toBe(0);
    expect(joindreContenus([l({})], [x({ prenom: 'Pierre' })]).size).toBe(0);
    expect(joindreContenus([l({})], [x({ dateDepot: '2026-04-12' })]).size).toBe(0);
  });

  it('seulement les déclarations d’intérêts publiées', () => {
    expect(joindreContenus([l({ document: null })], [x({})]).size).toBe(0);
    expect(joindreContenus([l({ typeDocument: 'dsp', typeMandat: 'gouvernement' })], [x({ famille: 'dsp', typeMandat: 'gouvernement' })]).size).toBe(0);
  });
});
