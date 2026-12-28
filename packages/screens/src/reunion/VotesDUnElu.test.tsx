import { ApiError } from "@clair/api-client";
import type { PriseDeParoleReunion, ScrutinDeSeance, SearchPersonne } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import type { ChambreDeReunion, EluSuivi } from "./elu-suivi.ts";
import { eluDepuisRecherche, lireEluSuivi, sujetDeLaPrise, useEluSuivi } from "./elu-suivi.ts";
import { debatExemple, seanceExemple } from "./fixtures.ts";
import { VotesDUnElu } from "./VotesDUnElu.tsx";

const [scrutin] = seanceExemple.scrutins ?? [];
const [base] = debatExemple.data;
if (!scrutin || !base) throw new Error("fixture incomplète");

/** Élu, votes et prises FICTIFS. */
const elu: EluSuivi = {
  slug: "camille-fictive",
  prenom: "Camille",
  nom: "Fictive",
  photoUrl: null,
  groupe: "GRP",
  departement: "Département d'exemple",
};
const scrutins: ScrutinDeSeance[] = ["s1", "s2", "s3"].map((id, i) => ({
  ...scrutin,
  id,
  numero: i + 1,
  titre: `Vote fictif ${id}`,
}));
const vote = (id: string, position: string, groupePosition: string | null) => ({
  id: `v-${id}`,
  position,
  groupePosition,
  scrutin: { id },
});
const prise = (
  id: string,
  surcharge: Partial<PriseDeParoleReunion> = {},
): PriseDeParoleReunion => ({
  ...base,
  id,
  ordre: 7,
  type: "intervention",
  estPresidence: false,
  contenu: `Propos ${id}`,
  parlementaire: {
    id: "p1",
    slug: elu.slug,
    prenom: elu.prenom,
    nom: elu.nom,
    chambre: "assemblee",
    photoUrl: null,
    groupe: null,
  },
  ...surcharge,
});
const meta = { page: 1, limit: 100, total: 2, totalPages: 1 };
const VOTES = `/parlementaires/${elu.slug}/votes`;

const Bloc = ({
  avecDebat = true,
  liste = scrutins,
  chambre = "assemblee",
}: {
  avecDebat?: boolean;
  liste?: ScrutinDeSeance[];
  chambre?: ChambreDeReunion;
}) => {
  const [choisi, choisir] = useEluSuivi(chambre);
  return (
    <VotesDUnElu
      uid="R"
      chambre={chambre}
      scrutins={liste}
      avecDebat={avecDebat}
      elu={choisi}
      choisir={choisir}
      hrefDuRang={(rang) => `/reunions/R?onglet=debat#prise-${rang}`}
    />
  );
};
const retenir = (choisi: Partial<EluSuivi> = elu, chambre: ChambreDeReunion = "assemblee") =>
  localStorage.setItem(`clair_elu_suivi_${chambre}`, JSON.stringify(choisi));

