import { describe, it, expect } from 'vitest';
import {
  actesDossier,
  alineaMotion,
  calculerMotions,
  calculerProjets,
  dossiersANDeProjet,
  stadeDepotDosleg,
  texteDepotAN,
  texteDepotSenat,
  calculerReponses,
  clePersonne,
  depotDossierAN,
  engagementsDesMotions,
  gouvernementALaDate,
  natureProjet,
  posteALaDate,
  premierSignataireMotion,
  rolesSignataires,
  signetSenat,
  stadeDossierAN,
  type Acte,
  type PosteRef,
} from './bilan-gouvernement';
import type { DepotSenat } from '../sources/senat/dosleg-depots';

const poste = (p: Partial<PosteRef> & Pick<PosteRef, 'id'>): PosteRef => ({
  uid: `PM-${p.id}`, gouvernementId: 'g1', rangProtocolaire: 10, prenom: 'Jean', nom: 'Dupont',
  dateDebut: '2024-01-01', dateFin: null, ...p,
});
const acte = (code: string, date: string | null, statut: string | null = null): Acte => ({
  code, date, statut, textesAssocies: [], voteRefs: [],
});

describe('clePersonne', () => {
  it('rapproche les noms coupés par le Sénat et les accents', () => {
    expect(clePersonne('Bruno Le', 'Maire')).toBe(clePersonne('Bruno', 'Le Maire'));
    expect(clePersonne('Amélie de', 'Montchalin')).toBe(clePersonne('Amélie', 'de Montchalin'));
    expect(clePersonne('Laurent', 'Nuñez')).toBe(clePersonne('Laurent', 'NUNEZ'));
    expect(clePersonne('Jean-Yves Le', 'Drian')).toBe(clePersonne('Jean-Yves', 'Le Drian'));
  });
});

describe('posteALaDate', () => {
  const postes = [
    poste({ id: 'a', rangProtocolaire: 20, dateDebut: '2024-01-01', dateFin: '2024-06-30' }),
    poste({ id: 'b', rangProtocolaire: 5, dateDebut: '2024-03-01', dateFin: null }),
  ];
  it('prend le poste du jour, le plus haut dans l’ordre protocolaire quand il y en a deux', () => {
    expect(posteALaDate(postes, '2024-02-01')?.id).toBe('a');
    expect(posteALaDate(postes, '2024-04-01')?.id).toBe('b');
    expect(posteALaDate(postes, '2023-12-31')).toBeNull();
  });
  it('compte les bornes', () => {
    expect(posteALaDate(postes, '2024-06-30')?.id).toBe('b');
    expect(posteALaDate([postes[0]!], '2024-06-30')?.id).toBe('a');
  });
});

describe('gouvernementALaDate', () => {
  it('donne le nouveau gouvernement le jour de la passation', () => {
    const g = [
      { id: 'barnier', dateDebut: '2024-09-21', dateFin: '2024-12-23' },
      { id: 'bayrou', dateDebut: '2024-12-23', dateFin: null },
    ];
    expect(gouvernementALaDate(g, '2024-12-04')?.id).toBe('barnier');
    expect(gouvernementALaDate(g, '2024-12-23')?.id).toBe('bayrou');
  });
});

describe('actesDossier, mandats et signet', () => {
  const sourceData = {
    titreDossier: { senatChemin: 'http://www.senat.fr/dossier-legislatif/pjl24-661.html' },
    actesLegislatifs: {
      acteLegislatif: [
        {
          codeActe: 'AN21',
          actesLegislatifs: {
            acteLegislatif: [
              { codeActe: 'AN21-DGVT', dateActe: '2026-01-30T00:00:00.000+01:00', texteAssocie: 'DECLANR5L17B2410-N0' },
              { codeActe: 'AN21-MOTION-VOTE', dateActe: '2026-02-02', voteRefs: { voteRef: ['VTANR5L17V5284', 'VTANR5L17V5285'] } },
              { codeActe: 'AN21-X', texteAssocie: { refTexteAssocie: 'PRJL1' } },
            ],
          },
        },
      ],
    },
  };
  it('aplatit les actes et lit dates de Paris, textes et votes', () => {
    const actes = actesDossier(sourceData);
    expect(actes.map((a) => a.code)).toEqual(['AN21', 'AN21-DGVT', 'AN21-MOTION-VOTE', 'AN21-X']);
    expect(actes[1]).toMatchObject({ date: '2026-01-30', textesAssocies: ['DECLANR5L17B2410-N0'] });
    expect(actes[2]!.voteRefs).toEqual(['VTANR5L17V5284', 'VTANR5L17V5285']);
    expect(actes[3]!.textesAssocies).toEqual(['PRJL1']);
  });
  it('lit le texte de dépôt au Sénat cité par l’acte SN1-DEPOT', () => {
    const a = (code: string, refs: string[], date: string | null = '2020-03-18'): Acte => ({ code, date, statut: null, textesAssocies: refs, voteRefs: [] });
    expect(texteDepotSenat([a('AN1-DEPOT', ['PRJLANR5L15B2763']), a('SN1-DEPOT', ['PRJLSNR5S339B0377'])])).toEqual({ numero: 377, date: '2020-03-18' });
    expect(texteDepotSenat([a('SN1-DEPOT', ['PRJLSNR5S339B0377'], null)])).toBeNull();
    expect(texteDepotSenat([a('SN1-DEPOT', ['PPLSNR5S339B0377'])])).toBeNull();
  });
  it('lit le signet Sénat', () => {
    expect(signetSenat(sourceData)).toBe('pjl24-661');
    expect(signetSenat({ titreDossier: { senatChemin: null } })).toBeNull();
  });
});

