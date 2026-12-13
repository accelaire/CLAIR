import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { createMockPrismaClient, createMockRedisClient } from '../../test/mocks';
import { GouvernementsService, chambreDeReunion, gouvernementsRecherches, nommerGouvernements, presidenceAuDebut } from './gouvernements.service';

const pm = (acteurUid: string, nom: string) => ({ acteurUid, nom });

describe('nommerGouvernements', () => {
  it('nomme par le Premier ministre, chiffre romain seulement s’il en a dirigé plusieurs', () => {
    const noms = nommerGouvernements([
      { numero: 1, premierMinistre: pm('PA1', 'Valls') },
      { numero: 2, premierMinistre: pm('PA1', 'Valls') },
      { numero: 1, premierMinistre: pm('PA2', 'Cazeneuve') },
      { numero: 3, premierMinistre: pm('PA3', 'Fillon') },
      { numero: 1, premierMinistre: pm('PA3', 'Fillon') },
    ]).map((g) => g.nom);
    expect(noms).toEqual(['Valls I', 'Valls II', 'Cazeneuve', 'Fillon III', 'Fillon I']);
  });
});

describe('presidenceAuDebut', () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const presidences = [
    { uid: 'PO382940', dateDebut: d('2007-05-16'), dateFin: d('2012-05-15') },
    { uid: 'PO696251', dateDebut: d('2012-05-15'), dateFin: d('2017-05-14') },
    { uid: 'PO717136', dateDebut: d('2017-05-14'), dateFin: null },
  ];

  it('retient la présidence en cours au début du gouvernement', () => {
    expect(presidenceAuDebut(presidences, d('2016-12-07'))!.uid).toBe('PO696251'); // Cazeneuve
    expect(presidenceAuDebut(presidences, d('2025-10-11'))!.uid).toBe('PO717136'); // Lecornu II
  });

  it('retient le nouveau président le jour de la passation', () => {
    expect(presidenceAuDebut(presidences, d('2012-05-15'))!.uid).toBe('PO696251');
  });

  it('ne retient rien avant 2007', () => {
    expect(presidenceAuDebut(presidences, d('2005-06-02'))).toBeNull();
  });
});

describe('gouvernementsRecherches', () => {
  const g = (nom: string, slug: string, prenom: string, nomPm: string) => ({ nom, slug, premierMinistre: { prenom, nom: nomPm } });
  const gouvernements = [
    g('Borne', 'borne', 'Élisabeth', 'Borne'),
    g('Attal', 'attal', 'Gabriel', 'Attal'),
    g('Lecornu I', 'lecornu', 'Sébastien', 'Lecornu'),
    g('Lecornu II', 'lecornu-2', 'Sébastien', 'Lecornu'),
  ];
  const slugs = (terme: string) => gouvernementsRecherches(gouvernements, terme).map((x) => x.slug);

  it('trouve par le nom du Premier ministre, sans accents ni casse, en préfixe', () => {
    expect(slugs('borne')).toEqual(['borne']);
    expect(slugs('ELISABETH')).toEqual(['borne']);
    expect(slugs('lec')).toEqual(['lecornu', 'lecornu-2']);
  });

  it('ignore le mot « gouvernement »', () => {
    expect(slugs('gouvernement Attal')).toEqual(['attal']);
    expect(slugs('gouvernement')).toEqual([]);
  });

  it('lit le numéro en chiffres ou en romains, et exige le numéro exact', () => {
    expect(slugs('lecornu 2')).toEqual(['lecornu-2']);
    expect(slugs('lecornu ii')).toEqual(['lecornu-2']);
    // « i » ne doit pas trouver « II » par préfixe.
    expect(slugs('lecornu i')).toEqual(['lecornu']);
  });
});

