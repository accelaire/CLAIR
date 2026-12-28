"use client";

import {
  NON_CLASSE_EXPLICATION,
  nonClasse,
  type ParlementaireListItem,
  presenceDe,
} from "@clair/data";
import { couleurGroupe, Link, ShareButton } from "@clair/ui";
import { ArrowDown, ArrowUp, Users } from "lucide-react";
import { type CSSProperties, useEffect, useRef } from "react";
import { formatNombre } from "../groupes-liste/format.ts";
import type { ClassementsParams, CritereParlementaire, Ordre } from "./params.ts";
import classes from "./TableauClassement.module.css";

export type Statistique = Exclude<CritereParlementaire, "nom">;

/** « 98% », écrit comme dans apps/web. */
export const formatTaux = (valeur: number) => `${valeur}%`;

export const CRITERES: Record<
  Statistique,
  { label: string; court: string; format: (valeur: number) => string }
> = {
  presence: { label: "Présence", court: "Prés.", format: formatTaux },
  loyaute: { label: "Loyauté", court: "Loy.", format: formatTaux },
  amendements: { label: "Amendements", court: "Amend.", format: formatNombre },
  interventions: { label: "Interventions", court: "Interv.", format: formatNombre },
};
const COLONNES: Statistique[] = ["presence", "loyaute", "amendements", "interventions"];

/**
 * Valeur affichée : celle sur laquelle l'API trie. Au Sénat, la présence est celle des votes
 * solennels (#108) ; le taux tous scrutins compte des bulletins déposés par le groupe.
 */
export const valeurDe = (item: ParlementaireListItem, critere: Statistique) =>
  critere === "presence" ? presenceDe(item.chambre, item.stats) : (item.stats?.[critere] ?? null);

export const ficheHref = (item: ParlementaireListItem) =>
  `${item.chambre === "assemblee" ? "/deputes" : "/senateurs"}/${item.slug}`;

/** Lien vers la vue filtrée, l'élu mis en avant à son rang. */
const partageHref = (params: ClassementsParams, slug: string, rang: number) => {
  const query = new URLSearchParams({
    tab: "parlementaires",
    sort: params.sort,
    order: params.order,
  });
  if (params.chambre) query.set("chambre", params.chambre);
  if (params.periode !== "mandat") query.set("periode", params.periode);
  if (params.groupe) query.set("groupe", params.groupe);
  query.set("highlight", slug);
  query.set("rank", String(rang));
  return `/classements?${query}`;
};

const niveau = (valeur: number) => (valeur >= 70 ? "haut" : valeur >= 40 ? "moyen" : "bas");

const Photo = ({ url }: { url: string | null }) => (
  <span className={classes.photo} aria-hidden="true">
    {url ? <img src={url} alt="" loading="lazy" /> : <Users />}
  </span>
);

/** Rang, ou « n.c. » : sous 50 scrutins, un taux ne se compare pas. */
const Rang = ({ item, rang, tri }: { item: ParlementaireListItem; rang: number; tri: string }) =>
  nonClasse(item.chambre, item.stats, tri) ? (
    <span className={classes.nonClasse} title={NON_CLASSE_EXPLICATION}>
      <span aria-hidden="true">n.c.</span>
      <span className="clair-visually-hidden">{NON_CLASSE_EXPLICATION}</span>
    </span>
  ) : (
    rang
  );

const Groupe = ({ groupe }: { groupe: ParlementaireListItem["groupe"] }) => (
  <span className={classes.groupe} title={groupe?.nomComplet ?? undefined}>
    <span
      className={classes.pastille}
      style={
        { "--groupe-couleur": couleurGroupe(groupe?.nom ?? "NI", groupe?.couleur) } as CSSProperties
      }
      aria-hidden="true"
    />
    <span className={classes.groupeNom}>{groupe?.nom ?? "NI"}</span>
  </span>
);

type TableauClassementProps = {
  items: ParlementaireListItem[];
  params: ClassementsParams;
  /** Rang de la première ligne. */
  premierRang: number;
  caption: string;
  onSort: (sort: Statistique, order: Ordre) => void;
};

/**
 * Classement des parlementaires : tableau sur grand écran, cartes sur mobile, comme
 * `ClassementsTable` de apps/web. L'élu mis en avant est amené au milieu de l'écran.
 */
