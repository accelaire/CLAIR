import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  amendementsDeLArchiveXIV, fusionnerEmissions, heureDeParisAvecDecalage, textesDeLArchiveXIV, versSchemaCourant,
  type ANAmendementXIV,
} from './amendements-xiv';
import { AssembleeNationaleClient } from './client';

// Forme réelle de l'archive (AMANR5L14SEA644420B0013P0D1N7, allégée).
const amdt = (surcharge: Partial<ANAmendementXIV> = {}): ANAmendementXIV => ({
  uid: 'AMANR5L14SEA644420B0013P0D1N7',
  identifiant: { legislature: '14', numero: '7', saisine: { refTexteLegislatif: 'PIONANR5L14B0013' } },
  numeroLong: '7 (Rect)',
  triAmendement: 'e',
  amendementParent: null,
  etat: 'Discuté',
  signataires: {
    auteur: { typeAuteur: 'Depute', acteurRef: 'PA267289', groupePolitiqueRef: 'PO707869' },
    cosignataires: { acteurRef: ['PA2099', 'PA267289', 'PA1699'] },
    texteAffichable: 'M.&#160;Door,  M.&#160;Martin-Lalande et M.&#160;Carrez',
  },
  pointeurFragmentTexte: {
    division: { titre: 'Article 3', articleDesignationCourte: 'ART. 3', type: 'ARTICLE' },
    alinea: { avant_A_Apres: 'A', numero: '2', alineaDesignation: 'Alinéa 2' },
  },
  corps: {
    dispositif: '<p>I.&#160;&#8211; Supprimer l\'alin&#233;a 3.</p>',
    exposeSommaire: '<p>La d&#233;composition doit rester imp&#233;rative.</p>',
  },
  seanceDiscussion: 'RUANR5L14S2014IDS18290',
  sort: { dateSaisie: '2014-02-20T12:45:45', sortEnSeance: 'Tombé' },
  dateDepot: '2014-02-14',
  ...surcharge,
});

const client = new AssembleeNationaleClient(14);

describe('heureDeParisAvecDecalage', () => {
  it('ajoute le décalage de l\'heure d\'hiver ou d\'été', () => {
    expect(heureDeParisAvecDecalage('2014-02-20T12:45:45')).toBe('2014-02-20T12:45:45+01:00');
    expect(heureDeParisAvecDecalage('2013-07-17T16:38:31')).toBe('2013-07-17T16:38:31+02:00');
  });

  it('suit le changement d\'heure', () => {
    // Le 30/03/2014, 2 h devient 3 h : 1 h 30 est encore l'hiver, 3 h 30 déjà l'été.
    expect(heureDeParisAvecDecalage('2014-03-30T01:30:00')).toBe('2014-03-30T01:30:00+01:00');
    expect(heureDeParisAvecDecalage('2014-03-30T03:30:00')).toBe('2014-03-30T03:30:00+02:00');
  });

  it('ignore une date d\'une autre forme', () => {
    expect(heureDeParisAvecDecalage('2014-02-20')).toBeUndefined();
    expect(heureDeParisAvecDecalage('2014-02-20T12:45:45+01:00')).toBeUndefined();
  });
});

