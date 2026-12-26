import type { VoteParlementaire } from "@clair/data";
import { fireEvent, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { scrutinDetailExemple, vote } from "./fixtures.ts";
import { parseScrutinFicheParams, type ScrutinFicheParams } from "./params.ts";
import { VotesOnglet } from "./VotesOnglet.tsx";

const rendre = (
  scrutin: ReturnType<typeof scrutinDetailExemple>,
  params: Partial<ScrutinFicheParams> = {},
) => {
  const update = vi.fn();
  return {
    ...renderScreen(
      <VotesOnglet
        scrutin={scrutin}
        params={{ ...parseScrutinFicheParams({}), ...params }}
        update={update}
      />,
    ),
    update,
  };
};

/** Votant FICTIF du Sénat. */
const senateur = (id: string, sigle: string | null): VoteParlementaire => {
  const v = vote(id, "pour", "Alex", `Sénateur${id}`, sigle ?? "X");
  return {
    ...v,
    parlementaire: {
      ...v.parlementaire,
      chambre: "senat",
      groupe: sigle ? v.parlementaire.groupe : null,
    },
  };
};

describe("VotesOnglet", () => {
  it("décompte les groupes du plus nombreux au moins nombreux, et filtre au clic", () => {
    const { getByRole, update } = rendre(
      scrutinDetailExemple({
        chambre: "senat",
        votesByPosition: {
          pour: [senateur("s1", "GSA"), senateur("s2", null)],
          contre: [],
          abstention: [],
          absent: [],
        },
        votesByGroupe: {
          ORPHELIN: { pour: 0, contre: 0, abstention: 0, absent: 0 },
          GSA: { pour: 1, contre: 0, abstention: 0, absent: 0 },
        },
      }),
    );
    const groupes = getByRole("region", { name: "Par groupe politique" });
    const lignes = within(groupes).getAllByRole("button");
    expect(lignes.map((ligne) => ligne.textContent)).toEqual([
      "GSA1 votes1 pour0 abst.0 contre",
      "ORPHELIN0 votes0 pour0 abst.0 contre",
    ]);
    fireEvent.click(within(groupes).getByRole("button", { name: /^GSA/ }));
    expect(update).toHaveBeenCalledWith({ groupe: "GSA" });
    const detail = getByRole("region", { name: "Détail des votes" });
    expect(within(detail).getByText("3 sénateurs")).toBeInTheDocument();
    expect(within(detail).getByRole("link", { name: /Alex Sénateurs1/ })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/senateurs\//),
    );
  });

  it("montre la première position qui a des votes dans le groupe choisi, et le retire", () => {
    const { getByRole, getAllByRole, update } = rendre(scrutinDetailExemple(), {
      groupe: "GPA",
      position: "contre",
    });
    const positions = getByRole("group", { name: "Position" });
    expect(within(positions).getAllByRole("button")).toHaveLength(1);
    expect(within(positions).getByRole("button", { name: /Pour/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const [tous] = getAllByRole("button", { name: "Tous les groupes" });
    if (!tous) throw new Error("bouton absent");
    fireEvent.click(tous);
    expect(update).toHaveBeenCalledWith({ groupe: "" });
    fireEvent.click(getByRole("button", { name: /1\s*contre\s*\(33%\)/ }));
    expect(update).toHaveBeenCalledWith({ position: "contre", elu: "" });
  });

  it("cherche un élu dans toutes les positions, sans accents ni casse", async () => {
    const { getByRole, queryByRole, update } = rendre(scrutinDetailExemple(), { elu: "MODELE" });
    const lien = getByRole("link", { name: /Dominique Modèle/ });
    expect(lien).toHaveTextContent("Pour");
    expect(queryByRole("group", { name: "Position" })).toBeNull();
    expect(queryByRole("link", { name: /Alex Fictif/ })).toBeNull();
    fireEvent.change(getByRole("searchbox", { name: "Trouver un député parmi les votants" }), {
      target: { value: "alex" },
    });
    await waitFor(() => expect(update).toHaveBeenCalledWith({ elu: "alex" }), {
      timeout: 5000,
    });
  });

  it("dit qu'aucun élu ne correspond, ou que l'Assemblée ne l'a pas nommé", () => {
    const complet = rendre(scrutinDetailExemple(), { elu: "zzz", groupe: "GPA" });
    expect(
      complet.getByText("Aucun député ne correspond à « zzz » dans ce groupe"),
    ).toBeInTheDocument();
    complet.unmount();
    const partiel = rendre(scrutinDetailExemple({ votesComplets: false }), { elu: "zzz" });
    expect(partiel.getByRole("note")).toHaveTextContent("Seuls les votes divergents sont publiés");
    expect(partiel.getByText(/n'est pas parmi les députés nommés/)).toBeInTheDocument();
  });

  it("compte zéro non-votant et dit qu'aucun groupe n'est décompté", () => {
    const { getByRole, getByText } = rendre(
      scrutinDetailExemple({
        votesByPosition: { pour: [], contre: [], abstention: [], absent: [] },
        votesByGroupe: {},
        nombrePour: 0,
        nombreContre: 0,
      }),
    );
    expect(getByRole("button", { name: /0\s*non-votants/ })).toBeInTheDocument();
    expect(getByText("Aucun décompte par groupe")).toBeInTheDocument();
    expect(getByText("Aucun vote")).toBeInTheDocument();
  });

  it("montre la suite d'une longue liste par tranches de trente (mobile)", () => {
    const pour = Array.from({ length: 61 }, (_, i) =>
      vote(`p${i}`, "pour", "Élu", `Fictif${i}`, "GPA"),
    );
    const { getByText, queryByText } = rendre(
      scrutinDetailExemple({ votesByPosition: { pour, contre: [], abstention: [], absent: [] } }),
    );
    // La feuille de style masque le bouton au-delà de 1024 px : on le cherche par son texte.
    fireEvent.click(getByText("Afficher les 30 suivants (31 restants)"));
    fireEvent.click(getByText("Afficher le dernier"));
    expect(queryByText(/^Afficher/)).toBeNull();
  });

  it("range les homonymes par prénom et les autres par nom", () => {
    const { getByRole } = rendre(
      scrutinDetailExemple({
        votesByPosition: {
          pour: [
            vote("h1", "pour", "Zoé", "Fictif", "GPA"),
            vote("h2", "pour", "Maud", "Exemple-Fictif", "GPA"),
          ],
          contre: [vote("h3", "contre", "Alix", "Fictif", "GPB")],
          abstention: [],
          absent: [],
        },
      }),
      { elu: "fictif" },
    );
    const detail = getByRole("region", { name: "Détail des votes" });
    expect(
      within(detail)
        .getAllByRole("link")
        .map((lien) => /Maud|Alix|Zoé/.exec(lien.textContent)?.[0]),
    ).toEqual(["Maud", "Alix", "Zoé"]);
  });

  it("compte les voix publiées du groupe quand seuls les dissidents sont nommés", () => {
    const { getByRole } = rendre(
      scrutinDetailExemple({
        votesComplets: false,
        votesByGroupe: {
          GPA: { pour: 40, contre: 1, abstention: 1, absent: 0 },
          GPB: { pour: 1, contre: 1, abstention: 0, absent: 0 },
        },
      }),
      { groupe: "GPA" },
    );
    expect(getByRole("region", { name: /^Détail des votes/ })).toHaveTextContent("42 députés");
  });

  it("revient à « pour » sans le mettre dans l'URL", () => {
    const { getByRole, update } = rendre(scrutinDetailExemple(), { position: "contre" });
    fireEvent.click(
      within(getByRole("group", { name: "Position" })).getByRole("button", { name: /Pour/ }),
    );
    expect(update).toHaveBeenCalledWith({ position: "", elu: "" });
  });

  it("retire le groupe déjà choisi, depuis sa ligne ou sa puce, et en choisit un autre", () => {
    const { getByRole, update } = rendre(scrutinDetailExemple(), { groupe: "GPA" });
    fireEvent.click(getByRole("button", { name: /^GPA\s*1 votes/ }));
    expect(update).toHaveBeenLastCalledWith({ groupe: "" });
    const puces = within(getByRole("group", { name: "Groupe" }));
    fireEvent.click(puces.getByRole("button", { name: "GPB" }));
    expect(update).toHaveBeenLastCalledWith({ groupe: "GPB" });
    fireEvent.click(puces.getByRole("button", { name: "GPA" }));
    expect(update).toHaveBeenLastCalledWith({ groupe: "" });
  });

  it("ramène le lecteur au détail quand il est hors de l'écran", () => {
    const { getByRole } = rendre(scrutinDetailExemple());
    const detail = getByRole("region", { name: "Détail des votes" });
    const defiler = vi.fn();
    detail.scrollIntoView = defiler;
    const cadre = vi.spyOn(detail, "getBoundingClientRect");
    const ligne = getByRole("button", { name: /^GPA\s*1 votes/ });
    cadre.mockReturnValue({ ...detail.getBoundingClientRect(), top: 100 });
    fireEvent.click(ligne);
    expect(defiler).not.toHaveBeenCalled();
    cadre.mockReturnValue({ ...detail.getBoundingClientRect(), top: -500 });
    fireEvent.click(ligne);
    expect(defiler).toHaveBeenCalledWith({ block: "start" });
  });
});