describe('GouvernementsService, membres', () => {
  let prisma: ReturnType<typeof createMockPrismaClient>;
  let service: GouvernementsService;
  const d = (j: string) => new Date(`${j}T00:00:00Z`);
  const identite = (slug: string, prenom: string, nom: string, fiche: string | null) => ({
    slug,
    acteurUid: `PA-${slug}`,
    civilite: 'M.',
    prenom,
    nom,
    parlementaire: fiche ? { slug: fiche, chambre: 'senat', photoUrl: null } : null,
    ...SANS_PHOTO,
  });
  const SANS_PHOTO = { photoUrl: null, photoAuteur: null, photoLicence: null, photoLicenceUrl: null, photoSource: null };
  const PHOTO = {
    photoUrl: 'https://upload.wikimedia.org/x/500px-P.jpg',
    photoAuteur: 'Auteur',
    photoLicence: 'CC BY-SA 4.0',
    photoLicenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:P.jpg',
  };

  beforeEach(() => {
    prisma = createMockPrismaClient();
    const redis = createMockRedisClient();
    redis._clear();
    service = new GouvernementsService(prisma as unknown as PrismaClient, redis as unknown as Redis);
  });

  const poste = (debut: string, fin: string | null, domaine: string | null, gouvernementId: string) => ({
    dateDebut: d(debut),
    dateFin: fin ? d(fin) : null,
    domaine,
    qualite: 'ministre',
    qualiteAccordee: null,
    intitule: domaine === 'defense' ? 'Ministre des Armées' : 'Ministre',
    intituleCourt: domaine === 'defense' ? 'Armées' : null,
    gouvernementId,
  });

  it('liste chaque membre avec son slug, sa fiche, son premier poste et la fin du dernier', async () => {
    prisma.membreGouvernement.findMany.mockResolvedValueOnce([
      {
        ...identite('sebastien-lecornu', 'Sébastien', 'Lecornu', 'sebastien-lecornu'),
        // Le plus récent d'abord, comme la requête les ordonne.
        postes: [
          poste('2025-10-12', null, 'defense', 'G2'),
          poste('2022-05-20', '2025-09-09', 'outre-mer', 'G1'),
        ],
      },
      {
        ...identite('jean-dupont', 'Jean', 'Dupont', null),
        postes: [
          poste('2017-05-17', '2018-10-16', null, 'G2'),
          poste('2012-05-16', '2014-03-31', 'defense', 'G1'),
        ],
      },
    ]);
    prisma.gouvernement.findMany.mockResolvedValueOnce([
      { id: 'G1', uid: 'PO1', slug: 'borne', numero: 1, dateDebut: d('2022-05-16'), dateFin: d('2024-01-09'), postes: [] },
      { id: 'G2', uid: 'PO2', slug: 'lecornu-2', numero: 2, dateDebut: d('2025-10-12'), dateFin: null, postes: [] },
    ]);
    const { data, domaines } = await service.getMembres();
    expect(data[0]).toMatchObject({
      slug: 'sebastien-lecornu',
      parlementaire: { slug: 'sebastien-lecornu', chambre: 'senat' },
      nbPostes: 2,
      enFonction: true,
      dateDebut: '2022-05-20',
      dateFin: null,
    });
    expect(data[1]).toMatchObject({ slug: 'jean-dupont', parlementaire: null, enFonction: false, dateDebut: '2012-05-16', dateFin: '2018-10-16' });
    // Les postes du plus récent au plus ancien, chacun avec son gouvernement nommé.
    expect(data[0].postes.map((p: { domaine: string | null; gouvernement: { slug: string } | null }) => [p.domaine, p.gouvernement?.slug])).toEqual([
      ['defense', 'lecornu-2'],
      ['outre-mer', 'borne'],
    ]);
    expect(data[0].postes[0]).toMatchObject({ qualite: 'ministre', intituleCourt: 'Armées', dateDebut: '2025-10-12', dateFin: null });
    expect(domaines.map((x: { cle: string }) => x.cle)).toContain('outre-mer');
    expect(data[1].photo).toBeNull();
    // Ordre alphabétique total : le slug départage les homonymes.
    expect(prisma.membreGouvernement.findMany.mock.calls[0]![0].orderBy).toEqual([{ nom: 'asc' }, { prenom: 'asc' }, { slug: 'asc' }]);
  });

  it('donne la photo de Wikidata et son crédit au membre sans fiche, jamais à celui qui en a une', async () => {
    prisma.membreGouvernement.findMany.mockResolvedValueOnce([
      { ...identite('rima-abdul-malak', 'Rima', 'Abdul-Malak', null), ...PHOTO, postes: [{ dateDebut: d('2022-05-20'), dateFin: d('2024-01-11') }] },
      // Colonnes restées remplies d'avant la fiche : la photo de la fiche prime.
      { ...identite('sebastien-lecornu', 'Sébastien', 'Lecornu', 'sebastien-lecornu'), ...PHOTO, postes: [{ dateDebut: d('2022-05-20'), dateFin: null }] },
      // Sans crédit, pas de photo.
      { ...identite('jean-dupont', 'Jean', 'Dupont', null), ...PHOTO, photoLicence: null, postes: [{ dateDebut: d('2012-05-16'), dateFin: d('2014-03-31') }] },
    ]);
    const { data } = await service.getMembres();
    expect(data[0].photo).toEqual({
      url: PHOTO.photoUrl,
      auteur: 'Auteur',
      licence: 'CC BY-SA 4.0',
      licenceUrl: PHOTO.photoLicenceUrl,
      source: PHOTO.photoSource,
    });
    expect(data[1].photo).toBeNull();
    expect(data[2].photo).toBeNull();
  });

  it('lie la présidence à la fiche du président, sinon à sa page de membre, sinon à rien', async () => {
    const gouvernement = (uid: string, debut: string, fin: string | null) => ({
      id: uid,
      uid,
      slug: uid.toLowerCase(),
      numero: 1,
      dateDebut: d(debut),
      dateFin: fin ? d(fin) : null,
      postes: [],
    });
    prisma.gouvernement.findMany.mockResolvedValueOnce([
      gouvernement('PO1', '2007-05-18', '2012-05-10'),
      gouvernement('PO2', '2012-05-16', '2017-05-10'),
      gouvernement('PO3', '2017-05-15', null),
    ]);
    const presidence = (uid: string, nom: string, debut: string, fin: string | null, acteurUid: string | null, fiche: string | null) => ({
      uid,
      civilite: 'M.',
      prenom: 'P',
      nom,
      dateDebut: d(debut),
      dateFin: fin ? d(fin) : null,
      acteurUid,
      parlementaire: fiche ? { slug: fiche, chambre: 'assemblee', photoUrl: null } : null,
    });
    prisma.presidence.findMany.mockResolvedValueOnce([
      presidence('PR1', 'Sarkozy', '2007-05-16', '2012-05-15', null, null),
      presidence('PR2', 'Hollande', '2012-05-15', '2017-05-14', 'PA1654', 'francois-hollande'),
      presidence('PR3', 'Macron', '2017-05-14', null, 'PA702992', null),
    ]);
    prisma.membreGouvernement.findMany.mockResolvedValueOnce([
      { acteurUid: 'PA702992', slug: 'emmanuel-macron', ...PHOTO },
    ]);
    const { data } = await service.getGouvernements();
    const parNom = Object.fromEntries(data.map((g: { presidence: { nom: string } }) => [g.presidence.nom, g.presidence]));
    expect(parNom.Sarkozy).toMatchObject({ slug: null, parlementaire: null });
    expect(parNom.Hollande).toMatchObject({ slug: null, parlementaire: { slug: 'francois-hollande', chambre: 'assemblee' } });
    expect(parNom.Macron).toMatchObject({ slug: 'emmanuel-macron', parlementaire: null, photo: { url: PHOTO.photoUrl } });
    expect(parNom.Hollande.photo).toBeNull();
    expect(parNom.Sarkozy.photo).toBeNull();
    expect(prisma.membreGouvernement.findMany.mock.calls[0]![0].where).toEqual({ acteurUid: { in: ['PA1654', 'PA702992'] } });
  });

  it('donne au membre son slug et ses présidences de la République, rattachées par l’acteur', async () => {
    prisma.membreGouvernement.findUnique.mockResolvedValueOnce({
      ...identite('emmanuel-macron', 'Emmanuel', 'Macron', null),
      dateNaissance: d('1977-12-21'),
      postes: [],
    });
    prisma.presidence.findMany.mockImplementation(async (args: { where?: { acteurUid?: string } }) =>
      args.where?.acteurUid === 'PA-emmanuel-macron' ? [{ uid: 'PO717136', dateDebut: d('2017-05-14'), dateFin: null }] : [],
    );
    const reponse = await service.getMembreBySlug('emmanuel-macron');
    expect(reponse.data).toMatchObject({
      slug: 'emmanuel-macron',
      parlementaire: null,
      dateNaissance: '1977-12-21',
      presidences: [{ uid: 'PO717136', dateDebut: '2017-05-14', dateFin: null }],
      postes: [],
    });
  });

  it('questions d’un membre : chaque poste couvert (questions du Sénat depuis 1978), et le total ; rien d’inventé avant', async () => {
    const poste = (id: string, debut: string, fin: string | null) => ({
      id,
      uid: id,
      qualite: 'Ministre',
      qualiteAccordee: null,
      intitule: `Ministère ${id}`,
      intituleCourt: id,
      domaine: 'justice',
      dateDebut: d(debut),
      dateFin: fin ? d(fin) : null,
      gouvernementId: 'G',
    });
    prisma.membreGouvernement.findUnique.mockResolvedValueOnce({
      ...identite('jean-dupont', 'Jean', 'Dupont', null),
      postes: [poste('PM2', '2024-12-24', null), poste('PM1', '1962-04-15', '1966-01-08')],
    });
    // Une ligne par groupe (ici, un poste chacun) et le total (`horsGroupe` = 1).
    const ligne = (groupe: string | null, horsGroupe: number, recues: number, repondues: number) => ({
      posteId: null, groupe, horsPoste: 1, horsGroupe, nature: 'ecrite', recues, repondues, enAttenteEchues: recues - repondues,
    });
    prisma.$queryRaw.mockResolvedValueOnce([ligne('PM2', 0, 10, 8), ligne(null, 1, 10, 8)]);
    // Une personne : les questions au ministre déduit, à part (D16.5).
    prisma.$queryRaw.mockResolvedValueOnce([{ posteId: 'PM2', n: 0 }]);

    const { data } = await service.getQuestionsDuMembre('jean-dupont');

    expect(data.postes.map((p: { uid: string; questions: unknown }) => [p.uid, p.questions === null])).toEqual([
      ['PM2', false],
      ['PM1', true],
    ]);
    expect(data.postes[0].questions.ecrites).toMatchObject({ recues: 10, repondues: 8, tauxReponse: 80 });
    expect(data.total.ecrites.recues).toBe(10);
    // Le poste de 2012 n'est pas interrogé : pas de données, et non zéro.
    expect(prisma.$queryRaw.mock.calls[0]).toContainEqual(['PM2']);
  });

  it('questions d’un gouvernement : rangées par domaine, dans l’ordre de présentation, avec leurs postes', async () => {
    prisma.gouvernement.findMany.mockResolvedValue([
      { id: 'G', uid: 'PO1', slug: 'lecornu-2', numero: 2, dateDebut: d('2025-10-11'), dateFin: null, postes: [] },
    ]);
    const poste = (uid: string, domaine: string | null, rang: number) => ({
      id: uid, uid, qualite: 'Ministre', qualiteAccordee: null, rangProtocolaire: rang, intitule: uid, intituleCourt: uid,
      domaine, dateDebut: d('2025-10-12'), dateFin: null, membre: identite(`m-${uid}`, 'A', uid, null),
    });
    prisma.posteMinisteriel.findMany.mockResolvedValue([
      poste('PM-eco', 'economie', 30),
      poste('PM-jus', 'justice', 20),
      poste('PM-x', 'domaine-inconnu', 40),
    ]);
    prisma.$queryRaw.mockResolvedValueOnce([]);

    const { data } = await service.getQuestionsDuGouvernement('lecornu-2');

    // Justice avant Économie (ordre de DOMAINES), un domaine inconnu en « autres ».
    expect(data.domaines.map((x: { cle: string; postes: string[] }) => [x.cle, x.postes])).toEqual([
      ['justice', ['PM-jus']],
      ['economie', ['PM-eco']],
      ['autres', ['PM-x']],
    ]);
    const sql = prisma.$queryRaw.mock.calls[0] as unknown[];
    expect(sql).toContainEqual(['PM-eco', 'PM-jus', 'PM-x']);
    expect(sql).toContainEqual(['economie', 'justice', 'autres']);
  });
});