export const TableauClassement = ({
  items,
  params,
  premierRang,
  caption,
  onSort,
}: TableauClassementProps) => {
  const ligne = useRef<HTMLTableRowElement>(null);
  const carte = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!params.highlight) return;
    const visible = [carte.current, ligne.current].find((element) => element?.offsetParent);
    const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    visible?.scrollIntoView({ behavior: doux ? "smooth" : "auto", block: "center" });
  }, [params.highlight, items]);

  const critere = params.sort === "nom" ? null : params.sort;

  return (
    <>
      <div className={classes.cadre}>
        <table className={classes.tableau}>
          <caption className="clair-visually-hidden">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className={classes.colonneRang}>
                <span aria-hidden="true">#</span>
                <span className="clair-visually-hidden">Rang</span>
              </th>
              <th scope="col">Parlementaire</th>
              <th scope="col">Groupe</th>
              {COLONNES.map((cle) => {
                const actif = params.sort === cle;
                const Icon = actif && params.order === "asc" ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={cle}
                    scope="col"
                    className={classes.nombre}
                    aria-sort={
                      actif ? (params.order === "asc" ? "ascending" : "descending") : undefined
                    }
                  >
                    <button
                      type="button"
                      className={classes.tri}
                      data-actif={actif || undefined}
                      onClick={() => onSort(cle, actif && params.order === "desc" ? "asc" : "desc")}
                    >
                      {CRITERES[cle].label}
                      {cle === "presence" && params.chambre === "senat" ? (
                        <span className="clair-visually-hidden"> (votes solennels)</span>
                      ) : null}
                      <Icon aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
              <th scope="col" className={classes.colonnePartage}>
                <span className="clair-visually-hidden">Partager</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => {
              const nom = `${item.prenom} ${item.nom}`;
              const enAvant = item.slug === params.highlight;
              return (
                <tr
                  key={item.id}
                  ref={enAvant ? ligne : undefined}
                  data-en-avant={enAvant || undefined}
                >
                  <td className={classes.rang}>
                    <Rang item={item} rang={premierRang + index} tri={params.sort} />
                  </td>
                  <th scope="row">
                    <Link href={ficheHref(item)} className={classes.nom}>
                      <Photo url={item.photoUrl} />
                      {nom}
                    </Link>
                    {enAvant ? <span className="clair-visually-hidden">Mis en avant</span> : null}
                  </th>
                  <td>
                    <Groupe groupe={item.groupe} />
                  </td>
                  {COLONNES.map((cle) => {
                    const valeur = valeurDe(item, cle);
                    const taux = cle === "presence" || cle === "loyaute";
                    return (
                      <td
                        key={cle}
                        className={classes.nombre}
                        data-actif={params.sort === cle || undefined}
                      >
                        {valeur === null ? (
                          <span className={classes.absent}>—</span>
                        ) : taux ? (
                          <span className={classes.taux}>
                            <span className={classes.jauge} aria-hidden="true">
                              <span
                                data-niveau={niveau(valeur)}
                                style={{ width: `${Math.min(100, valeur)}%` }}
                              />
                            </span>
                            {CRITERES[cle].format(valeur)}
                          </span>
                        ) : (
                          CRITERES[cle].format(valeur)
                        )}
                      </td>
                    );
                  })}
                  <td className={classes.partage}>
                    <ShareButton
                      iconOnly
                      bare
                      label={`Partager le rang de ${nom}`}
                      url={partageHref(params, item.slug, premierRang + index)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ol className={classes.cartes} aria-label={caption} start={premierRang}>
        {items.map((item, index) => {
          const nom = `${item.prenom} ${item.nom}`;
          const enAvant = item.slug === params.highlight;
          const valeur = critere ? valeurDe(item, critere) : null;
          return (
            <li
              key={item.id}
              ref={enAvant ? carte : undefined}
              className={classes.carte}
              data-en-avant={enAvant || undefined}
            >
              <span className={classes.carteRang}>
                <Rang item={item} rang={premierRang + index} tri={params.sort} />
              </span>
              <Photo url={item.photoUrl} />
              <span className={classes.identite}>
                <Link href={ficheHref(item)} className={classes.carteNom}>
                  {nom}
                </Link>
                {enAvant ? <span className="clair-visually-hidden">Mis en avant</span> : null}
                <Groupe groupe={item.groupe} />
              </span>
              {critere && valeur !== null ? (
                <span className={classes.valeur}>
                  <span className={classes.chiffre}>{CRITERES[critere].format(valeur)}</span>
                  <span className={classes.libelle} aria-hidden="true">
                    {CRITERES[critere].court}
                  </span>
                  <span className="clair-visually-hidden">{CRITERES[critere].label}</span>
                </span>
              ) : (
                <span className={classes.absent}>—</span>
              )}
              <span className={classes.cartePartage}>
                <ShareButton
                  iconOnly
                  bare
                  label={`Partager le rang de ${nom}`}
                  url={partageHref(params, item.slug, premierRang + index)}
                />
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
};
