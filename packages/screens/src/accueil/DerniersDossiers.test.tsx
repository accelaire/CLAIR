import type { HomepageDossier } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { DerniersDossiers } from "./DerniersDossiers.tsx";
import { homepageExemple } from "./fixtures.ts";

const [modele] = homepageExemple.trendingDossiers;
if (!modele) throw new Error("fixture sans dossier");
/** Dossier FICTIF. */
const rendre = (patch: Partial<HomepageDossier> = {}) =>
  renderScreen(<DerniersDossiers dossiers={[{ ...modele, ...patch }]} />);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DerniersDossiers", () => {
  it("écrit la chambre, l'état, le dernier vote et le nombre de scrutins", () => {
    const { getByRole } = rendre({ chambre: "senat", scrutinsCount: 1 });
    const lien = getByRole("link");
    expect(lien).toHaveTextContent("Sénat");
    expect(lien).toHaveTextContent("En cours");
    expect(lien).toHaveTextContent("Dernier vote : 20 févr.");
    expect(lien).toHaveTextContent(/1 scrutin$/);
  });

  it("écrit tel quel un état inconnu et n'invente rien de ce qui manque", () => {
    const inconnu = rendre({ etat: "État d'exemple" });
    expect(inconnu.getByRole("link")).toHaveTextContent("État d'exemple");
    inconnu.unmount();
    const { getByRole } = rendre({ etat: null, procedureLibelle: null, lastScrutinDate: null });
    const lien = getByRole("link");
    expect(lien).not.toHaveTextContent("En cours");
    expect(lien).not.toHaveTextContent("Dernier vote");
    expect(lien).toHaveTextContent("Assemblée");
  });

  it("avance et recule d'une carte, sans animation si la personne le demande", () => {
    const defiler = vi.spyOn(Element.prototype, "scrollBy").mockImplementation(() => undefined);
    const { getByRole } = rendre();
    fireEvent.click(getByRole("button", { name: "Dossiers suivants" }));
    expect(defiler).toHaveBeenLastCalledWith({ left: 416, behavior: "smooth" });
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    vi.spyOn(window, "matchMedia").mockReturnValue({ ...media, matches: true });
    fireEvent.click(getByRole("button", { name: "Dossiers précédents" }));
    expect(defiler).toHaveBeenLastCalledWith({ left: -416, behavior: "auto" });
  });
});
