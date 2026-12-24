'use client';

import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink } from 'lucide-react';
import { useChartTooltip } from '@/components/charts/ChartTooltip';
import { BarreDOnglets } from '@/components/gouvernements/onglets';
import { useOngletAncre } from '@/lib/use-onglet-ancre';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import {
  FENETRE_JOURS,
  MIN_INSTITUTS,
  VARIABLES,
  ajouterJours,
  ecartsPasses,
  estDansScenario,
  joursEntre,
  moyenneAu,
  scenariosTestes,
  versTemps,
  type DonneesSondages,
} from '@/lib/sondages';

const pct = (v: number) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const pts = (v: number) => `${v > 0 ? '+' : ''}${v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
const dateCourte = (jour: string) => new Date(versTemps(jour)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateLongue = (jour: string) =>
  new Date(versTemps(jour)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^1 /, '1er ');

/** Couleur fixe par candidat, sans lien avec un parti (palette vérifiée pour les daltonismes, clair et sombre). */
const COULEURS: Record<string, string> = {
  'Le Pen': 'var(--c1)',
  Mélenchon: 'var(--c2)',
  Lisnard: 'var(--c3)',
  Glucksmann: 'var(--c4)',
  Philippe: 'var(--c5)',
  Attal: 'var(--c6)',
  Retailleau: 'var(--c7)',
};
const PALETTE =
  '[--c1:#257de0] [--c2:#ec4647] [--c3:#6a4ce2] [--c4:#008a17] [--c5:#ee7fac] [--c6:#f2a600] [--c7:#00b894] ' +
  'dark:[--c1:#338ced] dark:[--c2:#eb6263] dark:[--c3:#9887ef] dark:[--c4:#0aac23] dark:[--c5:#e24d8b] dark:[--c6:#d28e05] dark:[--c7:#00a888]';
const COULEUR_NEUTRE = 'hsl(var(--muted-foreground))';

const pastille = (actif: boolean) =>
  `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition-colors ${
    actif ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground'
  }`;

function Bloc({ titre, aide, children }: { titre: string; aide: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border bg-card p-4 sm:p-6">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
        {titre}
        <DidacticielTooltip flottante content={aide} />
      </h2>
      {children}
    </section>
  );
}

function BulleCourbe({ active, payload, label }: { active?: boolean; label?: number; payload?: { dataKey: string; value: number }[] }) {
  if (!active || !payload?.length || label === undefined) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-sm">
      <div className="mb-1 font-semibold">{dateLongue(new Date(label).toISOString().slice(0, 10))}</div>
      {[...payload]
        .sort((a, b) => b.value - a.value)
        .map((p) => (
          <div key={p.dataKey} className="flex items-center justify-between gap-4 tabular-nums">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COULEURS[p.dataKey] }} />
              {p.dataKey}
            </span>
            {pct(p.value)}
          </div>
        ))}
    </div>
  );
}

const ONGLETS = ['moyenne', 'scenarios', 'fiabilite', 'enquetes'] as const;
const SUIVIS = Object.keys(COULEURS);

export default function PageClient({ donnees }: { donnees: DonneesSondages }) {
  const { actif, choisir, barre } = useOngletAncre([...ONGLETS], 'moyenne');
  const scenarios = useMemo(() => scenariosTestes(donnees.enquetes, donnees.genere), [donnees]);

  return (
    <div className={`mt-6 ${PALETTE}`}>
      <BarreDOnglets
        etiquette="Sondages de la présidentielle 2027"
        actif={actif}
        choisir={(cle) => choisir(cle as (typeof ONGLETS)[number])}
        barre={barre}
        onglets={[
          { cle: 'moyenne', libelle: 'Moyenne' },
          { cle: 'scenarios', libelle: 'Selon les candidats' },
          { cle: 'fiabilite', libelle: 'Fiabilité en 2022' },
          { cle: 'enquetes', libelle: 'Enquêtes', compte: donnees.enquetes.length },
        ]}
      />
      <div role="tabpanel" id={`panneau-${actif}`} aria-labelledby={`onglet-${actif}`}>
        {actif === 'moyenne' && <Moyenne donnees={donnees} scenarios={scenarios} />}
        {actif === 'scenarios' && <Scenarios donnees={donnees} scenarios={scenarios} />}
        {actif === 'fiabilite' && <Fiabilite donnees={donnees} />}
        {actif === 'enquetes' && <Enquetes donnees={donnees} />}
      </div>
    </div>
  );
}

type ListeScenarios = ReturnType<typeof scenariosTestes>;

function Moyenne({ donnees, scenarios }: { donnees: DonneesSondages; scenarios: ListeScenarios }) {
  const { enquetes, candidats, genere: jour } = donnees;
  const { tooltip, handlers } = useChartTooltip();
  const [presents, setPresents] = useState<readonly string[]>(scenarios[0]?.presents ?? VARIABLES);
  const actuel = useMemo(() => moyenneAu(enquetes, jour, (s) => estDansScenario(s, presents)), [enquetes, jour, presents]);
  const suffisant = actuel.instituts >= MIN_INSTITUTS;

  const courbe = useMemo(() => {
    const points: Record<string, number>[] = [];
    for (let j = ajouterJours(donnees.debut, 10); j <= jour; j = ajouterJours(j, 1)) {
      const m = moyenneAu(enquetes, j, (s) => estDansScenario(s, presents));
      if (m.instituts < MIN_INSTITUTS) continue;
      points.push({ t: versTemps(j), ...Object.fromEntries(m.lignes.filter((l) => COULEURS[l.candidat]).map((l) => [l.candidat, l.moyenne])) });
    }
    return points;
  }, [enquetes, jour, presents, donnees.debut]);
  const tracees = SUIVIS.filter((c) => courbe.some((p) => c in p));

  const basculer = (c: string) => setPresents((p) => VARIABLES.filter((v) => (v === c ? !p.includes(c) : p.includes(v))));
  const principaux = actuel.lignes.filter((l) => COULEURS[l.candidat]);
  const autres = actuel.lignes.filter((l) => !COULEURS[l.candidat]);
  const echelle = Math.max(40, ...actuel.lignes.map((l) => l.max));
  const x = (v: number) => `${(100 * v) / echelle}%`;

  return (
    <div className="space-y-4">
      {tooltip}
      <section className="flex flex-col gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 lg:flex-row lg:items-center">
        <h2 className="shrink-0 text-sm font-semibold">Au centre et à droite, si se présentent :</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Candidats présents dans le scénario">
          {VARIABLES.map((c) => (
            <button key={c} type="button" onClick={() => basculer(c)} aria-pressed={presents.includes(c)} className={pastille(presents.includes(c))}>
              {candidats[c]?.nom ?? c}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground lg:ml-auto lg:text-right">
          {actuel.instituts === 0
            ? `Aucun institut en ${FENETRE_JOURS} jours`
            : `${actuel.instituts} institut${actuel.instituts > 1 ? 's' : ''} en ${FENETRE_JOURS} jours`}
        </p>
      </section>

      {!suffisant ? (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          <p>Il faut au moins {MIN_INSTITUTS} instituts pour calculer une moyenne. Scénarios assez testés :</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {scenarios
              .filter((s) => s.instituts >= MIN_INSTITUTS)
              .map((s) => (
                <button key={s.presents.join()} type="button" onClick={() => setPresents(s.presents)} className={pastille(false)}>
                  {s.presents.join(', ')}
                </button>
              ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Bloc
            titre={`Moyenne au ${dateLongue(jour)}`}
            aide={`La dernière enquête de chaque institut sur ${FENETRE_JOURS} jours, chaque institut comptant une fois. Un point par institut, le trait vertical est la moyenne. Ce n’est pas une prévision.`}
          >
            <ul>
              {principaux.map((l) => {
                const couleur = COULEURS[l.candidat]!;
                return (
                  <li key={l.candidat} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-x-3 py-1.5">
                    <span className="truncate text-sm font-medium">{l.candidat}</span>
                    <div className="relative h-7">
                      <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
                      <div
                        className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full opacity-25"
                        style={{ left: x(l.min), width: x(l.max - l.min), backgroundColor: couleur }}
                      />
                      {l.parInstitut.map((p) => (
                        <button
                          key={p.institut}
                          type="button"
                          aria-label={`${p.institut} : ${pct(p.score)}`}
                          className="absolute top-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                          style={{ left: x(p.score) }}
                          {...handlers({
                            titre: candidats[l.candidat]?.nom ?? l.candidat,
                            couleur,
                            lignes: l.parInstitut
                              .filter((q) => q.score === p.score)
                              .map((q) => ({ label: `${q.institut}, ${dateCourte(q.fin)}`, valeur: pct(q.score) })),
                          })}
                        >
                          <span className="h-2.5 w-2.5 rounded-full ring-2 ring-card" style={{ backgroundColor: couleur }} />
                        </button>
                      ))}
                      <div className="pointer-events-none absolute top-0.5 h-6 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: x(l.moyenne) }} />
                    </div>
                    <span className="text-right font-semibold tabular-nums">{pct(l.moyenne)}</span>
                  </li>
                );
              })}
            </ul>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
              {autres.map((l) => (
                <li key={l.candidat} className="whitespace-nowrap">
                  {l.candidat} <strong className="font-medium tabular-nums text-foreground">{pct(l.moyenne)}</strong>
                </li>
              ))}
            </ul>
          </Bloc>

          <Bloc
            titre="Évolution"
            aide="La moyenne recalculée chaque jour, dans le scénario choisi. Elle ne bouge que lorsqu’une enquête entre dans la fenêtre de 30 jours ou en sort."
          >
            {courbe.length < 2 ? (
              <p className="text-sm text-muted-foreground">Ce scénario est trop récent pour une courbe.</p>
            ) : (
              <>
                <div className="h-72 w-full" role="img" aria-label="Évolution de la moyenne des sondages dans le scénario choisi">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={courbe} margin={{ top: 8, right: 76, bottom: 0, left: 0 }}>
                      <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                      <XAxis
                        dataKey="t"
                        type="number"
                        scale="time"
                        domain={['dataMin', 'dataMax']}
                        tickFormatter={(t: number) => dateCourte(new Date(t).toISOString().slice(0, 10))}
                        tick={{ fontSize: 12, fill: COULEUR_NEUTRE }}
                        tickLine={false}
                        axisLine={{ stroke: 'hsl(var(--border))' }}
                        minTickGap={32}
                      />
                      <YAxis domain={[0, 40]} ticks={[0, 10, 20, 30, 40]} unit=" %" tick={{ fontSize: 12, fill: COULEUR_NEUTRE }} tickLine={false} axisLine={false} width={44} />
                      <Tooltip content={<BulleCourbe />} cursor={{ stroke: COULEUR_NEUTRE, strokeDasharray: '3 3' }} />
                      {tracees.map((c) => (
                        <Line
                          key={c}
                          dataKey={c}
                          type="stepAfter"
                          stroke={COULEURS[c]}
                          strokeWidth={2}
                          isAnimationActive={false}
                          activeDot={{ r: 4, stroke: 'hsl(var(--card))', strokeWidth: 2 }}
                          // Le nom au bout de la ligne, pour les courbes assez écartées ; la légende porte les autres.
                          dot={(p: { cx: number; cy: number; index: number; value: number }) =>
                            p.index === courbe.length - 1 && p.value > 9 ? (
                              <text key={c} x={p.cx + 6} y={p.cy + 4} fontSize={12} fill="hsl(var(--foreground))">
                                {c}
                              </text>
                            ) : (
                              <g key={`${c}-${p.index}`} />
                            )
                          }
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {tracees.map((c) => (
                    <span key={c} className="flex items-center gap-1.5">
                      <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: COULEURS[c] }} />
                      {c}
                    </span>
                  ))}
                </div>
              </>
            )}
          </Bloc>
        </div>
      )}
    </div>
  );
}

function Scenarios({ donnees, scenarios }: { donnees: DonneesSondages; scenarios: ListeScenarios }) {
  const colonnes = scenarios.filter((s) => s.instituts >= MIN_INSTITUTS);
  const lignes = SUIVIS.flatMap((c) => {
    const scores = colonnes.map((s) => s.lignes.find((l) => l.candidat === c)?.moyenne ?? null);
    const presents = scores.filter((v): v is number => v !== null);
    if (presents.length === 0) return [];
    return [{ candidat: c, scores, ecart: presents.length > 1 ? Math.max(...presents) - Math.min(...presents) : null }];
  });

  return (
    <Bloc
      titre="Le même candidat, selon qui se présente"
      aide="La moyenne de chaque candidat dans chaque scénario testé par au moins trois instituts en 30 jours. Mélanger ces scénarios donnerait un chiffre qui ne correspond à aucune élection."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] table-fixed text-sm">
          <thead>
            <tr className="align-bottom text-left">
              <th className="w-44 pb-3 pr-4 text-xs font-medium text-muted-foreground">Au centre et à droite :</th>
              {colonnes.map((s) => (
                <th key={s.presents.join()} className="pb-3 pr-4 font-semibold">
                  {s.presents.join(', ')}
                  <span className="block text-xs font-normal text-muted-foreground">{s.instituts} instituts</span>
                </th>
              ))}
              <th className="w-20 pb-3 text-right text-xs font-medium text-muted-foreground">Écart</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.candidat} className="border-t">
                <th scope="row" className="truncate py-2.5 pr-4 text-left font-medium">
                  {donnees.candidats[l.candidat]?.nom ?? l.candidat}
                </th>
                {l.scores.map((v, i) => (
                  <td key={colonnes[i]!.presents.join()} className="py-2.5 pr-4">
                    {v === null ? (
                      <span className="text-muted-foreground">absent</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="w-14 shrink-0 font-semibold tabular-nums">{pct(v)}</span>
                        <span className="h-2 flex-1">
                          <span className="block h-2 rounded-r" style={{ width: `${(100 * v) / 40}%`, backgroundColor: COULEURS[l.candidat] }} />
                        </span>
                      </div>
                    )}
                  </td>
                ))}
                <td className="py-2.5 text-right tabular-nums text-muted-foreground">{l.ecart === null ? '' : `${pts(l.ecart).replace('+', '')} pts`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Bloc>
  );
}

function Fiabilite({ donnees }: { donnees: DonneesSondages }) {
  const { retro, scrutin, genere: jour } = donnees;
  const jourJ = joursEntre(jour, scrutin);
  const [distance, setDistance] = useState(jourJ);
  const serie = useMemo(() => {
    const points = [];
    for (let d = 120; d >= 2; d--) points.push({ d, erreur: ecartsPasses(retro, d).erreur });
    return points;
  }, [retro]);
  const passe = useMemo(() => ecartsPasses(retro, distance), [retro, distance]);
  const p = (v: number) => `${(100 * v) / 32}%`;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Bloc
        titre="De combien la moyenne se trompait en 2022"
        aide="Le même calcul, appliqué chaque jour aux sondages de 2022, comparé au résultat officiel du premier tour. Écart moyen sur les six premiers candidats. Il mêle l’erreur des sondages et les changements d’avis des électeurs."
      >
        <p className="text-sm text-muted-foreground">
          <strong className="text-3xl font-bold tabular-nums text-foreground">{pts(passe.erreur).replace('+', '')} points</strong> par candidat,{' '}
          {distance} jours avant le vote{distance === jourJ && ' (là où nous en sommes aujourd’hui)'}
        </p>
        <div className="mt-4 h-52 w-full" role="img" aria-label="Écart moyen entre la moyenne des sondages et le résultat, de 120 à 2 jours avant le premier tour de 2022">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={serie} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
              <XAxis dataKey="d" type="number" domain={[2, 120]} reversed hide />
              <YAxis domain={[0, 10]} ticks={[0, 5, 10]} unit=" pts" tick={{ fontSize: 12, fill: COULEUR_NEUTRE }} tickLine={false} axisLine={false} width={48} />
              <ReferenceLine
                x={jourJ}
                stroke={COULEUR_NEUTRE}
                strokeDasharray="4 4"
                label={{ value: 'Aujourd’hui', position: 'insideTopLeft', fontSize: 11, fill: COULEUR_NEUTRE }}
              />
              <Line
                dataKey="erreur"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                isAnimationActive={false}
                activeDot={false}
                dot={(q: { cx: number; cy: number; payload: { d: number } }) =>
                  q.payload.d === distance ? (
                    <circle key="choisi" cx={q.cx} cy={q.cy} r={6} fill="hsl(var(--primary))" stroke="hsl(var(--card))" strokeWidth={2} />
                  ) : (
                    <g key={q.payload.d} />
                  )
                }
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="pl-12 pr-2">
          <input
            type="range"
            min={2}
            max={120}
            value={122 - distance}
            onChange={(ev) => setDistance(122 - Number(ev.target.value))}
            aria-label="Nombre de jours avant le premier tour"
            aria-valuetext={`${distance} jours avant le premier tour`}
            className="w-full accent-primary"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>120 jours avant</span>
            <span>2 jours avant</span>
          </div>
        </div>
      </Bloc>

      <Bloc titre={`Candidat par candidat, ${distance} jours avant`} aide="Rond vide : la moyenne des sondages ce jour-là. Rond plein : le résultat officiel du premier tour, le 10 avril 2022.">
        <div className="mb-2 flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-primary bg-card" /> Moyenne des sondages
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Résultat
          </span>
        </div>
        <ul>
          {passe.lignes.map((l) => (
            <li key={l.candidat} className="py-2">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{l.candidat}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {pct(l.moyenne)} → {pct(l.resultat)} <strong className="ml-1 inline-block w-11 text-right text-foreground">{pts(-l.ecart)}</strong>
                </span>
              </div>
              <div className="relative mt-1 h-4">
                <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
                <div
                  className="absolute top-1/2 h-1 -translate-y-1/2 bg-primary/30"
                  style={{ left: p(Math.min(l.moyenne, l.resultat)), width: p(Math.abs(l.ecart)) }}
                />
                <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-card" style={{ left: p(l.moyenne) }} />
                <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: p(l.resultat) }} />
              </div>
            </li>
          ))}
        </ul>
      </Bloc>
    </div>
  );
}

function Enquetes({ donnees }: { donnees: DonneesSondages }) {
  return (
    <Bloc
      titre={`Les ${donnees.enquetes.length} enquêtes depuis le ${dateLongue(donnees.debut)}`}
      aide="Chaque enquête renvoie à la notice déposée par l’institut à la Commission des sondages. « Vérifié » : chaque score relevé a été retrouvé automatiquement dans le texte de cette notice."
    >
      <div className="max-h-[36rem] overflow-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
            <tr>
              {['Terrain', 'Institut', 'Commandé par', 'Personnes', 'Scénarios', 'Notice'].map((t) => (
                <th key={t} className="py-2 pr-4 font-medium">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {donnees.enquetes.map((e) => (
              <tr key={`${e.id}-${e.institut}`} className="border-t">
                <td className="whitespace-nowrap py-2 pr-4">
                  {dateCourte(e.debut)} – {dateCourte(e.fin)}
                </td>
                <td className="whitespace-nowrap py-2 pr-4 font-medium">{e.institut}</td>
                <td className="py-2 pr-4 text-muted-foreground">{e.commanditaire}</td>
                <td className="py-2 pr-4 tabular-nums">{e.echantillon.toLocaleString('fr-FR')}</td>
                <td className="py-2 pr-4 tabular-nums">{e.hypotheses.length}</td>
                <td className="whitespace-nowrap py-2">
                  {e.notice && (
                    <a href={e.notice} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      n° {e.id} <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <span className="ml-2 text-xs text-muted-foreground">{e.verifie ? 'vérifié' : 'scores absents de la notice'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Bloc>
  );
}