describe("VotesDUnElu", () => {
  beforeEach(() => {
    const contenu = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (cle: string) => contenu.get(cle) ?? null,
      setItem: (cle: string, valeur: string) => contenu.set(cle, valeur),
      removeItem: (cle: string) => contenu.delete(cle),
    });
    return () => vi.unstubAllGlobals();
  });

  it("cherche un élu, écarte ceux partis avant la séance, et retient le choix", async () => {
    const personne = (slug: string, nom: string, dateFin: string | null) => ({
      id: slug,
      prenom: "Camille",
      nom,
      photoUrl: null,
      parlementaire: { slug, groupe: null, circonscription: null, dernierMandat: { dateFin } },
    });
    const { getByRole, findByRole, queryByRole } = renderScreen(<Bloc avecDebat={false} />, {
      routes: {
        "/search": {
          data: [personne("ancien", "Partie", "1990-01-01"), personne(elu.slug, "Fictive", null)],
        },
        [VOTES]: { data: [], meta: { ...meta, total: 0 } },
      },
    });
    const champ = getByRole("searchbox", { name: "Chercher un député par son nom" });
    fireEvent.change(champ, { target: { value: "cam" } });
    await findByRole("button", { name: /Camille Fictive/ });
    expect(queryByRole("button", { name: /Partie/ })).toBeNull();
    fireEvent.keyDown(champ, { key: "Enter" });
    expect(await findByRole("link", { name: "Camille Fictive" })).toHaveAttribute(
      "href",
      "/deputes/camille-fictive",
    );
    expect(lireEluSuivi("assemblee")?.slug).toBe(elu.slug);
    fireEvent.click(getByRole("button", { name: "Changer" }));
    expect(lireEluSuivi("assemblee")).toBeNull();
    expect(getByRole("searchbox")).toBeInTheDocument();
  });

  it("met la position de l'élu en face de chaque vote et signale la dissidence", async () => {
    retenir();
    const { findByText, getByText, getByRole } = renderScreen(<Bloc avecDebat={false} />, {
      routes: {
        [VOTES]: { data: [vote("s1", "pour", "contre"), vote("s2", "contre", "contre")], meta },
      },
    });
    expect(await findByText("1 pour · 1 contre · 1 sans vote")).toBeInTheDocument();
    expect(getByRole("link", { name: /Vote fictif s1.*Son groupe : contre/ })).toBeInTheDocument();
    expect(getByRole("link", { name: /Vote fictif s2/ })).not.toHaveTextContent("Son groupe");
    expect(getByText("Pas de vote")).toBeInTheDocument();
  });

  it("liste ses prises, replie au-delà de cinq et met à part ses interruptions", async () => {
    retenir();
    const { findByRole, getByRole, getAllByRole, queryByText, getByText } = renderScreen(
      <Bloc liste={[]} />,
      {
        routes: {
          "/agenda/R/debat": {
            ...debatExemple,
            data: [
              ...["1", "2", "3", "4", "5", "6"].map((id) => prise(id)),
              prise("cri", { type: "interruption" }),
              prise("fauteuil", { estPresidence: true }),
              prise("autre", { parlementaire: null }),
            ],
          },
        },
      },
    );
    expect(await findByRole("heading", { name: "Ses prises de parole · 6" })).toBeInTheDocument();
    expect(getAllByRole("link", { name: /Lire dans le débat/ })[0]).toHaveAttribute(
      "href",
      "/reunions/R?onglet=debat#prise-7",
    );
    expect(queryByText("Propos 6")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Voir les 1 autres" }));
    expect(getByText("Propos 6")).toBeInTheDocument();
    expect(queryByText("Propos cri")).toBeNull();
    fireEvent.click(getByRole("button", { name: /Voir ses 1 interruption/ }));
    expect(getByText("Propos cri")).toBeInTheDocument();
    expect(queryByText("Propos fauteuil")).toBeNull();
    expect(queryByText("Propos autre")).toBeNull();
  });

  it("n'affiche rien pour une séance sans vote ni débat", () => {
    const { queryByRole } = renderScreen(<Bloc avecDebat={false} liste={[]} />);
    expect(queryByRole("heading")).toBeNull();
    expect(queryByRole("searchbox")).toBeNull();
  });

  it("au Sénat, cherche un sénateur dans les votes de la journée et dit s'il n'y en a aucun", async () => {
    const demandes: unknown[] = [];
    const { getByRole, findByText, getByText } = renderScreen(<Bloc chambre="senat" />, {
      routes: {
        "/search": (query: unknown) => {
          demandes.push(query);
          return { data: [] };
        },
      },
    });
    expect(getByRole("heading", { name: "Comment a voté votre sénateur ?" })).toBeInTheDocument();
    expect(
      getByText(/chacun des 3 votes de la journée, et ses prises de parole\./),
    ).toBeInTheDocument();
    const champ = getByRole("searchbox", { name: "Chercher un sénateur par son nom" });
    fireEvent.change(champ, { target: { value: "zzz" } });
    expect(await findByText("Aucun sénateur ne correspond à « zzz ».")).toBeInTheDocument();
    expect(demandes).toEqual([expect.objectContaining({ q: "zzz", role: "senateurs" })]);
    // Entrée sans nom proposé ne choisit personne.
    fireEvent.keyDown(champ, { key: "Enter" });
    expect(lireEluSuivi("senat")).toBeNull();
  });

  it("à l'Assemblée, dit qu'aucun député ne correspond, puis que la recherche a échoué", async () => {
    const { getByRole, findByText } = renderScreen(<Bloc />, {
      routes: {
        "/search": ({ q }: { q?: unknown }) =>
          q === "panne" ? Promise.reject(new ApiError(500, "x")) : { data: [] },
      },
    });
    const champ = getByRole("searchbox");
    fireEvent.change(champ, { target: { value: "zzz" } });
    expect(await findByText("Aucun député ne correspond à « zzz ».")).toBeInTheDocument();
    fireEvent.change(champ, { target: { value: "panne" } });
    expect(await findByText(/La recherche n'a pas abouti/)).toBeInTheDocument();
  });

  it("lit toutes les pages de votes avant de faire le décompte", async () => {
    retenir();
    const pages: unknown[] = [];
    const { findByText } = renderScreen(<Bloc avecDebat={false} />, {
      routes: {
        [VOTES]: ({ page = 1 }: { page?: unknown }) => {
          pages.push(Number(page));
          return Number(page) === 1
            ? { data: [vote("s1", "pour", "pour")], meta: { ...meta, totalPages: 2 } }
            : { data: [vote("s2", "abstention", null)], meta: { ...meta, page: 2, totalPages: 2 } };
        },
      },
    });
    expect(await findByText("1 pour · 1 abstention · 1 sans vote")).toBeInTheDocument();
    expect(pages).toEqual([1, 2]);
  });

  it("mène du décompte aux prises de parole, et garde une position de groupe inconnue", async () => {
    retenir({ ...elu, photoUrl: "https://photo.exemple.test/1", groupe: null, departement: null });
    const { findByRole, getByRole, container } = renderScreen(<Bloc />, {
      routes: {
        [VOTES]: { data: [vote("s1", "pour", "partage"), vote("s2", "absent", "pour")], meta },
        "/agenda/R/debat": { ...debatExemple, data: [prise("1"), prise("2", { ordre: null })] },
      },
    });
    expect(await findByRole("link", { name: "2 prises de parole" })).toHaveAttribute(
      "href",
      "#prises-de-l-elu",
    );
    expect(getByRole("link", { name: /Vote fictif s1/ })).toHaveTextContent("Son groupe : partage");
    // Un absent n'a pas voté contre son groupe.
    expect(getByRole("link", { name: /Vote fictif s2/ })).not.toHaveTextContent("Son groupe");
    // Sans rang, la prise se lit sans lien vers le débat.
    const liens = container.querySelectorAll("#prises-de-l-elu a");
    expect(liens).toHaveLength(1);
    expect(liens[0]).toHaveTextContent("Propos 1");
    expect(container.querySelector("img")).toHaveAttribute("src", "https://photo.exemple.test/1");
  });

  it("dit qu'un élu n'a pas pris la parole, au Sénat, sans vote dans la séance", async () => {
    const { prenom: _, ...sansPrenom } = elu;
    retenir(sansPrenom, "senat");
    const { findByText, getByRole, getByText } = renderScreen(<Bloc chambre="senat" liste={[]} />, {
      routes: { "/agenda/R/debat": { ...debatExemple, data: [] } },
    });
    expect(await findByText("Aucune prise de parole dans cette séance.")).toBeInTheDocument();
    expect(getByRole("heading", { name: "Votre sénateur dans cette séance" })).toBeInTheDocument();
    expect(getByRole("heading", { name: "Ses prises de parole" })).toBeInTheDocument();
    expect(getByText(/^Ses prises de parole dans la séance\./)).toBeInTheDocument();
    expect(getByRole("link", { name: "Fictive" })).toHaveAttribute(
      "href",
      "/senateurs/camille-fictive",
    );
  });

  it("dit ce qui n'a pas pu être chargé", async () => {
    retenir();
    const echec = () => Promise.reject(new ApiError(500, "x"));
    const { findByText } = renderScreen(<Bloc />, {
      routes: { [VOTES]: echec, "/agenda/R/debat": echec },
    });
    expect(await findByText(/Ses votes n'ont pas pu être chargés/)).toBeInTheDocument();
    expect(await findByText(/Ses prises de parole n'ont pas pu/)).toBeInTheDocument();
  });

  it("ignore un stockage illisible et une personne sans mandat", () => {
    localStorage.setItem("clair_elu_suivi_assemblee", "{");
    expect(lireEluSuivi("assemblee")).toBeNull();
    localStorage.setItem("clair_elu_suivi_assemblee", '{"slug":"x"}');
    expect(lireEluSuivi("assemblee")).toBeNull();
    const sansMandat: SearchPersonne = {
      _type: "personne",
      cle: "p",
      prenom: "A",
      nom: "B",
      sexe: null,
      photoUrl: null,
      enFonction: false,
      roles: [],
      parlementaire: null,
      gouvernement: null,
    };
    expect(eluDepuisRecherche(sansMandat)).toBeNull();
  });

  it("résume ce sur quoi porte une prise", () => {
    const dossier = { titre: "Texte d'exemple" };
    expect(
      sujetDeLaPrise({ dossier, articleVise: "Après 3", amendementsVises: ["1", "2", "3", "4"] }),
    ).toBe("Texte d'exemple · après l'art. 3 · amendements n° 1, 2, 3…");
    expect(sujetDeLaPrise({ dossier: null, articleVise: "1er", amendementsVises: ["9"] })).toBe(
      "art. 1er · amendement n° 9",
    );
    expect(sujetDeLaPrise({ dossier: null, articleVise: null, amendementsVises: null })).toBeNull();
  });
});
