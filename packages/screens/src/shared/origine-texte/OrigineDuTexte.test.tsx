import { ApiError } from "@clair/api-client";
import type { JumeauCitant } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { ConcordancesFaceAFace } from "./Concordances.tsx";
import {
  blocExemple,
  declarationExemple,
  jumeauExemple,
  origineExemple,
  sourceExemple,
  sourcesExemple,
} from "./fixtures.ts";
import { CitationsDuJumeau, JumeauxCitants, OrigineDuTexte } from "./OrigineDuTexte.tsx";

const CHEMIN = "/lobbying/amendements/AMEXEMPLE0";
const routes = { [CHEMIN]: origineExemple };

describe("OrigineDuTexte", () => {
  it("n'affiche rien quand il n'y a rien à dire", () => {
    const { container } = renderScreen(<OrigineDuTexte amendement={{ uid: "AMEXEMPLE0" }} />);
    expect(container.querySelector("section")).toBeNull();
  });

  it("dit ce que l'auteur écrit de ses sources, une phrase une seule fois", () => {
    renderScreen(<OrigineDuTexte amendement={{ uid: "AMEXEMPLE0", sources: sourcesExemple }} />);
    const [source, soutien] = screen.getAllByRole("listitem");
    expect(source).toHaveTextContent(
      "L'auteur cite Fédération Exemple et Antenne Exemple comme sources de cet amendement.",
    );
    expect(soutien).toHaveTextContent("L'auteur indique le soutien de Collectif Exemple.");
    expect(screen.getByRole("link", { name: "Fédération Exemple" })).toHaveAttribute(
      "href",
      `/lobbying/${sourceExemple.acteur.lobbyisteId}`,
    );
    expect(screen.queryByRole("link", { name: "Antenne Exemple" })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Signaler une erreur" })).toBeInTheDocument();
  });

  it("déplie les passages communs, chargés à la demande", async () => {
    renderScreen(<OrigineDuTexte amendement={{ uid: "AMEXEMPLE0", concordancesCount: 1 }} />, {
      routes,
    });
    const bouton = screen.getByRole("button", { name: /figure aussi dans une activité déclarée/ });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(bouton);
    expect(screen.getByText("Chargement…")).toBeInTheDocument();
    expect(await screen.findByText("Déclaration à la HATVP")).toBeVisible();
    expect(screen.getByText(/ne dit pas qui l’a écrit en premier/)).toBeInTheDocument();
    fireEvent.click(bouton);
    expect(screen.getByText("Déclaration à la HATVP")).not.toBeVisible();
  });

  it("dit que les passages manquent, sur une panne ou sans identifiant", async () => {
    const panne = renderScreen(
      <OrigineDuTexte amendement={{ uid: "AMEXEMPLE0", concordancesCount: 2 }} />,
      { routes: { [CHEMIN]: () => Promise.reject(new ApiError(500, CHEMIN)) } },
    );
    fireEvent.click(screen.getByRole("button", { name: /dans 2 activités déclarées/ }));
    expect(await screen.findByText("Passages indisponibles.")).toBeInTheDocument();
    panne.unmount();
    renderScreen(<OrigineDuTexte amendement={{ concordancesCount: 2 }} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("Passages indisponibles.")).toBeInTheDocument();
  });
});

describe("ConcordancesFaceAFace", () => {
  it("dit d'où vient la déclaration, pour qui, et si elle est retirée", () => {
    const { container } = renderScreen(
      <ConcordancesFaceAFace
        blocs={[
          {
            ...blocExemple,
            declarations: [
              {
                ...declarationExemple,
                retireeLe: "2026-12-24T00:00:00.000Z",
                dernierePresenceLe: "2026-08-26T00:00:00.000Z",
              },
              { ...declarationExemple, fiche: "2" },
              {
                ...declarationExemple,
                fiche: "3",
                organisation: { id: "autre", nom: "Autre Exemple", nomUsage: null },
              },
            ],
          },
        ]}
      />,
    );
    expect(container).toHaveTextContent(
      "déclarée par Fédération Exemple à la HATVP pour l'exercice 2025, et dans une autre de ses activités.",
    );
    expect(container).toHaveTextContent(
      "pour le compte de Client Exemple A et 2 autres, et en son nom propre.",
    );
    expect(container).toHaveTextContent(
      "ne publie plus cette déclaration : au répertoire le 26 août 2026, absente le 24 décembre 2026.",
    );
    expect(container).toHaveTextContent("Déclaré aussi, en tout ou partie, par Autre Exemple.");
    expect(container.querySelectorAll("mark")).toHaveLength(2);
  });

  it("se passe de la réserve, des tiers et des autres déclarants", () => {
    const seule = { ...declarationExemple, tiers: [], tiersCount: 0 };
    const { container, unmount } = renderScreen(
      <ConcordancesFaceAFace
        blocs={[{ ...blocExemple, champAmendement: "dispositif", declarations: [seule] }]}
        reserve={false}
      />,
    );
    expect(container).toHaveTextContent("Texte de l’amendement");
    expect(container).not.toHaveTextContent(/pour le compte de|Déclaré aussi|écrit en premier/);
    unmount();

    const tiers = renderScreen(
      <ConcordancesFaceAFace
        blocs={[
          {
            ...blocExemple,
            declarations: [
              { ...declarationExemple, enPropre: false, tiersCount: 2 },
              { ...declarationExemple, fiche: "2" },
              { ...declarationExemple, fiche: "3" },
            ],
          },
        ]}
      />,
    );
    expect(tiers.container).toHaveTextContent("Client Exemple A et 1 autre.");
    expect(tiers.container).toHaveTextContent("et dans 2 autres de ses activités");
    tiers.unmount();

    const complet = renderScreen(
      <ConcordancesFaceAFace
        blocs={[
          {
            ...blocExemple,
            declarations: [{ ...declarationExemple, tiersCount: 1, enPropre: false }],
          },
        ]}
      />,
    );
    expect(complet.container).toHaveTextContent("pour le compte de Client Exemple A.");
  });

  it("dit que les passages sont indisponibles, sans bloc ni déclaration", () => {
    renderScreen(<ConcordancesFaceAFace blocs={[{ ...blocExemple, declarations: [] }]} />);
    expect(screen.getByText("Passages indisponibles.")).toBeInTheDocument();
  });
});

describe("CitationsDuJumeau et JumeauxCitants", () => {
  it("reprend la phrase de l'auteur du jumeau", () => {
    const { container } = renderScreen(<CitationsDuJumeau sources={[sourceExemple]} />);
    expect(container).toHaveTextContent("L'auteur cite Fédération Exemple comme source.");
  });

  it("présente chaque jumeau, son auteur et sa source", async () => {
    const jumeau = (patch: Partial<JumeauCitant>): JumeauCitant => ({
      ...jumeauExemple,
      sources: [sourceExemple],
      ...patch,
    });
    renderScreen(<JumeauxCitants uid="AMEXEMPLE0" />, {
      routes: {
        [CHEMIN]: {
          data: {
            ...origineExemple.data,
            jumeauxCitants: [
              jumeauExemple,
              jumeau({ uid: "B", numero: "43", niveau: "mesure", memeAuteur: true, dossier: null }),
              jumeau({ uid: "C", numero: "44", niveau: "mesure", auteurLibelle: null }),
              jumeau({ uid: "D", numero: "45", auteurLibelle: null }),
            ],
          },
        },
      },
    });
    expect(screen.getByText("Chargement…")).toBeInTheDocument();
    const [a, b, c, d] = await screen.findAllByRole("listitem");
    expect(a).toHaveTextContent(
      "Un amendement identique, n°42, déposé par Mme Camille Exemple, cite Fédération Exemple et Antenne Exemple comme sources.",
    );
    expect(a).toHaveTextContent("Son auteur indique le soutien de Collectif Exemple.");
    expect(screen.getByRole("link", { name: "n°42" })).toHaveAttribute(
      "href",
      "/dossiers/DLEXEMPLE1?tab=amendements&amendement=AMEXEMPLE1",
    );
    expect(b).toHaveTextContent(
      "Même mesure, exposé différent : l’amendement n°43, déposé par le même auteur, cite",
    );
    expect(screen.queryByRole("link", { name: "n°43" })).toBeNull();
    expect(c).toHaveTextContent("l’amendement n°44 cite");
    expect(d).toHaveTextContent("Un amendement identique, n°45, cite");
  });

  it("ne garde que les jumeaux demandés", async () => {
    renderScreen(<JumeauxCitants uid="AMEXEMPLE0" seulement={["AUTRE"]} />, { routes });
    expect(await screen.findByText("Liste indisponible.")).toBeInTheDocument();
  });
});
