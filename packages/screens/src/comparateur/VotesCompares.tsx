"use client";

import { useApiQuery } from "@clair/api-client";
import type { PageVotes, ParlementaireCompare, ScrutinDuVote } from "@clair/data";
import { ErrorState, Link, LoadingState } from "@clair/ui";
import { Calendar, Filter, Vote } from "lucide-react";
import type { CSSProperties } from "react";
import {
  formatNombre,
  libellePosition,
  libelleSort,
  positionDeVote,
  scrutinHref,
} from "../shared/parlementaires/chambre.ts";
import classes from "./ComparateurScreen.module.css";
import { VOTES_COMPARES } from "./params.ts";

/** Scrutin voté par au moins deux des élus comparés. */
export type ScrutinCompare = {
  scrutin: ScrutinDuVote;
  /** Position de chaque élu, par slug. */
  positions: Record<string, string>;
  divergent: boolean;
};

/** « 02/06/2026 ». */
const jourCourt = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

/** Position d'un élu sur un scrutin, en pilule. */
const Position = ({ brute }: { brute: string | undefined }) =>
  brute === undefined ? (
    <span className={classes.sansVote}>
      <span aria-hidden="true">—</span>
      <span className="clair-visually-hidden">Pas de vote enregistré</span>
    </span>
  ) : (
    <span className={classes.position} data-position={positionDeVote(brute) ?? "absent"}>
      {libellePosition(brute)}
    </span>
  );

/** Lignes affichées au plus. */
const LIGNES_MAX = 50;

/**
 * Scrutins communs : ceux où au moins deux élus ont une position, du plus récent au plus ancien.
 * Un scrutin est « divergent » quand les positions exprimées diffèrent.
 */
export const scrutinsCommuns = (
  votes: Array<{ slug: string; page: PageVotes | undefined }>,
): ScrutinCompare[] => {
  const parScrutin = new Map<string, ScrutinCompare>();
  for (const { slug, page } of votes) {
    for (const vote of page?.data ?? []) {
      const ligne = parScrutin.get(vote.scrutin.id) ?? {
        scrutin: vote.scrutin,
        positions: {},
        divergent: false,
      };
      ligne.positions[slug] = vote.position;
      parScrutin.set(vote.scrutin.id, ligne);
    }
  }
  return [...parScrutin.values()]
    .filter((ligne) => Object.keys(ligne.positions).length >= 2)
    .map((ligne) => ({ ...ligne, divergent: new Set(Object.values(ligne.positions)).size > 1 }))
    .sort((a, b) => b.scrutin.date.localeCompare(a.scrutin.date));
};

type VotesComparesProps = {
  chemin: string;
  elus: ParlementaireCompare[];
  divergents: boolean;
  onDivergentsChange: (divergents: boolean) => void;
};

/** Votes des élus comparés, scrutin par scrutin (les 100 derniers votes de chacun). */
export const VotesCompares = ({
  chemin,
  elus,
  divergents,
  onDivergentsChange,
}: VotesComparesProps) => {
  // Quatre requêtes fixes (au plus quatre élus) : le nombre de hooks ne varie pas.
  const [a, b, c, d] = elus.map((elu) => elu.slug);
  const query = { page: "1", limit: String(VOTES_COMPARES) };
  const requetes = [
    useApiQuery<PageVotes>(`${chemin}/${encodeURIComponent(a ?? "")}/votes`, query, {
      enabled: a !== undefined,
    }),
    useApiQuery<PageVotes>(`${chemin}/${encodeURIComponent(b ?? "")}/votes`, query, {
      enabled: b !== undefined,
    }),
    useApiQuery<PageVotes>(`${chemin}/${encodeURIComponent(c ?? "")}/votes`, query, {
      enabled: c !== undefined,
    }),
    useApiQuery<PageVotes>(`${chemin}/${encodeURIComponent(d ?? "")}/votes`, query, {
      enabled: d !== undefined,
    }),
  ].slice(0, elus.length);

  const enCours = requetes.some((requete) => requete.isPending);
  const enErreur = requetes.some((requete) => requete.isError);
  const communs = scrutinsCommuns(
    elus.map((elu, index) => ({ slug: elu.slug, page: requetes[index]?.data })),
  );
  const lignes = divergents ? communs.filter((ligne) => ligne.divergent) : communs;

  const colonnes: CSSProperties & Record<`--${string}`, number> = { "--elus": elus.length };
  const pret = !enCours && !enErreur;

  return (
    <section className={classes.section} aria-labelledby="votes-compares">
      <div className={classes.votesTete}>
        <div className={classes.votesTitre}>
          <h2 id="votes-compares" className={classes.titre} data-compact>
            <Vote aria-hidden="true" />
            Votes comparés
          </h2>
          {pret ? (
            <span className={classes.compte} role="status">
              ({formatNombre(lignes.length)} scrutin{lignes.length > 1 ? "s" : ""})
            </span>
          ) : null}
        </div>
        {pret ? (
          <button
            type="button"
            className={classes.divergents}
            aria-pressed={divergents}
            onClick={() => onDivergentsChange(!divergents)}
          >
            <Filter aria-hidden="true" />
            Divergents seulement
          </button>
        ) : null}
      </div>
      {enCours ? (
        <LoadingState label="Chargement des votes…" variant="skeleton" lines={6} />
      ) : enErreur ? (
        <ErrorState
          message="Les votes n'ont pas pu être chargés."
          onRetry={() => {
            for (const requete of requetes) requete.refetch();
          }}
        />
      ) : lignes.length === 0 ? (
        <p className={classes.vide}>
          {divergents
            ? "Aucun vote divergent trouvé entre ces parlementaires"
            : "Aucun vote commun trouvé"}
        </p>
      ) : (
        <div className={classes.votes}>
          <table style={colonnes}>
            <caption className="clair-visually-hidden">
              Positions de vote par scrutin, parmi les {VOTES_COMPARES} derniers votes de chacun
            </caption>
            <thead>
              <tr>
                <th scope="col">Scrutin</th>
                {elus.map((elu) => (
                  <th key={elu.slug} scope="col">
                    <span aria-hidden="true">
                      {elu.prenom.charAt(0)}. {elu.nom}
                    </span>
                    <span className="clair-visually-hidden">
                      {elu.prenom} {elu.nom}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.slice(0, LIGNES_MAX).map(({ scrutin, positions, divergent }) => (
                <tr key={scrutin.id} data-divergent={divergent || undefined}>
                  <th scope="row">
                    <Link href={scrutinHref(scrutin)} className={classes.scrutin}>
                      {scrutin.titre}
                    </Link>
                    <span className={classes.scrutinMeta}>
                      <Calendar aria-hidden="true" />
                      <time dateTime={scrutin.date}>{jourCourt(scrutin.date)}</time>
                      <span
                        className={classes.sort}
                        data-position={/adopt/i.test(scrutin.sort) ? "pour" : "contre"}
                      >
                        {libelleSort(scrutin.sort)}
                      </span>
                    </span>
                  </th>
                  {elus.map((elu) => (
                    <td key={elu.slug}>
                      <Position brute={positions[elu.slug]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {lignes.length > LIGNES_MAX ? (
            <p className={classes.limite}>
              Affichage des {LIGNES_MAX} premiers scrutins sur {formatNombre(lignes.length)}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
};
