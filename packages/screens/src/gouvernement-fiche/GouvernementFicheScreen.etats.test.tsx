import { ApiError } from "@clair/api-client";
import type { GouvernementDetail, PosteMinisteriel } from "@clair/data";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { CompositionGouvernement } from "./CompositionGouvernement.tsx";
import { gouvernementFictif, reponseFictive } from "./fixtures.ts";
import { GouvernementFicheScreen } from "./GouvernementFicheScreen.tsx";

const MAINTENANT = Date.parse("2026-11-01T11:00:00Z");
const bilan = gouvernementFictif.bilan;
const motions = bilan?.motions;
if (!bilan || !motions) throw new Error("fixture sans bilan");

const rendre = (data: GouvernementDetail, params: Record<string, string> = {}) => {
  const reponse = { ...reponseFictive(data), domaines: undefined };
  return renderScreen(
    <GouvernementFicheScreen
      slug={data.slug}
      params={params}
      initialData={reponse}
      maintenant={MAINTENANT}
    />,
    {
      routes: { [`/gouvernements/${data.slug}`]: reponse },
      pathname: `/gouvernements/${data.slug}`,
    },
  );
};

describe("GouvernementFicheScreen, variantes", () => {
  it("propose de réessayer après une erreur autre qu'une absence", async () => {
    renderScreen(<GouvernementFicheScreen slug="fictif-ii" />, {
      routes: {
        "/gouvernements/fictif-ii": () =>
          Promise.reject(new ApiError(500, "/gouvernements/fictif-ii")),
      },
    });
    expect(
      await screen.findByText(
        "Le gouvernement n'a pas pu être chargé. Vérifiez votre connexion puis réessayez.",
      ),
    ).toBeInTheDocument();
  });

  it("présente un gouvernement fini, sans Premier ministre, présidence ni compte des femmes", () => {
    const { visited } = rendre({
      ...gouvernementFictif,
      enCours: false,
      dateFin: "2026-06-30",
      premierMinistre: null,
      presidence: null,
      nbFemmes: undefined,
      precedent: null,
      suivant: { slug: "fictif-iii", nom: "Fictif III" },
      bilan: { ...bilan, motions: { ...motions, adoptees: 1 } },
    });
    expect(screen.getByText("Du 10 septembre 2025 au 30 juin 2026")).toBeInTheDocument();
    expect(screen.queryByText("En fonction")).toBeNull();
    expect(screen.queryByText(/présidence d/)).toBeNull();
    const faits = within(screen.getByLabelText("Faits du gouvernement Fictif II"));
    expect(faits.getByText("Durée")).toBeInTheDocument();
    expect(faits.queryByText("Femmes")).toBeNull();
    expect(faits.queryByText(/Premier ministre/)).toBeNull();
    expect(faits.getByText("Ratifications et conventions").nextSibling).toHaveTextContent("1");
    expect(faits.getByText("(1 adoptée)")).toBeInTheDocument();
    expect(faits.getByRole("link", { name: /suivant : Fictif III/ })).toHaveAttribute(
      "href",
      "/gouvernements/fictif-iii",
    );
    expect(screen.getByRole("heading", { name: "Composition finale" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /49.3 et censure/ }));
    expect(visited).toEqual(["/gouvernements/fictif-ii?onglet=censure"]);
  });

  it("choisit une étape de la composition et l'écrit dans l'URL", () => {
    const { visited } = rendre(gouvernementFictif);
    const etapes = within(screen.getByRole("list", { name: "Étapes du gouvernement" }));
    const [premiere] = etapes.getAllByRole("button");
    fireEvent.click(premiere as HTMLElement);
    expect(visited[0]).toMatch(/^\/gouvernements\/fictif-ii\?etape=/);
  });
});

describe("GouvernementFicheScreen, bilan", () => {
  const faitsDe = () => within(screen.getByLabelText("Faits du gouvernement Fictif II"));

  it("signale des textes partiels, sans ratification quand tous sont portés", () => {
    const { textes } = bilan;
    if (!textes) throw new Error("fixture sans textes");
    rendre(
      {
        ...gouvernementFictif,
        bilan: { ...bilan, textes: { ...textes, total: textes.portes } },
        couvertures: {
          ...gouvernementFictif.couvertures,
          textes: { etat: "partielle", perimetre: "depuis l'été fictif" },
        } as GouvernementDetail["couvertures"],
      },
      {},
    );
    expect(faitsDe().getByText("Chiffres partiels")).toBeInTheDocument();
    expect(faitsDe().queryByText("Ratifications et conventions")).toBeNull();
    expect(faitsDe().queryByText(/pas de données/)).toBeNull();
  });

  it("sans données de censure : le dit, et n'ouvre pas l'onglet demandé", () => {
    rendre(
      { ...gouvernementFictif, bilan: { ...bilan, engagements: null, motions: null } },
      { onglet: "censure" },
    );
    expect(
      faitsDe().getByText("49.3 et motions de censure : pas de données pour ce gouvernement."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /censure/ })).toBeNull();
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Composition");
  });

  it("sans données de textes : le dit, sans onglet des textes", () => {
    rendre({ ...gouvernementFictif, bilan: { ...bilan, textes: null } });
    expect(
      faitsDe().getByText("Projets de loi : pas de données pour ce gouvernement."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Textes portés/ })).toBeNull();
  });

  it("sans bilan, ne cite que la source de la composition", () => {
    const data = { ...gouvernementFictif, bilan: null };
    renderScreen(
      <GouvernementFicheScreen
        slug={data.slug}
        initialData={{
          ...reponseFictive(data),
          source: { nom: "Historique fictif", url: "https://www.data.gouv.fr/exemple" },
        }}
        maintenant={MAINTENANT}
      />,
    );
    expect(screen.getByRole("link", { name: /^data\.gouv\.fr/ })).toHaveAttribute(
      "href",
      "https://www.data.gouv.fr/exemple",
    );
    expect(screen.queryByRole("link", { name: /data\.senat\.fr/ })).toBeNull();
    expect(faitsDe().getByText("Pas de données de bilan pour ce gouvernement.")).toBeVisible();
  });
});

