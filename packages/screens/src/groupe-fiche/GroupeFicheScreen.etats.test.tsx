import { ApiError } from "@clair/api-client";
import type { GroupeDetail } from "@clair/data";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { AlliancesGroupe } from "./AlliancesGroupe.tsx";
import { ChiffresGroupe } from "./ChiffresGroupe.tsx";
import { EnTeteGroupe } from "./EnTeteGroupe.tsx";
import {
  alliancesExemple,
  groupeDetailExemple,
  thematiquesExemple,
  votesExemple,
} from "./fixtures.ts";
import { GroupeFicheScreen } from "./GroupeFicheScreen.tsx";
import { MembresGroupe } from "./MembresGroupe.tsx";
import { parseGroupeFicheParams } from "./params.ts";
import { ThematiquesGroupe } from "./ThematiquesGroupe.tsx";
import { VotesGroupe } from "./VotesGroupe.tsx";

// Variantes FICTIVES du groupe d'exemple.
const groupeSenat: GroupeDetail = {
  ...groupeDetailExemple,
  chambre: "senat",
  legislature: null,
  session: "2023",
  sessionCourante: false,
  nomComplet: "GEX",
  position: null,
  logoUrl: "https://exemple.fr/logo.png",
  membresActifsCount: 1,
  rang: 2,
  stats: { ...groupeDetailExemple.stats, presenceSolennelMoyenne: null },
};

const [membre1, membre2] = groupeDetailExemple.membres;
if (!membre1 || !membre2) throw new Error("fixture incomplète");

