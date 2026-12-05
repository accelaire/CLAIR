'use client';

// Courbe des signatures d'une pétition, en marches : un relevé n'est écrit que
// lorsque le compteur change d'un fichier data.gouv.fr au suivant, la valeur
// tient donc jusqu'au relevé suivant (cf. `courbeSignatures`). Le tableau des
// relevés, rendu par la page, en donne la lecture sans graphique.

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateLongue, graduationsSignatures, graduationsTemps, type PointCourbe } from '@/lib/petitions';

const COMPACT = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 2 });
const ENTIER = new Intl.NumberFormat('fr-FR');
const JOUR_MS = 86_400_000;

const COULEUR = 'hsl(var(--primary))';

function etiquetteTemps(t: number, longue: boolean): string {
  return new Date(t).toLocaleDateString(
    'fr-FR',
    longue ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' },
  );
}

function Bulle({ active, payload }: { active?: boolean; payload?: { payload: PointCourbe }[] }) {
  const pt = active ? payload?.[0]?.payload : undefined;
  if (!pt) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-sm">
      <div className="text-sm font-semibold tabular-nums">{ENTIER.format(pt.signatures)} signatures</div>
      <div className="text-muted-foreground">
        {pt.type === 'fin_collecte' ? `Fin de la collecte, le ${dateLongue(pt.date)}` : `Fichier du ${dateLongue(pt.date)}`}
      </div>
      {pt.type !== 'releve' ? (
        <div className="text-muted-foreground">Inchangé depuis le relevé précédent</div>
      ) : (
        pt.ecart !== null && (
          <div className="tabular-nums text-muted-foreground">
            {pt.ecart > 0 ? '+' : ''}
            {ENTIER.format(pt.ecart)} depuis le relevé précédent
          </div>
        )
      )}
    </div>
  );
}

function Point(props: { cx?: number; cy?: number; payload?: PointCourbe; index?: number }) {
  const { cx, cy, payload, index } = props;
  // Le point prolongé jusqu'au dernier fichier n'est pas un relevé : pas de marque.
  if (cx === undefined || cy === undefined || payload?.type !== 'releve') return <g key={`p-${index}`} />;
  return <circle key={`p-${index}`} cx={cx} cy={cy} r={4} fill={COULEUR} stroke="hsl(var(--card))" strokeWidth={2} />;
}

export function CourbeSignatures({
  points,
  finCollecte,
  resume,
}: {
  points: PointCourbe[];
  /** `YYYY-MM-DD` : marquée d'un trait, l'axe va au moins jusque-là. */
  finCollecte: string | null;
  resume: string;
}) {
  const debut = points[0]!.t;
  const tFinCollecte = finCollecte ? Date.parse(`${finCollecte}T00:00:00Z`) : null;
  const fin = Math.max(points[points.length - 1]!.t, tFinCollecte ?? -Infinity);
  const longue = fin - debut >= 75 * JOUR_MS;
  const ordonnees = graduationsSignatures(Math.max(...points.map((pt) => pt.signatures)));

  return (
    <div className="h-60 w-full" role="img" aria-label={resume}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={[debut, fin]}
            ticks={graduationsTemps(points)}
            tickFormatter={(t: number) => etiquetteTemps(t, longue)}
            tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
            tickLine={false}
            axisLine={{ stroke: 'hsl(var(--border))' }}
            minTickGap={16}
          />
          <YAxis
            domain={[0, ordonnees[ordonnees.length - 1]!]}
            ticks={ordonnees}
            tickFormatter={(v: number) => COMPACT.format(v)}
            tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          {tFinCollecte !== null && (
            <ReferenceLine
              x={tFinCollecte}
              stroke="hsl(var(--muted-foreground))"
              strokeDasharray="4 4"
              label={{ value: 'Fin de la collecte', position: 'insideTopRight', fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            />
          )}
          <Tooltip content={<Bulle />} cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeDasharray: '3 3' }} />
          <Area
            type="stepAfter"
            dataKey="signatures"
            stroke={COULEUR}
            strokeWidth={2}
            fill={COULEUR}
            fillOpacity={0.1}
            dot={<Point />}
            activeDot={{ r: 5, fill: COULEUR, stroke: 'hsl(var(--card))', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
