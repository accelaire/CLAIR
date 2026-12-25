import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { NotFoundScreen } from "./NotFoundScreen.tsx";

const meta = {
  title: "Écrans/Page introuvable",
  component: NotFoundScreen,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Page 404 du site (`not-found.tsx`) : message et retour à l'accueil. Sans appel à l'API.",
      },
    },
  },
} satisfies Meta<typeof NotFoundScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(ecran.getByRole("heading", { level: 1 })).toHaveTextContent("Page introuvable");
    await userEvent.tab();
    await expect(ecran.getByRole("link", { name: "Retour à l'accueil" })).toHaveFocus();
  },
};

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };
export const Sombre: Story = { globals: { theme: "dark" } };
