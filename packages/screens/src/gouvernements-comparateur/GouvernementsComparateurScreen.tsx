"use client";

import { useApiQuery } from "@clair/api-client";
import type {
  ComparaisonGouvernements,
  GouvernementCompare,
  GouvernementsReponse,
} from "@clair/data";
import { Container, ErrorState } from "@clair/ui";
import {
  CarteComparee,
  CartesComparees,
  ChargementComparaison,
  DatesComparees,
  EnTeteComparaison,
  Provisoire,
} from "../shared/comparaison/Comparaison.tsx";
import {
  COMPARER_MAX,
  COMPARER_MIN,
  METHODOLOGIE_COMPARER,
} from "../shared/comparaison/comparer.ts";
import { TableauComparatif } from "../shared/comparaison/TableauComparatif.tsx";
import { useActionForte } from "../shared/comparaison/useActionForte.ts";
import { dateLongue, jourAParis, nomPersonne } from "../shared/gouvernements/gouvernements.ts";
import {
  LigneSources,
  SOURCE_ASSEMBLEE,
  SOURCE_HISTORIQUE,
  SOURCE_SENAT,
  sourceLexImpact,
} from "../shared/gouvernements/LigneSources.tsx";
import { Portrait } from "../shared/gouvernements/Portrait.tsx";
import { useMaintenant } from "../shared/maintenant.ts";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./GouvernementsComparateurScreen.module.css";
import { gouvernementsCompares, sansGouvernement } from "./params.ts";
import { sectionsGouvernements } from "./sections.ts";

export type GouvernementsComparateurInitialData = {
  gouvernements?: GouvernementsReponse;
  comparaison?: ComparaisonGouvernements;
};

export type GouvernementsComparateurScreenProps =
  ScreenProps<GouvernementsComparateurInitialData> & {
    /** Instant du rendu serveur (ms), passé par la route : durée du gouvernement en fonction. */
    maintenant?: number;
  };

const Carte = ({ g, choisis }: { g: GouvernementCompare; choisis: readonly string[] }) => {
  const { slug, nom, premierMinistre: pm, dateDebut, dateFin, enCours } = g.gouvernement;
  return (
    <CarteComparee
      portrait={pm ? <Portrait personne={pm} taille="lg" /> : null}
      nom={`Gouvernement ${nom}`}
      href={`/gouvernements/${slug}`}
      retirer={{
        href: sansGouvernement(choisis, slug),
        libelle: `Retirer le gouvernement ${nom}`,
      }}
    >
      {pm ? <p>{nomPersonne(pm)}</p> : null}
      <DatesComparees>
        {dateFin
          ? `${dateLongue(dateDebut)} → ${dateLongue(dateFin)}`
          : `depuis le ${dateLongue(dateDebut)}`}
      </DatesComparees>
      {enCours ? <Provisoire /> : null}
    </CarteComparee>
  );
};

/**
 * Comparateur de deux à quatre gouvernements, choisis dans l'URL (`?slugs=a,b`), du plus ancien au
 * plus récent : composition, textes, 49.3, questions, séance et application des lois. Reprise de
 * `/gouvernements/comparer`, apps/web.
 */
export const GouvernementsComparateurScreen = ({
  params = {},
  initialData = {},
  maintenant: instant,
}: GouvernementsComparateurScreenProps) => {
  const jour = jourAParis(useMaintenant(instant));
  const liste = useApiQuery<GouvernementsReponse>(
    "/gouvernements",
    {},
    { initialData: initialData.gouvernements },
  );
  const choisis = gouvernementsCompares(params, liste.data?.data ?? []);
  const assez = choisis.length >= COMPARER_MIN;
  const comparaison = useApiQuery<ComparaisonGouvernements>(
    "/gouvernements/comparer",
    { slugs: choisis.join(",") },
    { initialData: initialData.comparaison, enabled: assez },
  );
  const reponse = comparaison.data;
  const compares = reponse?.data ?? [];
  useActionForte(compares.length >= COMPARER_MIN);

  return (
    <Container className={classes.page}>
      <EnTeteComparaison
        liste="/gouvernements"
        titre="Comparaison de gouvernements"
        description="Comparez leur composition, leurs textes, le 49.3, les questions des parlementaires et l’application des lois"
        sources={
          <LigneSources
            sources={[
              SOURCE_ASSEMBLEE,
              // Un gouvernement d'avant 2007 : sa composition vient du relevé des décrets.
              ...(compares.some((g) => g.gouvernement.uid.startsWith("HIST-"))
                ? [SOURCE_HISTORIQUE]
                : []),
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
            label="Gouvernements comparés"
            ajouter={
              choisis.length < COMPARER_MAX
                ? {
                    href: `/gouvernements?compare=${choisis.join(",")}`,
                    libelle: "Ajouter un gouvernement",
                  }
                : undefined
            }
          >
            {compares.map((g) => (
              <Carte key={g.gouvernement.slug} g={g} choisis={choisis} />
            ))}
          </CartesComparees>
          <TableauComparatif
            etiquette={`Comparaison des gouvernements ${compares.map((g) => g.gouvernement.nom).join(", ")}`}
            colonnes={compares.map((g) => ({ cle: g.gouvernement.slug, nom: g.gouvernement.nom }))}
            sections={sectionsGouvernements(compares, jour)}
          />
        </div>
      ) : liste.isPending || (assez && comparaison.isPending) ? (
        <ChargementComparaison />
      ) : (
        <ErrorState
          message="Une erreur est survenue lors du chargement des données. Réessayez dans un instant."
          onRetry={() => (assez ? comparaison.refetch() : liste.refetch())}
        />
      )}
    </Container>
  );
};
