"use client";

import type {
  PageVotes,
  PageVotesParDossier,
  VoteDuParlementaire,
  VotesDuDossier,
} from "@clair/data";
import { Badge, useNavigation, VotePosition } from "@clair/ui";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { titreDansLeDossier } from "../shared/fiche/titres.ts";
import { BoutonFiltre } from "../shared/filtres/BoutonFiltre.tsx";
import {
  libellePosition,
  libelleSort,
  positionDeVote,
  scrutinHref,
} from "../shared/parlementaires/chambre.ts";
import { jourCourt, pluriel } from "../shared/reunions/reunions.ts";
import { BarreEmpilee, BlocDossier, ListeDuBloc } from "./BlocDossier.tsx";
import { ListeOnglet } from "./ListeOnglet.tsx";
import { FiltresOnglet, type OngletProps } from "./OngletCommun.tsx";
import communs from "./Onglets.module.css";
import classes from "./OngletVotes.module.css";
import { votesQueryOf } from "./params.ts";

/** Thématiques affichées par vote, comme apps/web (les deux premières). */
const THEMATIQUES_MAX = 2;

type VoteCompare = Pick<VoteDuParlementaire, "position" | "groupePosition">;

/** Un vote exprimé contraire à la majorité (connue) de son groupe. */
const estDissident = ({ position, groupePosition }: VoteCompare) =>
  groupePosition !== null && position !== "absent" && position !== groupePosition;

const Position = ({ position }: { position: string }) => {
  const connue = positionDeVote(position);
  return connue ? (
    <VotePosition position={connue} size="sm" />
  ) : (
    <Badge size="sm">{position}</Badge>
  );
};

const Sort = ({ sort }: { sort: string }) => (
  <span className={classes.sort} data-adopte={/adopt/i.test(sort) || undefined}>
    {libelleSort(sort)}
  </span>
);

/** Carte de la liste chronologique : toute la carte mène au scrutin. */
const VoteItem = ({ vote }: { vote: VoteDuParlementaire }) => {
  const { Link } = useNavigation();
  const dissident = estDissident(vote);
  const { scrutin } = vote;
  return (
    <Link
      href={scrutinHref(scrutin)}
      className={classes.carte}
      data-dissident={dissident || undefined}
    >
      <span className={classes.corps}>
        <span className={classes.titre}>{scrutin.titre}</span>
        <span className={classes.meta}>
          <time dateTime={scrutin.date}>{jourCourt(scrutin.date)}</time>
          <span aria-hidden="true">•</span>
          <Sort sort={scrutin.sort} />
          {scrutin.tags.length > 0 ? (
            <>
              <span aria-hidden="true">•</span>
              {scrutin.tags.slice(0, THEMATIQUES_MAX).map((tag) => (
                <span key={tag} className={classes.tag}>
                  {tag}
                </span>
              ))}
            </>
          ) : null}
        </span>
      </span>
      <span className={classes.positions}>
        <Position position={vote.position} />
        {dissident && vote.groupePosition ? (
          <span className={classes.groupe}>Groupe: {libellePosition(vote.groupePosition)}</span>
        ) : null}
      </span>
    </Link>
  );
};

const LigneVote = ({ vote }: { vote: VoteDuParlementaire }) => {
  const { Link } = useNavigation();
  const dissident = estDissident(vote);
  return (
    <Link
      href={scrutinHref(vote.scrutin)}
      className={classes.ligne}
      data-dissident={dissident || undefined}
    >
      <span className={classes.corps}>
        <span className={classes.titreLigne} title={vote.scrutin.titre}>
          {titreDansLeDossier(vote.scrutin.titre)}
        </span>
        <span className={classes.metaLigne}>
          {jourCourt(vote.scrutin.date)} · <Sort sort={vote.scrutin.sort} />
          {dissident ? <span className={classes.alerte}> · contre son groupe</span> : null}
        </span>
      </span>
      <Position position={vote.position} />
    </Link>
  );
};

/** Légende de la barre : ✓ pour, ✗ contre, abstentions, absences, votes dissidents. */
const Repartition = ({ groupe }: { groupe: VotesDuDossier }) => {
  const { pour, contre, abstention, absent } = groupe.positions;
  return (
    <>
      <BarreEmpilee
        total={groupe.nbVotes}
        parts={[
          { teinte: "pour", nombre: pour },
          { teinte: "contre", nombre: contre },
          { teinte: "abstention", nombre: abstention },
          { teinte: "absent", nombre: absent },
        ]}
      />
      <p className={classes.legende}>
        {pour > 0 ? (
          <span className={classes.pour} title="Pour">
            <CircleCheck aria-hidden="true" />
            {pour}
            <span className="clair-visually-hidden"> pour</span>
          </span>
        ) : null}
        {contre > 0 ? (
          <span className={classes.contre} title="Contre">
            <CircleX aria-hidden="true" />
            {contre}
            <span className="clair-visually-hidden"> contre</span>
          </span>
        ) : null}
        {abstention > 0 ? <span title="Abstentions">{abstention} abs.</span> : null}
        {absent > 0 ? <span>{pluriel(absent, "absence")}</span> : null}
        {groupe.dissidents > 0 ? (
          <span className={classes.alerte} title="Votes contraires à la majorité de son groupe">
            <TriangleAlert aria-hidden="true" />
            {pluriel(groupe.dissidents, "dissident")}
          </span>
        ) : null}
      </p>
    </>
  );
};

