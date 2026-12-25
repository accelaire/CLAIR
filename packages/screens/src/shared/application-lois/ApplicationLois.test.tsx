import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { enErreur } from "../../story-utils.ts";
import { renderScreen } from "../../test-utils.tsx";
import { LoiPromulguee } from "../loi-promulguee/LoiPromulguee.tsx";
import { ApplicationDeLaLoi } from "./ApplicationDeLaLoi.tsx";
import { ApplicationGouvernement } from "./ApplicationGouvernement.tsx";
import { ApplicationMembre } from "./ApplicationMembre.tsx";
import {
  applicationDuDossierExemple,
  applicationGouvernementExemple,
  applicationMembreExemple,
  loiApplicationExemple,
  mesuresDuDossierExemple,
  sourceApplicationExemple,
  statsApplicationExemple,
} from "./fixtures.ts";
import { ListeLoisApplication } from "./ListeLoisApplication.tsx";
import { MesuresApplication } from "./MesuresApplication.tsx";
import { ResumeApplication } from "./ResumeApplication.tsx";

/** Espaces insécables ramenées à des espaces simples. */
const texteDe = (element: Element | null | undefined) =>
  (element?.textContent ?? "").replace(/\s+/g, " ");
const page = () => texteDe(document.body);
const chiffre = (libelle: string) =>
  texteDe(screen.getByText(libelle, { selector: "dt" }).parentElement);

describe("ResumeApplication", () => {
  it("donne les parts, le retard et le délai médian", () => {
    renderScreen(<ResumeApplication stats={statsApplicationExemple()} enCours />);
    expect(chiffre("Appliquées dans les six mois")).toContain("30 sur 60 mesures");
    expect(chiffre("Appliquées à ce jour")).toContain("52 sur 80 mesures attendues");
    expect(chiffre("En retard")).toContain("10 autres en attente, dans le délai");
    expect(chiffre("Délai médian")).toContain("143");
    expect(screen.queryByText("Appliquées à son départ")).toBeNull();
  });

  it("ajoute la part au départ d'un gouvernement fini, et dit ce qui manque", () => {
    renderScreen(
      <ResumeApplication
        stats={statsApplicationExemple({
          auDepart: { appliquees: 40, taux: 50 },
          mesuresEnAttente: 0,
          enAttenteHorsDelai: 0,
          sixMois: { mesures: 0, appliquees: 0, part: null },
          delaiMedianJours: null,
        })}
        enCours={false}
      />,
    );
    expect(chiffre("Appliquées à son départ")).toContain("40 sur 80");
    expect(chiffre("En retard")).toContain("aucune mesure en attente");
    expect(chiffre("Appliquées dans les six mois")).toContain("aucune loi de plus de six mois");
    expect(chiffre("Délai médian")).toContain("—");
  });

  it("n'ajoute rien au retard quand tout ce qui attend est hors délai", () => {
    renderScreen(
      <ResumeApplication
        stats={statsApplicationExemple({ mesuresEnAttente: 18 })}
        enCours={false}
        phrase="Phrase d'exemple."
      />,
    );
    expect(screen.getByText("Phrase d'exemple.")).toBeVisible();
    expect(chiffre("En retard")).toMatch(/18$/);
  });

  it("n'a pas de chiffres sans mesure, ni sans loi", () => {
    const { unmount } = renderScreen(
      <ResumeApplication
        stats={statsApplicationExemple({ mesuresAttendues: 0 })}
        enCours={false}
      />,
    );
    expect(screen.queryByText("En retard")).toBeNull();
    unmount();
    renderScreen(<ResumeApplication stats={statsApplicationExemple({ lois: 0 })} enCours />);
    expect(screen.getByText("Aucune loi promulguée.")).toBeVisible();
  });
});

