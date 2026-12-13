import { describe, expect, it } from 'vitest';
import { domaineDuPortefeuille } from '../assemblee-nationale/domaines-ministeriels';
import { numerosGouvernements, slugGouvernement } from '../../workers/gouvernements';
import { FIN_HISTORIQUE, historiqueEmbarque, validerHistorique, type DonneesHistoriques } from './historique';

// Les vrais fichiers du dépôt : un fichier fautif casse la CI avant d'arriver en prod.
const d = historiqueEmbarque();
const valider = (x: DonneesHistoriques) => validerHistorique(x, domaineDuPortefeuille);
const copie = (): DonneesHistoriques => JSON.parse(JSON.stringify(d));

describe('fichier historique du dépôt', () => {
  it('passe la validation complète', () => {
    expect(valider(d)).toEqual([]);
  });

  it('couvre Debré à Villepin, 31 gouvernements', () => {
    const tries = [...d.gouvernements].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
    expect(tries).toHaveLength(31);
    expect(tries[0]).toMatchObject({ uid: 'HIST-G-1959-01-08', libelleSource: 'DEBRE' });
    expect(tries.at(-1)).toMatchObject({ libelleSource: 'VILLEPIN', dateFin: FIN_HISTORIQUE });
  });

  it('donne les slugs de la spec (D7), Chirac 1974 et 1986 compris', () => {
    const slugs = d.gouvernements.map((g) => slugGouvernement(g.libelleSource));
    expect(slugs).toEqual(expect.arrayContaining(['debre', 'pompidou-1', 'pompidou-4', 'couve-de-murville', 'chaban-delmas', 'chirac-1', 'chirac-2', 'villepin', 'beregovoy', 'juppe-2']));
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('numérote Chirac 1974 puis 1986 comme une seule personne', () => {
    const numeros = numerosGouvernements(
      d.gouvernements.map((g) => ({ uid: g.uid, libelleSource: g.libelleSource, dateDebut: g.dateDebut, dateFin: g.dateFin })),
      d.postes.map((p) => ({
        uid: p.uid, gouvernementUid: p.gouvernement, acteurUid: p.personne, organeUid: p.organe, qualite: p.qualite,
        qualiteAccordee: p.qualiteAccordee, rangProtocolaire: p.rangProtocolaire, intitule: p.intitule,
        intituleCourt: p.intituleCourt, intituleComplement: p.intituleComplement, dateDebut: p.dateDebut, dateFin: p.dateFin,
        datePublication: null,
      })),
    );
    expect(numeros.get('HIST-G-1974-05-27')).toBe(1);
    expect(numeros.get('HIST-G-1986-03-20')).toBe(2);
    expect(numeros.get('HIST-G-1968-07-10')).toBe(1);
  });

  it('n’a aucun Premier ministre de l’AMO30 : les rangs se calculent de chaque côté de la frontière (D2)', () => {
    const personnes = new Map(d.personnes.map((p) => [p.id, p]));
    const premiers = new Set(d.postes.filter((p) => p.rangProtocolaire === 1).map((p) => personnes.get(p.personne)!.nom));
    for (const nom of ['Fillon', 'Ayrault', 'Valls', 'Cazeneuve', 'Philippe', 'Castex', 'Borne', 'Attal', 'Barnier', 'Bayrou', 'Lecornu']) {
      expect(premiers.has(nom)).toBe(false);
    }
  });

  it('reprend les membres déjà connus de l’AMO30 par leur PA, sans doublon de personne', () => {
    const amo30 = d.personnes.filter((p) => p.amo30);
    expect(amo30.length).toBe(36);
    expect(amo30.every((p) => /^PA\d+$/.test(p.id))).toBe(true);
    expect(amo30.find((p) => p.nom === 'Juppé')).toBeDefined();
  });

  it('a une civilité pour chacun et compte les femmes (D12)', () => {
    expect(d.personnes.every((p) => p.civilite === 'M.' || p.civilite === 'Mme')).toBe(true);
    expect(d.personnes.filter((p) => p.civilite === 'Mme').length).toBeGreaterThan(50);
  });

  it('garde les intérims d’Alain Poher à part (D6)', () => {
    expect(d.presidences.filter((p) => p.interim).map((p) => p.nom)).toEqual(['Poher', 'Poher']);
  });
});

describe('validerHistorique : un fichier vide ou tronqué ne passe pas (D2)', () => {
  it('refuse un fichier vide', () => {
    const erreurs = valider({ gouvernements: [], personnes: [], postes: [], presidences: [] });
    expect(erreurs.length).toBeGreaterThan(0);
    expect(erreurs.join(' ')).toMatch(/0 gouvernements/);
  });

  it('refuse un gouvernement retiré : le trou se voit', () => {
    const x = copie();
    x.gouvernements = x.gouvernements.filter((g) => g.uid !== 'HIST-G-1981-06-22');
    x.postes = x.postes.filter((p) => p.gouvernement !== 'HIST-G-1981-06-22');
    expect(valider(x).join(' ')).toMatch(/ni trou ni chevauchement/);
  });

  it('refuse un gouvernement qui passe la frontière du 17/05/2007', () => {
    const x = copie();
    x.gouvernements.find((g) => g.libelleSource === 'VILLEPIN')!.dateFin = '2007-05-18';
    expect(valider(x).join(' ')).toMatch(/dernier gouvernement fini le 2007-05-18/);
  });

  it('refuse un identifiant hors du périmètre HIST-', () => {
    const x = copie();
    x.postes[0]!.uid = 'PM123456';
    expect(valider(x).join(' ')).toMatch(/préfixe HIST-P- absent/);
  });

  it('refuse un poste sans domaine, une civilité inconnue, une personne inconnue', () => {
    const x = copie();
    x.postes[1]!.intituleCourt = 'Portefeuille inventé';
    x.personnes.find((p) => !p.amo30)!.civilite = null;
    x.postes[2]!.personne = 'HIST-M-9999';
    const e = valider(x).join(' ');
    expect(e).toMatch(/sans domaine/);
    expect(e).toMatch(/civilité inconnue/);
    expect(e).toMatch(/personne HIST-M-9999 inconnue/);
  });

  it('refuse deux Premiers ministres dans un gouvernement', () => {
    const x = copie();
    const pm = x.postes.find((p) => p.rangProtocolaire === 1)!;
    x.postes.push({ ...pm, uid: 'HIST-P-9999' });
    expect(valider(x).join(' ')).toMatch(/2 postes de Premier ministre/);
  });
});
