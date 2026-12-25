"use client";

import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import classes from "./StepChart.module.css";

export type StepChartPoint = {
  /** Instant du point, en millisecondes. */
  time: number;
  value: number;
  /** Faux pour un point qui prolonge la dernière valeur sans être un relevé : pas de marque. */
  marked?: boolean;
};

export type StepChartProps<P extends StepChartPoint = StepChartPoint> = {
  /** Points dans l'ordre du temps ; chaque valeur tient jusqu'au point suivant. */
  points: readonly P[];
  /** Ce que montre la courbe, en une phrase, pour les lecteurs d'écran. */
  label: string;
  /** Graduations de l'axe du temps (millisecondes) et leur texte. */
  timeTicks: number[];
  formatTime: (time: number) => string;
  /** Graduations de l'axe des valeurs, de zéro au-dessus du maximum, et leur texte. */
  valueTicks: number[];
  formatValue?: (value: number) => string;
  /** Contenu de l'infobulle d'un point. */
  renderTooltip: (point: P) => ReactNode;
  /** Trait vertical en pointillés à une date ; l'axe va au moins jusque-là. */
  reference?: { time: number; label: string };
  /** Hauteur, en pixels. */
  height?: number;
};

const nombres = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 2 });

const GRADUATION = { fontSize: 12, fill: "var(--clair-texte-mention)" };
const TRAIT = "var(--clair-bordure-defaut)";
const REPERE = "var(--clair-texte-mention)";
const COULEUR = "var(--clair-fond-action)";
const CONTOUR = { stroke: "var(--clair-fond-surface)", strokeWidth: 2 };

type MarqueProps = { cx?: number; cy?: number; index?: number; payload?: StepChartPoint };

/** Marque d'un relevé ; rien pour un point prolongé. */
const marque = ({ cx, cy, index, payload }: MarqueProps) => (
  <circle
    key={index}
    cx={cx}
    cy={cy}
    r={payload?.marked === false ? 0 : 4}
    fill={COULEUR}
    {...CONTOUR}
  />
);

/**
 * Courbe en marches dans le temps : la valeur d'un compteur relevé de loin en loin, qui tient jusqu'au
 * relevé suivant (jamais une ligne tirée d'un point à l'autre). Le dessin est une image nommée par
 * `label` : donner les valeurs en tableau à côté.
 */
export const StepChart = <P extends StepChartPoint>({
  points,
  label,
  timeTicks,
  formatTime,
  valueTicks,
  formatValue = (value) => nombres.format(value),
  renderTooltip,
  reference,
  height = 240,
}: StepChartProps<P>) => {
  const temps = [...points.map(({ time }) => time), ...(reference ? [reference.time] : [])];
  return (
    <div className={classes.stepChart} role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={[...points]}
          margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
          accessibilityLayer={false}
        >
          <CartesianGrid vertical={false} stroke={TRAIT} />
          <XAxis
            dataKey="time"
            type="number"
            scale="time"
            domain={[Math.min(...temps), Math.max(...temps)]}
            ticks={timeTicks}
            tickFormatter={formatTime}
            tick={GRADUATION}
            tickLine={false}
            axisLine={{ stroke: TRAIT }}
            minTickGap={16}
          />
          <YAxis
            domain={[0, Math.max(...valueTicks)]}
            ticks={valueTicks}
            tickFormatter={formatValue}
            tick={GRADUATION}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          {reference ? (
            <ReferenceLine
              x={reference.time}
              stroke={REPERE}
              strokeDasharray="4 4"
              label={{
                value: reference.label,
                position: "insideTopRight",
                fontSize: 11,
                fill: REPERE,
              }}
            />
          ) : null}
          <Tooltip
            cursor={{ stroke: REPERE, strokeDasharray: "3 3" }}
            content={({ label: time }) => {
              const point = points.find((candidat) => candidat.time === time);
              return point ? <div className={classes.tooltip}>{renderTooltip(point)}</div> : null;
            }}
          />
          <Area
            type="stepAfter"
            dataKey="value"
            stroke={COULEUR}
            strokeWidth={2}
            fill={COULEUR}
            fillOpacity={0.1}
            dot={marque}
            activeDot={{ r: 5, fill: COULEUR, ...CONTOUR }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
