import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { navigationAvecNouveaute, navigationExemple } from "./fixtures.ts";
import { Header } from "./Header.tsx";

describe("Header", () => {
  it("mène à l'accueil, à la recherche et à l'appel à l'action", () => {
    const { getByRole } = renderWithProviders(
      <Header navigation={navigationExemple} cta={{ label: "Nous soutenir", href: "/soutenir" }} />,
    );
    expect(getByRole("link", { name: "CLAIR, accueil" })).toHaveAttribute("href", "/");
    expect(getByRole("link", { name: "Rechercher" })).toHaveAttribute("href", "/recherche");
    expect(getByRole("link", { name: "Nous soutenir" })).toHaveAttribute("href", "/soutenir");
  });

  it("ouvre une rubrique, liste ses pages et se ferme avec Échap", async () => {
    const { getByRole } = renderWithProviders(<Header navigation={navigationExemple} />);
    const rubrique = getByRole("button", { name: "Parlementaires" });
    await userEvent.click(rubrique);
    expect(rubrique).toHaveAttribute("aria-expanded", "true");
    expect(getByRole("link", { name: "Députés" })).toHaveAttribute("href", "/deputes");
    await userEvent.keyboard("{Escape}");
    expect(rubrique).toHaveAttribute("aria-expanded", "false");
    expect(rubrique).toHaveFocus();
  });

  it("signale la page courante", () => {
    const { getByRole } = renderWithProviders(<Header navigation={navigationExemple} />, {
      pathname: "/lobbying",
    });
    expect(getByRole("link", { name: "Lobbying" })).toHaveAttribute("aria-current", "page");
  });

  it("referme une rubrique quand on la quitte avec Tab", async () => {
    const { getByRole } = renderWithProviders(<Header navigation={navigationExemple} />);
    const rubrique = getByRole("button", { name: "Parlementaires" });
    await userEvent.click(rubrique);
    expect(rubrique).toHaveAttribute("aria-expanded", "true");
    // Dernier lien de la rubrique, puis Tab : le focus sort de la rubrique.
    getByRole("link", { name: "Commissions" }).focus();
    await userEvent.tab();
    expect(rubrique).toHaveAttribute("aria-expanded", "false");
  });

  it("relie chaque rubrique à sa liste par un identifiant valide, même avec des accents", async () => {
    const { getByRole } = renderWithProviders(
      <Header navigation={[{ label: "Données", items: [{ label: "API", href: "/api" }] }]} />,
    );
    const rubrique = getByRole("button", { name: "Données" });
    const id = rubrique.getAttribute("aria-controls") ?? "";
    expect(id).toMatch(/^rubrique-[\w-]+$/);
    expect(document.getElementById(id)).not.toBeNull();
  });

  it("signale une page nouvelle par un badge lisible dans sa rubrique", async () => {
    const { getByRole } = renderWithProviders(<Header navigation={navigationAvecNouveaute} />);
    await userEvent.click(getByRole("button", { name: "Lois" }));
    expect(getByRole("link", { name: /Pétitions\s*nouveau/ })).toBeVisible();
    expect(getByRole("link", { name: "Scrutins" })).toBeVisible();
  });

  it("retire le point du bouton du menu mobile une fois le menu ouvert", async () => {
    renderWithProviders(<Header navigation={navigationAvecNouveaute} />);
    const bouton = boutonMenu();
    const point = () => bouton.querySelector("span[aria-hidden]");
    expect(point()).not.toBeNull();
    await userEvent.click(bouton);
    expect(point()).toBeNull();
  });

  /** Bouton masqué en CSS hors mobile, exclu des rôles : on le prend par son libellé. */
  const boutonMenu = () => {
    const bouton = document.querySelector<HTMLButtonElement>('[aria-label="Ouvrir le menu"]');
    if (!bouton) throw new Error("bouton du menu absent");
    return bouton;
  };

  it("déroule le menu mobile sous l'en-tête et y signale la page courante", async () => {
    renderWithProviders(<Header navigation={navigationExemple} />, { pathname: "/deputes" });
    const bouton = boutonMenu();
    const menu = document.getElementById(bouton.getAttribute("aria-controls") ?? "");
    expect(menu).toHaveAttribute("hidden");
    await userEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-expanded", "true");
    expect(bouton).toHaveAttribute("aria-label", "Fermer le menu");
    expect(menu).not.toHaveAttribute("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    const lien = [...(menu?.querySelectorAll("a") ?? [])].find((a) => a.textContent === "Députés");
    expect(lien).toHaveAttribute("aria-current", "page");
  });

  it("referme le menu mobile avec Échap, rend le focus au bouton et le défilement à la page", async () => {
    renderWithProviders(<Header navigation={navigationExemple} />);
    const bouton = boutonMenu();
    await userEvent.click(bouton);
    await userEvent.keyboard("{Escape}");
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    expect(bouton).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });
});