describe("Listes de lois", () => {
  it("mène au dossier, sinon à Légifrance, et compte à part les lois sans mesure", () => {
    renderScreen(<ApplicationGouvernement reponse={applicationGouvernementExemple} />);
    expect(screen.getByRole("link", { name: /n° 2026-9001/ })).toHaveAttribute(
      "href",
      "/dossiers/EXEMPLE-DOSSIER-1#application",
    );
    expect(screen.getByRole("link", { name: /n° 2026-9002/ })).toHaveAttribute(
      "href",
      "/dossiers/EXEMPLE-DOSSIER-2#application",
    );
    expect(screen.getByRole("link", { name: /n° 2025-9003.*nouvelle fenêtre/ })).toHaveAttribute(
      "href",
      "https://example.org/legifrance/1",
    );
    expect(page()).toContain("6 appliquées sur 10 · 4 en retard");
    expect(page()).toContain("1 appliquée sur 3 · 2 en attente, dans le délai");
    expect(page()).toContain("2 lois sans mesure attendue ou sans échéancier publié");
  });

  it("dit le rôle du ministre, et se passe de détail sans loi à part", () => {
    const [chef, cosignataire] = applicationMembreExemple.data.lois;
    if (!chef || !cosignataire) throw new Error("fixture incomplète");
    const { container } = renderScreen(<ListeLoisApplication lois={[chef, cosignataire]} role />);
    expect(texteDe(container)).toContain("· chef de file ·");
    expect(texteDe(container)).toContain("· cosignataire ·");
    expect(container.querySelector("details")).toBeNull();
  });

  it("accorde une seule loi sans mesure, et n'a pas de titre sans loi", () => {
    const { container, unmount } = renderScreen(
      <ListeLoisApplication
        lois={[loiApplicationExemple({ statut: "application_directe", mesuresAttendues: 0 })]}
      />,
    );
    expect(texteDe(container.querySelector("summary"))).toMatch(/^1 loi sans mesure/);
    unmount();
    renderScreen(
      <ApplicationGouvernement
        reponse={{
          ...applicationGouvernementExemple,
          data: { ...applicationGouvernementExemple.data, lois: [] },
        }}
      />,
    );
    expect(screen.queryByRole("heading")).toBeNull();
  });
});

