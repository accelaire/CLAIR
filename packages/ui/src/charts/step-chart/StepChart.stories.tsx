import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, waitFor, within } from "storybook/test";
import { courbeExemple } from "./fixtures.ts";
import { StepChart } from "./StepChart.tsx";

const meta = {
  title: "Composants/Graphiques/StepChart",
  component: StepChart,
  args: courbeExemple,
  argTypes: {
    points: { description: "Points dans l'ordre du temps.", table: { category: "Données" } },
    label: {
      description: "Résumé de la courbe, lu par les lecteurs d'écran.",
      table: { category: "Accessibilité" },
    },
    timeTicks: { description: "Graduations du temps.", table: { category: "Axes" } },
    formatTime: { description: "Texte d'une graduation du temps.", table: { category: "Axes" } },
    valueTicks: { description: "Graduations des valeurs.", table: { category: "Axes" } },
    formatValue: { description: "Texte d'une valeur de l'axe.", table: { category: "Axes" } },
    renderTooltip: { description: "Contenu de l'infobulle.", table: { category: "Contenu" } },
    reference: { description: "Date marquée d'un trait.", table: { category: "Contenu" } },
    height: { description: "Hauteur en pixels.", table: { category: "Apparence" } },
  },
  parameters: {
    docs: {
      description: {
        component:
          "Courbe en marches d'un compteur relevé de loin en loin : la valeur tient jusqu'au relevé suivant. Le dessin est une image nommée ; les valeurs se donnent aussi en tableau à côté.",
      },
    },
  },
} satisfies Meta<typeof StepChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Un point par relevé (pas pour le point prolongé) ; le survol donne la valeur en cours. */
export const Defaut: Story = {
  play: async ({ canvasElement }) => {
    const image = within(canvasElement).getByRole("img", { name: /Courbe d'exemple/ });
    await waitFor(() => expect(image.querySelectorAll("circle[r='4']")).toHaveLength(4));
    const surface = canvasElement.querySelector(".recharts-wrapper");
    if (!surface) throw new Error("Aucune courbe dessinée");
    const { left, top, height } = surface.getBoundingClientRect();
    const position = { clientX: left + 60, clientY: top + height / 2 };
    fireEvent.mouseEnter(surface, position);
    fireEvent.mouseMove(surface, position);
    await waitFor(() => expect(surface).toHaveTextContent(/1.200 réponses/));
    fireEvent.mouseLeave(surface);
  },
};

/** Une date marquée au-delà du dernier point allonge l'axe. */
export const AvecRepere: Story = {
  args: { reference: { time: Date.parse("2026-05-20T00:00:00Z"), label: "Fin de la période" } },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent("Fin de la période"));
  },
};

export const Mobile: Story = { ...AvecRepere, globals: { viewport: { value: "xs" } } };

export const Sombre: Story = { ...AvecRepere, globals: { theme: "dark" } };
