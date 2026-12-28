"use client";

import { type AmendementDuDossier, libelleAlinea, type SeanceAmendement } from "@clair/data";
import { SortAmendement, useNavigation } from "@clair/ui";
import { ChevronDown, CornerDownRight } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useListeContinue } from "../liste-continue/useListeContinue.ts";
import {
  CitationsDuJumeau,
  JumeauxCitants,
  useOrigineDuTexte,
} from "../origine-texte/OrigineDuTexte.tsx";
import { amendementHref } from "../origine-texte/origine-texte.ts";
import { scrutinHref } from "../scrutins.ts";
import classes from "./AmendementSeance.module.css";
import {
  deLAuteur,
  type ListeLiee,
  pastillesDeSeance,
  premierAuteur,
} from "./amendement-seance.ts";

/** Un amendement servi par l'API, avec ce qu'elle dit de lui en séance. */
export type AmendementEnSeance = SeanceAmendement & {
  id: string;
  uid: string;
  chambre?: string | null;
};

/** « Sous-amendement à l'amendement n°662 de M. X », vers l'amendement si son dossier est connu. */
export const SousAmendementDe = ({
  amendement,
  dossierUid,
}: {
  amendement: SeanceAmendement;
  dossierUid?: string | null;
}) => {
  const { Link } = useNavigation();
  const parent = amendement.amendementParent;
  if (!parent) return null;
  const auteur = premierAuteur(parent.auteurLibelle);
  const libelle = `l'amendement n°${parent.numero}${auteur ? ` ${deLAuteur(auteur)}` : ""}`;
  return (
    <p className={classes.parent}>
      <CornerDownRight aria-hidden="true" />
      <span>
        Sous-amendement à{" "}
        {dossierUid ? (
          <Link href={amendementHref(dossierUid, parent.uid)} className={classes.lien}>
            {libelle}
          </Link>
        ) : (
          libelle
        )}
      </span>
    </p>
  );
};

/** Requête des amendements liés : un identifiant de discussion ne vaut que dans une chambre. */
const requeteDe = (liste: Exclude<ListeLiee, "jumeaux">, a: AmendementEnSeance) => {
  if (liste === "sous") return { parentId: a.id };
  return liste === "commune"
    ? { discussionCommune: a.idDiscussionCommune, chambre: a.chambre }
    : { discussionIdentique: a.idDiscussionIdentique, chambre: a.chambre };
};

const LIMITE = 100;

const Message = ({ children }: { children: ReactNode }) => (
  <p className={classes.message} role="status">
    {children}
  </p>
);