describe("ApplicationMembre", () => {
  const avec = (patch: Partial<typeof applicationMembreExemple.data>) => ({
    ...applicationMembreExemple,
    data: { ...applicationMembreExemple.data, ...patch },
  });

  it("résume ses lois de chef de file, et compte les autres", () => {
    const { container, unmount } = renderScreen(
      <ApplicationMembre reponse={applicationMembreExemple} enFonction />,
    );
    expect(screen.getByRole("region", { name: "Application de ses lois" })).toBeVisible();
    expect(texteDe(container)).toContain("; 2 autres comme cosignataire.");
    unmount();
    const seul = renderScreen(
      <ApplicationMembre reponse={avec({ cosignataire: null })} enFonction={false} />,
    );
    expect(texteDe(seul.container)).not.toContain("cosignataire");
  });

  it("accorde une seule loi cosignée", () => {
    const { container } = renderScreen(
      <ApplicationMembre
        reponse={avec({ cosignataire: statsApplicationExemple({ lois: 1 }) })}
        enFonction
      />,
    );
    expect(texteDe(container)).toContain("; 1 autre comme cosignataire.");
  });

  it("se limite à une phrase pour qui a seulement cosigné, à rien sans loi", () => {
    const { container, unmount } = renderScreen(
      <ApplicationMembre reponse={avec({ chefDeFile: null })} enFonction />,
    );
    expect(texteDe(container)).toContain("comme cosignataire");
    expect(screen.queryByText("En retard")).toBeNull();
    unmount();
    renderScreen(
      <ApplicationMembre reponse={avec({ chefDeFile: null, cosignataire: null })} enFonction />,
    );
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("ApplicationDeLaLoi", () => {
  it("dit le retard, le délai et la source, et mène aux mesures", () => {
    renderScreen(
      <ApplicationDeLaLoi
        application={applicationDuDossierExemple()}
        mesuresHref="/dossiers/X#application"
      />,
    );
    expect(page()).toContain("6 mesures appliquées sur 10 attendues");
    expect(page()).toContain("4 en retard : le délai de six mois a expiré le 10 août 2026");
    expect(page()).toContain("5 sur 10 appliquées dans les six mois");
    expect(page()).toContain("(fichier du 1 décembre 2026)");
    expect(
      screen.getByRole("img", {
        name: "6 appliquées, 4 en retard, 0 dans le délai, sur 10",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir les mesures" })).toHaveAttribute(
      "href",
      "/dossiers/X#application",
    );
  });

  it("dit une loi récente, au singulier, sans lien ni date de fichier", () => {
    renderScreen(
      <ApplicationDeLaLoi
        application={applicationDuDossierExemple({
          mesuresAttendues: 1,
          mesuresAppliquees: 0,
          mesuresEnAttente: 1,
          enAttenteHorsDelai: 0,
          delaiEcoule: false,
          delaiMedianJours: null,
          source: { ...sourceApplicationExemple, miseAJour: null },
        })}
      />,
    );
    expect(page()).toContain("0 mesure appliquée sur 1 attendue");
    expect(page()).toContain("1 en attente, dans le délai de six mois (jusqu’au 10 août 2026)");
    expect(page()).not.toContain("fichier du");
    expect(page()).not.toContain("délai médian");
    expect(screen.queryByRole("link", { name: "Voir les mesures" })).toBeNull();
  });

  it("dit une loi entièrement appliquée, et une loi sans mesure attendue", () => {
    const { unmount } = renderScreen(
      <ApplicationDeLaLoi
        application={applicationDuDossierExemple({
          mesuresAttendues: 2,
          mesuresAppliquees: 2,
          mesuresEnAttente: 0,
          enAttenteHorsDelai: 0,
          sixMois: { mesures: 2, appliquees: 1, part: 50 },
        })}
      />,
    );
    expect(page()).toContain("Aucune mesure en attente");
    expect(page()).toContain("1 sur 2 appliquée dans les six mois");
    unmount();
    renderScreen(
      <ApplicationDeLaLoi
        application={applicationDuDossierExemple({ statut: "application_directe" })}
        mesuresHref="/dossiers/X#application"
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("link", { name: "Voir les mesures" })).toBeNull();
  });
});

describe("MesuresApplication", () => {
  const chemin = "/dossiers/EXEMPLE-DOSSIER-1/application";

  it("range les mesures, celles en retard d'abord, et nomme le texte d'application", async () => {
    renderScreen(<MesuresApplication uid="EXEMPLE-DOSSIER-1" />, {
      routes: { [chemin]: mesuresDuDossierExemple },
    });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement des mesures");
    const [retard, appliquee, arrete, sansTitre, sansObjet] =
      await screen.findAllByRole("listitem");
    expect(texteDe(retard)).toContain("Article 3");
    expect(texteDe(retard)).toContain("Publication envisagée en septembre 2026");
    expect(texteDe(appliquee)).toContain("paru le 12 juillet 2026");
    if (!appliquee || !arrete || !sansTitre) throw new Error("mesures manquantes");
    expect(within(appliquee).getByRole("link", { name: /n° 2026-9101/ })).toHaveAttribute(
      "href",
      "https://example.org/legifrance/101",
    );
    expect(within(arrete).getByRole("link", { name: /Arrêté du 3 mars 2026/ })).toBeVisible();
    expect(texteDe(arrete)).not.toContain("après la loi");
    expect(within(sansTitre).getByRole("link", { name: /JORFTEXT000000000103/ })).toBeVisible();
    expect(texteDe(sansObjet)).toContain("Mesure abandonnée (exemple)");
  });

  it("signale une panne", async () => {
    renderScreen(<MesuresApplication uid="EXEMPLE-DOSSIER-1" />, {
      routes: { [chemin]: enErreur() },
    });
    expect(await screen.findByText("Les mesures n’ont pas pu être chargées.")).toBeVisible();
    expect(screen.getByRole("button", { name: /Réessayer/ })).toBeVisible();
  });
});

describe("LoiPromulguee", () => {
  it("donne la loi, sa publication et ses textes officiels", () => {
    renderScreen(
      <LoiPromulguee
        loiNumero="2026-9001"
        loiTitre="Loi relative aux jardins (exemple)"
        loiDateJO="2026-02-11T00:00:00.000Z"
        urlLegifrance="https://example.org/legifrance/1"
        urlJournalOfficiel="https://example.org/jo/1"
      />,
    );
    expect(page()).toContain("Publiée au Journal officiel le 11 février 2026");
    expect(screen.getByRole("link", { name: /Texte de loi/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /Journal officiel/ })).toHaveAttribute(
      "href",
      "https://example.org/jo/1",
    );
    expect(screen.queryByText("Application de la loi")).toBeNull();
  });

  it("prend le numéro du baromètre, et n'affiche rien sans numéro", () => {
    const { unmount } = renderScreen(
      <LoiPromulguee loiNumero={null} application={applicationDuDossierExemple()} />,
    );
    expect(screen.getByRole("link", { name: /Loi n°2026-9001/ })).toBeVisible();
    expect(screen.getByText("Application de la loi")).toBeVisible();
    unmount();
    renderScreen(<LoiPromulguee loiNumero={null} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});