describe('stadeDossierAN', () => {
  it('promulgué par l’AN ou par DOSLEG', () => {
    expect(stadeDossierAN([acte('AN1-DEPOT', '2024-01-01'), acte('PROM-PUB', '2024-05-01')], false)).toBe('promulgue');
    expect(stadeDossierAN([acte('SN1-DEPOT', '2018-01-01')], true)).toBe('promulgue');
  });
  it('déposé, jamais examiné : un renvoi en commission n’est pas un examen', () => {
    expect(stadeDossierAN([acte('AN1-DEPOT', '2018-01-01'), acte('AN1-COM-FOND-SAISIE', '2018-01-02')], false)).toBe('depose');
  });
  it('examiné : une décision de séance, sans adoption définitive', () => {
    expect(stadeDossierAN([acte('AN1-DEPOT', '2018-01-01'), acte('AN1-DEBATS-DEC', '2018-03-01', 'adopté')], false)).toBe('examine');
    // Un rejet en première lecture ne clôt rien.
    expect(stadeDossierAN([acte('AN1-DEPOT', '2018-01-01'), acte('AN1-DEBATS-DEC', '2018-03-01', 'rejeté')], false)).toBe('examine');
  });
  it('adopté définitivement : CMP votée par les deux chambres, saisine du CC, conforme', () => {
    expect(stadeDossierAN([
      acte('CMP-DEBATS-AN-DEC', '2024-01-01', 'adopté, dans les conditions prévues à l’article 45'),
      acte('CMP-DEBATS-SN-DEC', '2024-01-02', 'adopté'),
    ], false)).toBe('adopte');
    expect(stadeDossierAN([acte('AN1-DEBATS-DEC', '2024-01-01', 'adopté'), acte('CC-SAISIE-SN', '2024-01-10')], false)).toBe('adopte');
    expect(stadeDossierAN([
      acte('SN1-DEBATS-DEC', '2024-01-01', 'adopté'),
      acte('AN1-DEBATS-DEC', '2024-02-01', 'adopté sans modification'),
    ], false)).toBe('adopte');
  });
  it('« sans modification » sans décision préalable de l’autre chambre n’est pas définitif', () => {
    expect(stadeDossierAN([acte('AN1-DEBATS-DEC', '2024-02-01', 'adopté sans modification')], false)).toBe('examine');
  });
  it('un texte de CMP rejeté par une chambre n’est pas adopté', () => {
    expect(stadeDossierAN([
      acte('CMP-DEBATS-AN-DEC', '2024-01-01', 'considéré comme rejeté par l’Assemblée nationale en application de l’article 49, alinéa 3'),
      acte('CMP-DEBATS-SN-DEC', '2024-01-02', 'adopté'),
    ], false)).toBe('examine');
  });
});

describe('depotDossierAN', () => {
  it('prend le premier dépôt, à l’Assemblée ou au Sénat', () => {
    expect(depotDossierAN([acte('AN1-DEPOT', '2024-03-01'), acte('SN1-DEPOT', '2024-01-15')])).toEqual({ chambre: 'senat', date: '2024-01-15' });
    expect(depotDossierAN([acte('AN1-DEPOT', '2024-03-01')])).toEqual({ chambre: 'assemblee', date: '2024-03-01' });
    expect(depotDossierAN([acte('AN1-COM', '2024-03-01')])).toBeNull();
  });
});

describe('natureProjet', () => {
  it('lit la ratification d’ordonnance dans le titre long ou le chemin AN, pas dans le titre court', () => {
    expect(natureProjet({ typloicod: 'pjl', titres: ["Projet de loi ratifiant l'ordonnance n° 2022-1336 relative au code de la commande publique"] }))
      .toBe('ratification_ordonnance');
    expect(natureProjet({ procedureCode: '1', titres: ["Publication d'informations non financières", 'ratification_ordonnance_2017-1180'] }))
      .toBe('ratification_ordonnance');
    expect(natureProjet({ procedureCode: '1', titres: ['Code de la commande publique'] })).toBe('ordinaire');
  });
  it('une habilitation à légiférer par ordonnance reste un texte ordinaire', () => {
    expect(natureProjet({ procedureCode: '1', titres: ['Projet de loi habilitant le Gouvernement à prendre par ordonnances des mesures'] }))
      .toBe('ordinaire');
  });
  it('procédures et types', () => {
    expect(natureProjet({ procedureCode: '6', titres: [] })).toBe('convention');
    expect(natureProjet({ typloicod: 'cvn', titres: [] })).toBe('convention');
    expect(natureProjet({ procedureCode: '21', titres: [] })).toBe('finances');
    expect(natureProjet({ procedureCode: '7', titres: [] })).toBe('constitutionnelle');
    expect(natureProjet({ typloicod: 'pjlo', titres: [] })).toBe('organique');
    // Loi de règlement étiquetée « Proposition de loi ordinaire » par l'AN.
    expect(natureProjet({ procedureCode: '2', titres: ['Règlement du budget 2017'] })).toBe('finances');
  });
});

