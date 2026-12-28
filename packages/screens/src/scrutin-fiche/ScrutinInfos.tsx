"use client";

import { useApiQuery } from "@clair/api-client";
import {
  type ApiData,
  estAdopte,
  type GroupeClasse,
  type InterventionScrutin,
  type ScrutinDetail,
} from "@clair/data";
import { Aide, Badge, ChambreBadge, Link, parseStatut, useNavigation } from "@clair/ui";
import { ArrowRight, Calendar, CircleCheck, CircleX, ExternalLink } from "lucide-react";
import { libelleSort } from "../shared/parlementaires/chambre.ts";
import { parlementaireHref, periodeScrutin, TYPES_VOTE } from "../shared/scrutins.ts";
import { type CibleDemandeur, nomsDuGroupe, segmenterDemandeur } from "./liens-demandeurs.ts";
import classes from "./ScrutinInfos.module.css";

const formatDateLongue = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(new Date(iso));

/**
 * Demandeurs du scrutin public, un par ligne : la source les sépare par des retours à la ligne,
 * ou les enchaîne (« Président du groupe X Présidente du groupe Y », parfois sans espace après
 * le guillemet fermant).
 */
export const demandeurs = (texte: string) =>
  texte
    .split(
      /[\r\n]+|(?:\s+|(?<="))(?=Pr[eé]sident(?:e)?\s|Le\s+Gouvernement|La\s+[Cc]onf[eé]rence)/u,
    )
    .map((part) => part.trim())
    .filter(Boolean);

/** Adresse de la séance du vote, quand elle a une page sur le site. */
export const seanceHref = (scrutin: Pick<ScrutinDetail, "seance" | "id">) => {
  if (!scrutin.seance) return null;
  const params = new URLSearchParams({ vote: scrutin.id });
  if (scrutin.seance.rang !== null) params.set("rang", String(scrutin.seance.rang));
  return `/reunions/${encodeURIComponent(scrutin.seance.uid)}?${params.toString()}`;
};

/**
 * Adresse d'une prise du débat de ce vote : la défense d'un amendement plutôt que le début du
 * débat. Un rang ne vaut que dans sa séance ; une prise d'une autre séance garde le lien du vote.
 */
export const seanceDeLaPriseHref = (
  scrutin: Pick<ScrutinDetail, "seance" | "id">,
  prise: Pick<InterventionScrutin, "seanceId" | "ordre">,
) =>
  scrutin.seance && prise.seanceId === scrutin.seance.uid && prise.ordre !== null
    ? seanceHref({ id: scrutin.id, seance: { uid: scrutin.seance.uid, rang: prise.ordre } })
    : seanceHref(scrutin);

/** Période du scrutin, pour les groupes de cette période (session au Sénat, législature sinon). */
const periodeQuery = (scrutin: ScrutinDetail): Record<string, string> =>
  scrutin.chambre === "senat"
    ? scrutin.session
      ? { session: scrutin.session }
      : {}
    : scrutin.legislature != null
      ? { legislature: String(scrutin.legislature) }
      : {};

/**
 * Noms reconnus dans « Vote demandé par » : les groupes de la période (fiche à cette période,
 * comme le récapitulatif des votes) et les votants du scrutin.
 */
const ciblesDemandeurs = (
  scrutin: ScrutinDetail,
  groupes: readonly GroupeClasse[],
): CibleDemandeur[] => {
  const periode = new URLSearchParams(periodeQuery(scrutin)).toString();
  const ciblesGroupes = groupes.flatMap((groupe) =>
    nomsDuGroupe(groupe).map((nom) => ({
      nom,
      href: `/groupes/${groupe.chambre}/${groupe.slug}${periode ? `?${periode}` : ""}`,
    })),
  );
  const votants = Object.values(scrutin.votesByPosition).flat();
  const ciblesVotants = votants.map(({ parlementaire }) => ({
    nom: `${parlementaire.prenom} ${parlementaire.nom}`,
    href: parlementaireHref(parlementaire.chambre, parlementaire.slug),
  }));
  return [...ciblesGroupes, ...ciblesVotants];
};

/** Un demandeur, ses groupes et parlementaires cités liés à leur fiche. */
const Demandeur = ({ texte, cibles }: { texte: string; cibles: readonly CibleDemandeur[] }) => (
  <>
    {segmenterDemandeur(texte, cibles).map((segment, index) =>
      segment.href ? (
        <Link key={index} href={segment.href}>
          {segment.texte}
        </Link>
      ) : (
        segment.texte
      ),
    )}
  </>
);

/**
 * Fiche signalétique d'un scrutin : date (et lien vers la séance), chambre, demandeurs,
 * type de vote, résultat officiel, thématiques et source officielle.
 */
export const ScrutinInfos = ({ scrutin }: { scrutin: ScrutinDetail }) => {
  const { Link: NavLink } = useNavigation();
  const statut = parseStatut(scrutin.sort);
  const adopte = estAdopte(scrutin.sort);
  const seance = seanceHref(scrutin);
  const periode = periodeScrutin(scrutin);
  const typeVote = scrutin.typeVote ? (TYPES_VOTE[scrutin.typeVote] ?? scrutin.typeVote) : null;
  const liste = scrutin.demandeurTexte ? demandeurs(scrutin.demandeurTexte) : [];
  // Groupes de la période, pour lier ceux que cite le demandeur ; sans réponse, le texte reste seul.
  const groupes = useApiQuery<ApiData<GroupeClasse[]>>(
    "/groupes",
    { chambre: scrutin.chambre, ...periodeQuery(scrutin) },
    { enabled: liste.length > 0 },
  );
  const cibles = liste.length > 0 ? ciblesDemandeurs(scrutin, groupes.data?.data ?? []) : [];

  return (
    <dl className={classes.infos}>
      <div>
        <dt>
          {seance
            ? scrutin.chambre === "senat"
              ? "Journée de séance"
              : "Séance publique"
            : "Date du scrutin"}
        </dt>
        <dd>
          {seance ? (
            <NavLink href={seance} className={classes.seance}>
              <Calendar aria-hidden="true" />
              <span>
                <time dateTime={scrutin.date}>{formatDateLongue(scrutin.date)}</time>
                <span className={classes.voirSeance}>
                  Voir ce vote dans la séance
                  <ArrowRight aria-hidden="true" />
                </span>
              </span>
            </NavLink>
          ) : (
            <span className={classes.date}>
              <Calendar aria-hidden="true" />
              <time dateTime={scrutin.date}>{formatDateLongue(scrutin.date)}</time>
            </span>
          )}
        </dd>
      </div>
      <div>
        <dt>Chambre</dt>
        <dd className={classes.chambre}>
          <ChambreBadge chambre={scrutin.chambre} size="sm" />
          {periode ? <span className="clair-visually-hidden">{periode}</span> : null}
        </dd>
      </div>
      {liste.length > 0 ? (
        <div>
          <dt>Vote demandé par</dt>
          <dd>
            {liste.length > 1 ? (
              <ul className={classes.demandeurs}>
                {liste.map((demandeur) => (
                  <li key={demandeur}>
                    <span>
                      <Demandeur texte={demandeur} cibles={cibles} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              liste.map((demandeur) => (
                <Demandeur key={demandeur} texte={demandeur} cibles={cibles} />
              ))
            )}
          </dd>
        </div>
      ) : null}
      {typeVote ? (
        <div>
          <dt>
            Type de vote
            <Aide label="type de vote" learnMoreHref="/comprendre/scrutin">
              Vote solennel : sur l'ensemble d'un texte. Ordinaire : sur un article ou amendement.
              Motion : procédure spécifique (censure, rejet...).
            </Aide>
          </dt>
          <dd className={classes.typeVote}>
            {typeVote}
            {(scrutin.importance ?? 0) >= 4 ? (
              <Badge tone="avertissement" size="sm">
                Important
                <span className="clair-visually-hidden"> · calculé par CLAIR</span>
              </Badge>
            ) : null}
          </dd>
        </div>
      ) : null}
      <div>
        <dt>
          Résultat du vote
          <Aide label="résultat du vote" learnMoreHref="/comprendre/scrutin">
            Adopté si les « pour » dépassent les « contre ». Abstentions et absences ne comptent pas
            dans les suffrages exprimés.
          </Aide>
        </dt>
        <dd>
          {statut ? (
            <span className={classes.resultat} data-adopte={adopte || undefined}>
              {adopte ? <CircleCheck aria-hidden="true" /> : <CircleX aria-hidden="true" />}
              {libelleSort(scrutin.sort)}
            </span>
          ) : (
            <Badge tone="neutre">{scrutin.sort}</Badge>
          )}
        </dd>
      </div>
      {scrutin.tags.length > 0 ? (
        <div>
          <dt>Thématiques</dt>
          <dd>
            <ul className={classes.tags}>
              {scrutin.tags.map((tag) => (
                <li key={tag}>
                  <NavLink
                    href={`/scrutins?tag=${encodeURIComponent(tag)}`}
                    className={classes.tag}
                  >
                    {tag}
                  </NavLink>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {scrutin.sourceUrl ? (
        <div>
          <dt className="clair-visually-hidden">Source officielle</dt>
          <dd>
            <a
              href={scrutin.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={classes.source}
            >
              <ExternalLink aria-hidden="true" />
              Voir sur {scrutin.chambre === "senat" ? "senat.fr" : "assemblee-nationale.fr"}
              <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
            </a>
          </dd>
        </div>
      ) : null}
    </dl>
  );
};
