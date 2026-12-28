"use client";

import { useApiQuery } from "@clair/api-client";
import type { ComparaisonMembres, MembreCompare, MembresReponse } from "@clair/data";
import { Container, ErrorState } from "@clair/ui";
import {
  CarteComparee,
  CartesComparees,
  ChargementComparaison,
  DatesComparees,
  EnTeteComparaison,
  SelectionInsuffisante,
} from "../shared/comparaison/Comparaison.tsx";
import {
  COMPARER_MAX,
  COMPARER_MIN,
  METHODOLOGIE_COMPARER,
} from "../shared/comparaison/comparer.ts";
import { TableauComparatif } from "../shared/comparaison/TableauComparatif.tsx";
import { useActionForte } from "../shared/comparaison/useActionForte.ts";
import {
  jourAParis,
  libellePoste,
  lienPersonne,
  nomPersonne,
} from "../shared/gouvernements/gouvernements.ts";
import {
  LigneSources,
  SOURCE_ASSEMBLEE,
  SOURCE_SENAT,
  sourceLexImpact,
} from "../shared/gouvernements/LigneSources.tsx";
import { Portrait } from "../shared/gouvernements/Portrait.tsx";
import { useMaintenant } from "../shared/maintenant.ts";
import type { ScreenProps } from "../shared/types.ts";
import { LeursPostes } from "./LeursPostes.tsx";
import classes from "./MinistresComparateurScreen.module.css";
import { listeEnComparaison, ministresCompares, sansMinistre } from "./params.ts";
import { sectionsMinistres } from "./sections.ts";

export type MinistresComparateurInitialData = {
  /** Slugs de tous les membres connus : l'API refuse une comparaison qui en nomme un autre. */
  connus?: string[];
  comparaison?: ComparaisonMembres;
};

export type MinistresComparateurScreenProps = ScreenProps<MinistresComparateurInitialData> & {
  /** Instant du rendu serveur (ms), passé par la route : durée des postes en cours. */
  maintenant?: number;
};

const Carte = ({ m, choisis }: { m: MembreCompare; choisis: readonly string[] }) => {
  const nom = nomPersonne(m.membre);
  // Les postes arrivent du plus récent au plus ancien.
  const dernier = m.postes[0];
  const debut = m.postes.at(-1)?.dateDebut.slice(0, 4);
  return (
    <CarteComparee
      portrait={<Portrait personne={m.membre} taille="lg" />}
      nom={nom}
      href={lienPersonne(m.membre)}
      retirer={{ href: sansMinistre(choisis, m.membre.slug), libelle: `Retirer ${nom}` }}
    >
      {dernier ? (
        <>
          <p>{libellePoste(dernier.qualite, dernier.intituleCourt, dernier.intitule)}</p>
          <DatesComparees>
            {dernier.dateFin
              ? `${debut} → ${dernier.dateFin.slice(0, 4)}`
              : `en fonction, depuis ${debut}`}
          </DatesComparees>
        </>
      ) : null}
    </CarteComparee>
  );
};

/**
 * Comparateur de deux à quatre membres du Gouvernement, choisis dans l'URL (`?slugs=a,b`), sur
 * leurs seuls postes ministériels. Reprise de `/gouvernements/membres/comparer`, apps/web.
 */
export const MinistresComparateurScreen = ({
  params = {},
  initialData = {},
  maintenant: instant,
}: MinistresComparateurScreenProps) => {
  const jour = jourAParis(useMaintenant(instant));
  const liste = useApiQuery<MembresReponse>(
    "/gouvernements/membres",
    {},
    { enabled: !initialData.connus },
  );
  const connus = initialData.connus ?? liste.data?.data.map(({ slug }) => slug);
  const choisis = ministresCompares(params, connus ?? []);
  const assez = choisis.length >= COMPARER_MIN;
  const comparaison = useApiQuery<ComparaisonMembres>(
    "/gouvernements/membres/comparer",
    { slugs: choisis.join(",") },
    { initialData: initialData.comparaison, enabled: assez },
  );
  useActionForte(assez && comparaison.isSuccess);

  if (connus && !assez) {
    return (
      <Container className={classes.page}>
        <SelectionInsuffisante
          message={`Veuillez sélectionner au moins ${COMPARER_MIN} ministres pour les comparer.`}
          liste={listeEnComparaison(choisis)}
        />
      </Container>
    );
  }

  const reponse = comparaison.data;
  const membres = reponse?.data ?? [];
  return (
    <Container className={classes.page}>
      <EnTeteComparaison
        liste="/gouvernements/membres"
        titre="Comparaison de ministres"
        description="Comparez leurs postes, leurs textes, les questions des parlementaires et l’application de leurs lois"
        sources={
          <LigneSources
            sources={[
              SOURCE_ASSEMBLEE,
              SOURCE_SENAT,
              ...(reponse ? [sourceLexImpact(reponse.sources.application.url)] : []),
            ]}
            methodologie={METHODOLOGIE_COMPARER}
          />
        }
      />
      {reponse ? (
        <div className={classes.blocs}>
          <CartesComparees
            label="Ministres comparés"
            ajouter={
              choisis.length < COMPARER_MAX
                ? { href: listeEnComparaison(choisis), libelle: "Ajouter un ministre" }
                : undefined
            }
          >
            {membres.map((m) => (
              <Carte key={m.membre.slug} m={m} choisis={choisis} />
            ))}
          </CartesComparees>
          <TableauComparatif
            etiquette={`Comparaison de ${membres.map((m) => nomPersonne(m.membre)).join(", ")}`}
            colonnes={membres.map((m) => ({ cle: m.membre.slug, nom: nomPersonne(m.membre) }))}
            sections={sectionsMinistres(membres)}
          />
          <LeursPostes membres={membres} jour={jour} />
        </div>
      ) : comparaison.isError || liste.isError ? (
        <ErrorState
          message="Une erreur est survenue lors du chargement des données. Réessayez dans un instant."
          onRetry={() => (connus ? comparaison.refetch() : liste.refetch())}
        />
      ) : (
        <ChargementComparaison />
      )}
    </Container>
  );
};
