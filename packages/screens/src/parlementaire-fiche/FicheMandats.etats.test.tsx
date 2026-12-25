import type {
  FonctionGouvernementale,
  FonctionParlementaire,
  MandatParlementaire,
  ParlementaireDetail,
} from "@clair/data";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { FicheMandats, mandatsDeLaFiche, periodeDe, versFonction } from "./FicheMandats.tsx";
import { ficheExemple, mandatsLocauxExemple } from "./fixtures.ts";

// Données FICTIVES dérivées de la fiche d'exemple.
const [mandat17] = ficheExemple.mandatsParlementaires;
const [fonction] = ficheExemple.mandats;
if (!mandat17 || !fonction) throw new Error("fixture incomplète");

const mandat16: MandatParlementaire = {
  ...mandat17,
  id: "mandat-16",
  legislature: 16,
  dateDebut: "2022-06-22T00:00:00.000Z",
  dateFin: "2024-06-09T00:00:00.000Z",
  groupe: null,
  circonscription: null,
};

const fonctionLibre: FonctionParlementaire = {
  ...fonction,
  id: "fonction-libre",
  typeOrgane: "GE",
  institution: null,
  commission: null,
  dateDebut: "2023-01-10T00:00:00.000Z",
  dateFin: "2024-06-01T00:00:00.000Z",
};

describe("periodeDe", () => {
  it("nomme la législature, la mandature ou le mandat sans période", () => {
    expect(periodeDe(mandat17)).toBe("XVIIe législature");
    expect(periodeDe({ ...mandat17, chambre: "senat", legislature: null, mandature: 2023 })).toBe(
      "Mandature 2023",
    );
    expect(periodeDe({ ...mandat17, chambre: "senat", legislature: null, mandature: null })).toBe(
      "Mandat de sénateur",
    );
    expect(periodeDe({ ...mandat17, legislature: null, mandature: null })).toBe("Mandat de député");
  });
});

describe("versFonction", () => {
  it("lie une commission connue", () => {
    expect(versFonction(fonction)).toMatchObject({
      organe: "Commission des exemples",
      href: "/commissions/commission-exemple",
    });
  });

  it("prend l'institution, à défaut le type d'organe, sans lien", () => {
    expect(versFonction({ ...fonctionLibre, institution: "Groupe d'études" })).toMatchObject({
      organe: "Groupe d'études",
      href: undefined,
    });
    expect(versFonction(fonctionLibre).organe).toBe("GE");
  });
});

describe("mandatsDeLaFiche", () => {
  it("range les mandats du plus récent au plus ancien et y rattache les fonctions", () => {
    const fiche: ParlementaireDetail = {
      ...ficheExemple,
      mandatsParlementaires: [mandat16, mandat17],
      mandats: [
        fonction,
        fonctionLibre,
        { ...fonctionLibre, id: "avant", dateDebut: "2024-07-01", dateFin: "2024-07-05" },
      ],
    };
    const [recent, ancien] = mandatsDeLaFiche(fiche);
    expect(recent?.id).toBe("mandat-17");
    expect(recent?.groupe).toMatchObject({
      sigle: "EXE",
      href: "/groupes/assemblee/exemple?legislature=17",
    });
    expect(recent?.circonscription).toBe("99 - Circonscription 2 (99)");
    // Une fonction hors de tout mandat va au plus proche.
    expect(recent?.fonctions?.map((f) => f.id)).toEqual(["fonction-1", "avant"]);
    expect(ancien).toMatchObject({ groupe: null, circonscription: null });
    expect(ancien?.fonctions?.map((f) => f.id)).toEqual(["fonction-libre"]);
  });

  it("ignore les fonctions d'une fiche sans mandat", () => {
    expect(mandatsDeLaFiche({ ...ficheExemple, mandatsParlementaires: [] })).toEqual([]);
  });
});

const poste: FonctionGouvernementale = {
  type: "poste_ministeriel",
  uid: "M1",
  qualite: "Ministre",
  intitule: "Ministère des exemples",
  intituleCourt: "Exemples",
  dateDebut: "2025-01-01",
  dateFin: null,
  gouvernement: { uid: "G2", slug: "fictif-ii", nom: "Fictif II" },
  domaine: "exemples",
  rangProtocolaire: 20,
};

describe("groupe d'un mandat", () => {
  const lien = (patch: Partial<MandatParlementaire>) =>
    mandatsDeLaFiche({ ...ficheExemple, mandatsParlementaires: [{ ...mandat17, ...patch }] })[0]
      ?.groupe?.href;

  it("mène à la page du groupe à l'époque du mandat", () => {
    expect(lien({ legislature: null })).toBe("/groupes/assemblee/exemple");
    const senat = { chambre: "senat" as const, legislature: null };
    expect(lien(senat)).toBe("/groupes/senat/exemple");
    expect(lien({ ...senat, dateDebut: "2017-10-02", dateFin: "2023-10-01" })).toBe(
      "/groupes/senat/exemple?session=2017",
    );
    expect(lien({ ...senat, dateDebut: "2018-03-02", dateFin: "2023-10-01" })).toBe(
      "/groupes/senat/exemple?session=2017",
    );
  });
});

describe("FicheMandats", () => {
  const entrees = () =>
    [...screen.getByRole("list", { name: "Mandats" }).querySelectorAll(":scope > li")].map(
      (li) => li.textContent,
    );

  it("rend la frise d'une fiche sans fonction gouvernementale ni sexe connu", () => {
    renderScreen(
      <FicheMandats
        fiche={{ ...ficheExemple, sexe: null, fonctionsGouvernementales: undefined }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Mandats" })).toBeInTheDocument();
  });

  it("regroupe un poste reconduit et garde la présidence à part", () => {
    renderScreen(
      <FicheMandats
        fiche={{
          ...ficheExemple,
          sexe: "M",
          fonctionsGouvernementales: [
            poste,
            {
              ...poste,
              uid: "M0",
              dateDebut: "2024-09-21",
              dateFin: "2024-12-20",
              gouvernement: { uid: "G1", slug: "fictif-i", nom: "Fictif I" },
            },
            {
              ...poste,
              type: "presidence",
              uid: "PR",
              qualite: "Président de la République",
              dateDebut: "2017-05-14",
              dateFin: "2022-05-13",
              gouvernement: null,
            },
          ],
        }}
      />,
    );
    expect(entrees()).toHaveLength(3);
    expect(entrees()[0]).toContain("Gouvernements Fictif I et Fictif II");
    expect(entrees()[2]).toContain("Président de la République");
    expect(screen.getByRole("link", { name: "Fictif I" })).toHaveAttribute(
      "href",
      "/gouvernements/fictif-i",
    );
  });

  it("range les mandats locaux dans la frise, fonction et lieu séparés", () => {
    renderScreen(<FicheMandats fiche={{ ...ficheExemple, mandatsLocaux: mandatsLocauxExemple }} />);
    expect(entrees()[0]).toBe("Maire d'Exemple-sur-Mermars 2026 →à en cours");
    expect(entrees()[1]).toContain("Conseillère régionale");
    expect(entrees()[1]).toContain("Région Exemple");
    expect(entrees()[2]).toContain("Députée · XVIIe législature");
  });

  it("garde les fonctions d'une fiche sans mandat, et ne rend rien sans rien", () => {
    const vide = { ...ficheExemple, mandatsParlementaires: [] };
    const { unmount } = renderScreen(<FicheMandats fiche={vide} />);
    expect(screen.getByText("Commission des exemples")).toBeInTheDocument();
    unmount();
    renderScreen(<FicheMandats fiche={{ ...vide, mandats: [] }} />);
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