describe('rolesSignataires', () => {
  it('PM, puis chef de file, puis cosignataires ; un poste cité deux fois compte une fois', () => {
    const pm = poste({ id: 'pm', rangProtocolaire: 1 });
    const a = poste({ id: 'a' });
    const b = poste({ id: 'b' });
    expect(rolesSignataires([
      { poste: pm, source: 'assemblee' }, { poste: a, source: 'assemblee' }, { poste: b, source: 'senat' }, { poste: a, source: 'senat' },
    ])).toEqual([
      { posteId: 'pm', rang: 1, role: 'premier_ministre', source: 'assemblee' },
      { posteId: 'a', rang: 2, role: 'chef_de_file', source: 'assemblee' },
      { posteId: 'b', rang: 3, role: 'cosignataire', source: 'senat' },
    ]);
  });
});

describe('motions', () => {
  it('lit l’alinéa et le premier signataire', () => {
    const t3 = "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Stéphane Peu, Mme Mathilde Panot, Mme Cyrielle Chatelain et 110 députés.";
    const t2 = "la motion de censure, déposée en application de l'article 49, alinéa 2, de la Constitution, par Mme Mathilde Panot et 57 députés.";
    expect(alineaMotion(t3)).toBe(3);
    expect(alineaMotion(t2)).toBe(2);
    expect(premierSignataireMotion(t3)).toBe('Stéphane Peu');
    expect(premierSignataireMotion(t2)).toBe('Mathilde Panot');
    expect(premierSignataireMotion('la motion de censure par Mmes Cyrielle Chatelain, Nadège Abomangoli et 56 députés.')).toBe('Cyrielle Chatelain');
    expect(premierSignataireMotion('… de la Constitution par Mmes Cyrielle Chatelain et Mathilde Panot, MM. André Chassaigne et 146 membres')).toBe('Cyrielle Chatelain');
    expect(premierSignataireMotion('… de la Constitution par Mme Marine Le Pen et 89 membres de l’Assemblée.')).toBe('Marine Le Pen');
  });

  it('rattache l’alinéa 3 à son engagement par voteRefs, pas par la date', () => {
    const g = [{ id: 'g', dateDebut: '2025-10-12', dateFin: null }];
    const { motions } = calculerMotions(
      [
        { id: 's1', uid: 'VTANR5L17V5284', date: '2026-02-02', titre: 'motion de censure … article 49, alinéa 3, …', pour: 269, majoriteRequise: 288, sort: 'rejete' },
        { id: 's2', uid: 'VTANR5L17V5300', date: '2026-02-02', titre: 'motion de censure … article 49, alinéa 3, …', pour: 142, majoriteRequise: 288, sort: 'rejete' },
        { id: 's3', uid: 'VTANR5L17V5301', date: '2026-02-02', titre: 'motion de censure … article 49, alinéa 2, …', pour: 331, majoriteRequise: 288, sort: 'adopte' },
      ],
      [
        { dossierId: 'e1', posteId: 'pm', date: '2026-01-30', texteRef: null, voteRefs: ['VTANR5L17V5284'], datesSeance: [] },
        { dossierId: 'e2', posteId: 'pm', date: '2026-01-30', texteRef: null, voteRefs: ['VTANR5L17V5300'], datesSeance: [] },
      ],
      g,
    );
    expect(motions.map((m) => [m.scrutinId, m.alinea, m.engagementDossierId])).toEqual([
      ['s1', 3, 'e1'], ['s2', 3, 'e2'], ['s3', 2, null],
    ]);
    // Voix, majorité, sort et jour recopiés du scrutin (D19.2)
    expect(motions.map((m) => [m.date, m.pour, m.majoriteRequise, m.adoptee])).toEqual([
      ['2026-02-02', 269, 288, false], ['2026-02-02', 142, 288, false], ['2026-02-02', 331, 288, true],
    ]);
  });
});

describe('engagementsDesMotions (16e législature, sans voteRefs)', () => {
  const e = (dossierId: string, date: string, datesSeance: string[] = []) =>
    ({ dossierId, posteId: 'pm', date, texteRef: null, voteRefs: [], datesSeance });

  it('rattache par la séance de vote, ou par le premier vote qui suit l’engagement', () => {
    const r = engagementsDesMotions(
      [{ uid: 'v1', date: '2022-11-04' }, { uid: 'v2', date: '2022-12-02' }],
      [e('a', '2022-11-02', ['2022-11-04']), e('b', '2022-11-30')],
    );
    expect([...r]).toEqual([['v1', 'a'], ['v2', 'b']]);
  });

  it('ne choisit pas quand deux engagements votent le même jour (24/10/2022)', () => {
    const r = engagementsDesMotions(
      [{ uid: 'v358', date: '2022-10-24' }, { uid: 'v359', date: '2022-10-24' }, { uid: 'v360', date: '2022-10-24' }, { uid: 'v485', date: '2022-10-31' }],
      [e('plf', '2022-10-19', ['2022-10-24']), e('plfss', '2022-10-20'), e('plf2', '2022-10-26', ['2022-10-31'])],
    );
    expect([...r]).toEqual([['v485', 'plf2']]);
  });

  it('un engagement sans séance publiée ne prend pas un vote au-delà de 10 jours', () => {
    expect(engagementsDesMotions([{ uid: 'v', date: '2022-12-20' }], [e('x', '2022-11-30')]).size).toBe(0);
  });
});

