import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { activiteExemple, lobbyisteDetailExemple, pageDe } from "../lobbying-liste/fixtures.ts";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { lobbyisteSorti, routesFiche } from "./fixtures.ts";
import { LobbyisteFicheScreen } from "./LobbyisteFicheScreen.tsx";

const ID = lobbyisteDetailExemple.id;
const PATH = `/lobbying/${ID}`;
const routes = routesFiche();
const navigate = fn();

const meta = {
  title: "Écrans/Fiche d'un représentant d'intérêts",
  component: LobbyisteFicheScreen,
  args: { id: ID, params: {} },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routes, navigate),
    docs: {
      description: {
        component:
          "Route `/lobbying/[id]`. Identité et état d'inscription du représentant d'intérêts (répertoire de la HATVP), ce qu'il a déclaré exercice par exercice, activités, clients, mandats, amendements qui le citent. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof LobbyisteFicheScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("heading", { level: 1 })).toHaveTextContent(
      lobbyisteDetailExemple.nom,
    );
    await expect(
      await ecran.findByRole("heading", { name: activiteExemple.objet }),
    ).toBeInTheDocument();
    await userEvent.click(ecran.getByText("Tous les exercices (2)"));
    await expect(ecran.getByRole("table")).toBeVisible();
    await userEvent.click(ecran.getByRole("tab", { name: /^Clients/ }));
    await expect(navigate).toHaveBeenCalledWith(`${PATH}?onglet=clients`);
  },
};

export const AmendementsQuiLaCitent: Story = {
  args: { params: { onglet: "citants" } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("link", { name: "Amendement n°42" }),
    ).toBeVisible();
  },
};

export const MotPourMot: Story = {
  args: { params: { onglet: "mot-pour-mot" } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Déclaration à la HATVP")).toBeVisible();
  },
};

export const Clients: Story = {
  args: { params: { onglet: "clients" } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("link", { name: "Client Exemple A" }),
    ).toBeVisible();
  },
};

export const Mandats: Story = { args: { params: { onglet: "mandats" } } };

export const Retirees: Story = {
  args: { params: { onglet: "retirees" } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/^Au répertoire le 26 août 2026/),
    ).toBeVisible();
  },
};

export const SortieDuRepertoire: Story = {
  parameters: parametresEcran(PATH, routesFiche(lobbyisteSorti)),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/ne figure plus au répertoire et la HATVP/),
    ).toBeVisible();
  },
};

export const ActivitesSeules: Story = {
  parameters: parametresEcran(PATH, routesFiche(lobbyisteDetailExemple)),
};

export const Vide: Story = {
  args: { params: { dateFrom: "2027-01-01", dateTo: "2027-12-31" } },
  parameters: parametresEcran(PATH, { ...routes, [`${PATH}/activites`]: pageDe([]) }, navigate),
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(
      await ecran.findByText("Aucune activité publiée à ces dates."),
    ).toBeInTheDocument();
    await userEvent.click(ecran.getByRole("button", { name: "Effacer la période" }));
    await expect(navigate).toHaveBeenCalledWith(PATH);
  },
};

export const Chargement: Story = {
  parameters: parametresEcran(PATH, { [PATH]: jamais }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Chargement du représentant",
    );
  },
};

export const Erreur: Story = {
  parameters: parametresEcran(PATH, { [PATH]: enErreur(500, PATH) }),
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("alert")).toBeInTheDocument();
    await expect(ecran.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  },
};

export const Introuvable: Story = {
  parameters: parametresEcran(PATH, { [PATH]: enErreur(404, PATH) }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole("heading", { level: 1 })).toHaveTextContent(
      /introuvable/i,
    );
  },
};

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };
export const Sombre: Story = { globals: { theme: "dark" } };
