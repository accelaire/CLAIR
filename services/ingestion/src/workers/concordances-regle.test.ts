import { describe, expect, it } from 'vitest';
import { chercherCandidats, compterMotsPropres, extraire, plier, suitesDesTitres, type Fiche, type TexteAmendement } from './concordances-regle';

const MESURE = "porter le taux réduit de TVA à 5,5 % sur les travaux d'isolation des logements sociaux situés en zone rurale dès le premier euro";
const fiche = (champs: Partial<Fiche> = {}): Fiche => ({ id: 'F', organisation: 'O', objet: `PLF : ${MESURE}.`, observation: null, debut: '2025-01-01', fin: '2025-12-31', ...champs });
const amendement = (champs: Partial<TexteAmendement> = {}): TexteAmendement => ({ id: 'A', dateDepot: '2025-10-20', dossierId: 'D', dispositif: 'Supprimer cet article.', expose: `Cet amendement vise à ${MESURE}, comme annoncé.`, ...champs });

async function chercher(fiches: Fiche[], amendements: TexteAmendement[], titres: string[] = []) {
  const lots = async function* () {
    for (const a of amendements) yield [a];
  };
  return (await chercherCandidats(fiches, lots(), titres)).candidats;
}

describe('plier', () => {
  it('garde la longueur : les positions valent dans le texte d’origine', () => {
    const t = 'Écœuré, l’ÉTÉ à Œuilly ½ İzmir ﬁn 𝐀';
    expect(plier(t)).toHaveLength(t.length);
    expect(plier('ÉTÉ À')).toBe('ete a');
  });
});

describe('chercherCandidats', () => {
  it('rend le passage commun, tel qu’écrit de chaque côté', async () => {
    const a = amendement({ expose: `Cet amendement vise à ${MESURE.toUpperCase().replace(/ /g, '\u00a0 ')}, comme annoncé.` });
    const [c, ...reste] = await chercher([fiche()], [a]);
    expect(reste).toEqual([]);
    expect(c).toMatchObject({ activiteId: 'F', amendementId: 'A', champHatvp: 'objet', champAmendement: 'expose', passageHatvp: MESURE, nbOrganisations: 1, nbDossiers: 1 });
    expect(extraire(a.expose!, c!.debut, c!.mots)).toBe(MESURE.toUpperCase());
  });

  it('exige un dépôt pendant l’exercice déclaré, bornes comprises', async () => {
    const le = (dateDepot: string | null) => chercher([fiche()], [amendement({ dateDepot })]);
    expect(await le('2025-01-01')).toHaveLength(1);
    expect(await le('2025-12-31')).toHaveLength(1);
    expect(await le('2024-12-31')).toEqual([]);
    expect(await le('2026-01-01')).toEqual([]);
    expect(await le(null)).toEqual([]);
  });

  it('ne réunit pas deux champs voisins en un passage', async () => {
    const mots = MESURE.split(' ');
    const coupee = fiche({ objet: mots.slice(0, 12).join(' '), observation: mots.slice(12).join(' ') });
    expect(await chercher([coupee], [amendement()])).toEqual([]);
  });

  it('écarte un passage que trop d’organisations ou de dossiers emploient', async () => {
    const organisations = Array.from({ length: 9 }, (_, i) => fiche({ id: `F${i}`, organisation: `O${i}` }));
    expect(await chercher(organisations.slice(0, 8), [amendement()])).toHaveLength(8);
    expect(await chercher(organisations, [amendement()])).toEqual([]);
    const dossiers = Array.from({ length: 9 }, (_, i) => amendement({ id: `A${i}`, dossierId: `D${i}` }));
    expect(await chercher([fiche()], dossiers)).toEqual([]);
    // Neuf fiches d'une seule organisation, ou neuf amendements d'un seul dossier, restent rares.
    expect(await chercher(organisations.map((f) => ({ ...f, organisation: 'O' })), [amendement()])).toHaveLength(9);
    expect(await chercher([fiche()], dossiers.map((a) => ({ ...a, dossierId: 'D' })))).toHaveLength(9);
  });

  it('écarte un passage fait du seul titre d’une loi, mais garde la mesure plus courte qui suit', async () => {
    const titre = 'Garantir la souveraineté alimentaire de la nation en protégeant les surfaces agricoles, les haies, les zones humides et les prairies permanentes contre les projets commerciaux';
    const seul = fiche({ objet: titre });
    const a = amendement({ expose: `${titre}. Il propose de ${MESURE}.` });
    expect(await chercher([seul], [a])).toHaveLength(1);
    expect(await chercher([seul], [a], [titre])).toEqual([]);
    const [c] = await chercher([fiche({ objet: `${titre} : ${MESURE}` })], [a], [titre]);
    expect(c!.passageHatvp).toBe(MESURE);
  });
});

describe('compterMotsPropres', () => {
  const compter = (p: string, titres: string[] = []) => compterMotsPropres(p, suitesDesTitres(titres));

  it('ne compte ni renvoi, ni date, ni titre de loi', () => {
    expect(compter("au 31 décembre 2025 au sens de l'article L. 233-3 du code de commerce")).toBeLessThan(8);
    expect(compter('la loi n° 2021-1104 du 22 août 2021 portant lutte contre le dérèglement climatique')).toBe(1);
  });

  it('ne prend pas quatre ou cinq mots banals pour un titre', () => {
    const titre = 'Aide à l’embauche pour les entreprises qui emploient un apprenti';
    expect(compter('une prime pour les entreprises qui recrutent', [titre])).toBe(7);
    expect(compter('aide à l’embauche pour les entreprises', [titre])).toBe(0);
  });
});
