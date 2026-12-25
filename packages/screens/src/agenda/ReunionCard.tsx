"use client";

import { useApiQuery } from "@clair/api-client";
import type { AgendaResponse, AgendaReunion, ScrutinDeReunion } from "@clair/data";
import { Aide, Link } from "@clair/ui";
import { ChevronDown, FileText, MapPin, Users, Video, Vote } from "lucide-react";
import { useId } from "react";
import { initiales, lienFiche, nomPersonne } from "../shared/gouvernements/gouvernements.ts";
import { lienSur, pluriel, urlDuCompteRendu } from "../shared/reunions/reunions.ts";
import { ScrutinsDeSeance } from "../shared/reunions/ScrutinsDeSeance.tsx";
import { chambreDeReunion } from "./evenements.ts";
import {
  estAnnulee,
  estSeance,
  horaireDeLaReunion,
  natureDeReunion,
  pointsDeLOrdreDuJour,
  titreDeReunion,
} from "./lecture.ts";
import classes from "./ReunionCard.module.css";
import { useDepliee } from "./useDepliee.ts";

/** Au-delà, un ordre du jour d'un seul point se déplie : il dépasse deux lignes. */
const POINT_LONG = 160;

const CHAMBRE = {
  assemblee: { court: "AN", long: "Assemblée nationale" },
  senat: { court: "Sénat", long: "Sénat" },
} as const;

/**
 * Les scrutins d'une réunion, chargés quand on déplie sa carte : l'agenda du mois ne porte que
 * leur nombre. On redemande l'agenda du jour avec ses scrutins : une seule réponse, partagée par
 * toutes les cartes du jour.
 */
const useScrutinsAuDepliage = (reunion: AgendaReunion, depliee: boolean): ScrutinDeReunion[] => {
  const jour = reunion.dateDebut.slice(0, 10);
  const { data } = useApiQuery<AgendaResponse>(
    "/agenda",
    { dateFrom: jour, dateTo: jour, limit: 1000 },
    { enabled: depliee && !reunion.scrutins && (reunion.nbScrutins ?? 0) > 0 },
  );
  if (reunion.scrutins) return reunion.scrutins;
  return (
    Object.values(data?.byDay ?? {})
      .flat()
      .find((autre) => autre.uid === reunion.uid)?.scrutins ?? []
  );
};

/** Pastille « En direct » : mène à la retransmission quand elle est connue. */
const EnDirect = ({ href, titre }: { href: string; titre: string }) => (
  <Link href={href} external className={classes.direct}>
    <span className={classes.signal} aria-hidden="true" />
    En direct
    <span className="clair-visually-hidden"> : suivre {titre}</span>
  </Link>
);

export type ReunionCardProps = {
  reunion: AgendaReunion;
  /** La page courante est postérieure au début : le compte rendu peut exister. */
  commencee: boolean;
  /** La réunion a lieu maintenant (fenêtre début → fin, ou 4 h). */
  enCours?: boolean;
  /** Lien de la retransmission en direct, s'il est connu. */
  direct?: string;
  /** « 2e séance », pour une séance de l'Assemblée parmi plusieurs le même jour. */
  rang?: string;
  /** Commencée la veille et toujours en cours : son heure est celle d'hier. */
  depuisHier?: boolean;
};

/**
 * Une réunion du jour : heure à gauche, chambre et nature, titre, ordre du jour replié sur deux
 * lignes, ministres entendus, puis vidéo, compte rendu, scrutins et lieu. Toute la carte mène à la
 * page de la réunion ; ses autres liens restent distincts.
 */
