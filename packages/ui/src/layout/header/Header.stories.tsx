import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { navigationAvecNouveaute, navigationExemple } from "./fixtures.ts";
import { Header } from "./Header.tsx";

const meta = {
  title: "Composants/Mise en page/Header",
  component: Header,
  args: { navigation: navigationExemple, cta: { label: "Nous soutenir", href: "/soutenir" } },
  argTypes: {
    navigation: {
      description: "Rubriques : un lien ou un groupe de liens.",
      table: { category: "Contenu" },
    },
    cta: { description: "Appel à l'action à droite.", table: { category: "Contenu" } },
    searchHref: { description: "Adresse de la recherche.", table: { category: "Contenu" } },
  },
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "En-tête du site : rubriques en menus déroulants accessibles au clavier, recherche, thème, appel à l'action ; sur mobile, menu déroulé sous l'en-tête.",
      },
    },
  },
} satisfies Meta<typeof Header>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaut: Story = {};

/** Une rubrique s'ouvre au clic et liste ses pages. */
export const MenuOuvert: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rubrique = canvas.getByRole("button", { name: "Parlementaires" });
    await userEvent.click(rubrique);
    await expect(rubrique).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(canvas.getByRole("link", { name: "Députés" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await expect(rubrique).toHaveAttribute("aria-expanded", "false");
    await expect(rubrique).toHaveFocus();
  },
};

/** Une page récente (`nouveau`) : un point sur sa rubrique, un badge sur son lien. */
export const PageNouvelle: Story = {
  args: { navigation: navigationAvecNouveaute },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Lois" }));
    await waitFor(() => expect(canvas.getByRole("link", { name: /Pétitions/ })).toBeVisible());
  },
};

/** Sur mobile, le point est sur le bouton du menu tant qu'il est fermé. */
export const PageNouvelleMobile: Story = {
  args: { navigation: navigationAvecNouveaute },
  globals: { viewport: { value: "xs" } },
};

export const Mobile: Story = { globals: { viewport: { value: "xs" } } };

/** Sur mobile, le menu se déroule sous l'en-tête et défile lui-même. */
export const MenuMobile: Story = {
  globals: { viewport: { value: "xs" } },
  play: async ({ canvasElement }) => {
    const bouton = canvasElement.querySelector<HTMLButtonElement>("button[aria-controls^='menu-']");
    if (!bouton) throw new Error("bouton du menu absent");
    bouton.click();
    await waitFor(() => expect(bouton).toHaveAttribute("aria-expanded", "true"));
  },
};

export const Sombre: Story = { globals: { theme: "dark" } };