describe('versSchemaCourant', () => {
  it('passe par transformAmendement comme un amendement de la 17e', () => {
    const t = client.transformAmendement(versSchemaCourant(amdt()));
    expect(t).toMatchObject({
      uid: 'AMANR5L14SEA644420B0013P0D1N7',
      legislature: 14,
      numero: '7 (Rect)',
      texteLegislatifRef: 'PIONANR5L14B0013',
      article: 'ART. 3',
      dispositif: 'I. – Supprimer l\'alinéa 3.',
      exposeSommaire: 'La décomposition doit rester impérative.',
      auteurRef: 'PA267289',
      groupeRef: 'PO707869',
      sort: 'Tombé',
      alinea: 'Alinéa 2',
      alineaNumero: 2,
      triAmendement: 'e',
      seanceDiscussionRef: 'RUANR5L14S2014IDS18290',
      amendementParentRef: null,
      chronotag: null,
      idDiscussionCommune: null,
    });
    expect(t.auteurLibelle).toBe('M. Door, M. Martin-Lalande et M. Carrez');
    expect(t.dateDepot?.toISOString()).toBe('2014-02-14T00:00:00.000Z');
    expect(t.dateSort?.toISOString()).toBe('2014-02-20T11:45:45.000Z');
  });

  it("retire l'auteur de ses cosignataires", () => {
    expect(client.transformAmendement(versSchemaCourant(amdt())).cosignatairesRefs).toEqual(['PA2099', 'PA1699']);
    const seul = amdt({ signataires: { auteur: { acteurRef: 'PA267289' }, cosignataires: { acteurRef: 'PA267289' } } });
    expect(client.transformAmendement(versSchemaCourant(seul)).cosignatairesRefs).toEqual([]);
  });

  it("lit l'auteur écrit sans « Ref »", () => {
    const variante = amdt({ signataires: {
      auteur: { typeAuteur: 'Depute', acteur: 'PA610539', groupePolitique: 'PO656002' },
      cosignataires: { acteurRef: 'PA610539' },
      texteAffichable: 'M.&#160;Philippe&#160;Doucet',
    } });
    expect(client.transformAmendement(versSchemaCourant(variante))).toMatchObject({
      auteurRef: 'PA610539', groupeRef: 'PO656002', cosignatairesRefs: [],
    });
  });

  it("prend l'état quand la séance n'a pas donné de sort", () => {
    const t = client.transformAmendement(versSchemaCourant(amdt({ sort: null, etat: 'Irrecevable' })));
    expect(t.sort).toBe('Irrecevable');
    expect(t.dateSort).toBeNull();
  });

  it('garde un amendement du Gouvernement sans auteur parlementaire', () => {
    const gouv = amdt({
      signataires: {
        auteur: { typeAuteur: 'Gouvernement', acteurRef: null, groupePolitiqueRef: null },
        cosignataires: null,
        texteAffichable: 'le Gouvernement',
      },
      pointeurFragmentTexte: { division: { articleDesignationCourte: 'APRÈS ART. 3' }, alinea: null },
      amendementParent: 'AMANR5L14SEA644420B0013P0D1N5',
    });
    const t = client.transformAmendement(versSchemaCourant(gouv));
    expect(t).toMatchObject({
      auteurRef: null, groupeRef: null, auteurLibelle: 'le Gouvernement', cosignatairesRefs: [],
      article: 'APRÈS ART. 3', alinea: null, alineaNumero: null,
      amendementParentRef: 'AMANR5L14SEA644420B0013P0D1N5',
    });
  });
});

describe('fusionnerEmissions', () => {
  // AMANR5L14SEA644420B2494P0D1N13 et sa seconde émission, sur le texte de la commission.
  const saisine = (ref: string) => ({ legislature: '14', numero: '13', saisine: { refTexteLegislatif: ref } });
  const b = amdt({ uid: 'AMANR5L14SEA644420B2494P0D1N13', identifiant: saisine('PRJLANR5L14B2494') });
  const tc = amdt({ uid: 'AMANR5L14SEA644420BTC2494P0D1N13', identifiant: saisine('PRJLANR5L14BTC2494') });

  it('garde une ligne, sous l’uid canonique, avec le texte de la commission', () => {
    for (const ordre of [[b, tc], [tc, b]]) {
      const [seule, ...reste] = fusionnerEmissions(ordre);
      expect(reste).toEqual([]);
      expect(seule!.uid).toBe('AMANR5L14SEA644420B2494P0D1N13');
      expect(seule!.identifiant.saisine.refTexteLegislatif).toBe('PRJLANR5L14BTC2494');
    }
  });

  it("prend le sort de l'autre émission quand elle seule en a un", () => {
    const sansSort = { ...b, sort: null, etat: 'A discuter', seanceDiscussion: null };
    const [seule] = fusionnerEmissions([sansSort, tc]);
    expect(seule).toMatchObject({ sort: tc.sort, etat: 'Discuté', seanceDiscussion: 'RUANR5L14S2014IDS18290' });
    const [inverse] = fusionnerEmissions([b, { ...tc, sort: null, etat: 'A discuter' }]);
    expect(inverse!.sort).toEqual(b.sort);
  });

  it('laisse un amendement publié une fois tel quel', () => {
    const seul = amdt();
    expect(fusionnerEmissions([seul])).toEqual([seul]);
  });
});