describe('chambreDeReunion', () => {
  it("prend la chambre de l'organe, sinon celle de l'identifiant", () => {
    expect(chambreDeReunion('SENAT_AGENDA_X', 'assemblee')).toBe('assemblee');
    expect(chambreDeReunion('RUANR5L17S2027IDC461449', null)).toBe('assemblee');
    expect(chambreDeReunion('SENAT_CR_COM-FINC_20261102')).toBe('senat');
    expect(chambreDeReunion('RUSNR5L17S2027IDS1')).toBe('senat');
  });
});

describe('GouvernementsService, agenda', () => {
  let prisma: ReturnType<typeof createMockPrismaClient>;
  let service: GouvernementsService;
  const d = (j: string) => new Date(`${j}T00:00:00Z`);
  const SANS_PHOTO = { photoUrl: null, photoAuteur: null, photoLicence: null, photoLicenceUrl: null, photoSource: null };

  beforeEach(() => {
    prisma = createMockPrismaClient();
    const redis = createMockRedisClient();
    redis._clear();
    service = new GouvernementsService(prisma as unknown as PrismaClient, redis as unknown as Redis);
  });

  it('rend null pour un membre inconnu', async () => {
    prisma.membreGouvernement.findUnique.mockResolvedValueOnce(null);
    expect(await service.getAuditionsDuMembre('inconnu')).toBeNull();
  });

  it('liste les auditions d’un membre avec la chambre, le poste du jour et la date du plus ancien agenda', async () => {
    prisma.membreGouvernement.findUnique.mockResolvedValueOnce({
      id: 'M1', slug: 'laurent-nunez', acteurUid: 'PA1', civilite: 'M.', prenom: 'Laurent', nom: 'Nunez', parlementaire: null, ...SANS_PHOTO,
    });
    prisma.auditionGouvernement.findMany.mockResolvedValueOnce([
      {
        poste: { qualite: 'Ministre', qualiteAccordee: null, intitule: 'Ministère de l’Intérieur', intituleCourt: 'Intérieur' },
        reunion: {
          uid: 'SENAT_CR_COM-LOIS_20261028', type: 'commission', dateDebut: new Date('2026-10-28T14:00:00Z'), dateFin: null,
          etat: 'confirme', odjResume: 'Audition de M. Laurent Nuñez', commission: null,
        },
      },
    ]);
    prisma.reunion.findFirst.mockResolvedValueOnce({ dateDebut: new Date('2024-05-06T22:30:00Z') });
    const r = await service.getAuditionsDuMembre('laurent-nunez');
    expect(r.data.total).toBe(1);
    expect(r.data.membre).toMatchObject({ slug: 'laurent-nunez', parlementaire: null });
    expect(r.data.auditions[0]).toMatchObject({
      reunion: { uid: 'SENAT_CR_COM-LOIS_20261028', chambre: 'senat', organe: null },
      poste: { qualite: 'Ministre', intituleCourt: 'Intérieur' },
    });
    // 22 h 30 UTC le 6 mai = le 7 mai à Paris.
    expect(r.depuis).toBe('2024-05-07');
    // Les plus récentes d'abord, ordre total.
    expect(prisma.auditionGouvernement.findMany.mock.calls[0]![0]).toMatchObject({
      where: { membreId: 'M1' },
      orderBy: [{ reunion: { dateDebut: 'desc' } }, { reunion: { uid: 'asc' } }],
    });
  });

  describe('actesSurPeriode', () => {
    const gouvernements = [
      { id: 'G1', uid: 'PO1', slug: 'lecornu', numero: 1, dateDebut: d('2025-09-10'), dateFin: d('2025-10-10'), postes: [] },
      { id: 'G2', uid: 'PO2', slug: 'lecornu-2', numero: 2, dateDebut: d('2025-10-11'), dateFin: null, postes: [] },
    ];

    it('date chaque acte au jour à Paris et les ordonne', async () => {
      // `gouvernementsNommes` (repères), puis la requête des nominations et fins.
      prisma.gouvernement.findMany
        .mockResolvedValueOnce(gouvernements)
        .mockResolvedValueOnce([
          { id: 'G1', dateDebut: d('2025-09-10'), dateFin: d('2025-10-10') },
          { id: 'G2', dateDebut: d('2025-10-11'), dateFin: null },
        ]);
      prisma.projetLoi.findMany.mockResolvedValueOnce([
        { id: 'P1', dateDepot: d('2025-10-14'), chambreDepot: 'assemblee', nature: 'finances', gouvernementId: 'G2', dossier: { uid: 'DL1', titre: 'PLF 2026', titreCourt: null } },
      ]);
      prisma.engagementResponsabilite.findMany.mockResolvedValueOnce([
        { id: 'E1', date: d('2025-10-14'), poste: { gouvernementId: 'G2' }, dossier: { uid: 'DLE', titre: 'Engagement…', titreCourt: null }, dossierTexte: { uid: 'DL1', titre: 'PLF 2026', titreCourt: null } },
      ]);
      prisma.motionCensure.findMany.mockResolvedValueOnce([
        // 23 h 30 UTC le 16 = le 17 à Paris, dans la période.
        { id: 'C1', alinea: 3, gouvernementId: 'G2', premierSignataire: 'X', scrutin: { numero: 1, chambre: 'assemblee', session: '17', legislature: 17, sort: 'rejete', date: new Date('2025-10-16T23:30:00Z'), titre: 'm' } },
        // 23 h 30 UTC le 20 = le 21 à Paris, hors période.
        { id: 'C2', alinea: 2, gouvernementId: 'G2', premierSignataire: null, scrutin: { numero: 2, chambre: 'assemblee', session: '17', legislature: 17, sort: 'rejete', date: new Date('2025-10-20T23:30:00Z'), titre: 'm' } },
      ]);
      const actes = await service.actesSurPeriode('2025-10-01', '2025-10-20');
      expect(actes.map((a) => [a.type, a.date, a.gouvernement?.slug])).toEqual([
        ['fin', '2025-10-10', 'lecornu'],
        ['nomination', '2025-10-11', 'lecornu-2'],
        ['engagement', '2025-10-14', 'lecornu-2'],
        ['projet', '2025-10-14', 'lecornu-2'],
        ['motion', '2025-10-17', 'lecornu-2'],
      ]);
      // Le 49.3 pointe le texte visé, pas le dossier « Engagement de la responsabilité ».
      expect(actes.find((a) => a.type === 'engagement')).toMatchObject({ dossier: { uid: 'DL1' } });
    });

    it('au Sénat, ne garde que ses projets de loi et ce qui ne relève d’aucune chambre', async () => {
      prisma.gouvernement.findMany.mockResolvedValueOnce(gouvernements).mockResolvedValueOnce([]);
      await service.actesSurPeriode('2025-10-01', '2025-10-31', 'senat');
      expect(prisma.projetLoi.findMany.mock.calls[0]![0].where).toMatchObject({ chambreDepot: 'senat' });
      expect(prisma.engagementResponsabilite.findMany).not.toHaveBeenCalled();
      expect(prisma.motionCensure.findMany).not.toHaveBeenCalled();
    });
  });
});
