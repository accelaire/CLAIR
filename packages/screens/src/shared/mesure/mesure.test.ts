import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { issueRecherche, mesurer, ouvrirMesure } from "./mesure.ts";
import { useMesureRecherche } from "./useMesureRecherche.ts";

afterEach(() => {
  Reflect.deleteProperty(window, "plausible");
  vi.useRealTimers();
});

describe("mesurer", () => {
  it("n'envoie rien, et ne garde rien, sans mesure d'audience ouverte", () => {
    mesurer("Onglet de fiche", { onglet: "amendements" });
    expect(window.plausible).toBeUndefined();
  });

  it("passe les propriétés au script, sans toucher au taux de rebond", () => {
    const plausible = vi.fn();
    window.plausible = plausible;
    ouvrirMesure();
    expect(window.plausible).toBe(plausible);
    mesurer("Recherche", { resultat: "sans" });
    expect(plausible).toHaveBeenCalledWith("Recherche", {
      props: { resultat: "sans" },
      interactive: false,
    });
  });

  it("garde dans la file du script, dans l'ordre, ce qui part avant son chargement", () => {
    ouvrirMesure();
    mesurer("Onglet de fiche", { onglet: "votes" });
    mesurer("Invitation à donner son avis", {});
    expect(window.plausible?.q).toEqual([
      ["Onglet de fiche", { props: { onglet: "votes" }, interactive: false }],
      ["Invitation à donner son avis", { props: {}, interactive: false }],
    ]);
  });
});

describe("issueRecherche", () => {
  it.each([
    [0, false, "sans"],
    [0, true, "sans"],
    [3, true, "approchant"],
    [3, false, "avec"],
    [3, undefined, "avec"],
  ] as const)("%i résultat(s), approximatif %s : %s", (total, approximatif, attendu) => {
    expect(issueRecherche({ counts: { total }, approximatif })).toBe(attendu);
  });
});

describe("useMesureRecherche", () => {
  const plausible = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    plausible.mockClear();
    window.plausible = plausible;
  });
  const envois = () => plausible.mock.calls.map(([nom, { props }]) => [nom, props]);

  it("compte une recherche restée affichée deux secondes, une seule fois, sans ses mots", () => {
    const { rerender } = renderHook(({ q }) => useMesureRecherche(q, "avec"), {
      initialProps: { q: "exe" },
    });
    act(() => vi.advanceTimersByTime(1000));
    rerender({ q: "exemple posé" });
    act(() => vi.advanceTimersByTime(1999));
    expect(envois()).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    expect(envois()).toEqual([["Recherche", { resultat: "avec" }]]);
    rerender({ q: "exemple posé" });
    act(() => vi.advanceTimersByTime(5000));
    expect(envois()).toHaveLength(1);
  });

  it("compte dès l'ouverture d'un résultat, et rien sans réponse", () => {
    const attente = renderHook(() => useMesureRecherche("exemple en attente", undefined));
    act(() => vi.advanceTimersByTime(5000));
    expect(envois()).toEqual([]);
    attente.unmount();

    const { result } = renderHook(() => useMesureRecherche("exemple ouvert", "approchant"));
    act(() => result.current("personnes", "meilleur"));
    act(() => vi.advanceTimersByTime(5000));
    expect(envois()).toEqual([
      ["Recherche", { resultat: "approchant" }],
      ["Résultat de recherche", { categorie: "personnes", place: "meilleur" }],
    ]);
  });
});
