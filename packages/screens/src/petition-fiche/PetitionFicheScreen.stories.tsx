import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { petitionDetailExemple, petitionMinimaleExemple } from "./fixtures.ts";
import { PetitionFicheScreen } from "./PetitionFicheScreen.tsx";

const PATH = "/petitions/assemblee/9001";
const longue = petitionDetailExemple({
  texte: Array.from({ length: 12 }, () =>
    "Paragraphe fictif, écrit pour l'exemple. ".repeat(5),
  ).join("\n\n"),
  texteIncomplet: true,
});

const meta = {
  title: "Écrans/Fiche d'une pétition",
  component: PetitionFicheScreen,
  args: { chambre: "assemblee", numero: "9001", maintenant: Date.parse("2026-10-20T10:00:00Z") },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, { [PATH]: { data: longue } }),
    docs: {
      description: {
        component:
          "Route `/petitions/:chambre/:numero`. Signatures dans le temps, texte, textes visés (rapprochement automatique signalé) et parcours daté et sourcé. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof PetitionFicheScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await userEvent.click(await ecran.findByRole("button", { name: "Lire tout le texte" }));
    await expect(ecran.getByRole("button", { name: "Réduire le texte" })).toBeVisible();
  },
};

/** Collecte close, sans compteur ni étape publiés. */
export const Minimale: Story = {
  parameters: parametresEcran(PATH, { [PATH]: { data: petitionMinimaleExemple() } }),
};

export const Chargement: Story = { parameters: parametresEcran(PATH, { [PATH]: jamais }) };

export const Introuvable: Story = {
  parameters: parametresEcran(PATH, { [PATH]: enErreur(404, PATH) }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Pétition introuvable")).toBeVisible();
  },
};

export const Erreur: Story = { parameters: parametresEcran(PATH, { [PATH]: enErreur(500, PATH) }) };

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };

export const Sombre: Story = { globals: { theme: "dark" } };
