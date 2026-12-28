import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { gouvernementsFixture } from "../gouvernements-liste/fixtures.ts";
import {
  comparaisonExemple,
  gouvernementAncienExemple,
  gouvernementCompareExemple,
} from "../shared/comparaison/fixtures.ts";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { GouvernementsComparateurScreen } from "./GouvernementsComparateurScreen.tsx";

const PATH = "/gouvernements/comparer";
const routes = {
  "/gouvernements": gouvernementsFixture,
  [PATH]: comparaisonExemple([gouvernementAncienExemple, gouvernementCompareExemple()]),
};

const meta = {
  title: "Écrans/Comparateur de gouvernements",
  component: GouvernementsComparateurScreen,
  // Le 1er novembre 2026 à midi, heure de Paris : des durées stables d'un rendu à l'autre.
  args: {
    params: { slugs: "imaginaire,fictif-ii" },
    maintenant: Date.parse("2026-11-01T11:00:00Z"),
  },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routes),
    docs: {
      description: {
        component:
          "Route `/gouvernements/comparer`. Deux à quatre gouvernements (`?slugs=a,b`) côte à côte ; sans choix, celui en fonction et son prédécesseur. Une case dit « pas de données » ou « partiel » plutôt que zéro. Chiffres calculés par CLAIR. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof GouvernementsComparateurScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(
      await ecran.findByRole("list", { name: "Gouvernements comparés" }),
    ).toBeInTheDocument();
    await expect(ecran.getAllByText("pas de données").length).toBeGreaterThan(0);
    await expect(ecran.getByText("En fonction : chiffres provisoires")).toBeInTheDocument();
  },
};

/** Sans choix dans l'adresse : le gouvernement en fonction et son prédécesseur. */
export const SansChoix: Story = {
  args: { params: {} },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("link", { name: "Ajouter un gouvernement" }),
    ).toHaveAttribute("href", "/gouvernements?compare=fictif-i,fictif-ii");
  },
};

export const Chargement: Story = {
  parameters: parametresEcran(PATH, { ...routes, [PATH]: jamais }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Chargement de la comparaison",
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
