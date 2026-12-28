import { ApiError, type Query } from "@clair/api-client";
import type { AmendementDuDossier } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { jumeauExemple, origineExemple } from "../origine-texte/fixtures.ts";
import { DiscussionsEtSousAmendements, SousAmendementDe } from "./AmendementSeance.tsx";
import { enSeanceExemple, lieExemple } from "./fixtures.ts";

const CHEMIN = "/dossiers/DLEXEMPLE1/amendements";
const page = (data: AmendementDuDossier[], total = data.length, courante = 1) => ({
  data,
  meta: { total, page: courante, limit: 100, totalPages: Math.ceil(total / 100) },
});

describe("SousAmendementDe", () => {
  const parent = { id: "p", uid: "AMPARENT", numero: "662", auteurLibelle: "Le Gouvernement" };

  it("mène à l'amendement dans son dossier, ou le nomme seulement", () => {
    const { getByRole, rerender, getByText, queryByRole } = renderScreen(
      <SousAmendementDe amendement={{ amendementParent: parent }} dossierUid="DLEXEMPLE1" />,
    );
    expect(getByRole("link", { name: "l'amendement n°662 du Gouvernement" })).toHaveAttribute(
      "href",
      "/dossiers/DLEXEMPLE1?tab=amendements&amendement=AMPARENT",
    );
    rerender(
      <SousAmendementDe amendement={{ amendementParent: { ...parent, auteurLibelle: null } }} />,
    );
    expect(queryByRole("link")).toBeNull();
    expect(getByText(/Sous-amendement à l'amendement n°662$/)).toBeInTheDocument();
  });

  it("ne dit rien d'un amendement sans parent", () => {
    const { queryByText } = renderScreen(<SousAmendementDe amendement={{}} />);
    expect(queryByText(/Sous-amendement/)).toBeNull();
  });
});

describe("DiscussionsEtSousAmendements", () => {
  it("rien sans pastille ; l'en-tête seul se montre", () => {
    const seul = { id: "a", uid: "A" };
    const { queryByRole, rerender, getByText } = renderScreen(
      <DiscussionsEtSousAmendements amendement={seul} dossierUid="DLEXEMPLE1" />,
    );
    expect(queryByRole("button")).toBeNull();
    rerender(<DiscussionsEtSousAmendements amendement={seul} enTete={<p>En tête</p>} />);
    expect(getByText("En tête")).toBeInTheDocument();
  });

  it("sans dossier, les pastilles sont du texte", () => {
    const { queryByRole, getByText } = renderScreen(
      <DiscussionsEtSousAmendements amendement={enSeanceExemple} />,
    );
    expect(getByText("2 sous-amendements")).toBeInTheDocument();
    expect(queryByRole("button")).toBeNull();
  });

  it("déplie une liste à la fois et demande la bonne", async () => {
    const demandes: Query[] = [];
    const { getByRole, findByRole, getByText, findAllByRole } = renderScreen(
      <DiscussionsEtSousAmendements amendement={enSeanceExemple} dossierUid="DLEXEMPLE1" />,
      {
        routes: {
          [CHEMIN]: (q: Query) => {
            demandes.push(q);
            return page([
              lieExemple(),
              lieExemple({
                id: "am-1",
                uid: "AMEXEMPLE1",
                numero: "7",
                auteurLibelle: null,
                articleVise: null,
                alinea: null,
                sort: null,
                scrutins: [],
              }),
            ]);
          },
        },
      },
    );
    const sous = getByRole("button", { name: "2 sous-amendements", expanded: false });
    fireEvent.click(sous);
    expect(getByText("Chargement…")).toBeInTheDocument();
    expect(await findByRole("link", { name: /n°12/ })).toHaveTextContent("Article 3, alinéa 2");
    expect(getByRole("link", { name: "vote n°42" })).toHaveAttribute(
      "href",
      "/scrutins/42?chambre=assemblee&session=17",
    );
    // L'amendement lui-même est dit, sans lien vers sa propre carte.
    expect(getByText("(celui-ci)")).toBeInTheDocument();
    expect(demandes.at(-1)).toMatchObject({ parentId: "am-1" });

    fireEvent.click(getByRole("button", { name: "Discussion commune" }));
    expect(sous).toHaveAttribute("aria-expanded", "false");
    await findAllByRole("link", { name: /n°12/ });
    expect(demandes.at(-1)).toMatchObject({
      discussionCommune: "commune-1",
      chambre: "assemblee",
    });
    fireEvent.click(getByRole("button", { name: "Amendements identiques" }));
    await findAllByRole("link", { name: /n°12/ });
    expect(demandes.at(-1)).toMatchObject({ discussionIdentique: "identique-1" });
    fireEvent.click(getByRole("button", { name: "Amendements identiques", expanded: true }));
    expect(getByRole("button", { name: "Amendements identiques", expanded: false })).toBeVisible();
  });

  it("dit une liste indisponible, vide ou en erreur", async () => {
    const vide = renderScreen(
      <DiscussionsEtSousAmendements amendement={enSeanceExemple} dossierUid="DLEXEMPLE1" />,
      { routes: { [CHEMIN]: page([]) } },
    );
    fireEvent.click(vide.getByRole("button", { name: "Discussion commune" }));
    expect(await vide.findByText("Liste indisponible.")).toBeInTheDocument();
    vide.unmount();
    const erreur = renderScreen(
      <DiscussionsEtSousAmendements amendement={enSeanceExemple} dossierUid="DLEXEMPLE1" />,
      {
        routes: {
          [CHEMIN]: () => {
            throw new ApiError(500, CHEMIN);
          },
        },
      },
    );
    fireEvent.click(erreur.getByRole("button", { name: "Discussion commune" }));
    expect(await erreur.findByText("Liste indisponible.")).toBeInTheDocument();
  });

  it("charge la suite d'une longue série", async () => {
    const suite = vi.fn();
    const { getByRole, findByRole, findByText, queryByRole } = renderScreen(
      <DiscussionsEtSousAmendements amendement={enSeanceExemple} dossierUid="DLEXEMPLE1" />,
      {
        routes: {
          [CHEMIN]: (q: Query) => {
            if (Number(q.page) === 2) {
              suite();
              return page([lieExemple({ id: "am-9", uid: "AM9", numero: "99" })], 101, 2);
            }
            return page(
              Array.from({ length: 100 }, (_, i) =>
                lieExemple({ id: `l${i}`, uid: `L${i}`, numero: `${1000 + i}` }),
              ),
              101,
            );
          },
        },
      },
    );
    fireEvent.click(getByRole("button", { name: "Discussion commune" }));
    fireEvent.click(await findByRole("button", { name: "Afficher les 1 suivants (1 restant)" }));
    expect(await findByText("n°99")).toBeInTheDocument();
    expect(suite).toHaveBeenCalledTimes(1);
    expect(queryByRole("button", { name: /suivants/ })).toBeNull();
  });

  it("compte les restants au pluriel", async () => {
    const { getByRole, findByRole } = renderScreen(
      <DiscussionsEtSousAmendements amendement={enSeanceExemple} dossierUid="DLEXEMPLE1" />,
      { routes: { [CHEMIN]: page([lieExemple()], 103) } },
    );
    fireEvent.click(getByRole("button", { name: "Discussion commune" }));
    expect(
      await findByRole("button", { name: "Afficher les 100 suivants (102 restants)" }),
    ).toBeEnabled();
  });

  it("amendements identiques, tous porteurs d'une source", async () => {
    const amendement = { ...enSeanceExemple, jumeauxCitantsCount: 2 };
    const { getByRole, findByText } = renderScreen(
      <DiscussionsEtSousAmendements amendement={amendement} dossierUid="DLEXEMPLE1" />,
      {
        routes: {
          [CHEMIN]: page([
            lieExemple({ uid: jumeauExemple.uid }),
            lieExemple({ id: "b", uid: "B" }),
          ]),
          "/lobbying/amendements/AMEXEMPLE1": {
            data: {
              ...origineExemple.data,
              jumeauxCitants: [jumeauExemple, { ...jumeauExemple, id: "b", uid: "B" }],
            },
          },
        },
      },
    );
    fireEvent.click(getByRole("button", { name: "Amendements identiques, source citée" }));
    expect(
      await findByText(/2 des 2 amendements identiques citent une source\./),
    ).toBeInTheDocument();
  });

  it("amendements identiques dont l'auteur cite une source, dans et hors du groupe", async () => {
    const amendement = { ...enSeanceExemple, jumeauxCitantsCount: 2 };
    const { getByRole, findByText } = renderScreen(
      <DiscussionsEtSousAmendements amendement={amendement} dossierUid="DLEXEMPLE1" />,
      {
        routes: {
          [CHEMIN]: page([lieExemple({ uid: jumeauExemple.uid }), lieExemple({ id: "am-3" })]),
          "/lobbying/amendements/AMEXEMPLE1": {
            data: {
              ...origineExemple.data,
              jumeauxCitants: [
                jumeauExemple,
                { ...jumeauExemple, id: "ailleurs", uid: "AMAILLEURS", numero: "88" },
              ],
            },
          },
        },
      },
    );
    fireEvent.click(getByRole("button", { name: "Amendements identiques, source citée" }));
    expect(
      await findByText(/1 des 2 amendements identiques cite une source\./),
    ).toBeInTheDocument();
    expect(await findByText("Même texte, hors de ce groupe :")).toBeInTheDocument();
    expect(await findByText(/88/)).toBeInTheDocument();
  });

  it("jumeaux hors discussion : dépliés même sans dossier", async () => {
    const { getByRole, findByText } = renderScreen(
      <DiscussionsEtSousAmendements
        amendement={{ id: "a", uid: "AMEXEMPLE1", jumeauxCitantsCount: 1 }}
      />,
      { routes: { "/lobbying/amendements/AMEXEMPLE1": origineExemple } },
    );
    fireEvent.click(getByRole("button", { name: "Même texte : 1 cite une source" }));
    expect(await findByText(/n°\s?42/)).toBeInTheDocument();
  });
});
