import type { SearchResult } from "@clair/data";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import {
  commissionDissoute,
  gouvernementExemple,
  ministreExemple,
  petitionTrouvee,
  scrutinExemple,
} from "./fixtures.ts";
import { ResultatCard } from "./ResultatCard.tsx";

/** Rend une carte dans sa liste, comme sur la page. */
const carte = (resultat: SearchResult) =>
  renderScreen(
    <ul>
      <ResultatCard resultat={resultat} onOuvrir={vi.fn()} />
    </ul>,
  );

/** Résultats FICTIFS. */
const lobbyiste: SearchResult = {
  _type: "lobbyiste",
  id: "lob-exemple",
  nom: "Association d'exemple",
  type: "association",
  secteur: "Jardinage",
};
const dossier: SearchResult = {
  _type: "dossier",
  id: "dos-exemple",
  uid: "DLEXEMPLE1",
  titre: "Texte d'exemple sur les jardins",
  legislature: 17,
  etat: "État inconnu d'exemple",
  procedureLibelle: null,
  loiNumero: "2026-12",
};
const groupe: SearchResult = {
  _type: "groupe",
  id: "grp-exemple",
  slug: "groupe-exemple",
  nom: "GEX",
  nomComplet: "Groupe d'exemple",
  couleur: null,
  chambre: "senat",
  actif: true,
  statsMembresActifs: 12,
};
const sujet: SearchResult = {
  _type: "sujet",
  id: "suj-exemple",
  slug: "sujet-exemple",
  label: "Sujet d'exemple",
  description: null,
  category: "Environnement",
  status: null,
  dossierCount: 1,
  scrutinCount: 3,
};

