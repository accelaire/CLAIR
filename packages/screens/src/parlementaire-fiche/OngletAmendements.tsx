"use client";

import {
  type AmendementParlementaire,
  type AmendementsDuDossier,
  type ListesFiche,
  libelleAlinea,
  type PageAmendementsParDossier,
} from "@clair/data";
import { AmendementCard, SortAmendement } from "@clair/ui";
import { ChevronDown, Vote } from "lucide-react";
import { useState } from "react";
import { DiscussionsEtSousAmendements } from "../shared/amendement-seance/AmendementSeance.tsx";
import { dossierTitreCourtLisible } from "../shared/fiche/titres.ts";
import { BoutonFiltre } from "../shared/filtres/BoutonFiltre.tsx";
import { OrigineDuTexte } from "../shared/origine-texte/OrigineDuTexte.tsx";
import { amendementHref } from "../shared/origine-texte/origine-texte.ts";
import { formatNombre, scrutinHref } from "../shared/parlementaires/chambre.ts";
import { jourCourt, pluriel } from "../shared/reunions/reunions.ts";
import { BarreEmpilee, BlocDossier, ListeDuBloc } from "./BlocDossier.tsx";
import { ListeOnglet } from "./ListeOnglet.tsx";
import classes from "./OngletAmendements.module.css";
import { FiltreListe, FiltresOnglet, type OngletProps } from "./OngletCommun.tsx";
import communs from "./Onglets.module.css";
import { amendementsQueryOf, type RoleAmendement, roleParDefaut } from "./params.ts";

/** « déposés », « cosigné » : le rôle, accordé. */
const libelleRole = (role: RoleAmendement, nombre: number) =>
  `${role === "depose" ? "déposé" : "cosigné"}${nombre > 1 ? "s" : ""}`;

/** Familles de sort de l'API, dans l'ordre de la barre. */
const FAMILLES = [
  { cle: "adopte", un: "adopté", plusieurs: "adoptés" },
  { cle: "rejete", un: "rejeté", plusieurs: "rejetés" },
  { cle: "non_vote", un: "non mis aux voix", plusieurs: "non mis aux voix" },
  { cle: "attente", un: "en attente", plusieurs: "en attente" },
] as const;

/** L'auteur est l'élu de la fiche ; dans un bloc, le dossier est déjà nommé. */
const Carte = ({
  amendement,
  avecDossier = false,
}: {
  amendement: AmendementParlementaire;
  avecDossier?: boolean;
}) => {
  const { dossier, amendementParent: parent } = amendement;
  return (
    <AmendementCard
      amendement={amendement}
      showAuteur={false}
      parentHref={dossier && parent ? amendementHref(dossier.uid, parent.uid) : undefined}
      origine={<OrigineDuTexte amendement={amendement} />}
      seance={<DiscussionsEtSousAmendements amendement={amendement} dossierUid={dossier?.uid} />}
      scrutins={amendement.scrutins.map((scrutin) => ({
        numero: scrutin.numero,
        href: scrutinHref(scrutin),
      }))}
      dossier={
        avecDossier && dossier
          ? {
              label: dossierTitreCourtLisible(dossier.titreCourt) ?? dossier.titre,
              href: amendementHref(dossier.uid, amendement.uid),
            }
          : null
      }
    />
  );
};

/** Texte d'un fragment HTML, sur une ligne (rendu en texte par React, jamais injecté). */
const apercuDe = (dispositif: string) =>
  dispositif
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Une ligne par amendement ; elle s'ouvre sur la carte complète, à sa place. */
const LigneAmendement = ({ amendement }: { amendement: AmendementParlementaire }) => {
  const [ouverte, setOuverte] = useState(false);
  if (ouverte) {
    return (
      <div className={classes.ouverte}>
        <button
          type="button"
          className={classes.replier}
          aria-expanded="true"
          onClick={() => setOuverte(false)}
        >
          <ChevronDown aria-hidden="true" />
          Replier
          <span className="clair-visually-hidden"> l'amendement n° {amendement.numero}</span>
        </button>
        <Carte amendement={amendement} />
      </div>
    );
  }
  const visee = [amendement.articleVise, libelleAlinea(amendement)].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      className={classes.ligne}
      aria-expanded="false"
      onClick={() => setOuverte(true)}
    >
      <span className={classes.corps}>
        <span className={classes.titre}>
          <span className={classes.numero}>n°{amendement.numero}</span>
          {visee ? <span className={classes.visee}> · {visee}</span> : null}
        </span>
        {amendement.dispositif ? (
          <span className={classes.apercu}>{apercuDe(amendement.dispositif)}</span>
        ) : null}
      </span>
      <SortAmendement sort={amendement.sort} />
    </button>
  );
};