export const ReunionCard = ({
  reunion,
  commencee,
  enCours = false,
  direct,
  rang,
  depuisHier = false,
}: ReunionCardProps) => {
  const [depliee, basculer] = useDepliee(reunion.id);
  const idCorps = useId();
  const chambre = chambreDeReunion(reunion);
  const annulee = estAnnulee(reunion);
  const seance = estSeance(reunion);
  const titre = titreDeReunion(reunion);
  const horaire = horaireDeLaReunion(reunion);
  const points = pointsDeLOrdreDuJour(reunion.odjResume);
  const scrutins = useScrutinsAuDepliage(reunion, depliee);
  const nbScrutins = reunion.scrutins?.length ?? reunion.nbScrutins ?? 0;
  const membres = reunion.membresGouvernement ?? [];
  const enDirect = annulee || !enCours ? undefined : direct;
  // Pendant le direct, la vidéo mènerait à un enregistrement que la séance n'a pas fini d'écrire.
  const video = enDirect ? null : lienSur(reunion.urlVideo);
  const compteRendu = commencee ? urlDuCompteRendu(reunion.compteRenduRef) : null;
  const aDeplier = points.length > 1 || (points[0]?.length ?? 0) > POINT_LONG || nbScrutins > 0;
  const autres = points.length - 1;
  const etat = enDirect ? "direct" : annulee ? "annulee" : enCours ? "en-cours" : undefined;
  const nature = seance ? rang : natureDeReunion(reunion);

  return (
    // `event-<id>` : l'ancre des liens de l'accueil (`/agenda?date=…#event-<id>`).
    <li id={`event-${reunion.id}`} className={classes.carte} data-etat={etat}>
      <Link href={`/reunions/${encodeURIComponent(reunion.uid)}`} className={classes.etale}>
        <span className="clair-visually-hidden">Voir le détail : {titre}</span>
      </Link>

      <div className={classes.heures}>
        <span className={classes.debut}>{horaire.debut}</span>
        {horaire.fin ? (
          <span className={classes.fin}>
            <span className={classes.tiret}> – </span>
            {horaire.fin}
          </span>
        ) : null}
      </div>

      <div className={classes.corps}>
        <div className={classes.badges}>
          {chambre ? (
            <span className={classes.badge} data-chambre={chambre}>
              <span aria-hidden="true">{CHAMBRE[chambre].court}</span>
              <span className="clair-visually-hidden">{CHAMBRE[chambre].long}</span>
            </span>
          ) : null}
          {nature ? <span className={classes.badge}>{nature}</span> : null}
          {depuisHier ? <span className={classes.badge}>Depuis hier</span> : null}
          {enDirect ? <EnDirect href={enDirect} titre={titre} /> : null}
          {enCours && !enDirect && !annulee ? (
            <span className="clair-visually-hidden">En cours</span>
          ) : null}
          {annulee ? (
            <span className={classes.badge} data-annulee>
              Annulée
            </span>
          ) : null}
        </div>

        <h4 className={classes.titre}>
          {reunion.commission && !seance ? (
            <Link
              href={`/commissions/${encodeURIComponent(reunion.commission.slug)}`}
              className={classes.organe}
            >
              {titre}
            </Link>
          ) : (
            titre
          )}
        </h4>

        <div id={idCorps}>
          {points.length > 0 ? (
            depliee ? (
              <ul className={classes.points}>
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ) : (
              <p className={classes.resume}>
                {points[0]}
                {autres > 0 ? ` · ${autres} ${autres > 1 ? "autres points" : "autre point"}` : null}
              </p>
            )
          ) : null}

          {membres.length > 0 ? (
            <ul className={classes.membres} aria-label="Membres du Gouvernement entendus">
              {membres.map((membre) => {
                const fiche = lienFiche(membre);
                const nom = nomPersonne(membre);
                return (
                  <li key={membre.acteurUid}>
                    {/* Décoratif : le nom est écrit à côté. */}
                    <span className={classes.initiales} aria-hidden="true">
                      {membre.parlementaire?.photoUrl ? (
                        <img src={membre.parlementaire.photoUrl} alt="" loading="lazy" />
                      ) : (
                        initiales(membre)
                      )}
                    </span>
                    <span>
                      {fiche ? (
                        <Link href={fiche} className={classes.membre}>
                          {nom}
                        </Link>
                      ) : (
                        <span className={classes.membre}>{nom}</span>
                      )}
                      , {membre.poste.intituleCourt ?? membre.poste.qualite}
                    </span>
                  </li>
                );
              })}
              <li className={classes.aide}>
                <Aide label="membres du Gouvernement entendus" learnMoreHref="/methodologie#agenda">
                  Membre du Gouvernement entendu, repéré par CLAIR dans l'ordre du jour : son prénom
                  et son nom y figurent, et il occupait ce poste le jour de la réunion. Son cabinet
                  entendu ou un texte dont il est l'auteur ne comptent pas.
                </Aide>
              </li>
            </ul>
          ) : null}

          {depliee && scrutins.length > 0 ? (
            <div className={classes.scrutins}>
              <ScrutinsDeSeance scrutins={scrutins} titleAs="h5" />
            </div>
          ) : null}
        </div>

        <div className={classes.pied}>
          {video ? (
            <Link href={video} external className={classes.video}>
              <Video aria-hidden="true" />
              Vidéo
              <span className="clair-visually-hidden"> : {titre}</span>
            </Link>
          ) : null}
          {compteRendu ? (
            <Link href={compteRendu} external className={classes.compteRendu}>
              <FileText aria-hidden="true" />
              Compte rendu
              <span className="clair-visually-hidden"> : {titre}</span>
            </Link>
          ) : null}
          {nbScrutins > 0 ? (
            <span className={classes.info}>
              <Vote aria-hidden="true" />
              {pluriel(nbScrutins, "scrutin")}
            </span>
          ) : null}
          {reunion.nbParticipants > 0 ? (
            <span className={classes.info}>
              <Users aria-hidden="true" />
              {pluriel(reunion.nbParticipants, "présent")}
            </span>
          ) : null}
          {reunion.lieu ? (
            <span className={classes.info}>
              <MapPin aria-hidden="true" />
              <span className={classes.lieu}>{reunion.lieu}</span>
            </span>
          ) : null}
          {aDeplier ? (
            <button
              type="button"
              className={classes.deplier}
              aria-expanded={depliee}
              aria-controls={idCorps}
              onClick={basculer}
            >
              {depliee
                ? "Réduire"
                : nbScrutins > 0
                  ? "Ordre du jour et scrutins"
                  : "Tout l'ordre du jour"}
              <span className="clair-visually-hidden"> : {titre}</span>
              <ChevronDown aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
};
