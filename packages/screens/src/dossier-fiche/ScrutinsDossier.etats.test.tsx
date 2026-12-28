import { ApiError } from "@clair/api-client";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { dossierDetailExemple, page, scrutinExemple } from "./fixtures.ts";
import { ScrutinsDossier } from "./ScrutinsDossier.tsx";

const CHEMIN = `/dossiers/${dossierDetailExemple.uid}/scrutins`;
const hrefFor = (n: number) => `/dossiers/${dossierDetailExemple.uid}?tab=scrutins&page=${n}`;
const dossier = { ...dossierDetailExemple, naturesCount: { ensemble: 1, article: 2 } };

describe("ScrutinsDossier : états", () => {
  it("annonce le chargement d'un objet de vote", () => {
    const { getAllByRole } = renderScreen(
      <ScrutinsDossier
        dossier={dossier}
        nature="article"
        page={1}
        onNatureChange={vi.fn()}
        hrefFor={hrefFor}
      />,
      { routes: { [CHEMIN]: () => new Promise(() => undefined) } },
    );
    expect(
      getAllByRole("status").some((s) => s.textContent?.includes("Chargement des scrutins")),
    ).toBe(true);
  });

  it("signale une erreur récupérable", async () => {
    const { findByRole } = renderScreen(
      <ScrutinsDossier
        dossier={dossier}
        nature=""
        page={2}
        onNatureChange={vi.fn()}
        hrefFor={hrefFor}
      />,
      {
        routes: {
          [CHEMIN]: () => {
            throw new ApiError(500, CHEMIN);
          },
        },
      },
    );
    expect(await findByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("aucun scrutin de l'objet choisi, et transmet le choix d'objet", async () => {
    const onNatureChange = vi.fn();
    const { findByText, getByRole } = renderScreen(
      <ScrutinsDossier
        dossier={dossier}
        nature="article"
        page={1}
        onNatureChange={onNatureChange}
        hrefFor={hrefFor}
      />,
      { routes: { [CHEMIN]: page([]) } },
    );
    expect(await findByText("Aucun scrutin de ce type pour ce dossier.")).toBeInTheDocument();
    fireEvent.click(getByRole("button", { name: /^Ensemble du texte/ }));
    expect(onNatureChange).toHaveBeenLastCalledWith("ensemble");
    // Un second clic sur l'objet choisi le retire.
    const choisi = getByRole("button", { name: /^Article/, pressed: true });
    fireEvent.click(choisi);
    expect(onNatureChange).toHaveBeenLastCalledWith("");
  });

  it("sans décompte par objet, pas de filtre", () => {
    const { queryByRole } = renderScreen(
      <ScrutinsDossier
        dossier={{ ...dossierDetailExemple, naturesCount: undefined }}
        nature=""
        page={1}
        onNatureChange={vi.fn()}
        hrefFor={hrefFor}
      />,
    );
    expect(queryByRole("group", { name: "Filtrer par objet du vote" })).toBeNull();
  });

  it("compte les amendements mis aux voix, et ne trace aucune part sans voix", () => {
    const amendements = ["1", "2"].map((numero) => ({
      id: `a${numero}`,
      numero,
      auteurLibelle: null,
      sort: null,
    }));
    const { container, getByText, queryByText } = renderScreen(
      <ScrutinsDossier
        dossier={{
          ...dossierDetailExemple,
          scrutins: [
            {
              ...scrutinExemple,
              nombrePour: 0,
              nombreContre: 0,
              nombreAbstention: 0,
              amendements: amendements.slice(0, 1),
            },
            { ...scrutinExemple, id: "s2", numero: 43, amendements },
          ],
          scrutinsCount: 2,
        }}
        nature=""
        page={1}
        onNatureChange={vi.fn()}
        hrefFor={hrefFor}
      />,
    );
    expect(getByText("1 amdt")).toBeInTheDocument();
    expect(getByText("2 amdts")).toBeInTheDocument();
    const [sansVoix, avecVoix] = container.querySelectorAll("li [aria-hidden] > span:first-child");
    expect(sansVoix).toHaveStyle({ width: "0%" });
    expect(avecVoix).not.toHaveStyle({ width: "0%" });
    expect(queryByText("Tous les scrutins ont été chargés")).toBeNull();
  });

  it("propose la suite d'un long dossier et le filtre des motions", () => {
    const onNatureChange = vi.fn();
    const { getByRole, getByText } = renderScreen(
      <ScrutinsDossier
        dossier={{
          ...dossierDetailExemple,
          scrutinsCount: 25,
          naturesCount: { ensemble: 20, motion: 5 },
        }}
        nature=""
        page={1}
        onNatureChange={onNatureChange}
        hrefFor={hrefFor}
      />,
    );
    expect(getByText("1 scrutins affichés sur 25")).toBeInTheDocument();
    expect(getByRole("link", { name: "Page suivante" })).toHaveAttribute("href", hrefFor(2));
    fireEvent.click(getByRole("button", { name: /^Motion ou procédure/ }));
    expect(onNatureChange).toHaveBeenCalledWith("motion");
  });
});
