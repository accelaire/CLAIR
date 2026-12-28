import type { FixtureRoutes } from "@clair/api-client";
import type { PageVotesParDossier, ParlementaireDetail } from "@clair/data";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { amendementsCamille } from "../comparateur/fixtures.ts";
import { applicationMembreExemple } from "../shared/application-lois/fixtures.ts";
import { auditionsFixture } from "../shared/auditions/fixtures.ts";
import { reponseDeclarations } from "../shared/declarations/fixtures.ts";
import {
  pageQuestions,
  questionRecue,
  questionsDuMembre,
  questionsPosees,
} from "../shared/questions/fixtures.ts";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import {
  ficheExemple,
  ficheMinistre,
  ficheReponse,
  page,
  votesExemple,
  votesParDossierExemple,
} from "./fixtures.ts";
import { ParlementaireFicheScreen } from "./ParlementaireFicheScreen.tsx";

const SLUG = "camille-exemple";
const PATH = `/deputes/${SLUG}`;
const API = `/deputes/${SLUG}`;

/** Une prise de parole fictive, reprise du test de l'écran. */
const seance = (seanceId: string, date: string, contenu: string) => ({
  seanceId,
  date,
  interventions: [
    {
      id: `${seanceId}-1`,
      date,
      type: "intervention",
      contenu,
      hasMore: false,
      motsCles: [],
      sourceUrl: null,
      ordre: 1,
      articleVise: null,
      dossier: null,
      scrutinIds: [],
    },
  ],
  scrutins: [],
  ordreDuJour: [],
});

const seancesExemple = page([
  seance("RUANR5L17S2025IDS99998", "2025-03-05T15:00:00.000Z", "Première prise de parole fictive."),
  seance("RUANR5L17S2025IDS99997", "2025-03-04T15:00:00.000Z", "Seconde prise de parole fictive."),
]);

const routes: FixtureRoutes = {
  [API]: ficheReponse,
  [`${API}/votes`]: votesExemple,
  [`${API}/votes/dossiers`]: votesParDossierExemple,
  [`${API}/amendements`]: amendementsCamille,
  [`${API}/interventions`]: seancesExemple,
};
const navigate = fn();

// La même élue fictive, placée au Sénat.
const ficheSenat: ParlementaireDetail = {
  ...ficheExemple,
  chambre: "senat",
  groupe: ficheExemple.groupe ? { ...ficheExemple.groupe, chambre: "senat" } : null,
  mandatsParlementaires: ficheExemple.mandatsParlementaires.map((mandat) => ({
    ...mandat,
    chambre: "senat",
    legislature: null,
  })),
};
const votesSenat: PageVotesParDossier = {
  ...votesParDossierExemple,
  data: votesParDossierExemple.data.map((groupe) => ({
    ...groupe,
    ensemble: groupe.ensemble.map((vote) => ({
      ...vote,
      scrutin: { ...vote.scrutin, chambre: "senat", session: "2025" },
    })),
  })),
};

const meta = {
  title: "Écrans/Fiche d'un parlementaire",
  component: ParlementaireFicheScreen,
  args: { chambre: "assemblee", slug: SLUG, params: {} },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routes, navigate),
    docs: {
      description: {
        component:
          "Routes `/deputes/[slug]` et `/senateurs/[slug]`. En-tête, statistiques calculées par CLAIR, mandats, synthèse générée par IA, puis onglets votes, interventions, amendements, questions posées et reçues, auditions, lois et déclarations HATVP. Votes et amendements par dossier ou en liste chronologique. Onglet et filtres dans l'URL. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof ParlementaireFicheScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Camille Exemple",
    );
    await expect(
      ecran.getByRole("tab", { name: "Votes récents", selected: true }),
    ).toBeInTheDocument();
    await expect(
      await ecran.findByRole("link", { name: /Sur l'ensemble du texte/ }),
    ).toHaveAttribute("href", "/scrutins/42?chambre=assemblee&session=17");
    await userEvent.click(ecran.getByRole("button", { name: "Votes dissidents" }));
    await expect(navigate).toHaveBeenCalledWith(`${PATH}?dissidents=1`);
    await userEvent.click(ecran.getByRole("tab", { name: /Déclarations HATVP/ }));
    await expect(navigate).toHaveBeenCalledWith(`${PATH}?onglet=declarations`);
  },
};

/** Votes en liste chronologique, le vote contraire au groupe signalé. */
export const VotesChronologiques: Story = {
  args: { params: { vue: "chrono" } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Groupe: Pour")).toBeInTheDocument();
  },
};

export const Amendements: Story = {
  args: { params: { onglet: "amendements", vue: "chrono" } },
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(
      await ecran.findByRole("tab", { name: /Amendements/, selected: true }),
    ).toBeInTheDocument();
    await expect(
      (await ecran.findAllByRole("heading", { name: /Amendement n°/ })).length,
    ).toBeGreaterThan(0);
  },
};

