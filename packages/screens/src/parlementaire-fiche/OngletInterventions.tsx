"use client";

import type { SeanceInterventions } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight, Calendar } from "lucide-react";
import { useId, useState } from "react";
import { Bascule, ChevronBascule } from "../shared/bascule/Bascule.tsx";
import { passagesDuDebat } from "../shared/fiche/debats.ts";
import { PastilleVote } from "../shared/fiche/PastilleVote.tsx";
import { TextePrise } from "../shared/fiche/TextePrise.tsx";
import { majuscule } from "../shared/parlementaires/chambre.ts";
import { libelleDeSeance, pluriel } from "../shared/reunions/reunions.ts";
import { ListeOnglet } from "./ListeOnglet.tsx";
import { FiltreListe, FiltresOnglet, type OngletProps } from "./OngletCommun.tsx";
import classes from "./OngletInterventions.module.css";
import communs from "./Onglets.module.css";
import { interventionsQueryOf, TYPES_INTERVENTION, type TypeIntervention } from "./params.ts";

const TYPES: Record<string, string> = {
  question: "Question",
  intervention: "Intervention",
  explication_vote: "Explication de vote",
  reponse_gouvernement: "Réponse du Gouvernement",
  interruption: "Interruption",
};

/** Prises de parole de la séance, dans l'ordre du débat : un bandeau par sujet, avec ses votes. */
const Deroule = ({ seance }: { seance: SeanceInterventions }) => {
  const { Link } = useNavigation();
  const scrutins = new Map(seance.scrutins.map((scrutin) => [scrutin.id, scrutin]));
  return passagesDuDebat(seance.interventions, seance.ordreDuJour).map((passage) => {
    const votes = passage.scrutinIds.flatMap((id) => scrutins.get(id) ?? []);
    const { texte, sousTitre } = passage;
    return (
      <div key={passage.cle} className={classes.passage}>
        {passage.ouverture ? <p className={classes.ouverture}>{passage.ouverture}</p> : null}
        {texte || sousTitre || votes.length > 0 ? (
          <div className={classes.bandeau}>
            {texte || sousTitre ? (
              <p className={classes.sujet}>
                {texte?.uid ? (
                  <Link href={`/dossiers/${texte.uid}`} className={classes.lien}>
                    {texte.titre}
                  </Link>
                ) : (
                  texte?.titre
                )}
                {texte && sousTitre ? " · " : null}
                {sousTitre}
              </p>
            ) : null}
            {votes.length > 0 ? (
              <ul className={classes.votes} aria-label="Votes de ce passage">
                {votes.map((scrutin) => (
                  <li key={scrutin.id}>
                    <PastilleVote scrutin={scrutin} />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <ul className={classes.prises}>
          {passage.prises.map((prise) => (
            <li key={prise.id} className={classes.prise}>
              <p className={classes.nature}>
                <span>{TYPES[prise.type] ?? majuscule(prise.type.replace(/_/g, " "))}</span>
              </p>
              <div className={classes.bulle}>
                <TextePrise prise={prise} />
              </div>
              {prise.motsCles.length > 0 ? (
                <ul className={classes.motsCles} aria-label="Mots-clés">
                  {prise.motsCles.map((mot) => (
                    <li key={mot}>{mot}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    );
  });
};

/**
 * Une séance, repliable comme dans apps/web : seule la première de la liste est ouverte d'office,
 * les autres n'affichent que leur date, leur volume et les textes discutés. La séance entière
 * (autres orateurs, ordre du jour) est à un lien (`/reunions/<seanceId>`).
 */
const SeanceItem = ({
  seance,
  ouverteParDefaut,
}: {
  seance: SeanceInterventions;
  ouverteParDefaut: boolean;
}) => {
  const { Link } = useNavigation();
  const [ouverte, setOuverte] = useState(ouverteParDefaut);
  const id = useId();
  const [jour = "", heure] = libelleDeSeance(seance.date).split(", ");
  const volume = [
    heure,
    pluriel(seance.interventions.length, "intervention"),
    seance.scrutins.length > 0 ? pluriel(seance.scrutins.length, "vote") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const textes = new Map(
    seance.interventions.flatMap(({ dossier }) => (dossier ? [[dossier.uid, dossier.titre]] : [])),
  );
  const revendiques = new Set(seance.interventions.flatMap((prise) => prise.scrutinIds));
  const autresVotes = seance.scrutins.filter((scrutin) => !revendiques.has(scrutin.id));
  return (
    <section className={classes.seance} aria-label={`Séance du ${jour}`}>
      <div className={classes.entete}>
        <div className={classes.corps}>
          <h3 className={classes.titre}>
            <Calendar aria-hidden="true" />
            <Bascule
              ouvert={ouverte}
              controle={id}
              onBascule={() => setOuverte((valeur) => !valeur)}
            >
              {majuscule(jour)}
            </Bascule>
          </h3>
          <p className={classes.volume}>{volume}</p>
          {textes.size > 0 ? (
            <p className={classes.textes}>{[...textes.values()].join(" · ")}</p>
          ) : null}
        </div>
        <ChevronBascule ouvert={ouverte} />
      </div>
      <div id={id} hidden={!ouverte} className={classes.contenu}>
        {ouverte ? (
          <>
            <Deroule seance={seance} />
            {autresVotes.length > 0 ? (
              <div className={classes.autres}>
                <p>
                  {revendiques.size > 0
                    ? "Autres votes de cette séance :"
                    : "Votes de cette séance, sans rattachement certain :"}
                </p>
                <ul className={classes.votes}>
                  {autresVotes.map((scrutin) => (
                    <li key={scrutin.id}>
                      <PastilleVote scrutin={scrutin} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Link
              href={`/reunions/${encodeURIComponent(seance.seanceId)}`}
              className={classes.pied}
            >
              <span>
                Voir la séance complète
                <span className="clair-visually-hidden"> du {jour}</span>
              </span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </>
        ) : null}
      </div>
    </section>
  );
};

/** Onglet « Interventions » : prises de parole en séance, regroupées par séance. */
export const OngletInterventions = ({
  chemin,
  slug,
  filtres,
  changer,
  pageHref,
  dateMin,
  deuxChambres,
}: OngletProps) => (
  <div className={communs.onglet}>
    <FiltresOnglet
      filtres={filtres}
      changer={changer}
      dateMin={dateMin}
      deuxChambres={deuxChambres}
      actifs={filtres.type ? 1 : 0}
      effacer={{ type: "" }}
    >
      <FiltreListe<TypeIntervention | "">
        compact
        label="Nature des prises de parole"
        value={filtres.type}
        onChange={(type) => changer({ type })}
        options={[
          { value: "", label: "Toutes les prises de parole" },
          ...TYPES_INTERVENTION.map((type) => ({ value: type.valeur, label: type.libelle })),
        ]}
      />
    </FiltresOnglet>
    {filtres.type === "interruption" ? (
      <p className={communs.note}>
        Les interruptions sont de vraies prises de parole, attribuées à leur auteur par le compte
        rendu. Elles n'entrent dans aucun compteur d'activité : les mêler aux interventions de fond
        ajouterait des milliers de lignes de chahut à l'activité d'un parlementaire.
      </p>
    ) : null}
    <ListeOnglet<SeanceInterventions>
      path={`${chemin}/${encodeURIComponent(slug)}/interventions`}
      query={{ ...interventionsQueryOf(filtres), page: String(filtres.page) }}
      nom="séances"
      vide={
        filtres.type
          ? "Aucune prise de parole de cette nature pour cette période."
          : "Aucune intervention trouvée pour cette période."
      }
      pageHref={pageHref}
      cle={(seance) => seance.seanceId}
      renderItem={(seance, rang) => <SeanceItem seance={seance} ouverteParDefaut={rang === 0} />}
    />
  </div>
);
