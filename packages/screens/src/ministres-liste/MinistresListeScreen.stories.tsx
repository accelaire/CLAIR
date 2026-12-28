import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { gouvernementsFixture } from "../gouvernements-liste/fixtures.ts";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { membresFixture } from "./fixtures.ts";
import { MinistresListeScreen } from "./MinistresListeScreen.tsx";

const PATH = "/gouvernements/membres";
const routes = { [PATH]: membresFixture, "/gouvernements": gouvernementsFixture };

const meta = {
  title: "Écrans/Ministres",
  component: MinistresListeScreen,
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routes),
    docs: {
      description: {
        component:
          "Route `/gouvernements/membres`. Tous les membres du Gouvernement depuis 1959 : recherche, filtres (portefeuille, gouvernement), et sélection de deux à quatre ministres pour le comparateur. État d'URL : `search`, `portefeuille`, `gouvernement`, `page`, `compare`. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof MinistresListeScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("link", { name: /Camille Exemple/ })).toHaveAttribute(
      "href",
      "/gouvernements/membres/camille-exemple",
    );
    await expect(ecran.getByRole("heading", { level: 1 })).toHaveTextContent("Ministres");
  },
};

export const Filtres: Story = {
  args: { params: { portefeuille: "culture" } },
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByText(/2 sur 3 membres/)).toBeInTheDocument();
    await expect(ecran.getByRole("button", { name: /Portefeuille : Culture/ })).toBeVisible();
  },
};

const navigate = fn();

export const Comparaison: Story = {
  args: { params: { compare: "camille-exemple" } },
  parameters: parametresEcran(PATH, routes, navigate),
  play: async ({ canvasElement }) => {
    navigate.mockClear();
    const ecran = within(canvasElement);
    await userEvent.click(await ecran.findByRole("button", { name: /Inès Fictive/ }));
    await expect(navigate).toHaveBeenCalledWith(`${PATH}?compare=camille-exemple%2Cines-fictive`);
  },
};

export const Vide: Story = {
  args: { params: { search: "introuvable" } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/Aucun membre du Gouvernement ne correspond/),
    ).toBeInTheDocument();
  },
};

export const Chargement: Story = {
  parameters: parametresEcran(PATH, { ...routes, [PATH]: jamais }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Chargement des ministres",
    );
  },
};

const enPanne = fn(enErreur(500, PATH));

export const Erreur: Story = {
  parameters: parametresEcran(PATH, { ...routes, [PATH]: enPanne }),
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("alert")).toBeInTheDocument();
    enPanne.mockClear();
    await userEvent.click(ecran.getByRole("button", { name: /Réessayer/ }));
    await expect(enPanne).toHaveBeenCalledTimes(1);
  },
};

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };
export const Sombre: Story = { globals: { theme: "dark" } };
