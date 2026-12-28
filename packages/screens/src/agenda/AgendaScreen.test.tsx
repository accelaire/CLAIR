import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { AgendaScreen } from "./AgendaScreen.tsx";
import {
  acteExemple,
  agendaExemple,
  evenementExemple,
  reunionAgendaExemple,
  seanceAgendaExemple,
} from "./fixtures.ts";

const AUJOURDHUI = "2026-03-03";

describe("AgendaScreen", () => {
  it("annonce le chargement", () => {
    const { getByText } = renderScreen(<AgendaScreen aujourdhui={AUJOURDHUI} />, {
      routes: { "/agenda": () => new Promise(() => {}) },
      pathname: "/agenda",
    });
    expect(getByText(/Chargement de l'agenda/).closest("[role=status]")).not.toBeNull();
  });

  it("demande tout le mois à l'API, sans les filtres, et s'ouvre sur son premier jour", async () => {
    const demandes: unknown[] = [];
    const { findByRole } = renderScreen(
      <AgendaScreen aujourdhui="2026-05-05" params={{ mois: "2026-03", chambre: "assemblee" }} />,
      {
        routes: {
          "/agenda": (query: unknown) => {
            demandes.push(query);
            return agendaExemple();
          },
        },
        pathname: "/agenda",
      },
    );
    expect(await findByRole("heading", { level: 2, name: "mardi 3 mars 2026" })).toBeVisible();
    expect(demandes[0]).toEqual({
      dateFrom: "2026-02-22",
      dateTo: "2026-04-01",
      limit: 1000,
      scrutins: "nombre",
    });
  });

  it("montre le calendrier et les réunions du jour, du matin au soir", async () => {
    const { findByRole, getByRole, getAllByRole, getByText } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} />,
      {
        routes: { "/agenda": agendaExemple() },
        pathname: "/agenda",
      },
    );
    expect(getByRole("heading", { level: 1 })).toHaveTextContent("Agenda parlementaire");
    expect(getByRole("heading", { level: 2, name: /mars 2026/i })).toBeInTheDocument();
    await findByRole("heading", { level: 3, name: /^Matin/ });
    // Le jour est dans la bande de semaine du téléphone et dans le mois.
    for (const jour of getAllByRole("button", { name: /mardi 3 mars, 2 réunions/ })) {
      expect(jour).toHaveAttribute("aria-pressed", "true");
      expect(jour).toHaveAttribute("aria-current", "date");
    }
    const titres = getAllByRole("heading", { level: 4 });
    expect(titres.map((titre) => titre.textContent)).toEqual([
      "Commission des jardins partagés",
      "Séance publique",
    ]);
    expect(getByRole("link", { name: "Voir le détail : Séance publique" })).toHaveAttribute(
      "href",
      "/reunions/RUSNREXEMPLE3",
    );
    expect(getByText("1 scrutin")).toBeInTheDocument();
    fireEvent.click(getByRole("button", { name: /Ordre du jour et scrutins/ }));
    expect(getByRole("link", { name: /Scrutin n° 42/ })).toBeInTheDocument();
  });

  it("nettoie le nom de l'organe et replie un long ordre du jour", async () => {
    const longue = {
      ...reunionAgendaExemple,
      odjResume: Array.from(
        { length: 6 },
        (_, i) => `Point fictif numéro ${i + 1} d'un exemple`,
      ).join("|"),
      commission: reunionAgendaExemple.commission
        ? { ...reunionAgendaExemple.commission, nom: "Organe  ( fictif )" }
        : null,
    };
    const { findByRole, getByRole, getByText, queryByText } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} />,
      { routes: { "/agenda": agendaExemple({ "2026-03-03": [longue] }) }, pathname: "/agenda" },
    );
    expect(await findByRole("heading", { level: 4, name: "Organe (fictif)" })).toBeInTheDocument();
    expect(queryByText(/numéro 6/)).not.toBeInTheDocument();
    const bouton = getByRole("button", { name: /Tout l'ordre du jour/ });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(bouton);
    expect(getByText(/numéro 6/)).toBeInTheDocument();
    expect(bouton).toHaveAttribute("aria-expanded", "true");
  });

  it("écrit le jour choisi et le mois dans l'URL", () => {
    const { getByRole, visited } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} initialData={agendaExemple()} />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    fireEvent.click(getByRole("button", { name: /mardi 10 mars/ }));
    fireEvent.click(getByRole("button", { name: "Mois suivant" }));
    expect(visited).toEqual(["/agenda?date=2026-03-10", "/agenda?mois=2026-04"]);
  });

  it("se parcourt au clavier, un seul jour dans l'ordre de tabulation", () => {
    const { getByRole, visited } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} initialData={agendaExemple()} />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    const mois = within(getByRole("region", { name: "Calendrier" }));
    const trois = mois.getByRole("button", { name: /mardi 3 mars/ });
    expect(trois).toHaveAttribute("tabindex", "0");
    expect(mois.getByRole("button", { name: /mercredi 4 mars/ })).toHaveAttribute("tabindex", "-1");
    trois.focus();
    fireEvent.keyDown(trois, { key: "ArrowDown" });
    expect(getByRole("button", { name: /mardi 10 mars/ })).toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? trois, { key: "End" });
    expect(getByRole("button", { name: /dimanche 15 mars/ })).toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? trois, { key: "PageUp" });
    expect(visited).toEqual(["/agenda?mois=2026-02"]);
  });

  it("montre les événements du jour et les périodes", () => {
    const { getByRole, getByText } = renderScreen(
      <AgendaScreen
        aujourdhui={AUJOURDHUI}
        params={{ date: "2026-03-10" }}
        initialData={agendaExemple()}
      />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    expect(
      getByRole("heading", { level: 3, name: "Ouverture d'une session d'exemple" }),
    ).toBeInTheDocument();
    expect(getByText("Suspension d'exemple")).toBeInTheDocument();
  });

  it("garde les filtres dans l'URL, avec les noms d'apps/web", async () => {
    const { getByLabelText, getByRole, findByRole, visited } = renderScreen(
      <AgendaScreen
        aujourdhui={AUJOURDHUI}
        params={{ date: "2026-03-03", organes: "un-organe" }}
        initialData={agendaExemple()}
      />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    fireEvent.click(getByRole("button", { name: /^Types/ }));
    fireEvent.click(await findByRole("checkbox", { name: /Séances publiques 1/ }));
    fireEvent.click(getByLabelText("Filmées"));
    // Changer de chambre vide les organes : chacun n'appartient qu'à une chambre.
    fireEvent.change(getByLabelText("Chambre"), { target: { value: "senat" } });
    expect(visited).toEqual([
      "/agenda?date=2026-03-03&types=seances&organes=un-organe",
      "/agenda?date=2026-03-03&organes=un-organe&video=1",
      "/agenda?date=2026-03-03&chambre=senat",
    ]);
  });

  it("filtre le mois chargé et le dit", async () => {
    const { findByText, queryByRole, getByRole } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} params={{ q: "JARDINS partages" }} />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    expect(await findByText(/1 sur 2 réunions en mars/)).toBeInTheDocument();
    expect(getByRole("heading", { level: 4 })).toHaveTextContent("Commission des jardins partagés");
    expect(queryByRole("heading", { level: 4, name: "Séance publique" })).toBeNull();
  });

  it("parcourt la semaine en bande et montre le mois à la demande", () => {
    const { getByRole, visited } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} initialData={agendaExemple()} />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    // La bande est masquée sur grand écran, la largeur des tests.
    fireEvent.click(getByRole("button", { name: "Semaine suivante", hidden: true }));
    fireEvent.click(getByRole("button", { name: "Jour précédent" }));
    expect(visited).toEqual(["/agenda?date=2026-03-10", "/agenda?date=2026-03-02"]);
    const bouton = getByRole("button", { name: "Voir le mois", hidden: true });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(bouton);
    expect(getByRole("button", { name: "Masquer le mois", hidden: true })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("dit qu'un jour est vide", async () => {
    const { findByText } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} params={{ date: "2026-03-04" }} />,
      { routes: { "/agenda": agendaExemple({}, []) }, pathname: "/agenda" },
    );
    expect(await findByText("Ni séance ni réunion ce jour-là.")).toBeInTheDocument();
  });

  it("signale une erreur et permet de réessayer", async () => {
    const { findByRole } = renderScreen(<AgendaScreen aujourdhui={AUJOURDHUI} />, {
      routes: { "/agenda": () => Promise.reject(new Error("panne")) },
      pathname: "/agenda",
    });
    expect(await findByRole("alert")).toBeInTheDocument();
    expect(await findByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("compte les réunions tenues, les actes et les repères du mois, et rien de la marge", () => {
    const donnees = agendaExemple(
      {
        "2026-02-25": [{ ...reunionAgendaExemple, id: "marge", dateDebut: "2026-02-25T09:00:00Z" }],
        "2026-03-03": [
          reunionAgendaExemple,
          seanceAgendaExemple,
          { ...reunionAgendaExemple, id: "annulee", etat: "annule" },
        ],
      },
      [
        evenementExemple,
        { ...evenementExemple, id: "marge", dateDebut: "2026-02-25T00:00:00.000Z" },
      ],
      [acteExemple, { ...acteExemple, id: "marge", date: "2026-02-25" }],
    );
    const { getByText, getByRole, getAllByRole } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} initialData={donnees} />,
      { routes: { "/agenda": donnees }, pathname: "/agenda" },
    );
    expect(
      getByText(/2 réunions en mars · 1 acte du Gouvernement · 1 événement/),
    ).toBeInTheDocument();
    // L'acte du jour se lit dans le calendrier et dans le détail.
    expect(
      getAllByRole("button", { name: "mardi 3 mars, 2 réunions, Gouvernement" }).length,
    ).toBeGreaterThan(0);
    expect(getByRole("heading", { level: 3, name: "Gouvernement 1" })).toBeInTheDocument();
  });

  it("nomme chaque filtre actif et le retire de l'URL", () => {
    const slug = "assemblee-commission-des-jardins-partages";
    const { getByRole, visited } = renderScreen(
      <AgendaScreen
        aujourdhui={AUJOURDHUI}
        params={{
          date: AUJOURDHUI,
          q: "jardins",
          chambre: "assemblee",
          types: "commissions",
          organes: `${slug},organe-absent`,
          video: "1",
        }}
        initialData={agendaExemple()}
      />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    const retirer = (nom: RegExp) => fireEvent.click(getByRole("button", { name: nom }));
    retirer(/Recherche : jardins/);
    retirer(/Chambre : Assemblée nationale/);
    retirer(/Type : Commissions/);
    retirer(/Organe : Commission des jardins partagés/);
    retirer(/Organe : organe-absent/);
    retirer(/Réunions filmées/);
    const url = (query: string) => `/agenda?date=2026-03-03${query}`;
    const deux = `${slug}%2Corgane-absent`;
    expect(visited).toEqual([
      url(`&chambre=assemblee&types=commissions&organes=${deux}&video=1`),
      url("&q=jardins&types=commissions&video=1"),
      url(`&q=jardins&chambre=assemblee&organes=${deux}&video=1`),
      url("&q=jardins&chambre=assemblee&types=commissions&organes=organe-absent&video=1"),
      url(`&q=jardins&chambre=assemblee&types=commissions&organes=${slug}&video=1`),
      url(`&q=jardins&chambre=assemblee&types=commissions&organes=${deux}`),
    ]);
  });

  it("dit que les filtres vident le mois", async () => {
    const { findByText } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} params={{ q: "introuvable" }} />,
      { routes: { "/agenda": agendaExemple() }, pathname: "/agenda" },
    );
    expect(await findByText(/Rien ce mois avec ces filtres/)).toBeInTheDocument();
    expect(await findByText("Aucune réunion ne répond aux filtres ce jour-là.")).toBeVisible();
  });

  it("revient sur aujourd'hui en revenant au mois courant", () => {
    const { getByRole, visited } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} params={{ mois: "2026-04" }} />,
      { routes: { "/agenda": agendaExemple({}, []) }, pathname: "/agenda" },
    );
    fireEvent.click(getByRole("button", { name: "Mois précédent" }));
    expect(visited).toEqual(["/agenda?date=2026-03-03"]);
  });

  it("invite à choisir un jour quand le mois n'a aucune réunion", async () => {
    const { findByText } = renderScreen(
      <AgendaScreen aujourdhui={AUJOURDHUI} params={{ mois: "2026-04" }} />,
      { routes: { "/agenda": agendaExemple({}, []) }, pathname: "/agenda" },
    );
    expect(await findByText("Sélectionnez un jour dans le calendrier")).toBeInTheDocument();
  });

  it("lit la date du navigateur quand la route ne la donne pas", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-03T09:00:00.000Z") });
    try {
      const { getByRole } = renderScreen(<AgendaScreen initialData={agendaExemple()} />, {
        routes: { "/agenda": agendaExemple() },
        pathname: "/agenda",
      });
      expect(getByRole("heading", { level: 2, name: "mardi 3 mars 2026" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
