import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { filtresPetitions, pagePetitions, petitionsExemple } from "./fixtures.ts";
import { PetitionsListeScreen } from "./PetitionsListeScreen.tsx";

const PATH = "/petitions";
const routes = {
  "/petitions": pagePetitions(petitionsExemple, { total: 42, totalPages: 3 }),
  "/petitions/filtres": filtresPetitions,
  "/petitions/dernieres-etapes": petitionsExemple,
};
const navigate = fn();

const meta = {
  title: "Écrans/Liste des pétitions",
  component: PetitionsListeScreen,
  args: { params: {}, maintenant: Date.parse("2026-10-20T10:00:00Z") },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routes, navigate),
    docs: {
      description: {
        component:
          "Route `/petitions`. Dernières étapes au Parlement, puis liste filtrable (pétitions suivies, chambre, étape, commission, collecte, tri), état dans l'URL. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof PetitionsListeScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByText("42 pétitions")).toBeVisible();
    await userEvent.selectOptions(ecran.getByLabelText("Collecte"), "close");
    await expect(navigate).toHaveBeenCalledWith("/petitions?collecte=close");
  },
};

export const Filtree: Story = { args: { params: { suivies: "true", chambre: "assemblee" } } };

export const Chargement: Story = {
  parameters: parametresEcran(PATH, { ...routes, "/petitions": jamais }),
};

export const Vide: Story = {
  args: { params: { etape: "rapport" } },
  parameters: parametresEcran(PATH, { ...routes, "/petitions": pagePetitions([]) }),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText("Aucune pétition ne correspond à ces filtres."),
    ).toBeVisible();
  },
};

export const Erreur: Story = {
  parameters: parametresEcran(PATH, { ...routes, "/petitions": enErreur(500, PATH) }),
};

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };

export const Sombre: Story = { globals: { theme: "dark" } };
