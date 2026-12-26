"use client";

import { useApiQuery } from "@clair/api-client";
import type { ApiData, Chambre, GroupeVotes } from "@clair/data";
import { ErrorState, LoadingState, useNavigation } from "@clair/ui";
import { ChartColumn, Filter, type LucideIcon, Minus, ThumbsDown, ThumbsUp } from "lucide-react";
import { formatNombre } from "../groupes-liste/format.ts";
import { scrutinHref } from "../shared/scrutins.ts";
import { Anneau } from "./Graphiques.tsx";
import classes from "./GroupeFicheScreen.module.css";
import { SansDonnee, TitreSection } from "./TitreSection.tsx";

type VotesGroupeProps = {
  chambre: Chambre;
  slug: string;
  periode: { legislature: string; session: string };
  /** Seulement les scrutins demandés par le groupe (dans l'URL). */
  initie: boolean;
  onInitieChange: (initie: boolean) => void;
};

type Position = "pour" | "contre" | "abstention";

const POSITIONS: {
  cle: Position;
  label: string;
  court: string;
  icone: LucideIcon;
  couleur: string;
}[] = [
  { cle: "pour", label: "Pour", court: "Pour", icone: ThumbsUp, couleur: "#22c55e" },
  { cle: "contre", label: "Contre", court: "Contre", icone: ThumbsDown, couleur: "#ef4444" },
  { cle: "abstention", label: "Abstention", court: "Abst.", icone: Minus, couleur: "#eab308" },
];

const part = (valeur: number, total: number) =>
  total > 0 ? Math.round((valeur / total) * 100) : 0;

const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" });

type ScrutinRecent = GroupeVotes["scrutinsRecents"][number];

