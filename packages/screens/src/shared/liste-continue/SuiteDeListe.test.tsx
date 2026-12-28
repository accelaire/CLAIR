import { ApiError } from "@clair/api-client";
import type { PageMeta } from "@clair/data";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { SuiteDeListe } from "./SuiteDeListe.tsx";
import { useListeContinue } from "./useListeContinue.ts";

type Exemple = { id: string };

const reponse = (page: number, ids: string[], totalPages = 3): PageMeta<Exemple> => ({
  data: ids.map((id) => ({ id })),
  meta: { total: 6, page, limit: 2, totalPages },
});

const Liste = ({
  page = 1,
  initialData,
  fin = "Tous les exemples ont été chargés",
}: {
  page?: number;
  initialData?: PageMeta<Exemple>;
  fin?: string;
}) => {
  const liste = useListeContinue<Exemple>("/exemples", { page, limit: 2 }, { initialData });
  if (liste.enAttente) return <p>attente</p>;
  if (liste.enErreur) return <p>erreur</p>;
  return (
    <>
      <ul>
        {liste.elements.map(({ id }) => (
          <li key={id}>{id}</li>
        ))}
      </ul>
      <SuiteDeListe
        suite={liste.suite}
        hrefFor={(numero) => `/exemples?page=${numero}`}
        fin={fin}
        avancement={`${liste.elements.length} exemples affichés sur ${liste.total}`}
      />
    </>
  );
};

/** Le bas de la liste entre dans l'écran. */
let atteindreLeBas: () => void = () => undefined;

beforeEach(() => {
  atteindreLeBas = () => undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(rappel: (entrees: { isIntersecting: boolean }[]) => void) {
        atteindreLeBas = () => rappel([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {
        atteindreLeBas = () => undefined;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const lignes = () => screen.getAllByRole("listitem").map((li) => li.textContent);

describe("SuiteDeListe", () => {
  it("charge la suite au défilement jusqu'à la fin, sans doublon", async () => {
    renderScreen(<Liste initialData={reponse(1, ["a", "b"])} />, {
      routes: {
        "/exemples": ({ page }: { page?: unknown }) =>
          page === 2 ? reponse(2, ["b", "c"]) : reponse(3, ["d"]),
      },
    });
    expect(screen.getByRole("status")).toHaveTextContent("2 exemples affichés sur 6");
    expect(screen.getByRole("link", { name: "Page suivante" })).toHaveAttribute(
      "href",
      "/exemples?page=2",
    );

    act(() => atteindreLeBas());
    await waitFor(() => expect(lignes()).toEqual(["a", "b", "c"]));
    expect(screen.getByRole("status")).toHaveTextContent("3 exemples affichés sur 6");
    expect(screen.getByRole("link", { name: "Page suivante" })).toHaveAttribute(
      "href",
      "/exemples?page=3",
    );

    act(() => atteindreLeBas());
    expect(await screen.findByText("Tous les exemples ont été chargés")).toBeInTheDocument();
    expect(lignes()).toEqual(["a", "b", "c", "d"]);
    expect(screen.queryByRole("link", { name: "Page suivante" })).toBeNull();
  });

  it("annonce le chargement en cours", async () => {
    renderScreen(<Liste initialData={reponse(1, ["a"])} />, {
      routes: { "/exemples": () => new Promise(() => undefined) },
    });
    act(() => atteindreLeBas());
    expect(await screen.findByText("Chargement...")).toBeInTheDocument();
  });

  it("garde la liste quand la suite échoue, et la relance par un bouton seulement", async () => {
    let enPanne = true;
    renderScreen(<Liste initialData={reponse(1, ["a"], 2)} />, {
      routes: {
        "/exemples": () =>
          enPanne ? Promise.reject(new ApiError(500, "/exemples")) : reponse(2, ["b"], 2),
      },
    });
    act(() => atteindreLeBas());
    expect(await screen.findByRole("alert")).toHaveTextContent("La suite n'a pas pu être chargée");
    expect(lignes()).toEqual(["a"]);

    enPanne = false;
    act(() => atteindreLeBas());
    expect(lignes()).toEqual(["a"]);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(lignes()).toEqual(["a", "b"]));
  });

  it("repart de la page de l'URL, sans donnée du serveur", async () => {
    renderScreen(<Liste page={3} />, { routes: { "/exemples": reponse(3, ["e"]) } });
    expect(screen.getByText("attente")).toBeInTheDocument();
    expect(await screen.findByText("Tous les exemples ont été chargés")).toBeInTheDocument();
  });

  it("s'arrête sans mot quand aucune phrase de fin n'est donnée", () => {
    renderScreen(<Liste initialData={reponse(1, ["a"], 1)} fin="" />);
    expect(lignes()).toEqual(["a"]);
    expect(screen.queryByText(/ont été chargés/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Page suivante" })).toBeNull();
  });

  it("dit que rien n'a pu être chargé quand la première page échoue", async () => {
    renderScreen(<Liste />, {
      routes: { "/exemples": () => Promise.reject(new ApiError(500, "/exemples")) },
    });
    expect(await screen.findByText("erreur")).toBeInTheDocument();
  });
});