describe('calculerReponses', () => {
  it('rattache au poste du jour, compte les autres', () => {
    const postes = [poste({ id: 'p', prenom: 'Bruno', nom: 'Le Maire', dateDebut: '2017-05-17', dateFin: '2024-09-21' })];
    const r = calculerReponses([
      { id: 'i1', date: '2020-01-01', prenom: 'Bruno Le', nom: 'Maire' },
      { id: 'i2', date: '2025-01-01', prenom: 'Bruno', nom: 'Le Maire' },
      { id: 'i3', date: '2020-01-01', prenom: 'Inconnu', nom: 'X' },
    ], postes);
    expect(r.reponses).toEqual([{ interventionId: 'i1', posteId: 'p' }]);
    expect(r.nonRattachees).toBe(2);
  });

  it('rattache un nom composé publié en partie (« Agresti-Roubache » / « Roubache »), jamais un autre prénom', () => {
    const postes = [
      poste({ id: 's', prenom: 'Sabrina', nom: 'Roubache', dateDebut: '2024-02-09', dateFin: '2024-09-05' }),
      poste({ id: 'x', prenom: 'Marc', nom: 'Roubache', dateDebut: '2024-02-09', dateFin: '2024-09-05' }),
    ];
    const r = calculerReponses([
      { id: 'i1', date: '2024-04-09', prenom: 'Sabrina', nom: 'Agresti-Roubache' },
      { id: 'i2', date: '2024-04-09', prenom: 'Julie', nom: 'Agresti-Roubache' },
      { id: 'i3', date: '2024-12-18', prenom: 'Sabrina', nom: 'Agresti-Roubache' },
    ], postes);
    expect(r.reponses).toEqual([{ interventionId: 'i1', posteId: 's' }]);
  });
});

