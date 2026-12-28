"use client";

import { useApiPages, useApiQuery } from "@clair/api-client";
import {
  type DebatDeReunionPage,
  type PageMeta,
  type PriseDeParoleReunion,
  pageOf,
  type ScrutinDeSeance,
  type SearchPersonne,
  type VoteDuParlementaire,
} from "@clair/data";
import { useNavigation, VotePosition } from "@clair/ui";
import { useDebouncedValue } from "@mantine/hooks";
import { ArrowRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { positionDeVote } from "../shared/parlementaires/chambre.ts";
import { libelleCourtDuVote } from "../shared/reunions/libelle-vote.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import { parlementaireHref, scrutinHref } from "../shared/scrutins.ts";
import {
  type ChambreDeReunion,
  type EluSuivi,
  eluDepuisRecherche,
  sujetDeLaPrise,
} from "./elu-suivi.ts";
import commun from "./ReunionScreen.module.css";
import classes from "./VotesDUnElu.module.css";

/** Au-delà, la liste se replie : un rapporteur parle jusqu'à 161 fois dans une séance. */
const PRISES_VISIBLES = 5;
/** Une journée de l'Assemblée dépasse rarement cent scrutins ; cinq pages bornent l'imprévu. */
const PAGES_MAX = 5;
const JOUR_MS = 24 * 3600 * 1000;

const POSITIONS: Record<string, string> = {
  pour: "pour",
  contre: "contre",
  abstention: "abstention",
  absent: "absent",
};

const jour = (instant: number) => new Date(instant).toISOString().slice(0, 10);

/** Bornes de la journée de la séance ; le lendemain sert de borne haute, quelle que soit l'heure. */
const bornesDe = (scrutins: ScrutinDeSeance[]) => {
  const dates = scrutins.map(({ date }) => Date.parse(date)).filter(Number.isFinite);
  return dates.length > 0
    ? { dateFrom: jour(Math.min(...dates)), dateTo: jour(Math.max(...dates) + JOUR_MS) }
    : null;
};

const Identite = ({ elu }: { elu: EluSuivi }) => {
  const parties = [elu.groupe, elu.departement].filter(Boolean);
  return parties.length > 0 ? (
    <span className={classes.secondaire}>{parties.join(" · ")}</span>
  ) : null;
};

const Photo = ({ elu }: { elu: EluSuivi }) => (
  <span className={classes.photo} aria-hidden="true">
    {elu.photoUrl ? <img src={elu.photoUrl} alt="" loading="lazy" /> : null}
  </span>
);

/** Champ de recherche d'un élu de la chambre ; Entrée choisit le premier nom proposé. */
const ChoixDeLElu = ({
  chambre,
  dateFrom,
  choisir,
}: {
  chambre: ChambreDeReunion;
  dateFrom: string | null;
  choisir: (elu: EluSuivi) => void;
}) => {
  const [saisie, setSaisie] = useState("");
  const [recherche] = useDebouncedValue(saisie.trim(), 300);
  const senat = chambre === "senat";
  const cherche = recherche.length >= 2;
  const query = useApiQuery<{ data: SearchPersonne[] }>(
    "/search",
    { q: recherche, type: "personnes", role: senat ? "senateurs" : "deputes", limit: 6 },
    { enabled: cherche },
  );
  // Un ancien dont le dernier mandat a pris fin avant la séance n'a pas pu y voter.
  const candidats = (query.data?.data ?? [])
    .filter(({ parlementaire }) => {
      const fin = parlementaire?.dernierMandat?.dateFin;
      return !(fin && dateFrom && fin.slice(0, 10) < dateFrom);
    })
    .map(eluDepuisRecherche)
    .filter((elu) => elu !== null);
  const premier = candidats[0];
  return (
    <div className={classes.choix}>
      <div className={classes.champ}>
        <Search aria-hidden="true" />
        <input
          type="search"
          value={saisie}
          placeholder={senat ? "Nom d'un sénateur" : "Nom d'un député"}
          aria-label={`Chercher ${senat ? "un sénateur" : "un député"} par son nom`}
          onChange={(event) => setSaisie(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && premier) choisir(premier);
          }}
        />
      </div>
      <div className={classes.resultats} aria-live="polite">
        {!cherche ? null : query.isPending ? (
          <p className={classes.message}>Recherche…</p>
        ) : query.isError ? (
          <p className={classes.message}>La recherche n'a pas abouti. Réessayez dans un instant.</p>
        ) : candidats.length > 0 ? (
          <ul className={classes.candidats}>
            {candidats.map((candidat) => (
              <li key={candidat.slug}>
                <button
                  type="button"
                  className={classes.candidat}
                  onClick={() => choisir(candidat)}
                >
                  <Photo elu={candidat} />
                  <span className={classes.identite}>
                    <span className={classes.nomCandidat}>
                      {candidat.prenom} {candidat.nom}
                    </span>
                    <Identite elu={candidat} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={classes.message}>
            Aucun {senat ? "sénateur" : "député"} ne correspond à « {recherche} ».
          </p>
        )}
      </div>
    </div>
  );
};

/** Votes de l'élu pendant la journée, par identifiant de scrutin. */
const useVotesDeLElu = (
  elu: EluSuivi,
  chambre: ChambreDeReunion,
  bornes: { dateFrom: string; dateTo: string },
) => {
  const query = useApiPages<PageMeta<VoteDuParlementaire>>(
    `/parlementaires/${encodeURIComponent(elu.slug)}/votes`,
    { ...bornes, chambre, limit: 100 },
    {
      suivante: (derniere) => {
        const { page, totalPages } = pageOf(derniere);
        return page < Math.min(totalPages, PAGES_MAX) ? page + 1 : null;
      },
    },
  );
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) fetchNextPage();
  }, [hasNextPage, isFetching, isError, fetchNextPage]);
  return {
    enAttente: query.isPending || (hasNextPage && !isError),
    enErreur: isError,
    parScrutin: new Map(
      (query.data?.pages ?? []).flatMap(({ data }) => data).map((vote) => [vote.scrutin.id, vote]),
    ),
  };
};

