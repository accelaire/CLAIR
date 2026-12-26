"use client";

import { ChevronDown, ScrollText } from "lucide-react";
import { type CSSProperties, Fragment, type ReactNode, useId, useState } from "react";
import type { Chambre } from "../../core/chambre-badge/ChambreBadge.tsx";
import { EmptyState } from "../../core/query-states/QueryStates.tsx";
import { Quand } from "../../lib/dates.tsx";
import { useNavigation } from "../../lib/navigation.tsx";
import { couleurGroupe } from "../groupe-badge/GroupeBadge.tsx";
import classes from "./MandatsTimeline.module.css";

/** Fonction exercée pendant un mandat (commission, groupe d'études, mission…). */
export type MandatFonction = {
  id: string;
  /** Qualité (« Présidente », « Membre ») ; « Membre » par défaut. */
  qualite?: string | null;
  /** Organe (« Commission des finances »). */
  organe: string;
  /** Page de l'organe : son nom devient un lien. */
  href?: string;
  /** Dates ISO ; sans fin, la fonction est en cours. */
  dateDebut: string;
  dateFin?: string | null;
};

/** Mandat parlementaire : une législature (Assemblée) ou une mandature (Sénat). */
export type Mandat = {
  id: string;
  /** Chambre du mandat, qui peut différer de celle de la fiche (député devenu sénateur). */
  chambre: Chambre;
  /** Période (« XVIIe législature », « Mandature 2023 »). */
  periode: string;
  /** Dates ISO ; sans fin, le mandat est en cours. */
  dateDebut: string;
  dateFin?: string | null;
  /** Groupe d'époque : celui du mandat, pas l'actuel. */
  groupe?: { sigle: string; nom: string; couleur?: string | null; href?: string } | null;
  /** Circonscription ou département d'élection. */
  circonscription?: string | null;
  fonctions?: MandatFonction[];
};

/**
 * Poste au Gouvernement ou présidence de la République : une entrée de la frise au même rang
 * qu'un mandat (un député nommé ministre cède son siège : ce n'est pas une fonction exercée
 * pendant son mandat).
 */
export type PosteGouvernemental = {
  id: string;
  /** Nature du poste, dite en texte dans l'entrée ; « gouvernement » par défaut. */
  nature?: "gouvernement" | "presidence";
  /** Libellé du poste (« Ministre · Armées », « Premier ministre »). */
  libelle: string;
  /** Dates ISO ; sans fin, le poste est en cours. */
  dateDebut: string;
  dateFin?: string | null;
  /**
   * Gouvernements du poste, du plus ancien au plus récent : « Gouvernement <nom> », ou
   * « Gouvernements A, B et C » pour un poste reconduit. Chacun mène à sa page s'il en a une.
   */
  gouvernements?: Array<{ nom: string; href?: string }>;
  /** Contenu ajouté sous l'entrée, par exemple le bilan du poste. */
  details?: ReactNode;
};

/** Mandat local en cours (maire, conseiller régional…), au même rang qu'un mandat parlementaire. */
export type MandatLocalFrise = {
  id: string;
  /** Fonction (« Maire de Nice », « Conseiller régional »). */
  fonction: string;
  /** Collectivité, quand la fonction ne la dit pas (« Occitanie »). */
  lieu?: string | null;
  /** Début de la période en cours ; inconnu, le mandat est placé en tête. */
  dateDebut?: string | null;
};

export type MandatsTimelineProps = {
  /** Mandats, dans n'importe quel ordre : ils sont affichés du plus récent au plus ancien. */
  mandats: Mandat[];
  /**
   * Postes au Gouvernement et présidence de la République, insérés dans la frise à leur date
   * parmi les mandats. Pastille carrée ; la nature du poste est dite aux lecteurs d'écran.
   */
  postes?: PosteGouvernemental[];
  /** Mandats locaux en cours, insérés dans la frise à leur date. */
  locaux?: MandatLocalFrise[];
  /** Fonctions sans mandat à qui les rattacher : elles suivent la frise. */
  fonctions?: MandatFonction[];
  /**
   * Accord de la fonction (« Députée », « Sénateur »), nommée quand la frise mêle les deux chambres
   * ou des mandats locaux.
   */
  sexe?: "F" | "M" | null;
  /** Titre du bloc. */
  title?: string;
  /** Niveau du titre dans la page. */
  headingLevel?: 2 | 3 | 4;
};

/** « juil. 2024 ». */
const moisCourt = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  year: "numeric",
  timeZone: "Europe/Paris",
});

const NATURES: Record<NonNullable<PosteGouvernemental["nature"]>, string> = {
  gouvernement: "Gouvernement",
  presidence: "Présidence de la République",
};

type CustomProperties = CSSProperties & Record<`--${string}`, string>;

const roleOf = (chambre: Chambre, sexe: MandatsTimelineProps["sexe"]) => {
  if (chambre === "assemblee") return sexe === "F" ? "Députée" : "Député";
  return sexe === "F" ? "Sénatrice" : "Sénateur";
};

