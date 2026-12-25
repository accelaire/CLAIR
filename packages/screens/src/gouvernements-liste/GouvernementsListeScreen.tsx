"use client";

import { useApiQuery } from "@clair/api-client";
import type { GouvernementResume, GouvernementsReponse } from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  LoadingState,
  useNavigation,
} from "@clair/ui";
import { Gavel, Landmark, Users } from "lucide-react";
import { slugsDemandes } from "../shared/comparaison/comparer.ts";
import {
  BandeauComparaison,
  BarreComparaison,
  BoutonComparaison,
  CarteACocher,
  type EtatComparaison,
  useModeComparaison,
} from "../shared/comparaison/ModeComparaison.tsx";
import { EnTeteIcone } from "../shared/EnTeteIcone.tsx";
import {
  dateLongue,
  de,
  duree,
  jourAParis,
  joursEntre,
  lienPersonne,
  nombre,
  nomPersonne,
  photoDe,
  qualitePremierMinistre,
} from "../shared/gouvernements/gouvernements.ts";
import {
  LigneSources,
  SOURCE_ASSEMBLEE,
  SOURCE_HISTORIQUE,
} from "../shared/gouvernements/LigneSources.tsx";
import { Portrait } from "../shared/gouvernements/Portrait.tsx";
import { useMaintenant } from "../shared/maintenant.ts";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./GouvernementsListeScreen.module.css";

export type GouvernementsListeScreenProps = ScreenProps<GouvernementsReponse> & {
  /** Instant du rendu serveur (ms), passé par la route : durée du gouvernement en fonction. */
  maintenant?: number;
};

type GroupePresidence = {
  cle: string;
  presidence: GouvernementResume["presidence"];
  gouvernements: GouvernementResume[];
};

/** Les gouvernements regroupés par la présidence pendant laquelle ils ont commencé, dans l'ordre reçu. */
export const parPresidence = (gouvernements: readonly GouvernementResume[]): GroupePresidence[] => {
  const groupes: GroupePresidence[] = [];
  for (const g of gouvernements) {
    const cle = g.presidence?.uid ?? "sans";
    const existant = groupes.find((x) => x.cle === cle);
    if (existant) {
      existant.gouvernements.push(g);
    } else {
      groupes.push({ cle, presidence: g.presidence, gouvernements: [g] });
    }
  }
  return groupes;
};

const partFemmes = (femmes: number, membres: number) =>
  Math.round((100 * femmes) / Math.max(membres, 1));

/** « Présidence d'Ariane Exemple », le nom lié à sa fiche ou à sa page de membre. */
const TitrePresidence = ({ presidence }: Pick<GroupePresidence, "presidence">) => {
  const { Link } = useNavigation();
  if (!presidence) return "Présidence non renseignée";
  const nom = nomPersonne(presidence);
  const href = lienPersonne(presidence);
  const titre = `Présidence ${de(nom)}`;
  if (!href) return titre;
  return (
    <>
      {titre.slice(0, -nom.length)}
      <Link href={href}>{nom}</Link>
    </>
  );
};

/**
 * Une carte de gouvernement. Toute la carte mène à sa page (le lien du titre la recouvre) ; le
 * lien vers la fiche du Premier ministre passe au-dessus et reste cliquable, sans lien imbriqué. En mode
 * comparaison, la carte est un bouton qui la coche, sans lien à l'intérieur.
 */
const CarteGouvernement = ({
  g,
  plusLong,
  jour,
  mode,
}: {
  g: GouvernementResume;
  plusLong: number;
  jour: string;
  mode: EtatComparaison;
}) => {
  const { Link } = useNavigation();
  const pm = g.premierMinistre;
  const lienPm = pm && !mode.actif ? lienPersonne(pm) : null;
  const femmes = typeof g.nbFemmes === "number" ? g.nbFemmes : null;
  const jours = joursEntre(g.dateDebut, g.dateFin ?? jour);
  const contenu = (
    <>
      {pm ? <Portrait personne={pm} taille="md" /> : null}
      <div className={classes.corps}>
        <div className={classes.titreLigne}>
          <h3 className={classes.titre}>
            {mode.actif ? (
              `Gouvernement ${g.nom}`
            ) : (
              <Link href={`/gouvernements/${g.slug}`} className={classes.lienCarte}>
                Gouvernement {g.nom}
              </Link>
            )}
          </h3>
          {g.enCours ? <span className={classes.enFonction}>En fonction</span> : null}
        </div>
        {pm ? (
          <p className={classes.ligne}>
            {qualitePremierMinistre(pm)} :{" "}
            <span className={classes.auDessus}>
              {lienPm ? <Link href={lienPm}>{nomPersonne(pm)}</Link> : nomPersonne(pm)}
            </span>
          </p>
        ) : null}
        <p className={classes.mention}>
          {dateLongue(g.dateDebut)} → {g.dateFin ? dateLongue(g.dateFin) : "en cours"}
        </p>
        <div className={classes.duree}>
          <div className={classes.barre} aria-hidden="true">
            <div
              className={classes.barreRemplie}
              style={{ inlineSize: `${(100 * jours) / plusLong}%` }}
            />
          </div>
          <span className={classes.dureeTexte}>
            <span className="clair-visually-hidden">Durée : </span>
            {duree(g.dateDebut, g.dateFin ?? jour)}
          </span>
        </div>
        <p className={classes.mention}>
          <Users size={14} aria-hidden="true" />
          {g.nbMembres} membres
          {femmes !== null
            ? femmes === 0
              ? ", dont aucune femme"
              : `, dont ${femmes} ${femmes > 1 ? "femmes" : "femme"} (${partFemmes(femmes, g.nbMembres)} %)`
            : null}
        </p>
        {/* null hors couverture : pas de données, et non zéro. */}
        {g.bilan ? (
          <p className={classes.mention}>
            <Gavel size={14} aria-hidden="true" />
            <span>
              {nombre(g.bilan.engagements, "recours au 49.3", "recours au 49.3")},{" "}
              {nombre(g.bilan.motions, "motion de censure", "motions de censure")}
            </span>
          </p>
        ) : null}
      </div>
    </>
  );
  return mode.actif ? (
    <li className={classes.aCocher}>
      <CarteACocher mode={mode} slug={g.slug} accent={g.enCours}>
        {contenu}
      </CarteACocher>
    </li>
  ) : (
    <li className={classes.carte} data-en-cours={g.enCours || undefined}>
      {contenu}
    </li>
  );
};