describe("EnTeteGroupe", () => {
  it("présente un groupe du Sénat d'une session passée, au singulier", () => {
    const { container } = renderScreen(<EnTeteGroupe groupe={groupeSenat} />);
    expect(screen.getByText(/Session 2023-2024 · composition d'époque/)).toBeInTheDocument();
    expect(screen.queryByText(/Position déclarée/)).toBeNull();
    expect(screen.getByRole("link", { name: "1 sénateur actif" })).toHaveAttribute(
      "href",
      "#membres",
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://exemple.fr/logo.png");
  });

  it("présente la session en cours sans mention d'époque", () => {
    renderScreen(<EnTeteGroupe groupe={{ ...groupeSenat, sessionCourante: true }} />);
    expect(screen.getByText("Session 2023-2024")).toBeInTheDocument();
  });
});

describe("ChiffresGroupe", () => {
  it("dit « Participation » au Sénat sans scrutin solennel, et le rang « 2e »", () => {
    renderScreen(<ChiffresGroupe groupe={groupeSenat} />);
    expect(screen.getByText("Participation")).toBeInTheDocument();
    expect(screen.getByText("Pas de scrutin solennel")).toBeInTheDocument();
    expect(screen.getByText("2e groupe sur 3")).toBeInTheDocument();
  });

  it("met la présence aux votes solennels au Sénat quand elle existe", () => {
    renderScreen(
      <ChiffresGroupe
        groupe={{ ...groupeSenat, stats: { ...groupeSenat.stats, presenceSolennelMoyenne: 70 } }}
      />,
    );
    expect(screen.getByText("Présence")).toBeInTheDocument();
    expect(screen.getByText("60% tous scrutins")).toBeInTheDocument();
  });

  it("omet le rang inconnu et le détail sans présence solennelle à l'Assemblée", () => {
    renderScreen(
      <ChiffresGroupe
        groupe={{
          ...groupeDetailExemple,
          rang: null,
          stats: { ...groupeDetailExemple.stats, presenceSolennelMoyenne: null },
        }}
      />,
    );
    expect(screen.queryByText(/groupe sur/)).toBeNull();
    expect(screen.queryByText(/tous scrutins/)).toBeNull();
  });
});

describe("MembresGroupe", () => {
  it("dit qu'il n'y a aucun membre actif", () => {
    renderScreen(
      <MembresGroupe
        chambre="assemblee"
        membres={[]}
        tri="nom"
        ordre="ascending"
        onTriChange={() => undefined}
      />,
    );
    expect(screen.getByText("Aucun membre actif dans ce groupe.")).toBeInTheDocument();
  });

  it("trie les sénateurs par présence aux votes solennels et transmet le tri choisi", () => {
    const tris: unknown[] = [];
    renderScreen(
      <MembresGroupe
        chambre="senat"
        membres={[
          {
            ...membre1,
            circonscription: { departement: "99", numero: 0, nom: "Exemple-sur-Mer" },
            statsPresenceSolennel: 77,
          },
          membre2,
        ]}
        tri="presence"
        ordre="descending"
        onTriChange={(tri) => tris.push(tri)}
      />,
    );
    const [premier, second] = screen.getAllByRole("link");
    expect(premier).toHaveAttribute("href", "/senateurs/camille-exemple");
    expect(premier).toHaveTextContent("99 - 0");
    expect(premier).toHaveTextContent("Présence aux votes solennels : 77%");
    expect(second).not.toHaveTextContent("Loyauté");
    fireEvent.change(screen.getByRole("combobox", { name: "Trier les membres" }), {
      target: { value: "loyaute" },
    });
    expect(tris).toEqual(["loyaute"]);
  });
});

describe("MembresGroupe, tri par loyauté", () => {
  it("met la loyauté absente en dernier, départage les ex æquo par le nom, et montre la photo", () => {
    const { container } = renderScreen(
      <MembresGroupe
        chambre="assemblee"
        membres={[
          membre2,
          { ...membre1, id: "z", slug: "zoe", nom: "Zeta" },
          { ...membre1, photoUrl: "https://photo.exemple.test/1" },
        ]}
        tri="loyaute"
        ordre="descending"
        onTriChange={() => undefined}
      />,
    );
    expect(screen.getAllByRole("link").map((lien) => lien.getAttribute("href"))).toEqual([
      "/deputes/camille-exemple",
      "/deputes/zoe",
      "/deputes/dominique-modele",
    ]);
    expect(container.querySelector("img")).toHaveAttribute("src", "https://photo.exemple.test/1");
  });
});

describe("AlliancesGroupe", () => {
  const CHEMIN = "/groupes/senat/gex/alliances";
  const rendre = (reponse: unknown) =>
    renderScreen(<AlliancesGroupe chambre="senat" slug="gex" legislature="" />, {
      routes: { [CHEMIN]: reponse },
    });

  it("propose de réessayer après un échec", async () => {
    let essais = 0;
    rendre(() => {
      essais += 1;
      if (essais === 1) throw new ApiError(500, CHEMIN);
      return alliancesExemple;
    });
    expect(await screen.findByText("Les alliances n'ont pas pu être chargées.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("link", { name: /GBIS/ })).toHaveTextContent("80% d'accord");
  });

  it("teinte le taux d'accord selon son niveau", async () => {
    const [allie] = alliancesExemple.data.allies;
    if (!allie) throw new Error("fixture sans allié");
    const avec = (slug: string, tauxAccord: number) => ({
      ...allie,
      tauxAccord,
      groupe: { ...allie.groupe, id: slug, slug, nom: slug },
    });
    rendre({
      data: {
        ...alliancesExemple.data,
        allies: [avec("haut", 60)],
        opposes: [avec("moyen", 40), avec("bas", 39)],
      },
    });
    await screen.findByText("haut");
    for (const [ton, taux] of [
      ["haut", "60%"],
      ["moyen", "40%"],
      ["bas", "39%"],
    ] as const) {
      const lien = screen.getByRole("link", { name: new RegExp(`^${ton}`) });
      expect(lien.querySelector(`[data-ton="${ton}"]`)).toHaveTextContent(taux);
    }
  });
});

describe("ThematiquesGroupe", () => {
  const CHEMIN = "/groupes/assemblee/gex/thematiques";
  const [theme] = thematiquesExemple.data.thematiques;
  if (!theme) throw new Error("fixture sans thème");
  const rendre = (reponse: unknown) =>
    renderScreen(
      <ThematiquesGroupe chambre="assemblee" slug="gex" legislature="" couleur="#123456" />,
      { routes: { [CHEMIN]: reponse } },
    );

  it("propose de réessayer après un échec", async () => {
    let essais = 0;
    rendre(() => {
      essais += 1;
      if (essais === 1) throw new ApiError(500, CHEMIN);
      return thematiquesExemple;
    });
    expect(await screen.findByText("Les thématiques n'ont pas pu être chargées.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Radar de cohésion")).toBeInTheDocument();
  });

  it("range les thèmes par cohésion, teinte leur niveau et écarte ceux de moins de trois scrutins", async () => {
    const avec = (thematique: string, cohesion: number, votesTotaux = 12) => ({
      ...theme,
      thematique,
      cohesion,
      votesTotaux,
    });
    const { container } = rendre({
      data: {
        ...thematiquesExemple.data,
        thematiques: [
          avec("theme-inconnu", 74),
          avec("culture", 90),
          avec("justice", 75),
          avec("europe", 80, 4),
          avec("travail", 99, 2),
        ],
      },
    });
    const cadre = await screen.findByRole("region", { name: "Cohésion de chaque thème" });
    const lignes = within(cadre).getAllByRole("listitem");
    expect(lignes.map((ligne) => ligne.textContent)).toEqual([
      expect.stringMatching(/^Culture.*90%/),
      expect.stringMatching(/^Europe.*80%/),
      expect.stringMatching(/^Justice.*75%/),
      expect.stringMatching(/^theme-inconnu.*74%/),
    ]);
    expect(
      lignes.map((ligne) => ligne.querySelector("[data-ton]")?.getAttribute("data-ton")),
    ).toEqual(["haut", "moyen", "moyen", "bas"]);
    // Le radar ne garde que les thèmes d'au moins cinq scrutins ; ses libellés s'écartent du centre.
    const libelles = [...container.querySelectorAll("text[text-anchor]")];
    expect(libelles.map((t) => [t.textContent, t.getAttribute("text-anchor")])).toEqual([
      ["theme-inconnu", "middle"],
      ["Culture", "start"],
      ["Justice", "end"],
    ]);
  });
});

describe("VotesGroupe", () => {
  const rendre = (reponse: unknown, initie = false) => {
    const bascules: boolean[] = [];
    renderScreen(
      <VotesGroupe
        chambre="senat"
        slug="gex"
        periode={{ legislature: "", session: "" }}
        initie={initie}
        onInitieChange={(valeur) => bascules.push(valeur)}
      />,
      { routes: { "/groupes/senat/gex/votes": reponse } },
    );
    return bascules;
  };

  it("un groupe toujours unanime a un anneau d'une seule part", async () => {
    rendre({
      data: { ...votesExemple.data, positions: { pour: 7, contre: 0, abstention: 0, absent: 0 } },
    });
    await screen.findByText("Répartition des votes");
    const parts = document.querySelectorAll("path[fill^='#']");
    expect(parts).toHaveLength(1);
    // Le tour est presque complet : jamais « NaN », ni une part vide.
    expect(parts[0]?.getAttribute("d")).toMatch(/^M84\.15,-?0\.00 A84\.15,84\.15 0 1 0 84\.15,/);
    expect(document.querySelector('li[data-position="pour"] strong')).toHaveTextContent("100%");
  });

  it("un groupe sans voix exprimée affiche des parts nulles", async () => {
    rendre({
      data: {
        ...votesExemple.data,
        positions: { pour: 0, contre: 0, abstention: 0, absent: 4 },
        scrutinsRecents: [],
      },
    });
    await screen.findByText("Répartition des votes");
    expect(document.querySelectorAll("path[fill^='#']")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });

  it("annonce une erreur de chargement", async () => {
    rendre(() => {
      throw new ApiError(500, "/groupes/senat/gex/votes");
    });
    expect(await screen.findByText("Les votes du groupe n'ont pas pu être chargés.")).toBeVisible();
  });

  it("dit les scrutins demandés par le groupe, sans position majoritaire, et bascule le filtre", async () => {
    const [scrutin] = votesExemple.data.scrutinsRecents;
    if (!scrutin) throw new Error("fixture sans scrutin");
    const bascules = rendre(
      {
        data: {
          ...votesExemple.data,
          scrutinsRecents: [
            {
              ...scrutin,
              positionMajoritaire: null,
              groupeVotes: { pour: 1, contre: 1, abstention: 2, absent: 0 },
            },
          ],
        },
      },
      true,
    );
    expect(await screen.findByText(/Pas de position majoritaire/)).toBeInTheDocument();
    const lien = screen.getByRole("link", { name: /1 pour 1 contre 2 abstentions/ });
    expect(lien).toHaveAttribute("href", expect.stringContaining("/scrutins/42"));
    const bouton = screen.getByRole("button", {
      name: "Initiés par le groupe",
    });
    expect(bouton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(bouton);
    expect(bascules).toEqual([false]);
  });
});

describe("GroupeFicheScreen, variantes", () => {
  const PATH = "/groupes/senat/gex";

  it("propose de réessayer après une erreur autre qu'une absence", async () => {
    renderScreen(<GroupeFicheScreen chambre="senat" slug="gex" params={{}} />, {
      routes: {
        [PATH]: () => {
          throw new ApiError(500, PATH);
        },
      },
      pathname: PATH,
    });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("n'affiche ni alliances ni thématiques pour une session passée", async () => {
    renderScreen(<GroupeFicheScreen chambre="senat" slug="gex" params={{ session: "2023" }} />, {
      routes: {
        [PATH]: { data: groupeSenat },
        [`${PATH}/votes`]: votesExemple,
        [`${PATH}/alliances`]: alliancesExemple,
        [`${PATH}/thematiques`]: thematiquesExemple,
      },
      pathname: PATH,
    });
    expect(
      await screen.findAllByText("Données disponibles uniquement pour la session en cours."),
    ).toHaveLength(2);
    expect(screen.queryByText("Radar de cohésion")).toBeNull();
  });
});

describe("parseGroupeFicheParams", () => {
  it("lit l'ordre explicite et ignore une période malformée", () => {
    expect(
      parseGroupeFicheParams({ tri: "presence", ordre: "asc", legislature: "x" }),
    ).toMatchObject({
      legislature: "",
      tri: "presence",
      ordre: "ascending",
    });
    expect(parseGroupeFicheParams({ ordre: "desc", session: "2025" })).toMatchObject({
      session: "2025",
      ordre: "descending",
    });
  });
});