/** « juil. 2024 → en cours » ; la flèche est dite « à » aux lecteurs d'écran. */
const Periode = ({ debut, fin }: { debut: string; fin?: string | null }) => (
  <span className={classes.dates}>
    <Quand iso={debut} format={moisCourt} /> <span aria-hidden="true">→</span>
    <span className="clair-visually-hidden">à</span>{" "}
    {fin ? <Quand iso={fin} format={moisCourt} /> : "en cours"}
  </span>
);

const FonctionItem = ({ fonction }: { fonction: MandatFonction }) => {
  const { Link } = useNavigation();
  return (
    <li className={classes.fonction}>
      <div className={classes.organe}>
        <p className={classes.qualite}>{fonction.qualite || "Membre"}</p>
        {fonction.href ? (
          <Link href={fonction.href} className={classes.lienOrgane}>
            {fonction.organe}
          </Link>
        ) : (
          <p className={classes.nomOrgane}>{fonction.organe}</p>
        )}
      </div>
      <div className={classes.bornes}>
        <p>
          <Quand iso={fonction.dateDebut} format={moisCourt} />
        </p>
        <p>{fonction.dateFin ? <Quand iso={fonction.dateFin} format={moisCourt} /> : "en cours"}</p>
      </div>
    </li>
  );
};

/** Fonctions en cours visibles avant « Voir N de plus ». */
const VISIBLES = 4;

/**
 * Fonctions d'un mandat. Mandat en cours : les quatre premières fonctions actives, puis les
 * terminées, repliées. Mandat passé : tout est replié, la frise reste lisible.
 */