/** Position de l'élu en face de chaque vote de la séance, après leur décompte. */
const VotesDeLaSeance = ({
  elu,
  chambre,
  scrutins,
  bornes,
  nbPrises,
}: {
  elu: EluSuivi;
  chambre: ChambreDeReunion;
  scrutins: ScrutinDeSeance[];
  bornes: { dateFrom: string; dateTo: string };
  nbPrises: number;
}) => {
  const { Link } = useNavigation();
  const { enAttente, enErreur, parScrutin } = useVotesDeLElu(elu, chambre, bornes);
  if (enAttente) return <p className={classes.etat}>Chargement de ses votes…</p>;
  if (enErreur) {
    return (
      <p className={classes.etat}>
        Ses votes n'ont pas pu être chargés. Réessayez dans un instant.
      </p>
    );
  }
  const compte = (position: string) =>
    scrutins.filter(({ id }) => parScrutin.get(id)?.position === position).length;
  // Sans ligne de vote, l'élu n'a pas pris part au scrutin : l'Assemblée ne publie pas ses
  // non-votants, et une motion de censure ne compte que les voix pour.
  const sansVote = scrutins.filter(({ id }) => !parScrutin.has(id)).length;
  const decompte = [
    ...Object.entries(POSITIONS).map(([position, libelle]) => [compte(position), libelle] as const),
    [sansVote, "sans vote"] as const,
  ].filter(([nombre]) => nombre > 0);
  return (
    <>
      <p className={classes.decompte}>
        {decompte.map(([nombre, libelle]) => `${nombre} ${libelle}`).join(" · ")}
        {nbPrises > 0 ? (
          <>
            {" · "}
            <a href="#prises-de-l-elu" className={classes.lien}>
              {pluriel(nbPrises, "prise")} de parole
            </a>
          </>
        ) : null}
      </p>
      <ul className={classes.votes}>
        {scrutins.map((scrutin) => {
          const vote = parScrutin.get(scrutin.id);
          const position = vote ? positionDeVote(vote.position) : null;
          // Position du groupe, dite seulement quand l'élu a voté autrement.
          const contreSonGroupe =
            vote && vote.position !== "absent" && vote.groupePosition !== vote.position
              ? vote.groupePosition
              : null;
          return (
            <li key={scrutin.id}>
              <Link href={scrutinHref(scrutin)} title={scrutin.titre} className={classes.vote}>
                <span className={classes.position}>
                  {position ? (
                    <VotePosition position={position} size="sm" />
                  ) : (
                    <span className={classes.sansVote}>{vote?.position ?? "Pas de vote"}</span>
                  )}
                </span>
                <span className={classes.objet}>
                  {libelleCourtDuVote(scrutin.titre)}
                  {contreSonGroupe ? (
                    <span className={classes.groupe}>
                      Son groupe : {POSITIONS[contreSonGroupe] ?? contreSonGroupe}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
};

const LigneDePrise = ({
  prise,
  hrefDuRang,
  breve = false,
}: {
  prise: PriseDeParoleReunion;
  hrefDuRang: (rang: number) => string;
  /** Une interruption tient en une ligne, sans sujet. */
  breve?: boolean;
}) => {
  const { Link } = useNavigation();
  const sujet = breve ? null : sujetDeLaPrise(prise);
  const corps = (
    <span className={classes.propos} data-breve={breve || undefined}>
      {sujet ? <span className={classes.sujet}>{sujet}</span> : null}
      <span className={classes.extrait}>{prise.contenu}</span>
    </span>
  );
  return (
    <li>
      {prise.ordre === null ? (
        <div className={classes.prise}>{corps}</div>
      ) : (
        <Link href={hrefDuRang(prise.ordre)} className={classes.prise}>
          {corps}
          <span className={classes.lire}>
            <span>Lire dans le débat</span>
            <ArrowRight aria-hidden="true" />
          </span>
        </Link>
      )}
    </li>
  );
};

/** Ce que l'élu a dit, une ligne par prise ; ses interruptions à part, dépliées sur demande. */
const PrisesDeLElu = ({
  prises,
  enAttente,
  enErreur,
  hrefDuRang,
  separees,
}: {
  prises: PriseDeParoleReunion[];
  enAttente: boolean;
  enErreur: boolean;
  hrefDuRang: (rang: number) => string;
  separees: boolean;
}) => {
  const [toutes, setToutes] = useState(false);
  const [interruptionsOuvertes, setInterruptionsOuvertes] = useState(false);
  const interventions = prises.filter(({ type }) => type !== "interruption");
  const interruptions = prises.filter(({ type }) => type === "interruption");
  return (
    <div id="prises-de-l-elu" className={classes.prises} data-separees={separees || undefined}>
      <h3 className={classes.titrePrises}>
        Ses prises de parole{interventions.length > 0 ? ` · ${interventions.length}` : ""}
      </h3>
      {enAttente ? (
        <p className={classes.etatPrises}>Chargement de ses prises de parole…</p>
      ) : enErreur ? (
        <p className={classes.etatPrises}>
          Ses prises de parole n'ont pas pu être chargées. Réessayez dans un instant.
        </p>
      ) : (
        <>
          {interventions.length === 0 ? (
            <p className={classes.etatPrises}>Aucune prise de parole dans cette séance.</p>
          ) : (
            <ul className={classes.listePrises}>
              {interventions.slice(0, toutes ? undefined : PRISES_VISIBLES).map((prise) => (
                <LigneDePrise key={prise.id} prise={prise} hrefDuRang={hrefDuRang} />
              ))}
            </ul>
          )}
          {!toutes && interventions.length > PRISES_VISIBLES ? (
            <button type="button" className={classes.autres} onClick={() => setToutes(true)}>
              Voir les {interventions.length - PRISES_VISIBLES} autres
            </button>
          ) : null}
          {interruptions.length > 0 ? (
            <div className={classes.interruptions}>
              <button
                type="button"
                className={classes.autres}
                aria-expanded={interruptionsOuvertes}
                onClick={() => setInterruptionsOuvertes((ouvertes) => !ouvertes)}
              >
                {interruptionsOuvertes ? "Masquer" : "Voir"} ses{" "}
                {pluriel(interruptions.length, "interruption")} depuis son banc
              </button>
              {interruptionsOuvertes ? (
                <ul className={classes.listePrises}>
                  {interruptions.map((prise) => (
                    <LigneDePrise key={prise.id} prise={prise} hrefDuRang={hrefDuRang} breve />
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};

type VotesDUnEluProps = {
  uid: string;
  chambre: ChambreDeReunion;
  scrutins: ScrutinDeSeance[];
  /** La séance a des prises de parole en base. */
  avecDebat: boolean;
  elu: EluSuivi | null;
  choisir: (elu: EluSuivi | null) => void;
  hrefDuRang: (rang: number) => string;
};

/** Fiche de l'élu choisi : ses votes de la journée, puis ce qu'il a dit. */
const EluChoisi = ({
  uid,
  chambre,
  scrutins,
  avecDebat,
  elu,
  choisir,
  hrefDuRang,
}: VotesDUnEluProps & { elu: EluSuivi }) => {
  const { Link } = useNavigation();
  const bornes = bornesDe(scrutins);
  const debat = useApiQuery<DebatDeReunionPage>(
    `/agenda/${encodeURIComponent(uid)}/debat`,
    { parlementaire: elu.slug, limit: 200 },
    { enabled: avecDebat },
  );
  // Filtré ici aussi : une réponse qui ignorerait le paramètre attribuerait tout le débat à l'élu.
  const prises = (debat.data?.data ?? []).filter(
    (prise) => prise.parlementaire?.slug === elu.slug && !prise.estPresidence,
  );
  return (
    <div className={classes.carte}>
      <div className={classes.entete}>
        <Photo elu={elu} />
        <div className={classes.identite}>
          <Link href={parlementaireHref(chambre, elu.slug)} className={classes.nom}>
            {elu.prenom} {elu.nom}
          </Link>
          <Identite elu={elu} />
        </div>
        <button type="button" className={classes.changer} onClick={() => choisir(null)}>
          Changer
        </button>
      </div>
      {bornes ? (
        <VotesDeLaSeance
          elu={elu}
          chambre={chambre}
          scrutins={scrutins}
          bornes={bornes}
          nbPrises={prises.filter(({ type }) => type !== "interruption").length}
        />
      ) : null}
      {avecDebat ? (
        <PrisesDeLElu
          prises={prises}
          enAttente={debat.isPending}
          enErreur={debat.isError}
          hrefDuRang={hrefDuRang}
          separees={scrutins.length > 0}
        />
      ) : null}
    </div>
  );
};

/**
 * « Comment a voté votre député ? » (`VotesDUnElu` de apps/web) : on cherche un nom, et sa position
 * s'affiche en face de chaque vote de la séance, avec ses prises de parole. L'élu est retenu sur
 * l'appareil d'une séance à l'autre.
 */
export const VotesDUnElu = (props: VotesDUnEluProps) => {
  const { chambre, scrutins, avecDebat, elu, choisir } = props;
  if (scrutins.length === 0 && !avecDebat) return null;
  const nom = chambre === "senat" ? "sénateur" : "député";
  return (
    <section className={commun.section} aria-labelledby="votes-d-un-elu">
      <h2 id="votes-d-un-elu" className={commun.titreSection} data-aide="">
        {scrutins.length > 0 ? `Comment a voté votre ${nom} ?` : `Votre ${nom} dans cette séance`}
      </h2>
      <p className={commun.aide}>
        {scrutins.length > 0
          ? `Sa position sur chacun des ${pluriel(scrutins.length, "vote")} de la ${chambre === "senat" ? "journée" : "séance"}${avecDebat ? ", et ses prises de parole" : ""}.`
          : "Ses prises de parole dans la séance."}{" "}
        Retenu sur cet appareil pour les prochaines séances.
      </p>
      {elu ? (
        <EluChoisi key={elu.slug} {...props} elu={elu} />
      ) : (
        <ChoixDeLElu
          chambre={chambre}
          dateFrom={bornesDe(scrutins)?.dateFrom ?? null}
          choisir={choisir}
        />
      )}
    </section>
  );
};