/**
 * Liste des gouvernements (reprise de `apps/web/app/gouvernements/page.tsx`) :
 * regroupés par présidence, du plus récent au plus ancien, avec une barre de durée comparée au
 * plus long gouvernement de la même présidence. `?compare=a,b` ouvre le mode comparaison avec ces
 * gouvernements cochés, `?compare=true` sans rien cocher.
 */
export const GouvernementsListeScreen = ({
  params = {},
  initialData,
  maintenant: instant,
}: GouvernementsListeScreenProps) => {
  const jour = jourAParis(useMaintenant(instant));
  const query = useApiQuery<GouvernementsReponse>("/gouvernements", {}, { initialData });

  const { navigate, pathname } = useNavigation();
  const gouvernements = query.data?.data ?? [];
  const mode = useModeComparaison(
    params.compare,
    slugsDemandes(params.compare, new Set(gouvernements.map((g) => g.slug))),
    (slugs) => navigate(buildHref(pathname, slugs.length > 0 ? { compare: slugs.join(",") } : {})),
  );

  const entete = (reponse: GouvernementsReponse | null) => {
    const plusAncien = reponse?.data.at(-1);
    return (
      <div className={classes.entete}>
        <EnTeteIcone
          icone={<Landmark />}
          titre="Gouvernements"
          description={
            plusAncien
              ? `${reponse?.data.length} gouvernements depuis ${plusAncien.dateDebut.slice(0, 4)}, du plus récent au plus ancien.`
              : undefined
          }
          sources={
            reponse ? (
              <LigneSources
                sources={[
                  { ...SOURCE_ASSEMBLEE, url: reponse.source.url },
                  ...(reponse.sourceHistorique
                    ? [{ ...SOURCE_HISTORIQUE, url: reponse.sourceHistorique.url }]
                    : []),
                ]}
                methodologie="/methodologie#gouvernements"
                liens={[{ libelle: "Tous les ministres", href: "/gouvernements/membres" }]}
              />
            ) : undefined
          }
        />
        {plusAncien ? <BoutonComparaison mode={mode} libelle="Comparer des gouvernements" /> : null}
      </div>
    );
  };

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        {entete(null)}
        <LoadingState label="Chargement des gouvernements…" variant="cards" lines={6} />
      </Container>
    );
  }
  if (query.isError) {
    return (
      <Container className={classes.page}>
        {entete(null)}
        <ErrorState
          message="Une erreur est survenue lors du chargement des gouvernements."
          onRetry={() => query.refetch()}
        />
      </Container>
    );
  }

  return (
    <Container className={classes.page} data-selection={mode.choisis.length > 0 || undefined}>
      {entete(query.data)}
      {mode.actif ? <BandeauComparaison pluriel="gouvernements" /> : null}
      {gouvernements.length === 0 ? (
        <EmptyState title="Aucun gouvernement enregistré" />
      ) : (
        <div className={classes.sections}>
          {parPresidence(gouvernements).map((groupe) => {
            // Les durées se comparent au sein d'une présidence : à l'échelle du plus long
            // gouvernement de la liste, ceux d'un quinquennat agité paraîtraient minuscules.
            const durees = groupe.gouvernements.map((g) =>
              joursEntre(g.dateDebut, g.dateFin ?? jour),
            );
            const plusLong = Math.max(1, ...durees);
            const reference = groupe.gouvernements[durees.indexOf(plusLong)];
            return (
              // Ancre de la présidence : le fil d'Ariane de la page d'un président y mène.
              <section
                key={groupe.cle}
                id={groupe.cle}
                className={classes.section}
                aria-labelledby={`presidence-${groupe.cle}`}
              >
                <h2 id={`presidence-${groupe.cle}`} className={classes.presidence}>
                  <TitrePresidence presidence={groupe.presidence} />
                </h2>
                {reference && groupe.gouvernements.length > 1 ? (
                  <p className={classes.legende}>
                    <span className={classes.legendeBarre} aria-hidden="true" />
                    Durée de chaque gouvernement, comparée au plus long de cette présidence :{" "}
                    {reference.nom} ({duree(reference.dateDebut, reference.dateFin ?? jour)}).
                  </p>
                ) : null}
                <ul className={classes.grille}>
                  {groupe.gouvernements.map((g) => (
                    <CarteGouvernement
                      key={g.uid}
                      g={g}
                      plusLong={plusLong}
                      jour={jour}
                      mode={mode}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <BarreComparaison
        mode={mode}
        chemin="/gouvernements/comparer"
        noun={["gouvernement", "gouvernements"]}
        elements={gouvernements
          .filter((g) => mode.choisis.includes(g.slug))
          .map((g) => ({
            id: g.slug,
            name: g.nom,
            photoUrl: (g.premierMinistre && photoDe(g.premierMinistre)) ?? undefined,
          }))}
      />
    </Container>
  );
};