const Fonctions = ({ fonctions, enCours }: { fonctions: MandatFonction[]; enCours: boolean }) => {
  const [toutes, setToutes] = useState(false);
  const [open, setOpen] = useState(false);
  const activesId = useId();
  const listId = useId();
  if (fonctions.length === 0) return null;
  const actives = enCours ? fonctions.filter((fonction) => !fonction.dateFin) : [];
  const repliees = enCours ? fonctions.filter((fonction) => fonction.dateFin) : fonctions;
  return (
    <div className={classes.fonctions}>
      {actives.length > 0 ? (
        <>
          <ul id={activesId} className={classes.fonctionList} aria-label="Fonctions en cours">
            {(toutes ? actives : actives.slice(0, VISIBLES)).map((fonction) => (
              <FonctionItem key={fonction.id} fonction={fonction} />
            ))}
          </ul>
          {actives.length > VISIBLES ? (
            <button
              type="button"
              className={classes.toggle}
              aria-expanded={toutes}
              aria-controls={activesId}
              onClick={() => setToutes((value) => !value)}
            >
              <ChevronDown className={classes.chevron} aria-hidden="true" />
              {toutes ? "Réduire" : `Voir ${actives.length - VISIBLES} de plus`}
            </button>
          ) : null}
        </>
      ) : null}
      {repliees.length > 0 ? (
        <>
          <button
            type="button"
            className={classes.toggle}
            data-anciennes={actives.length > 0 || undefined}
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronDown className={classes.chevron} aria-hidden="true" />
            {enCours ? "Anciennes fonctions" : "Fonctions"} ({repliees.length})
          </button>
          <ul id={listId} className={classes.fonctionList} data-repliees hidden={!open}>
            {repliees.map((fonction) => (
              <FonctionItem key={fonction.id} fonction={fonction} />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
};

/** Entrée d'un poste au Gouvernement ou d'une présidence : libellé, dates, gouvernement, bilan. */
const Poste = ({ poste }: { poste: PosteGouvernemental }) => {
  const { Link } = useNavigation();
  const { gouvernements = [] } = poste;
  const seul = gouvernements.length === 1;
  return (
    <li
      className={classes.entree}
      data-poste={poste.nature ?? "gouvernement"}
      data-current={!poste.dateFin || undefined}
    >
      <span className={classes.pastille} aria-hidden="true" />
      <div className={classes.contenu}>
        <p className={classes.heading}>
          <span className={classes.periode}>
            {poste.libelle}
            <span className="clair-visually-hidden">
              {" "}
              ({NATURES[poste.nature ?? "gouvernement"]})
            </span>
          </span>
          <Periode debut={poste.dateDebut} fin={poste.dateFin} />
        </p>
        {gouvernements.length > 0 ? (
          <p className={classes.gouvernements}>
            {seul ? null : "Gouvernements "}
            {gouvernements.map(({ nom, href }, rang) => {
              const libelle = seul ? `Gouvernement ${nom}` : nom;
              return (
                <Fragment key={nom}>
                  {rang === 0 ? null : rang === gouvernements.length - 1 ? " et " : ", "}
                  {href ? <Link href={href}>{libelle}</Link> : libelle}
                </Fragment>
              );
            })}
          </p>
        ) : null}
        {poste.details ? <div className={classes.details}>{poste.details}</div> : null}
      </div>
    </li>
  );
};

/** Mandat local : le répertoire ne donne que ceux en cours, avec le début de la période. */
const Local = ({ local }: { local: MandatLocalFrise }) => (
  <li className={classes.entree} data-local data-current>
    <span className={classes.pastille} aria-hidden="true" />
    <div className={classes.contenu}>
      <p className={classes.heading}>
        <span className={classes.periode}>{local.fonction}</span>
        {local.dateDebut ? (
          <Periode debut={local.dateDebut} />
        ) : (
          <span className={classes.dates}>en cours</span>
        )}
      </p>
      {local.lieu ? <p className={classes.meta}>{local.lieu}</p> : null}
    </div>
  </li>
);

const MandatItem = ({ mandat, role }: { mandat: Mandat; role: string | null }) => {
  const { Link } = useNavigation();
  const enCours = !mandat.dateFin;
  const style: CustomProperties | undefined = mandat.groupe
    ? { "--groupe-couleur": couleurGroupe(mandat.groupe.sigle, mandat.groupe.couleur) }
    : undefined;
  const groupe = mandat.groupe ? (
    <>
      <span className={classes.swatch} aria-hidden="true" />
      <span className="clair-visually-hidden">Groupe : </span>
      {mandat.groupe.sigle}
      {mandat.groupe.nom !== mandat.groupe.sigle ? (
        <span className="clair-visually-hidden"> ({mandat.groupe.nom})</span>
      ) : null}
    </>
  ) : null;
  return (
    <li className={classes.entree} style={style} data-current={enCours || undefined}>
      <span className={classes.pastille} aria-hidden="true" />
      <div className={classes.contenu}>
        <p className={classes.heading}>
          <span className={classes.periode}>
            {role ? `${role} · ` : null}
            {mandat.periode}
          </span>
          <Periode debut={mandat.dateDebut} fin={mandat.dateFin} />
        </p>
        {mandat.groupe || mandat.circonscription ? (
          <p className={classes.meta}>
            {mandat.groupe?.href ? (
              <Link href={mandat.groupe.href} className={classes.lien}>
                {groupe}
              </Link>
            ) : groupe ? (
              <span className={classes.lien}>{groupe}</span>
            ) : null}
            {mandat.circonscription ? <span>{mandat.circonscription}</span> : null}
          </p>
        ) : null}
      </div>
      <Fonctions fonctions={mandat.fonctions ?? []} enCours={enCours} />
    </li>
  );
};

/**
 * Frise des mandats d'un parlementaire, du plus récent au plus ancien : période, dates, groupe
 * d'époque (couleur toujours doublée du sigle), circonscription et fonctions exercées. Les postes
 * au Gouvernement (pastille carrée) et les mandats locaux (pastille creuse) s'insèrent à leur date.
 * La fonction (« Députée », « Sénateur ») est nommée quand la frise ne contient pas que des mandats
 * d'une même chambre. Reprend `MandatsBlock`, `EntreeParcours` et
 * `FonctionsMandat` de apps/web.
 */
export const MandatsTimeline = ({
  mandats,
  postes = [],
  locaux = [],
  fonctions = [],
  sexe,
  title = "Mandats",
  headingLevel = 2,
}: MandatsTimelineProps) => {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  // « XVe législature » et « Maire de Nice » se suivraient sans dire que l'une est un mandat de député.
  const nommer = locaux.length > 0 || new Set(mandats.map((mandat) => mandat.chambre)).size > 1;
  // Mandats, postes et mandats locaux dans une seule frise : les dates ISO (jour seul ou horodatage) se
  // comparent comme des chaînes.
  const entrees = [
    ...mandats.map((mandat) => ({ type: "mandat" as const, debut: mandat.dateDebut, mandat })),
    ...postes.map((poste) => ({ type: "poste" as const, debut: poste.dateDebut, poste })),
    // Sans date connue, un mandat local est quand même en cours : en tête.
    ...locaux.map((local) => ({ type: "local" as const, debut: local.dateDebut ?? "9999", local })),
  ].sort((a, b) => b.debut.localeCompare(a.debut));

  return (
    <section className={classes.root} aria-labelledby={titleId}>
      <div className={classes.entete}>
        <ScrollText className={classes.icone} aria-hidden="true" />
        <Heading id={titleId} className={classes.title}>
          {title}
        </Heading>
      </div>
      {entrees.length === 0 ? (
        fonctions.length === 0 ? (
          <EmptyState title="Aucun mandat connu" />
        ) : null
      ) : (
        <ol className={classes.frise} aria-labelledby={titleId}>
          {entrees.map((entree) =>
            entree.type === "poste" ? (
              <Poste key={`poste-${entree.poste.id}`} poste={entree.poste} />
            ) : entree.type === "local" ? (
              <Local key={`local-${entree.local.id}`} local={entree.local} />
            ) : (
              <MandatItem
                key={entree.mandat.id}
                mandat={entree.mandat}
                role={nommer ? roleOf(entree.mandat.chambre, sexe) : null}
              />
            ),
          )}
        </ol>
      )}
      <Fonctions fonctions={fonctions} enCours />
    </section>
  );
};