/** Liste dépliée : chaque amendement mène à sa carte dans le dossier, et à son vote s'il en a un. */
const AmendementsLies = ({
  dossierUid,
  liste: type,
  amendement,
}: {
  dossierUid: string;
  liste: Exclude<ListeLiee, "jumeaux">;
  amendement: AmendementEnSeance;
}) => {
  const { Link } = useNavigation();
  const avecJumeaux = type === "identique" && (amendement.jumeauxCitantsCount ?? 0) > 0;
  const origine = useOrigineDuTexte(amendement.uid, avecJumeaux);
  const liste = useListeContinue<AmendementDuDossier>(
    `/dossiers/${encodeURIComponent(dossierUid)}/amendements`,
    { ...requeteDe(type, amendement), limit: LIMITE, page: 1 },
  );
  if (liste.enAttente) return <Message>Chargement…</Message>;
  if (liste.enErreur || liste.elements.length === 0) return <Message>Liste indisponible.</Message>;

  const reste = liste.total - liste.elements.length;
  const jumeaux = new Map(
    (avecJumeaux ? (origine.data?.data.jumeauxCitants ?? []) : []).map((j) => [j.uid, j.sources]),
  );
  const citants = liste.elements.filter((a) => jumeaux.has(a.uid)).length;
  const ailleurs = [...jumeaux.keys()].filter((uid) => !liste.elements.some((a) => a.uid === uid));
  return (
    <>
      {citants > 0 && reste <= 0 ? (
        <p className={classes.citants}>
          {citants} des {liste.total} amendements identiques {citants > 1 ? "citent" : "cite"} une
          source.
        </p>
      ) : null}
      <ul className={classes.liste}>
        {liste.elements.map((a) => {
          const lui = a.id === amendement.id;
          const visee = [a.articleVise, libelleAlinea(a)].filter(Boolean).join(", ");
          const auteur = premierAuteur(a.auteurLibelle);
          const sources = jumeaux.get(a.uid);
          const description = (
            <>
              <span className={classes.numero}>n°{a.numero}</span>
              {lui ? <span className={classes.visee}>(celui-ci)</span> : null}
              {visee ? <span className={classes.visee}>{visee}</span> : null}
              {auteur ? <span className={classes.auteur}>{auteur}</span> : null}
            </>
          );
          return (
            <li key={a.id} className={classes.ligne} data-lui={lui || undefined}>
              {lui ? (
                <div className={classes.description}>{description}</div>
              ) : (
                <Link href={amendementHref(dossierUid, a.uid)} className={classes.description}>
                  {description}
                </Link>
              )}
              <div className={classes.issue}>
                {a.scrutins.map((scrutin) => (
                  <Link key={scrutin.id} href={scrutinHref(scrutin)} className={classes.vote}>
                    vote n°{scrutin.numero}
                  </Link>
                ))}
                <SortAmendement sort={a.sort} />
              </div>
              {sources ? (
                <div className={classes.sources}>
                  <CitationsDuJumeau sources={sources} />
                </div>
              ) : null}
            </li>
          );
        })}
        {reste > 0 ? (
          <li className={classes.ligne}>
            <button
              type="button"
              className={classes.plus}
              disabled={liste.suite.prochaine === null || liste.suite.enCours}
              onClick={liste.suite.charger}
            >
              {liste.suite.enCours
                ? "Chargement…"
                : `Afficher les ${Math.min(reste, LIMITE)} suivants (${reste} restant${reste > 1 ? "s" : ""})`}
            </button>
          </li>
        ) : null}
      </ul>
      {ailleurs.length > 0 && reste <= 0 ? (
        <>
          <p className={classes.ailleurs}>Même texte, hors de ce groupe :</p>
          <JumeauxCitants uid={amendement.uid} seulement={ailleurs} />
        </>
      ) : null}
    </>
  );
};

/**
 * Pastilles d'un amendement en séance, chacune dépliant sa liste : sous-amendements, discussion
 * commune, amendements identiques, et jumeaux dont l'auteur cite une source. Les listes se chargent
 * à l'ouverture, depuis le dossier ; sans dossier connu, les pastilles restent du texte. Reprend
 * `DiscussionsEtSousAmendements` de apps/web.
 */
export const DiscussionsEtSousAmendements = ({
  amendement,
  dossierUid,
  enTete,
}: {
  amendement: AmendementEnSeance;
  dossierUid?: string | null;
  /** En tête de la rangée : la mention « Sous-amendement à… » sur la page d'un vote. */
  enTete?: ReactNode;
}) => {
  const [ouverte, setOuverte] = useState<ListeLiee | null>(null);
  const id = useId();
  const pastilles = pastillesDeSeance(amendement);
  if (pastilles.length === 0 && !enTete) return null;
  return (
    <div className={classes.seance}>
      <div className={classes.rangee}>
        {enTete}
        {pastilles.map(({ cle, libelle, titre }) =>
          dossierUid || cle === "jumeaux" ? (
            <button
              key={cle}
              type="button"
              title={titre}
              className={classes.pastille}
              aria-expanded={ouverte === cle}
              aria-controls={ouverte === cle ? id : undefined}
              onClick={() => setOuverte(ouverte === cle ? null : cle)}
            >
              {libelle}
              <ChevronDown aria-hidden="true" />
            </button>
          ) : (
            <span key={cle} title={titre} className={classes.pastille}>
              {libelle}
            </span>
          ),
        )}
      </div>
      {ouverte ? (
        <div id={id}>
          {ouverte === "jumeaux" ? (
            <JumeauxCitants uid={amendement.uid} />
          ) : dossierUid ? (
            <AmendementsLies
              key={ouverte}
              dossierUid={dossierUid}
              liste={ouverte}
              amendement={amendement}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
