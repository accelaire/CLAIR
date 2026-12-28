import type { StepChartProps } from "./StepChart.tsx";

const jour = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Compteur fictif relevé quatre fois, prolongé jusqu'à la fin de la période. */
export const courbeExemple: StepChartProps = {
  label: "Courbe d'exemple : 1 200 en janvier, 4 100 en avril.",
  points: [
    { time: jour("2026-01-05"), value: 1200 },
    { time: jour("2026-02-09"), value: 2600 },
    { time: jour("2026-03-16"), value: 2550 },
    { time: jour("2026-04-06"), value: 4100 },
    { time: jour("2026-05-01"), value: 4100, marked: false },
  ],
  timeTicks: [jour("2026-02-01"), jour("2026-03-01"), jour("2026-04-01"), jour("2026-05-01")],
  formatTime: (time) =>
    new Date(time).toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" }),
  valueTicks: [0, 1000, 2000, 3000, 4000, 5000],
  renderTooltip: ({ value }) => `${value.toLocaleString("fr-FR")} réponses`,
};
