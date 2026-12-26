import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { membresFixture } from "../ministres-liste/fixtures.ts";
import {
  comparaisonExemple,
  membreAncienExemple,
  membreCompareExemple,
} from "../shared/comparaison/fixtures.ts";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { MinistresComparateurScreen } from "./MinistresComparateurScreen.tsx";

const PATH = "/gouvernements/membres/comparer";
const routes = {
  "/gouvernements/membres": membresFixture,
  [PATH]: comparaisonExemple([membreCompareExemple(), membreAncienExemple]),
};

const meta = {
  title: "Écrans/Comparateur de ministres",
  component: MinistresComparateurScreen,
  args: {
    params: { slugs: "camille-exemple,dominique-modele" },
    maintenant: Date.parse("2026-11-01T11:00:00Z"),
  },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routes),
    docs: {
      description: {
        component:
          "Route `/gouvernements/membres/comparer`. Deux à quatre ministres (`?slugs=a,b`) côte à côte, sur leurs seuls postes au Gouvernement. Chiffres calculés par CLAIR. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof MinistresComparateurScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(
      await ecran.findByRole("list", { name: "Ministres comparés" }),
    ).toBeInTheDocument();
    await expect(ecran.getByRole("region", { name: "Leurs postes" })).toBeInTheDocument();
  },
};

/** Un seul ministre choisi : le comparateur renvoie à la liste. */
export const SelectionInsuffisante: Story = {
  args: { params: { slugs: "camille-exemple" } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("heading", { name: "Sélection insuffisante" }),
    ).toBeInTheDocument();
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