describe("CompositionGouvernement", () => {
  const poste = (uid: string, partiel: Partial<PosteMinisteriel>): PosteMinisteriel => {
    const [modele] = gouvernementFictif.postes;
    if (!modele) throw new Error("fixture sans poste");
    return {
      ...modele,
      uid,
      rangProtocolaire: 20,
      ...partiel,
      membre: { ...modele.membre, acteurUid: uid, nom: uid },
    };
  };

  it("lit au singulier le bilan d'une étape à un seul mouvement", () => {
    const postes = [
      poste("PM", { rangProtocolaire: 1, qualite: "Premier ministre", dateDebut: "2025-01-01" }),
      poste("A", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
      poste("C", { dateDebut: "2025-06-02" }),
    ];
    renderScreen(
      <CompositionGouvernement
        gouvernement={{ dateDebut: "2025-01-01", dateFin: null, enCours: true, postes }}
        domaines={[]}
        etape=""
        onEtape={() => undefined}
      />,
    );
    expect(screen.getAllByText("1 entrée").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 départ").length).toBeGreaterThan(0);
    expect(screen.queryByText("1 entrées")).toBeNull();
  });

  it("lit au pluriel les changements de poste, sans entrée ni départ", () => {
    const suite = (uid: string, de: string) => ({
      ...poste(uid, { dateDebut: "2025-06-02" }),
      membre: poste(de, {}).membre,
    });
    renderScreen(
      <CompositionGouvernement
        gouvernement={{
          dateDebut: "2025-01-01",
          dateFin: null,
          enCours: true,
          postes: [
            poste("PM", {
              rangProtocolaire: 1,
              qualite: "Premier ministre",
              dateDebut: "2025-01-01",
            }),
            poste("A", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
            poste("B", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
            suite("A2", "A"),
            suite("B2", "B"),
          ],
        }}
        domaines={[]}
        etape=""
        onEtape={() => undefined}
      />,
    );
    const etapes = within(screen.getByRole("list", { name: "Étapes du gouvernement" }));
    expect(etapes.getByText("2 changements de poste")).toBeInTheDocument();
    expect(etapes.queryByText(/entrée|départ/)).toBeNull();
    expect(screen.getAllByText("Nouveau poste")).toHaveLength(2);
    expect(screen.queryByText("Quittent le gouvernement")).toBeNull();
  });

  it("lit au pluriel plusieurs entrées et plusieurs départs", () => {
    renderScreen(
      <CompositionGouvernement
        gouvernement={{
          dateDebut: "2025-01-01",
          dateFin: null,
          enCours: true,
          postes: [
            poste("PM", {
              rangProtocolaire: 1,
              qualite: "Premier ministre",
              dateDebut: "2025-01-01",
            }),
            poste("A", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
            poste("B", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
            poste("C", { dateDebut: "2025-06-02" }),
            poste("D", { dateDebut: "2025-06-02" }),
          ],
        }}
        domaines={[]}
        etape=""
        onEtape={() => undefined}
      />,
    );
    const etapes = within(screen.getByRole("list", { name: "Étapes du gouvernement" }));
    expect(etapes.getByText("2 entrées")).toBeInTheDocument();
    expect(etapes.getByText("2 départs")).toBeInTheDocument();
  });

  it("présente un gouvernement sans poste comme une composition vide", () => {
    renderScreen(
      <CompositionGouvernement
        gouvernement={{ dateDebut: "2025-01-01", dateFin: null, enCours: true, postes: [] }}
        domaines={[]}
        etape=""
        onEtape={() => undefined}
      />,
    );
    expect(screen.getByText(/^0 membres au 1 janvier 2025/)).toBeInTheDocument();
  });

  it("montre une étape passée : entrées, départs et changement de poste", () => {
    const postes = [
      poste("PM", { rangProtocolaire: 1, qualite: "Premier ministre", dateDebut: "2025-01-01" }),
      poste("A", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
      poste("B", { dateDebut: "2025-01-05", dateFin: "2025-06-01" }),
      {
        ...poste("B2", { dateDebut: "2025-06-02", intituleCourt: "Culture", rangProtocolaire: 40 }),
        membre: poste("B", {}).membre,
      },
      poste("C", { dateDebut: "2025-06-02" }),
      poste("D", { dateDebut: "2025-09-01" }),
    ];
    const choisies: string[] = [];
    renderScreen(
      <CompositionGouvernement
        gouvernement={{ dateDebut: "2025-01-01", dateFin: null, enCours: true, postes }}
        domaines={[]}
        etape="2025-06-02"
        onEtape={(date) => choisies.push(date)}
      />,
    );
    expect(screen.getByRole("heading", { name: "Composition au 2 juin 2025" })).toBeVisible();
    expect(screen.getByText("Quittent le gouvernement")).toBeInTheDocument();
    expect(screen.getByText("Nouveau poste")).toBeInTheDocument();
    expect(screen.getByText("Entrée")).toBeInTheDocument();
    const boutons = within(
      screen.getByRole("list", { name: "Étapes du gouvernement" }),
    ).getAllByRole("button");
    fireEvent.click(boutons[0] as HTMLElement);
    fireEvent.click(boutons[boutons.length - 1] as HTMLElement);
    expect(choisies).toEqual(["2025-01-05", ""]);
  });
});