export const Interventions: Story = {
  args: { params: { onglet: "interventions" } },
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    const seconde = await ecran.findByRole("button", { name: "Mardi 4 mars 2025" });
    await expect(seconde).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(seconde);
    await expect(seconde).toHaveAttribute("aria-expanded", "true");
    await expect(ecran.getByText("Seconde prise de parole fictive.")).toBeVisible();
    await userEvent.selectOptions(ecran.getByLabelText("Nature des prises de parole"), "question");
    await expect(navigate).toHaveBeenCalledWith(`${PATH}?onglet=interventions&type=question`);
  },
};

export const Mandats: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("heading", { name: "Mandats" })).toBeInTheDocument();
    await expect(ecran.getByText(/Commission des exemples/)).toBeInTheDocument();
  },
};

export const Declarations: Story = {
  args: { params: { onglet: "declarations" } },
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("link", { name: /page sur hatvp.fr/ })).toBeInTheDocument();
    await expect(ecran.getByText("Déclaration d'intérêts et d'activités")).toBeInTheDocument();
  },
};

/** Ministre et maire : bilan, questions reçues, application de ses lois, mandats locaux. */
export const MembreDuGouvernement: Story = {
  args: {
    params: { onglet: "questions-recues" },
    initialData: {
      fiche: { data: ficheMinistre },
      questionsRecues: questionsDuMembre,
      applicationLois: applicationMembreExemple,
      auditions: auditionsFixture,
      declarationsHatvp: reponseDeclarations,
    },
  },
  parameters: parametresEcran(PATH, {
    ...routes,
    "/questions": pageQuestions([questionRecue()]),
  }),
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(
      await ecran.findByRole("heading", { name: "Questions reçues au Gouvernement" }),
    ).toBeInTheDocument();
    await expect(ecran.getByText("Députée et maire d'Exemple-sur-Mer")).toBeInTheDocument();
    await expect(await ecran.findByRole("link", { name: "Alix Fictif" })).toBeInTheDocument();
  },
};

export const QuestionsPosees: Story = {
  args: { params: { onglet: "questions" } },
  parameters: parametresEcran(PATH, { ...routes, [`${API}/questions`]: questionsPosees }),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: /Horaires de la gare/ }),
    ).toBeInTheDocument();
  },
};

/** Le contenu de la dernière déclaration d'intérêts, tel que saisi. */
export const InteretsDeclares: Story = {
  args: {
    params: { onglet: "declarations" },
    initialData: { declarationsHatvp: reponseDeclarations },
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("heading", { name: "Ses intérêts déclarés" }),
    ).toBeInTheDocument();
  },
};

export const Senateur: Story = {
  args: { chambre: "senat" },
  parameters: parametresEcran(`/senateurs/${SLUG}`, {
    [`/senateurs/${SLUG}`]: { data: ficheSenat },
    [`/senateurs/${SLUG}/votes/dossiers`]: votesSenat,
  }),
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Camille Exemple",
    );
    await expect(
      await ecran.findByRole("link", { name: /Sur l'ensemble du texte/ }),
    ).toHaveAttribute("href", "/scrutins/42?chambre=senat&session=2025");
  },
};

export const OngletVide: Story = {
  args: { params: { onglet: "amendements" } },
  parameters: parametresEcran(PATH, { ...routes, [`${API}/amendements/dossiers`]: page([]) }),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText("Aucun amendement déposé pour cette période."),
    ).toBeInTheDocument();
  },
};

export const Chargement: Story = {
  parameters: parametresEcran(PATH, { ...routes, [API]: jamais }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Chargement de la fiche",
    );
  },
};

export const Erreur: Story = {
  parameters: parametresEcran(PATH, { ...routes, [API]: enErreur(500, API) }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      "Le chargement a échoué",
    );
  },
};

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };
export const Sombre: Story = { globals: { theme: "dark" } };