/** Dernier vote sur l'ensemble du texte : ce qu'on cherche d'abord. */
const VoteSurLEnsemble = ({ votes }: { votes: VotesDuDossier["ensemble"] }) => {
  const { Link } = useNavigation();
  const dernier = votes[0];
  if (!dernier) return null;
  return (
    <div className={classes.ensemble}>
      <Link href={scrutinHref(dernier.scrutin)} className={classes.lienEnsemble}>
        <span className={classes.fort}>Sur l'ensemble du texte</span>
        <Position position={dernier.position} />
        <span className={classes.issue}>
          texte {libelleSort(dernier.scrutin.sort).toLowerCase()} le{" "}
          {jourCourt(dernier.scrutin.date)}
          {votes.length > 1 ? ` · dernière de ${votes.length} lectures` : ""}
        </span>
        {estDissident(dernier) ? (
          <span className={classes.alerte}>
            <TriangleAlert aria-hidden="true" />
            contre la majorité de son groupe
          </span>
        ) : null}
      </Link>
    </div>
  );
};

const NATURES = [
  { cle: "ensemble", libelle: "Ensemble du texte" },
  { cle: "article", libelle: "Articles" },
  { cle: "amendement", libelle: "Amendements" },
  { cle: "motion", libelle: "Motions" },
] as const;

type Nature = (typeof NATURES)[number]["cle"];

const PAR_BLOC = 30;

const VotesDuBloc = ({
  groupe,
  path,
  query,
}: {
  groupe: VotesDuDossier;
  path: string;
  query: Record<string, string>;
}) => {
  const [nature, setNature] = useState<Nature | null>(null);
  const { nbVotes, parNature } = groupe;
  const puces: Array<{ cle: Nature | null; libelle: string }> = [
    { cle: null, libelle: `Tous ${nbVotes}` },
    ...NATURES.filter(({ cle }) => parNature[cle] > 0).map(({ cle, libelle }) => ({
      cle,
      libelle: `${libelle} ${parNature[cle]}`,
    })),
  ];
  return (
    <BlocDossier
      dossier={groupe.dossier}
      sansDossier="Autres votes : motions de censure, procédure…"
      volume={`${pluriel(nbVotes, "vote")} · dernier le ${jourCourt(groupe.dernierVote)}`}
      repartition={<Repartition groupe={groupe} />}
      enVue={<VoteSurLEnsemble votes={groupe.ensemble} />}
      lienDossier="Voir le dossier"
      filtres={
        <fieldset className={classes.puces}>
          <legend className="clair-visually-hidden">Nature des votes</legend>
          {puces.map((puce) => (
            <button
              key={puce.libelle}
              type="button"
              className={classes.puce}
              aria-pressed={nature === puce.cle}
              onClick={() => setNature(puce.cle)}
            >
              {puce.libelle}
            </button>
          ))}
        </fieldset>
      }
    >
      <ListeDuBloc<VoteDuParlementaire>
        path={path}
        query={{
          ...query,
          dossier: groupe.dossier?.uid ?? "aucun",
          ...(nature ? { nature } : {}),
        }}
        parPage={PAR_BLOC}
        vide="Aucun vote."
        renderItem={(vote) => <LigneVote vote={vote} />}
      />
    </BlocDossier>
  );
};

/** Onglet « Votes récents » : par dossier, ou du plus récent au plus ancien. */
export const OngletVotes = ({
  chemin,
  slug,
  filtres,
  changer,
  pageHref,
  dateMin,
  deuxChambres,
  initialVotes,
  initialDossiers,
}: OngletProps & { initialVotes?: PageVotes; initialDossiers?: PageVotesParDossier }) => {
  const path = `${chemin}/${encodeURIComponent(slug)}/votes`;
  const { page = "1", ...filtresApi } = votesQueryOf(filtres);
  const query = { ...filtresApi, page };
  // Compte de la pastille du filtre actif, connu de la liste chronologique (comme l'actuel).
  const [total, setTotal] = useState(0);
  const vide = "Aucun vote trouvé pour cette période.";
  return (
    <div className={communs.onglet}>
      <FiltresOnglet
        filtres={filtres}
        changer={changer}
        dateMin={dateMin}
        deuxChambres={deuxChambres}
        avecVue
        actifs={filtres.dissidents ? 1 : 0}
        effacer={{ dissidents: false }}
      >
        <BoutonFiltre
          actif={filtres.dissidents}
          ton="orange"
          icone={<TriangleAlert aria-hidden="true" />}
          compte={filtres.dissidents && filtres.vue === "chrono" && total > 0 ? total : undefined}
          onClick={() => changer({ dissidents: !filtres.dissidents })}
        >
          Votes dissidents
        </BoutonFiltre>
      </FiltresOnglet>
      {filtres.vue === "dossier" ? (
        <ListeOnglet<VotesDuDossier, PageVotesParDossier>
          path={`${path}/dossiers`}
          query={query}
          initialData={initialDossiers}
          nom="dossiers"
          vide={vide}
          pageHref={pageHref}
          cle={(groupe) => groupe.dossier?.uid ?? "aucun"}
          resume={({ meta }) =>
            `${pluriel(meta.totalVotes, "vote")} sur ${pluriel(meta.totalDossiers, "dossier")}${
              meta.total > meta.totalDossiers ? ", et des votes hors dossier" : ""
            }`
          }
          renderItem={(groupe) => <VotesDuBloc groupe={groupe} path={path} query={filtresApi} />}
        />
      ) : (
        <ListeOnglet<VoteDuParlementaire>
          path={path}
          query={query}
          initialData={initialVotes}
          nom="votes"
          vide={vide}
          pageHref={pageHref}
          onTotal={setTotal}
          renderItem={(vote) => <VoteItem vote={vote} />}
        />
      )}
    </div>
  );
};