/** Un scrutin récent : position majoritaire du groupe, titre, voix du groupe et cohésion. */
const LigneScrutin = ({ scrutin, chambre }: { scrutin: ScrutinRecent; chambre: Chambre }) => {
  const { Link } = useNavigation();
  const position = POSITIONS.find(({ cle }) => cle === scrutin.positionMajoritaire);
  const Icone = position?.icone ?? Minus;
  const { pour, contre, abstention } = scrutin.groupeVotes;
  return (
    <li>
      <Link
        href={scrutinHref({ numero: scrutin.numero, chambre, session: scrutin.session })}
        className={classes.scrutin}
      >
        <span className={classes.scrutinPosition} data-position={position?.cle ?? "abstention"}>
          <Icone aria-hidden="true" />
          <span className="clair-visually-hidden">
            {position
              ? `Position majoritaire : ${position.label}. `
              : "Pas de position majoritaire. "}
          </span>
        </span>
        <span className={classes.scrutinTexte}>
          <span className={classes.scrutinTitre}>{scrutin.titre}</span>
          <span className={classes.scrutinMeta}>
            <time dateTime={scrutin.date}>{jour.format(new Date(scrutin.date))}</time>
            <span data-position="pour">
              {pour}
              <span aria-hidden="true">+</span>
              <span className="clair-visually-hidden"> pour</span>
            </span>
            <span data-position="contre">
              {contre}
              <span aria-hidden="true">-</span>
              <span className="clair-visually-hidden"> contre</span>
            </span>
            <span data-position="abstention">
              {abstention}
              <span aria-hidden="true">○</span>
              <span className="clair-visually-hidden"> abstention{abstention > 1 ? "s" : ""}</span>
            </span>
            <span className={classes.scrutinCohesion}>
              {scrutin.cohesion}% <abbr title="cohésion">coh.</abbr>
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
};

/**
 * Votes du groupe : répartition des voix exprimées (anneau et légende chiffrée), participation,
 * cohésion et derniers scrutins. Le filtre « initiés par le groupe » vit dans l'URL.
 */
export const VotesGroupe = ({
  chambre,
  slug,
  periode,
  initie,
  onInitieChange,
}: VotesGroupeProps) => {
  const query = useApiQuery<ApiData<GroupeVotes>>(
    `/groupes/${chambre}/${encodeURIComponent(slug)}/votes`,
    {
      ...periode,
      groupeInitie: initie,
    },
  );
  const votes = query.data?.data;
  const exprimes = votes
    ? votes.positions.pour + votes.positions.contre + votes.positions.abstention
    : 0;
  const pourcentages = votes
    ? { pour: part(votes.positions.pour, exprimes), contre: part(votes.positions.contre, exprimes) }
    : { pour: 0, contre: 0 };
  /** L'abstention complète à 100 : les trois parts arrondies font toujours le tout. */
  const pourcentage = (cle: Position) =>
    cle === "abstention"
      ? exprimes > 0
        ? 100 - pourcentages.pour - pourcentages.contre
        : 0
      : pourcentages[cle];

  return (
    <section aria-labelledby="votes" className={classes.section}>
      <TitreSection id="votes" icone={ChartColumn}>
        Statistiques de votes
      </TitreSection>
      {query.isPending ? (
        <LoadingState label="Chargement des votes du groupe…" />
      ) : query.isError ? (
        <ErrorState
          message="Les votes du groupe n'ont pas pu être chargés."
          onRetry={() => query.refetch()}
        />
      ) : votes ? (
        <div className={classes.deuxColonnes}>
          <div className={classes.carte}>
            <div className={classes.repartitionTete}>
              <h3 className={classes.titreCarte}>Répartition des votes</h3>
              <button
                type="button"
                className={classes.initie}
                aria-label="Initiés par le groupe"
                aria-pressed={initie}
                title="Filtrer uniquement les scrutins demandés par ce groupe"
                onClick={() => onInitieChange(!initie)}
              >
                <Filter aria-hidden="true" />
                Initiés<span className={classes.initieSuite}> par le groupe</span>
              </button>
            </div>
            <div className={classes.anneauCadre}>
              <Anneau
                parts={POSITIONS.map(({ cle, couleur }) => ({
                  cle,
                  couleur,
                  valeur: votes.positions[cle],
                }))}
              />
              <p className={classes.anneauCentre}>
                <strong>{formatNombre(exprimes)}</strong>
                <span>votes exprimés</span>
              </p>
            </div>
            <ul className={classes.legende}>
              {POSITIONS.map(({ cle, label, court, icone: Icone }) => (
                <li key={cle} data-position={cle}>
                  <Icone aria-hidden="true" />
                  <strong>{pourcentage(cle)}%</strong>
                  {court === label ? <span>{label}</span> : <abbr title={label}>{court}</abbr>}
                  <small>({formatNombre(votes.positions[cle])})</small>
                </li>
              ))}
            </ul>
          </div>

          <div className={classes.colonne}>
            <dl className={classes.indicateurs}>
              <div className={classes.indicateur}>
                <dt>Participation aux scrutins</dt>
                <dd data-ton="participation">{votes.tauxParticipation}%</dd>
              </div>
              <div
                className={classes.indicateur}
                title="Part moyenne des membres votants alignés sur la position majoritaire du groupe."
              >
                <dt>Cohésion</dt>
                <dd data-ton="cohesion">{votes.cohesionMoyenne}%</dd>
              </div>
            </dl>
            <div className={classes.derniers}>
              <h3 className={classes.titreCarte}>
                Derniers scrutins ({votes.scrutinsRecents.length})
              </h3>
              <section
                className={classes.cadre}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: cadre défilant, atteignable au clavier.
                tabIndex={0}
                aria-label="Derniers scrutins du groupe"
              >
                <ul className={classes.scrutins}>
                  {votes.scrutinsRecents.map((scrutin) => (
                    <LigneScrutin key={scrutin.id} scrutin={scrutin} chambre={chambre} />
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      ) : (
        <SansDonnee icone={ChartColumn}>Aucune donnée de vote disponible.</SansDonnee>
      )}
    </section>
  );
};