const AmendementsDuBloc = ({
  groupe,
  path,
  query,
}: {
  groupe: AmendementsDuDossier;
  path: string;
  query: Record<string, string>;
}) => {
  const { nbAmendements, sorts, dernierDepot } = groupe;
  return (
    <BlocDossier
      dossier={groupe.dossier}
      sansDossier="Sans dossier rattaché"
      volume={`${pluriel(nbAmendements, "amendement")}${
        dernierDepot ? ` · dernier dépôt le ${jourCourt(dernierDepot)}` : ""
      }`}
      repartition={
        <>
          <BarreEmpilee
            total={nbAmendements}
            parts={FAMILLES.map(({ cle }) => ({ teinte: cle, nombre: sorts[cle] }))}
          />
          <p className={classes.legende}>
            {FAMILLES.filter(({ cle }) => sorts[cle] > 0).map(({ cle, un, plusieurs }) => (
              <span key={cle}>
                <span className={classes.pastille} data-teinte={cle} aria-hidden="true" />
                {sorts[cle]} {sorts[cle] > 1 ? plusieurs : un}
              </span>
            ))}
          </p>
        </>
      }
      lienDossier="Voir le dossier et tous ses amendements"
    >
      <ListeDuBloc<AmendementParlementaire>
        path={path}
        query={{ ...query, dossier: groupe.dossier?.uid ?? "aucun" }}
        parPage={20}
        vide="Aucun amendement."
        renderItem={(amendement) => <LigneAmendement amendement={amendement} />}
      />
    </BlocDossier>
  );
};

/** Onglet « Amendements » : déposés ou cosignés, par dossier ou du plus récent au plus ancien. */
export const OngletAmendements = ({
  chemin,
  slug,
  filtres,
  changer,
  pageHref,
  dateMin,
  deuxChambres,
  listes,
}: OngletProps & { listes?: ListesFiche }) => {
  const parDefaut = roleParDefaut(listes);
  const role = filtres.role || parDefaut;
  const path = `${chemin}/${encodeURIComponent(slug)}/amendements`;
  const { page = "1", ...filtresApi } = amendementsQueryOf({ ...filtres, role });
  const query = { ...filtresApi, page };
  // Compte de la pastille du filtre actif, connu de la liste chronologique (comme l'actuel).
  const [total, setTotal] = useState(0);
  const vide = `Aucun amendement ${libelleRole(role, 1)} pour cette période.`;
  // `amendements` compte les deux rôles : la différence est le nombre de cosignés.
  const deposes = listes?.amendementsDeposes;
  const cosignes = listes ? listes.amendements - listes.amendementsDeposes : undefined;
  const avecCompte = (libelle: string, nombre: number | undefined) =>
    nombre === undefined ? libelle : `${libelle} (${formatNombre(nombre)})`;
  return (
    <div className={communs.onglet} data-cartes={filtres.vue === "chrono" || undefined}>
      <FiltresOnglet
        filtres={filtres}
        changer={changer}
        dateMin={dateMin}
        deuxChambres={deuxChambres}
        avecVue
        actifs={(role !== parDefaut ? 1 : 0) + (filtres.votesPublics ? 1 : 0)}
        effacer={{ role: "", votesPublics: false }}
        avant={
          <FiltreListe<RoleAmendement>
            label="Amendements déposés ou cosignés"
            value={role}
            onChange={(choix) => changer({ role: choix === parDefaut ? "" : choix })}
            options={[
              {
                value: "depose",
                label: avecCompte("Déposés", deposes),
                disabled: deposes === 0,
              },
              {
                value: "cosigne",
                label: avecCompte("Cosignés", cosignes),
                disabled: cosignes === 0,
              },
            ]}
          />
        }
      >
        <BoutonFiltre
          actif={filtres.votesPublics}
          ton="indigo"
          icone={<Vote aria-hidden="true" />}
          compte={filtres.votesPublics && filtres.vue === "chrono" && total > 0 ? total : undefined}
          onClick={() => changer({ votesPublics: !filtres.votesPublics })}
        >
          Votes publics
        </BoutonFiltre>
      </FiltresOnglet>
      {filtres.vue === "dossier" ? (
        <ListeOnglet<AmendementsDuDossier, PageAmendementsParDossier>
          path={`${path}/dossiers`}
          query={query}
          nom="dossiers"
          vide={vide}
          pageHref={pageHref}
          cle={(groupe) => groupe.dossier?.uid ?? "aucun"}
          resume={({ meta }) =>
            `${pluriel(meta.totalAmendements, "amendement")} ${libelleRole(role, meta.totalAmendements)} sur ${pluriel(meta.totalDossiers, "dossier")}`
          }
          renderItem={(groupe) => (
            <AmendementsDuBloc groupe={groupe} path={path} query={filtresApi} />
          )}
        />
      ) : (
        <ListeOnglet<AmendementParlementaire>
          path={path}
          query={query}
          nom="amendements"
          vide={vide}
          pageHref={pageHref}
          onTotal={setTotal}
          renderItem={(amendement) => <Carte amendement={amendement} avecDossier />}
        />
      )}
    </div>
  );
};
