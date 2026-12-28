import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { attendreFocusVisible } from "../../story-utils.ts";
import { Footer } from "../footer/Footer.tsx";
import { footerExemple } from "../footer/fixtures.ts";
import { navigationExemple } from "../header/fixtures.ts";
import { Header } from "../header/Header.tsx";
import { AppShell } from "./AppShell.tsx";

const meta = {
  title: "Composants/Mise en page/AppShell",
  component: AppShell,
  args: {
    header: (
      <Header navigation={navigationExemple} cta={{ label: "Nous soutenir", href: "/soutenir" }} />
    ),
    footer: <Footer {...footerExemple} />,
    children: (
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 16px" }}>
        <h1>Titre de la page</h1>
        <p>Contenu de la page.</p>
      </div>
    ),
  },
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Cadre de toutes les pages : lien d'évitement, en-tête, contenu principal, pied de page.",
      },
    },
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Le lien d'évitement est le premier arrêt du clavier et mène au contenu principal. */
export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const evitement = canvas.getByRole("link", { name: "Aller au contenu" });
    await userEvent.tab();
    await attendreFocusVisible(evitement);
    await expect(evitement).toHaveAttribute("href", "#contenu");
    const principal = canvas.getByRole("main");
    await expect(principal).toHaveAttribute("id", "contenu");
    await expect(principal).toHaveAttribute("tabindex", "-1");
    await expect(within(principal).getByRole("heading", { level: 1 })).toBeVisible();
    await expect(canvas.getByRole("banner")).toBeVisible();
    await expect(canvas.getByRole("contentinfo")).toBeVisible();
  },
};

/** Menu mobile : le bouton le déroule sous l'en-tête et le replie ; Échap rend le focus au bouton. */
export const Mobile: Story = {
  globals: { viewport: { value: "xs" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = () => canvas.queryByRole("navigation", { name: "Navigation principale (mobile)" });
    const burger = canvas.getByRole("button", { name: "Ouvrir le menu" });
    await expect(burger).toHaveAttribute("aria-expanded", "false");

    // Ouverture au clavier.
    burger.focus();
    await userEvent.keyboard("{Enter}");
    await expect(burger).toHaveAttribute("aria-expanded", "true");
    await expect(burger).toHaveAccessibleName("Fermer le menu");
    await waitFor(() =>
      expect(
        canvas.getByRole("navigation", { name: "Navigation principale (mobile)" }),
      ).toBeVisible(),
    );

    // Échap replie le menu et rend le focus au bouton.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(menu()).toBeNull());
    await expect(burger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(burger).toHaveFocus());

    // Réouverture puis fermeture par le même bouton.
    await userEvent.click(burger);
    await waitFor(() => expect(menu()).toBeVisible());
    await userEvent.click(burger);
    await waitFor(() => expect(menu()).toBeNull());
    await expect(burger).toHaveAccessibleName("Ouvrir le menu");
  },
};

/** Menu mobile laissé ouvert, pour que axe le vérifie. */
export const MenuMobileOuvert: Story = {
  globals: { viewport: { value: "xs" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ouvrir le menu" }));
    await waitFor(() =>
      expect(
        canvas.getByRole("navigation", { name: "Navigation principale (mobile)" }),
      ).toBeVisible(),
    );
  },
};

export const Sombre: Story = { globals: { theme: "dark" } };