describe("ResultatCard", () => {
  it("décrit un membre du Gouvernement par son poste", () => {
    const { getByRole, getByText } = carte(ministreExemple);
    expect(getByRole("link", { name: "Andrea Exemple" })).toBeInTheDocument();
    expect(getByText("Ministre · Jardins partagés · Gouvernement Exemple II")).toBeInTheDocument();
  });

  it("décrit un gouvernement en cours", () => {
    const { getByText } = carte(gouvernementExemple);
    expect(getByText("En cours")).toBeInTheDocument();
    expect(getByText("Premier ministre : Sacha Exemple")).toBeInTheDocument();
    expect(getByText("oct. 2025 → en cours")).toBeInTheDocument();
  });

  it("écrit un sort de scrutin inconnu tel quel", () => {
    if (scrutinExemple._type !== "scrutin") throw new Error("fixture inattendue");
    const { getByText } = carte({ ...scrutinExemple, sort: "sort d'exemple" });
    expect(getByText("sort d'exemple")).toBeInTheDocument();
  });

  it("décrit un lobbyiste par son type et son secteur", () => {
    const { getByText } = carte(lobbyiste);
    expect(getByText("Association")).toBeInTheDocument();
    expect(getByText("Jardinage")).toBeInTheDocument();
  });

  it("ne décrit pas un lobbyiste sans type ni secteur", () => {
    const { getByRole } = carte({ ...lobbyiste, type: null, secteur: null });
    expect(getByRole("listitem")).toHaveTextContent(/^Association d'exemple$/);
  });

  it("reprend l'intitulé de la HATVP quand elle en donne un", () => {
    const { getByText } = carte({ ...lobbyiste, categorieLibelle: "Fédération d'exemple" });
    expect(getByText("Fédération d'exemple")).toBeInTheDocument();
  });

  it("décrit une pétition par son étape, ses signatures et sa chambre", () => {
    const { getByRole, getByText } = carte(petitionTrouvee);
    expect(getByRole("link", { name: petitionTrouvee.titre })).toHaveAttribute(
      "href",
      "/petitions/assemblee/9001",
    );
    expect(getByText("Examen en commission · 5 novembre 2025")).toBeInTheDocument();
    expect(getByText(/^12\s345 signatures · signatures ouvertes$/)).toBeInTheDocument();
    expect(getByText("Pétition n° 9001 · Assemblée nationale")).toBeInTheDocument();
  });

  it("ne montre pas d'étape, ou une étape sans date, quand la source n'en donne pas", () => {
    const close = { ...petitionTrouvee, collecte: "close" as const, signatures: null };
    const sansEtape = carte({ ...close, etape: null, etapeDate: null });
    expect(sansEtape.getByText("compteur non publié · collecte close")).toBeInTheDocument();
    expect(sansEtape.queryByText(/commission/)).toBeNull();
    sansEtape.unmount();
    const { getByText } = carte({ ...close, etape: "seuil_atteint", etapeDate: null });
    expect(getByText("Seuil de 100 000 signatures atteint")).toBeInTheDocument();
  });

  it("décrit un dossier par son état et sa loi", () => {
    const { getByRole, getByText } = carte(dossier);
    expect(getByRole("link", { name: /Texte d'exemple sur les jardins/ })).toHaveAttribute(
      "href",
      "/dossiers/DLEXEMPLE1",
    );
    expect(getByText("État inconnu d'exemple")).toBeInTheDocument();
    expect(getByText("Loi n° 2026-12")).toBeInTheDocument();
  });

  it("n'écrit ni état ni loi absents", () => {
    const { queryByText } = carte({ ...dossier, etat: null, loiNumero: null });
    expect(queryByText(/Loi n°/)).toBeNull();
  });

  it("décrit un groupe par son nom complet, sa chambre et ses membres", () => {
    const { getByText } = carte(groupe);
    expect(getByText("Sénat · 12 membres")).toBeInTheDocument();
    const autre = carte({
      ...groupe,
      nomComplet: "GEX",
      chambre: "assemblee",
      statsMembresActifs: null,
    });
    expect(autre.getByText("Assemblée nationale")).toBeInTheDocument();
  });

  it("nomme une commission active par son nom court, sans type", () => {
    const { getByRole, getByText, queryByText } = carte({
      ...commissionDissoute,
      _type: "commission",
      id: "com-active",
      slug: "com-active",
      nom: "Commission d'exemple",
      nomCourt: "CION-EX",
      chambre: "senat",
      type: null,
      actif: true,
    });
    expect(getByRole("link", { name: "CION-EX" })).toBeInTheDocument();
    expect(getByText("Sénat")).toBeInTheDocument();
    expect(queryByText("Dissoute")).toBeNull();
  });

  it("compte les scrutins et dossiers d'un sujet", () => {
    const { getByText } = carte(sujet);
    expect(getByText("Environnement")).toBeInTheDocument();
    expect(getByText("3 scrutins · 1 dossier")).toBeInTheDocument();
  });

  it("ne décrit pas un sujet sans catégorie ni contenu", () => {
    const { getByRole } = carte({ ...sujet, category: null, scrutinCount: 0, dossierCount: 0 });
    expect(getByRole("listitem")).toHaveTextContent(/^Sujet d'exemple$/);
  });

  it("montre la photo d'une personne et son crédit en texte", () => {
    const { container, getByText } = carte({
      ...ministreExemple,
      photoUrl: "https://photo.exemple.invalid/1.jpg",
      photoCredit: { auteur: "Auteur d'exemple", licence: "CC BY-SA 4.0" },
    });
    expect(container.querySelector("img")).not.toBeNull();
    expect(
      getByText("Photo : Auteur d'exemple, CC BY-SA 4.0, Wikimedia Commons"),
    ).toBeInTheDocument();
  });

  it("n'écrit pas de crédit pour une photo officielle", () => {
    const { container, queryByText } = carte({
      ...ministreExemple,
      photoUrl: "https://photo.exemple.invalid/1.jpg",
    });
    expect(container.querySelector("img")).not.toBeNull();
    expect(queryByText(/^Photo :/)).toBeNull();
  });
});
