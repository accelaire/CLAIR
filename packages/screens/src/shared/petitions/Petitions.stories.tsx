import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { petitionExemple, petitionsVisantExemple } from "./fixtures.ts";
import { PetitionCard } from "./PetitionCard.tsx";
import { PetitionsVisant } from "./PetitionsVisant.tsx";

const meta = {
  title: "Écrans/Éléments partagés/Pétitions",
  component: PetitionCard,
  args: { petition: petitionExemple(), jour: "2026-10-20" },
  parameters: {
    docs: {
      description: {
        component:
          "Carte d'une pétition (liste, onglet d'une commission) et bloc des pétitions qui visent un texte (fiches dossier et sujet). Données fictives.",
      },
    },
  },
} satisfies Meta<typeof PetitionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Carte: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link")).toHaveAttribute(
      "href",
      "/petitions/assemblee/9001",
    );
  },
};

export const CarteClose: Story = {
  args: {
    petition: petitionExemple({
      chambre: "senat",
      collecte: "close",
      signatures: null,
      etape: null,
      etapeDate: null,
    }),
  },
};

export const Visant: Story = {
  render: () => <PetitionsVisant petitions={petitionsVisantExemple} />,
};

export const Sombre: Story = { globals: { theme: "dark" } };
