import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { useNouveautesNonVues } from "./useNouveautesNonVues.ts";

const Etat = () => {
  const nonVue = useNouveautesNonVues();
  const marquees = ["/petitions", "/gouvernements", "/deputes"].filter(nonVue);
  return <p>Marquées : {marquees.join(", ") || "aucune"}</p>;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T12:00:00Z") });
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useNouveautesNonVues", () => {
  it("marque les sections récentes que le visiteur n'a pas ouvertes", async () => {
    renderScreen(<Etat />, { pathname: "/deputes" });
    expect(await screen.findByText("Marquées : /petitions, /gouvernements")).toBeVisible();
  });

  it("retire le marqueur d'une section dès qu'une de ses pages s'affiche, et s'en souvient", async () => {
    const { unmount } = renderScreen(<Etat />, { pathname: "/petitions/senat/742" });
    expect(await screen.findByText("Marquées : /gouvernements")).toBeVisible();
    unmount();
    renderScreen(<Etat />, { pathname: "/" });
    expect(await screen.findByText("Marquées : /gouvernements")).toBeVisible();
  });

  it.each(['{"a":1}', "pas du JSON"])("ignore un stockage illisible (%s)", async (brut) => {
    localStorage.setItem("clair_nouveautes_vues", brut);
    renderScreen(<Etat />, { pathname: "/" });
    expect(await screen.findByText("Marquées : /petitions, /gouvernements")).toBeVisible();
  });

  it("n'échoue pas quand le navigateur refuse le stockage", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    renderScreen(<Etat />, { pathname: "/petitions" });
    await waitFor(() => expect(screen.getByText("Marquées : /gouvernements")).toBeVisible());
  });
});
