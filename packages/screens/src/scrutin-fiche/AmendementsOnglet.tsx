"use client";

import { type AmendementScrutin, libelleAlinea, type ScrutinDetail } from "@clair/data";
import { TexteAmendement, useNavigation } from "@clair/ui";
import { ArrowRight, ChevronDown, Landmark, MessageSquare } from "lucide-react";
import { useId, useState } from "react";
import {
  DiscussionsEtSousAmendements,
  SousAmendementDe,
} from "../shared/amendement-seance/AmendementSeance.tsx";
import { OrigineDuTexte } from "../shared/origine-texte/OrigineDuTexte.tsx";
import { amendementHref } from "../shared/origine-texte/origine-texte.ts";
import classes from "./AmendementsOnglet.module.css";
import { Intervention } from "./Intervention.tsx";
import { seanceDeLaPriseHref } from "./ScrutinInfos.tsx";

const signataires = (libelle: string) =>
  libelle
    .split(/,\s*|\s+et\s+/u)
    .map((nom) => nom.trim())
    .filter(Boolean);

/** « Camille Exemple et 3 cosignataires » ; deux noms au plus : la liste telle quelle. */
const auteurCourt = (libelle: string) => {
  const noms = signataires(libelle);
  if (noms.length <= 2) return libelle;
  return `${noms[0]} et ${noms.length - 1} cosignataires`;
};

type AmendementItemProps = {
  amendement: AmendementScrutin;
  scrutin: ScrutinDetail;
  debatHref?: string | null;
};

const AmendementItem = ({ amendement, scrutin, debatHref }: AmendementItemProps) => {
  const { Link } = useNavigation();
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const dossierUid = amendement.dossier?.uid ?? scrutin.dossier?.uid;
  const { defense } = amendement;
  // La défense mène à elle-même, pas au début du débat.
  const seance = defense ? seanceDeLaPriseHref(scrutin, defense) : null;
  const visee = [amendement.articleVise, libelleAlinea(amendement)].filter(Boolean).join(", ");
  const { auteurLibelle, dispositif, exposeSommaire } = amendement;
  return (
    <li className={classes.amendement}>
      <div className={classes.entete}>
        <div className={classes.identite}>
          <h3 className={classes.numero}>Amendement n°{amendement.numero}</h3>
          {visee ? <span className={classes.visee}>{visee}</span> : null}
          {auteurLibelle ? (
            <p className={classes.auteur}>par {auteurCourt(auteurLibelle)}</p>
          ) : null}
        </div>
        <button
          type="button"
          className={classes.bascule}
          aria-expanded={ouvert}
          aria-controls={id}
          onClick={() => setOuvert((valeur) => !valeur)}
        >
          {ouvert ? "Replier" : "Lire le texte"}
          <span className="clair-visually-hidden"> de l'amendement n°{amendement.numero}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
      <div className={classes.contexte}>
        <DiscussionsEtSousAmendements
          amendement={amendement}
          dossierUid={dossierUid}
          enTete={
            amendement.amendementParent ? (
              <SousAmendementDe amendement={amendement} dossierUid={dossierUid} />
            ) : null
          }
        />
        {defense ? (
          <section
            className={classes.defense}
            aria-label={`Défense de l'amendement n° ${amendement.numero} en séance`}
          >
            <p className={classes.defenseTitre}>Défendu en séance</p>
            <Intervention intervention={defense} chambre={scrutin.chambre} encadree>
              {debatHref || seance ? (
                <p className={classes.defenseLiens}>
                  {debatHref ? (
                    <Link href={debatHref} className={classes.lien}>
                      <MessageSquare aria-hidden="true" />
                      Lire le débat de ce vote
                    </Link>
                  ) : null}
                  {seance ? (
                    <Link href={seance} className={classes.lien}>
                      <Landmark aria-hidden="true" />
                      Voir dans la séance
                    </Link>
                  ) : null}
                </p>
              ) : null}
            </Intervention>
          </section>
        ) : null}
        <OrigineDuTexte amendement={amendement} />
      </div>
      <div id={id} hidden={!ouvert} className={classes.contenu}>
        {ouvert ? (
          <>
            {dossierUid ? (
              <Link
                href={amendementHref(dossierUid, amendement.uid)}
                className={classes.lienDossier}
              >
                Voir l'amendement dans son dossier
                <ArrowRight aria-hidden="true" />
              </Link>
            ) : null}
            {!dispositif && !exposeSommaire ? (
              <p className={classes.sansTexte}>Texte non disponible</p>
            ) : null}
            {dispositif ? (
              <section className={classes.dispositifBloc}>
                <h4 className={classes.intitule}>
                  Texte de l'amendement<span> · la modification proposée</span>
                </h4>
                <div className={classes.dispositif}>
                  <TexteAmendement texte={dispositif} renvois={amendement.renvois} replie={false} />
                </div>
              </section>
            ) : null}
            {exposeSommaire ? (
              <section className={classes.expose}>
                <h4 className={classes.intitule}>
                  Exposé sommaire<span> · les raisons données par ses auteurs</span>
                </h4>
                <TexteAmendement
                  texte={exposeSommaire}
                  renvois={amendement.renvoisExpose}
                  replie={false}
                />
              </section>
            ) : null}
            {auteurLibelle && signataires(auteurLibelle).length > 2 ? (
              <section className={`${classes.expose} ${classes.signatairesBloc}`}>
                <h4 className={classes.intitule}>Signataires</h4>
                <p className={classes.signataires}>{auteurLibelle}</p>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </li>
  );
};

/**
 * Onglet « Amendements » : les amendements mis aux voix par ce scrutin, dont le texte se déplie,
 * avec leur défense en séance quand elle est connue (c'est la parole de l'auteur sur ce qu'il
 * demande), et les liens « Lire le débat de ce vote » et « Voir dans la séance ».
 */
export const AmendementsOnglet = ({
  scrutin,
  debatHref,
}: {
  scrutin: ScrutinDetail;
  /** Onglet des débats de ce scrutin, s'il en a. */
  debatHref?: string | null;
}) => (
  <ul className={classes.liste}>
    {scrutin.amendements.map((amendement) => (
      <AmendementItem
        key={amendement.id}
        amendement={amendement}
        scrutin={scrutin}
        debatHref={debatHref}
      />
    ))}
  </ul>
);
