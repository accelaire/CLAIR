import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { enErreur, jamais, parametresEcran } from "../story-utils.ts";
import { ministreExemple, ministreFixture, routesMinistre } from "./fixtures.ts";
import { MinistreFicheScreen } from "./MinistreFicheScreen.tsx";

const PATH = "/gouvernements/membres/camille-exemple";

const meta = {
  title: "Écrans/Fiche ministre",
  component: MinistreFicheScreen,
  args: { slug: "camille-exemple" },
  parameters: {
    layout: "fullscreen",
    ...parametresEcran(PATH, routesMinistre),
    docs: {
      description: {
        component:
          "Route `/gouvernements/membres/[slug]`. Page d'un membre du Gouvernement sans fiche d'élu (qui en a une y est redirigé) : bilan, questions reçues, application de ses lois, parcours, puis ses listes en onglets (`?onglet=`). Statistiques calculées par CLAIR. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof MinistreFicheScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

const navigate = fn();

export const Defaut: Story = {
  parameters: parametresEcran(PATH, routesMinistre, navigate),
  play: async ({ canvasElement }) => {
    navigate.mockClear();
    const ecran = within(canvasElement);
    await expect(await ecran.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Camille Exemple",
    );
    await userEvent.click(await ecran.findByRole("tab", { name: "Auditions" }));
    await expect(navigate).toHaveBeenCalledWith(`${PATH}?onglet=auditions`);
  },
};

export const OngletAuditions: Story = { args: { params: { onglet: "auditions" } } };
export const OngletSesLois: Story = { args: { params: { onglet: "application" } } };
export const OngletDeclarations: Story = { args: { params: { onglet: "declarations" } } };

/** Secrétaire d'État d'avant 1977 : ni bilan, ni question, ni onglet. */
export const Ancien: Story = {
  parameters: parametresEcran(PATH, {
    [PATH]: {
      ...ministreFixture,
      data: { ...ministreExemple, postes: ministreExemple.postes.slice(3) },
    },
  }),
  play: async ({ canvasElement }) => {
    const ecran = within(canvasElement);
    await expect(await ecran.findByText("Ancienne membre du Gouvernement")).toBeInTheDocument();
    await expect(ecran.queryByRole("tab")).toBeNull();
  },
};

export const Introuvable: Story = {
  parameters: parametresEcran(PATH, { [PATH]: enErreur(404, PATH) }),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText("Membre du Gouvernement introuvable"),
    ).toBeInTheDocument();
  },
};

export const Chargement: Story = {
  parameters: parametresEcran(PATH, { ...routesMinistre, [PATH]: jamais }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Chargement de la fiche",
    );
  },
};

const enPanne = fn(enErreur(500, PATH));

export const Erreur: Story = {
  parameters: parametresEcran(PATH, { ...routesMinistre, [PATH]: enPanne }),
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
