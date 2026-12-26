import classes from "./GroupeFicheScreen.module.css";

const point = (angle: number, rayon: number) => {
  const radians = (angle * Math.PI) / 180;
  return `${(rayon * Math.cos(radians)).toFixed(2)},${(-rayon * Math.sin(radians)).toFixed(2)}`;
};

export type PartAnneau = { cle: string; valeur: number; couleur: string };

/** Degrés laissés vides entre deux parts. */
const ECART = 2;

/** Part d'un anneau, de `debut` à `fin` (degrés, sens inverse des aiguilles d'une montre). */
const arc = (debut: number, fin: number, exterieur: number, interieur: number) => {
  const grand = fin - debut > 180 ? 1 : 0;
  return [
    `M${point(debut, exterieur)}`,
    `A${exterieur},${exterieur} 0 ${grand} 0 ${point(fin, exterieur)}`,
    `L${point(fin, interieur)}`,
    `A${interieur},${interieur} 0 ${grand} 1 ${point(debut, interieur)}`,
    "Z",
  ].join(" ");
};

/** Anneau des votes (pour, contre, abstention). Décoratif : la légende donne les chiffres. */
export const Anneau = ({ parts }: { parts: PartAnneau[] }) => {
  const visibles = parts.filter(({ valeur }) => valeur > 0);
  const total = visibles.reduce((somme, { valeur }) => somme + valeur, 0);
  const degres = 360 - (visibles.length > 1 ? ECART * visibles.length : 0.01);
  let debut = 0;
  return (
    <svg viewBox="-104 -104 208 208" className={classes.anneau} aria-hidden="true">
      {visibles.map(({ cle, valeur, couleur }) => {
        const fin = debut + (valeur / total) * degres;
        const trace = arc(debut, fin, 84.15, 54.45);
        debut = fin + ECART;
        return <path key={cle} d={trace} fill={couleur} />;
      })}
    </svg>
  );
};

const GRADUATIONS = [25, 50, 75, 100];
const RAYON = 108.5;

/** Radar de cohésion, de 0 à 100 %. Décoratif : le détail par thème donne les mêmes chiffres. */
export const Radar = ({
  axes,
  couleur,
}: {
  axes: { label: string; valeur: number }[];
  couleur: string;
}) => {
  const angle = (index: number) => 90 - (index * 360) / axes.length;
  const polygone = (rayonDe: (valeur: number) => number) =>
    axes.map(({ valeur }, index) => point(angle(index), rayonDe(valeur))).join(" ");
  return (
    <svg viewBox="-160 -160 320 320" className={classes.radar} aria-hidden="true">
      <g className={classes.radarGrille}>
        {GRADUATIONS.map((graduation) => (
          <polygon key={graduation} points={polygone(() => (graduation / 100) * RAYON)} />
        ))}
        {axes.map(({ label }, index) => {
          const [x, y] = point(angle(index), RAYON).split(",");
          return <line key={label} x2={x} y2={y} />;
        })}
      </g>
      <polygon
        points={polygone((valeur) => (valeur / 100) * RAYON)}
        fill={couleur}
        fillOpacity={0.4}
        stroke={couleur}
      />
      {axes.map(({ label }, index) => {
        const [x, y] = point(angle(index), RAYON + 8).split(",");
        const cote = Math.cos((angle(index) * Math.PI) / 180);
        return (
          <text
            key={label}
            x={x}
            y={y}
            dy={-3}
            className={classes.radarTheme}
            textAnchor={Math.abs(cote) < 0.01 ? "middle" : cote > 0 ? "start" : "end"}
          >
            {label}
          </text>
        );
      })}
      <g className={classes.radarEchelle}>
        <line x2={point(30, RAYON).split(",")[0]} y2={point(30, RAYON).split(",")[1]} />
        {[0, ...GRADUATIONS].map((graduation) => {
          const [x, y] = point(30, (graduation / 100) * RAYON).split(",");
          return (
            <text key={graduation} transform={`translate(${x} ${y}) rotate(60)`} x={8}>
              {graduation}
            </text>
          );
        })}
      </g>
    </svg>
  );
};