describe('lecture en flux de l’archive', () => {
  let dir: string;
  const ecrire = (nom: string, contenu: unknown) => {
    const p = path.join(dir, nom);
    fs.writeFileSync(p, typeof contenu === 'string' ? contenu : JSON.stringify(contenu));
    return p;
  };

  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amdt-xiv-')); });
  afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const archive = {
    textesEtAmendements: {
      texteleg: [
        // Accolades, crochets, guillemets échappés et accents dans les chaînes.
        { refTexteLegislatif: 'PIONANR5L14B0013', amendements: { amendement: [
          amdt({ corps: { dispositif: 'a } ] { [ \\" \\\\ é', exposeSommaire: null } }),
          amdt({ uid: 'AMANR5L14SEA644420B0013P0D1N5', numeroLong: '5' }),
        ] } },
        // Un seul amendement : un objet, pas un tableau.
        { refTexteLegislatif: 'PRJLANR5L14B0044', amendements: { amendement:
          amdt({ uid: 'AMANR5L14SEA644420B0044P0D1N4', identifiant: {
            legislature: '14', numero: '4', saisine: { refTexteLegislatif: 'PRJLANR5L14B0044' } } }) } },
      ],
    },
  };

  it('découpe les textes quelle que soit la taille des blocs lus', async () => {
    const p = ecrire('archive.json', archive);
    for (const taille of [1, 7, 64, 1 << 22]) {
      const refs: string[] = [];
      for await (const t of textesDeLArchiveXIV(p, taille)) refs.push(t.refTexteLegislatif);
      expect(refs).toEqual(['PIONANR5L14B0013', 'PRJLANR5L14B0044']);
    }
    const tous = await amendementsDeLArchiveXIV(p, 14);
    expect(tous.map((a) => a.uid)).toEqual([
      'AMANR5L14SEA644420B0013P0D1N7', 'AMANR5L14SEA644420B0013P0D1N5', 'AMANR5L14SEA644420B0044P0D1N4',
    ]);
    expect(tous[0]!.corps?.contenuAuteur?.dispositif).toBe('a } ] { [ \\" \\\\ é');
  });

  it('refuse un fichier qui n’est pas cet export', async () => {
    const p = ecrire('autre.json', { export: { dossiersLegislatifs: {} } });
    await expect(amendementsDeLArchiveXIV(p, 14)).rejects.toThrow(/textesEtAmendements/);
  });

  it('refuse un fichier tronqué', async () => {
    const p = ecrire('tronque.json', JSON.stringify(archive).slice(0, -3));
    await expect(amendementsDeLArchiveXIV(p, 14)).rejects.toThrow(/tronqué/);
  });

  it("refuse un amendement d'une autre législature", async () => {
    const p = ecrire('archive.json', archive);
    await expect(amendementsDeLArchiveXIV(p, 15)).rejects.toThrow(/législature 14, 15 attendue/);
  });
});

describe('urlArchiveAmendements', () => {
  it('range la 14e et la 15e sous leur nom en chiffres romains', () => {
    const base = 'https://x';
    expect(AssembleeNationaleClient.urlArchiveAmendements(14, base)).toBe('https://x/14/loi/amendements_legis_XIV/Amendements_XIV.json.zip');
    expect(AssembleeNationaleClient.urlArchiveAmendements(15, base)).toBe('https://x/15/loi/amendements_legis/Amendements_XV.json.zip');
    expect(AssembleeNationaleClient.urlArchiveAmendements(17, base)).toBe('https://x/17/loi/amendements_div_legis/Amendements.json.zip');
  });
});
