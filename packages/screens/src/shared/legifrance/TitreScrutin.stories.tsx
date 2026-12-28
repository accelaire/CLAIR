import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { parametresEcran } from "../../story-utils.ts";
import { renvoisMotionExemple, titreMotionExemple } from "./fixtures.ts";
import { TitreScrutin } from "./TitreScrutin.tsx";

const meta = {
  title: "Écrans/Éléments partagés/Titre d'un scrutin",
  component: TitreScrutin,
  args: { titre: titreMotionExemple, renvois: renvoisMotionExemple },
  parameters: {
    ...parametresEcran("/scrutins/101", {}),
    docs: {
      description: {
        component:
          "Titre d'un scrutin dont les articles et textes de loi cités ouvrent une fiche : l'explication de l'article de la Constitution et le lien Légifrance, à la date du vote. Titre et adresses fictifs.",
      },
    },
  },
} satisfies Meta<typeof TitreScrutin>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {};

/** La fiche s'ouvre au clic ou au clavier ; Échap la ferme. */
export const FicheOuverte: Story = {
  play: async ({ canvasElement }) => {
    const bloc = within(canvasElement);
    const article = bloc.getByRole("button", { name: /article 49, alinéa 3/ });
    await userEvent.click(article);
    await expect(article).toHaveAttribute("aria-expanded", "true");
    await expect(bloc.getByText("Le « 49.3 »")).toBeInTheDocument();
  },
};

export const SansRenvoi: Story = { args: { renvois: [] } };

export const Mobile: Story = { ...FicheOuverte, globals: { viewport: { value: "xs" } } };
export const Sombre: Story = { ...FicheOuverte, globals: { theme: "dark" } };
