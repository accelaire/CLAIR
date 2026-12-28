import type { CommissionDetail } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { CommissionFicheScreen } from "./CommissionFicheScreen.tsx";
import {
  commissionDetailExemple,
  commissionHemicycle,
  detail,
  reunionExemple,
} from "./fixtures.ts";

const SLUG = "assemblee-commission-des-jardins-partages";
const BASE = `/commissions/${SLUG}`;
const AVANT = Date.parse("2026-01-01T00:00:00.000Z");

const reunionBis = { ...reunionExemple, id: "reunion-exemple-2", uid: "RUANREXEMPLE2" };

describe("CommissionFicheScreen : états", () => {
  it("organe du Sénat inactif, sans date de début ni anciens membres", () => {
    const commission: CommissionDetail = {
      ...commissionDetailExemple,
      chambre: "senat",
      actif: false,
      dateDebut: null,
      anciensMembres: undefined,
    };
    const { getByText, queryByText } = renderScreen(
      <CommissionFicheScreen slug={SLUG} initialData={detail(commission)} maintenant={AVANT} />,
      { pathname: BASE },
    );
    expect(getByText("Inactive")).toBeInTheDocument();
    expect(queryByText(/depuis le/i)).toBeNull();
    expect(getByText("Sénat")).toBeInTheDocument();
    expect(queryByText(/anciens membres/i)).toBeNull();
  });

  it("agenda d'une commission : prochaines réunions au pluriel", () => {
    const commission: CommissionDetail = {
      ...commissionDetailExemple,
      prochainesReunions: [reunionExemple, reunionBis],
    };
    const { getByText, getByRole } = renderScreen(
      <CommissionFicheScreen
        slug={SLUG}
        params={{ tab: "agenda" }}
        initialData={detail(commission)}
        maintenant={AVANT}
      />,
      { pathname: BASE },
    );
    expect(getByText("2 prochaines réunions")).toBeInTheDocument();
    expect(getByRole("tab", { name: /Agenda/ })).toHaveTextContent("2");
  });

  it("agenda de l'hémicycle : une prochaine séance", () => {
    const commission: CommissionDetail = {
      ...commissionHemicycle,
      prochainesReunions: [reunionExemple],
    };
    const { getByText } = renderScreen(
      <CommissionFicheScreen
        slug="assemblee-hemicycle-exemple"
        params={{ tab: "agenda" }}
        initialData={detail(commission)}
        maintenant={AVANT}
      />,
      { pathname: "/commissions/assemblee-hemicycle-exemple" },
    );
    expect(getByText("1 prochaine réunion")).toBeInTheDocument();
  });

  it("garde tels quels une chambre et un type inconnus, et montre les photos", () => {
    const [membre] = commissionDetailExemple.membres;
    if (!membre) throw new Error("fixture sans membre");
    const commission: CommissionDetail = {
      ...commissionDetailExemple,
      chambre: "congres-exemple" as CommissionDetail["chambre"],
      type: "delegation-exemple",
      membres: [
        {
          ...membre,
          parlementaire: { ...membre.parlementaire, photoUrl: "https://photo.exemple.test/1" },
        },
      ],
    };
    const { getByText, container } = renderScreen(
      <CommissionFicheScreen slug={SLUG} initialData={detail(commission)} maintenant={AVANT} />,
      { pathname: BASE },
    );
    expect(getByText("congres-exemple")).toBeInTheDocument();
    expect(getByText("delegation-exemple")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", "https://photo.exemple.test/1");
  });

  it("« Retour » revient à la page d'avant, ou à la liste quand il n'y en a pas", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const longueur = vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    const { getByRole, visited } = renderScreen(
      <CommissionFicheScreen
        slug={SLUG}
        initialData={detail(commissionDetailExemple)}
        maintenant={AVANT}
      />,
      { pathname: BASE },
    );
    fireEvent.click(getByRole("button", { name: "Retour" }));
    expect(visited).toEqual(["/commissions"]);
    expect(back).not.toHaveBeenCalled();
    longueur.mockReturnValue(2);
    fireEvent.click(getByRole("button", { name: "Retour" }));
    expect(back).toHaveBeenCalledOnce();
    expect(visited).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it("ordre du jour : un point unique sans puce, cinq points repliés au pluriel", () => {
    const { getAllByRole, getByRole } = renderScreen(
      <CommissionFicheScreen
        slug={SLUG}
        params={{ tab: "agenda" }}
        initialData={detail({
          ...commissionDetailExemple,
          prochainesReunions: [
            { ...reunionExemple, odjComplet: "Point fictif unique", nbParticipants: 0 },
            { ...reunionBis, odjComplet: "A\nB\nC\nD\nE" },
          ],
        })}
        maintenant={AVANT}
      />,
      { pathname: BASE },
    );
    const [seul, plusieurs] = getAllByRole("list", { name: "Ordre du jour" });
    expect(seul?.textContent).toBe("Point fictif unique");
    expect(plusieurs?.textContent).toBe("•A•B•C");
    fireEvent.click(getByRole("button", { name: "+ 2 autres points à l'ordre du jour" }));
    expect(plusieurs?.textContent).toBe("•A•B•C•D•E");
  });

  it("hémicycle sans séance à venir", () => {
    const { getByText } = renderScreen(
      <CommissionFicheScreen
        slug="assemblee-hemicycle-exemple"
        params={{ tab: "agenda" }}
        initialData={detail(commissionHemicycle)}
        maintenant={AVANT}
      />,
      { pathname: "/commissions/assemblee-hemicycle-exemple" },
    );
    expect(
      getByText("Aucune réunion à venir enregistrée pour cette commission."),
    ).toBeInTheDocument();
  });
});