describe('calculerProjets', () => {
  const pm = poste({ id: 'pm', uid: 'PM1', rangProtocolaire: 1, prenom: 'Élisabeth', nom: 'Borne', dateDebut: '2022-05-16' });
  const ministre = poste({ id: 'min', uid: 'PM2', prenom: 'Bruno', nom: 'Le Maire', dateDebut: '2022-05-20' });
  const gouvernements = [{ id: 'g1', dateDebut: '2022-05-16', dateFin: null }];
  const depot = (signet: string, extra: Partial<DepotSenat> = {}): DepotSenat => ({
    signet, chambre: 'senat', typloicod: 'pjl', titreLong: 'Projet de loi relatif à X', dateDepot: '2022-06-15', numeroTexte: null,
    promulgue: false, examine: false, adopteDefinitivement: false,
    ministres: [{ rang: 1, prenom: 'Bruno', nom: 'LE MAIRE', fonction: 'ministre de l’économie' }], ...extra,
  });
  const dossierAN = (uid: string, mandats: string[], actes: unknown[], senat?: string, procedureCode = '1') => ({
    id: `id-${uid}`, uid, procedureCode, titre: 'Titre', titreChemin: null,
    sourceData: {
      initiateur: { acteurs: { acteur: mandats.map((m) => ({ acteurRef: 'PA', mandatRef: m })) } },
      titreDossier: { senatChemin: senat ? `http://www.senat.fr/dossier-legislatif/${senat}.html` : null },
      actesLegislatifs: { acteLegislatif: actes },
    },
  });

  it('complète un projet « PM seul » par les ministres du dépôt au Sénat', () => {
    const { projets } = calculerProjets({
      dossiersAN: [dossierAN('DL1', ['PM1'], [{ codeActe: 'SN1-DEPOT', dateActe: '2022-06-15' }], 'pjl21-700')],
      depotsSenat: [depot('pjl21-700')],
      dossiersSenat: new Map([['pjl21-700', 'senat-700']]),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(projets).toHaveLength(1);
    expect(projets[0]).toMatchObject({ dossierId: 'id-DL1', chambreDepot: 'senat', dateDepot: '2022-06-15', stade: 'depose' });
    expect(projets[0]!.signataires.map((s) => [s.posteId, s.role, s.source])).toEqual([
      ['pm', 'premier_ministre', 'assemblee'], ['min', 'chef_de_file', 'senat'],
    ]);
  });

  it('sans lien vers le Sénat, retrouve le dépôt par le texte de l’acte SN1-DEPOT et sa date (loi organique n° 2020-365)', () => {
    const sn1 = (date: string) => ({ codeActe: 'SN1-DEPOT', dateActe: date, texteAssocie: 'PRJLSNR5S339B0377' });
    const { projets } = calculerProjets({
      dossiersAN: [dossierAN('DL5', ['PM1'], [sn1('2022-06-15')]), dossierAN('DL6', ['PM1'], [sn1('2022-06-16')])],
      // Même numéro, autre date : un texte d'une autre session.
      depotsSenat: [depot('pjl21-377', { numeroTexte: 377 }), depot('pjl22-377', { numeroTexte: 377, dateDepot: '2022-10-01' })],
      dossiersSenat: new Map([['pjl21-377', 'senat-377'], ['pjl22-377', 'senat-22-377']]),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(projets.map((p) => [p.dossierId, p.signataires.map((s) => s.posteId)])).toEqual([
      ['id-DL5', ['pm', 'min']],
      ['id-DL6', ['pm']],
      ['senat-22-377', ['min']],
    ]);
  });

  it('prend le dossier du Sénat pour un dépôt que l’Assemblée n’a pas reçu', () => {
    const { projets } = calculerProjets({
      dossiersAN: [],
      depotsSenat: [depot('pjl21-701', { titreLong: "Projet de loi ratifiant l'ordonnance n° 2022-1336" })],
      dossiersSenat: new Map([['pjl21-701', 'senat-701']]),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(projets[0]).toMatchObject({ dossierId: 'senat-701', nature: 'ratification_ordonnance', chambreDepot: 'senat' });
  });

  it('historique : un dépôt à l’Assemblée transmis au Sénat garde sa chambre ; sans ministre nommé, le gouvernement du jour', () => {
    const { projets } = calculerProjets({
      dossiersAN: [],
      depotsSenat: [depot('pjl21-702', { chambre: 'assemblee', ministres: [] }), depot('Polynesie', { typloicod: 'pjlc' })],
      dossiersSenat: new Map([['pjl21-702', 'senat-702'], ['polynesie', 'senat-polynesie']]),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(projets.map((p) => [p.dossierId, p.chambreDepot, p.gouvernementId, p.signataires.length, p.nature])).toEqual([
      ['senat-702', 'assemblee', 'g1', 0, 'ordinaire'],
      ['senat-polynesie', 'senat', 'g1', 1, 'constitutionnelle'],
    ]);
  });

  it('rattache un auteur DOSLEG par son nom composé (« Bachelot-Narquin », « Bachelot » dans la composition)', () => {
    const bachelot = poste({ id: 'rb', uid: 'P-RB', prenom: 'Roselyne', nom: 'Bachelot', dateDebut: '2022-05-20' });
    const { projets, anomalies } = calculerProjets({
      dossiersAN: [],
      depotsSenat: [depot('pjl21-703', { ministres: [{ rang: 1, prenom: 'Roselyne', nom: 'BACHELOT-NARQUIN', fonction: null }] })],
      dossiersSenat: new Map([['pjl21-703', 'senat-703']]),
      postes: [pm, bachelot],
      gouvernements,
    });
    expect(projets[0]!.signataires.map((s) => [s.posteId, s.role])).toEqual([['rb', 'chef_de_file']]);
    expect(anomalies.auteursSenatNonRattaches).toEqual([]);
  });

  it('ignore une proposition (aucun signataire ministre) et un dépôt d’avant juin 2017', () => {
    const { projets } = calculerProjets({
      dossiersAN: [
        dossierAN('DL2', ['PM-depute'], [{ codeActe: 'AN1-DEPOT', dateActe: '2022-07-01' }], undefined, '2'),
        dossierAN('DL3', ['PM1'], [{ codeActe: 'AN1-DEPOT', dateActe: '2017-06-01' }]),
      ],
      depotsSenat: [],
      dossiersSenat: new Map(),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(projets).toEqual([]);
  });

  it('un dossier de procédure « projet » sans signataire à l’AN prend les ministres du Sénat, sur le dossier AN', () => {
    const { projets } = calculerProjets({
      dossiersAN: [dossierAN('DL4', [], [{ codeActe: 'SN1-DEPOT', dateActe: '2022-06-15' }], 'pjl21-703', '6')],
      depotsSenat: [depot('pjl21-703', { typloicod: 'cvn' })],
      dossiersSenat: new Map([['pjl21-703', 'senat-703']]),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(projets.map((p) => [p.dossierId, p.nature, p.signataires.map((s) => s.posteId)])).toEqual([['id-DL4', 'convention', ['min']]]);
  });

  describe('historique : dossiers de la 14e législature (G6, étape 4)', () => {
    const periode = { debut: '1977-10-01', avant: '2023-01-01' };
    const an1 = (date: string, numero: string) => ({ codeActe: 'AN1-DEPOT', dateActe: date, texteAssocie: `PRJLANR5L14B${numero}` });

    it('lit le texte de dépôt à l’Assemblée cité par l’acte AN1-DEPOT', () => {
      expect(texteDepotAN(actesDossier({ actesLegislatifs: { acteLegislatif: [an1('2016-07-19', '3968')] } }))).toEqual({ numero: 3968, date: '2016-07-19' });
      expect(texteDepotAN([acte('SN1-DEPOT', '2016-07-19')])).toBeNull();
    });

    it('sans lien vers le Sénat, retrouve un dépôt DOSLEG à l’Assemblée par son numéro et sa date : un seul projet, sur le dossier AN', () => {
      const { projets, signetsPris } = calculerProjets({
        // Prorogation de l'état d'urgence, juillet 2016 : l'archive de la 14e ne donne pas le signet.
        dossiersAN: [dossierAN('DL7', ['PM1', 'PM2'], [an1('2022-07-19', '3968')])],
        depotsSenat: [depot('pjl15-803', { chambre: 'assemblee', numeroTexte: 3968, dateDepot: '2022-07-19', promulgue: true })],
        dossiersSenat: new Map([['pjl15-803', 'senat-803']]),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => [p.dossierId, p.chambreDepot, p.stade])).toEqual([['id-DL7', 'assemblee', 'promulgue']]);
      expect([...signetsPris]).toEqual(['pjl15-803']);
    });

    it('un numéro de texte de l’Assemblée ne retrouve pas un dépôt du Sénat de même numéro', () => {
      const { projets } = calculerProjets({
        dossiersAN: [dossierAN('DL8', ['PM1', 'PM2'], [an1('2022-07-19', '377')])],
        depotsSenat: [depot('pjl21-377', { numeroTexte: 377, dateDepot: '2022-07-19' })],
        dossiersSenat: new Map([['pjl21-377', 'senat-377']]),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => p.dossierId)).toEqual(['id-DL8', 'senat-377']);
    });

    it('un lien faux vers le Sénat (ppl pour pjl) est traité comme absent', () => {
      const sn1 = { codeActe: 'SN1-DEPOT', dateActe: '2022-06-15', texteAssocie: 'PRJLSNR5S259B0348' };
      const { projets } = calculerProjets({
        dossiersAN: [dossierAN('DL9', ['PM1', 'PM2'], [an1('2022-06-10', '2586'), sn1], 'ppl15-348')],
        depotsSenat: [depot('pjl15-348', { chambre: 'assemblee', numeroTexte: 2586, dateDepot: '2022-06-10' })],
        dossiersSenat: new Map([['pjl15-348', 'senat-348']]),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => p.dossierId)).toEqual(['id-DL9']);
    });

    it('ne retient que les dépôts de la période demandée', () => {
      const { projets } = calculerProjets({
        dossiersAN: [dossierAN('DL10', ['PM1'], [an1('2023-02-01', '1')])],
        depotsSenat: [],
        dossiersSenat: new Map(),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets).toEqual([]);
    });

    it('un texte « déposé » qui n’ouvre pas de nouveau dépôt (texte transmis) retrouve son dépôt par son numéro', () => {
      // Loi de modernisation de l'économie : déposée à l'Assemblée, le texte adopté est « déposé » au Sénat.
      const transmis = dossierAN('DL-S', ['PM1'], [{ codeActe: 'SN1-DEPOT', dateActe: '2022-09-18', texteAssocie: 'PRJLSNR5S079B0398' }]);
      const { projets, anomalies } = calculerProjets({
        dossiersAN: [dossierAN('DL-A', ['PM1', 'PM2'], [an1('2022-06-28', '0842')]), transmis],
        depotsSenat: [],
        depotsReference: [depot('pjl07-398', {
          chambre: 'assemblee', numeroTexte: 842, dateDepot: '2022-06-28',
          textes: [{ chambre: 'assemblee', numero: 842, date: '2022-06-28' }, { chambre: 'senat', numero: 398, date: '2022-09-18' }],
        })],
        dossiersSenat: new Map(),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => [p.dossierId, p.dateDepot])).toEqual([['id-DL-A', '2022-06-28']]);
      expect(anomalies.doublonsAN).toEqual(['DL-S → DL-A']);
    });

    it('une transmission ne fait pas un second projet : le dossier du premier dépôt le porte (accord avec les Pays-Bas)', () => {
      const sn1 = { codeActe: 'SN1-DEPOT', dateActe: '2022-06-08', texteAssocie: 'PRJLSNR5S359B0654' };
      const { projets, anomalies } = calculerProjets({
        dossiersAN: [
          dossierAN('DLR5L16N45914', ['PM2'], [{ codeActe: 'AN1-DEPOT', dateActe: '2022-06-30' }], 'pjl21-654', '6'),
          dossierAN('DLR5L15N45830', ['PM1', 'PM2'], [sn1], 'pjl21-654', '6'),
        ],
        depotsSenat: [],
        depotsReference: [depot('pjl21-654', { numeroTexte: 654, dateDepot: '2022-06-08', decisions: [{ chambre: 'senat', date: '2022-06-21' }] })],
        dossiersSenat: new Map(),
        postes: [pm, ministre],
        gouvernements,
      });
      expect(projets.map((p) => [p.dossierId, p.dateDepot, p.chambreDepot])).toEqual([['id-DLR5L15N45830', '2022-06-08', 'senat']]);
      expect(anomalies.doublonsAN).toEqual(['DLR5L16N45914 → DLR5L15N45830']);
    });

    it('deux dossiers AN pour un même dépôt au Sénat : un projet, sur le plus complet (convention avec le Niger, 2019)', () => {
      const sn1 = { codeActe: 'SN1-DEPOT', dateActe: '2022-09-04', texteAssocie: 'PRJLSNR5S319B0709' };
      const { projets, anomalies } = calculerProjets({
        dossiersAN: [
          dossierAN('DLR5L15N37722', ['PM1'], [sn1], undefined, '6'),
          dossierAN('DLR5L15N37727', ['PM1'], [sn1, { codeActe: 'AN1-DEPOT', dateActe: '2022-12-19' }], 'pjl18-709', '6'),
        ],
        depotsSenat: [depot('pjl18-709', { numeroTexte: 709, dateDepot: '2022-09-04', typloicod: 'cvn' })],
        dossiersSenat: new Map([['pjl18-709', 'senat-709']]),
        postes: [pm, ministre],
        gouvernements,
      });
      expect(projets.map((p) => [p.dossierId, p.signataires.map((s) => s.posteId)])).toEqual([['id-DLR5L15N37727', ['pm', 'min']]]);
      expect(anomalies.doublonsAN).toEqual(['DLR5L15N37722 → DLR5L15N37727']);
    });

    it('un redépôt dans l’autre chambre d’un texte jamais examiné est un second projet (convention avec le Cambodge, 14e)', () => {
      const sn1 = { codeActe: 'SN1-DEPOT', dateActe: '2022-09-27', texteAssocie: 'PRJLSNR5S279B0523' };
      const { projets, anomalies } = calculerProjets({
        dossiersAN: [
          dossierAN('DLR5L14N35771', ['PM2'], [sn1], 'pjl16-523', '6'),
          dossierAN('DLR5L14N35263', ['PM1', 'PM2'], [an1('2022-06-28', '4065')], undefined, '6'),
        ],
        // Deux dépôts DOSLEG, séparés par un retrait à l'Assemblée.
        depotsSenat: [depot('pjl16-523', { chambre: 'assemblee', numeroTexte: 4065, dateDepot: '2022-06-28', typloicod: 'cvn' })],
        depotsReference: [
          depot('pjl16-523', { chambre: 'assemblee', numeroTexte: 4065, dateDepot: '2022-06-28', typloicod: 'cvn' }),
          depot('pjl16-523', { numeroTexte: 523, dateDepot: '2022-09-27', typloicod: 'cvn' }),
        ],
        dossiersSenat: new Map([['pjl16-523', 'senat-523']]),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => [p.dossierId, p.dateDepot, p.chambreDepot])).toEqual([
        ['id-DLR5L14N35771', '2022-09-27', 'senat'],
        ['id-DLR5L14N35263', '2022-06-28', 'assemblee'],
      ]);
      expect(anomalies.doublonsAN).toEqual([]);
    });

    it('la promulgation du projet ne vaut que pour son dernier dépôt', () => {
      const premier = depot('pjl16-523', { chambre: 'assemblee', numeroTexte: 4065, dateDepot: '2022-02-01', promulgue: true, typloicod: 'cvn' });
      const dernier = depot('pjl16-523', { numeroTexte: 665, dateDepot: '2022-06-15', promulgue: true, typloicod: 'cvn' });
      const { projets } = calculerProjets({
        dossiersAN: [
          dossierAN('DL-A', ['PM1', 'PM2'], [an1('2022-02-01', '4065')], undefined, '6'),
          dossierAN('DL-S', ['PM1', 'PM2'], [{ codeActe: 'SN1-DEPOT', dateActe: '2022-06-15', texteAssocie: 'PRJLSNR5S459B0665' }], undefined, '6'),
        ],
        depotsSenat: [],
        depotsReference: [premier, dernier],
        dossiersSenat: new Map(),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => [p.dossierId, p.stade])).toEqual([['id-DL-A', 'depose'], ['id-DL-S', 'promulgue']]);
      expect(stadeDepotDosleg(premier, dernier)).toBe('depose');
      expect(stadeDepotDosleg({ ...premier, decisions: [{ chambre: 'assemblee', date: '2022-03-01' }] }, dernier)).toBe('examine');
      expect(stadeDepotDosleg(dernier, undefined)).toBe('promulgue');
    });

    it('un texte du Sénat repris par l’Assemblée dans la législature suivante prend la date de son dépôt au Sénat, hors de la nuit', () => {
      // Physicien médical : déposé au Sénat le 30/03/2017 (Cazeneuve), dossier AN de la 15e daté du 29/06/2017.
      const transmis = dossierAN('DLR5L15N35846', ['PM1'], [{ codeActe: 'AN1-DEPOT', dateActe: '2017-06-29' }], 'pjl16-489');
      const reference = [depot('pjl16-489', { dateDepot: '2017-03-30', decisions: [{ chambre: 'senat', date: '2017-05-10' }] })];
      const nuit = calculerProjets({ dossiersAN: [transmis], depotsSenat: [], depotsReference: reference, dossiersSenat: new Map(), postes: [pm, ministre], gouvernements });
      expect(nuit.projets).toEqual([]);
      expect([...nuit.signetsPris]).toEqual(['pjl16-489']);
      // Pour l'historique, sans dossier AN de la 14e : le dossier du Sénat.
      const historique = calculerProjets({
        dossiersAN: [],
        depotsSenat: reference,
        dossiersSenat: new Map([['pjl16-489', 'senat-489']]),
        postes: [pm, poste({ id: 'min', uid: 'PM2', prenom: 'Bruno', nom: 'Le Maire', dateDebut: '2017-01-01' })],
        gouvernements: [{ id: 'g0', dateDebut: '2016-12-06', dateFin: '2017-05-14' }, ...gouvernements],
        periode: { debut: '1977-10-01', avant: '2017-06-21' },
      });
      expect(historique.projets.map((p) => [p.dossierId, p.dateDepot])).toEqual([['senat-489', '2017-03-30']]);
    });

    it('un nouveau dépôt dans la même chambre garde sa date (convention redéposée au début de la 14e)', () => {
      const { projets, anomalies } = calculerProjets({
        dossiersAN: [dossierAN('DLR5L14N28859', ['PM1', 'PM2'], [an1('2022-06-27', '0012')], undefined, '6')],
        // DOSLEG garde le dépôt de la législature précédente, devenu caduc.
        depotsSenat: [],
        depotsReference: [depot('pjl11-500', { chambre: 'assemblee', numeroTexte: 12, dateDepot: '2022-06-27' }), depot('pjl11-501', { chambre: 'assemblee', dateDepot: '2022-01-10' })],
        dossiersSenat: new Map(),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => [p.dateDepot, p.chambreDepot])).toEqual([['2022-06-27', 'assemblee']]);
      expect(anomalies.horsGouvernement).toEqual([]);
    });

    it('un redépôt au Sénat d’un projet déposé à l’Assemblée sous une législature précédente reste un second projet', () => {
      // Ratification déposée à l'Assemblée en 2018 (texte 727), redéposée au Sénat par Borne le 15/06/2022.
      const an2018 = dossierAN('DLR5L15N36426', ['PM1', 'PM2'], [{ codeActe: 'AN1-DEPOT', dateActe: '2022-02-28', texteAssocie: 'PRJLANR5L15B0727' }]);
      const { projets } = calculerProjets({
        dossiersAN: [an2018],
        depotsSenat: [depot('pjl21-670', { dateDepot: '2022-06-15' })],
        depotsReference: [depot('pjl21-670', { chambre: 'assemblee', numeroTexte: 727, dateDepot: '2022-02-28' })],
        dossiersSenat: new Map([['pjl21-670', 'senat-670']]),
        postes: [pm, ministre],
        gouvernements,
      });
      expect(projets.map((p) => [p.dossierId, p.dateDepot])).toEqual([['id-DLR5L15N36426', '2022-02-28'], ['senat-670', '2022-06-15']]);
    });

    it('un texte retiré puis redéposé sans dossier AN : un projet sur le dossier du Sénat, son dernier dépôt', () => {
      const { projets } = calculerProjets({
        dossiersAN: [],
        depotsSenat: [
          depot('pjl06-328', { chambre: 'assemblee', dateDepot: '2022-01-10', ministres: [] }),
          depot('pjl06-328', { dateDepot: '2022-06-07', promulgue: true }),
        ],
        dossiersSenat: new Map([['pjl06-328', 'senat-328']]),
        postes: [pm, ministre],
        gouvernements,
        periode,
      });
      expect(projets.map((p) => [p.dossierId, p.dateDepot, p.stade, p.signataires.map((s) => s.posteId)])).toEqual([
        ['senat-328', '2022-06-07', 'promulgue', ['min']],
      ]);
    });

    it('dossiersANDeProjet : procédure de projet ou initiateur ministre, sans 49.3 ni déclaration', () => {
      const brut = (uid: string, code: string, mandats: string[]) =>
        ({ uid, legislature: '14', procedureParlementaire: { code }, initiateur: { acteurs: { acteur: mandats.map((m) => ({ mandatRef: m })) } } }) as never;
      const retenus = dossiersANDeProjet(
        [brut('A', '1', []), brut('B', '5', ['PM2']), brut('C', '2', ['PA-depute']), brut('D', '13', ['PM1']), brut('E', '11', ['PM1'])],
        [pm, ministre],
      );
      expect(retenus.map((d) => (d as { uid: string }).uid)).toEqual(['A', 'B']);
    });
  });

  it('signale un auteur du Sénat sans poste à la date du dépôt', () => {
    const { anomalies } = calculerProjets({
      dossiersAN: [],
      depotsSenat: [depot('pjl21-702', { ministres: [{ rang: 1, prenom: 'Inconnu', nom: 'X', fonction: null }] })],
      dossiersSenat: new Map([['pjl21-702', 'senat-702']]),
      postes: [pm, ministre],
      gouvernements,
    });
    expect(anomalies.auteursSenatNonRattaches).toEqual(['pjl21-702 : Inconnu X (2022-06-15)']);
  });
});
