"use client";

import { useApiQuery } from "@clair/api-client";
import type { ApiData, Chambre, ParlementaireCompare } from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  Link,
  ParlementaireAvatar,
  useNavigation,
} from "@clair/ui";
import { X } from "lucide-react";
import carte from "../shared/CarteLien.module.css";
import {
  AjouterAComparer,
  ChargementComparaison,
  EnTeteComparaison,
  SelectionInsuffisante,
} from "../shared/comparaison/Comparaison.tsx";
import { useActionForte } from "../shared/comparaison/useActionForte.ts";
import { CHAMBRE_CONFIG, MAX_COMPARAISON } from "../shared/parlementaires/chambre.ts";
import type { ScreenProps } from "../shared/types.ts";
import { AmendementsCompares } from "./AmendementsCompares.tsx";
import classes from "./ComparateurScreen.module.css";
import {
  type ComparateurFiltres,
  comparateurParamsOf,
  compareQueryOf,
  parseComparateurParams,
} from "./params.ts";
import { StatsComparees } from "./StatsComparees.tsx";
import { VotesCompares } from "./VotesCompares.tsx";

export type ComparateurScreenProps = ScreenProps<ApiData<ParlementaireCompare[]>> & {
  chambre: Chambre;
};

/** Nombre minimal d'élus pour comparer. */
const MIN = 2;

/** « Exemple-sur-Mer (99) » ; au Sénat le département seul, à défaut la série de renouvellement. */
const territoire = (chambre: Chambre, elu: ParlementaireCompare) => {
  const circonscription = elu.circonscription;
  if (chambre === "senat") {
    return circonscription?.nom ?? (elu.serie ? `Série ${elu.serie}` : null);
  }
  if (!circonscription) return null;
  const { nom, departement } = circonscription;
  return departement ? `${nom} (${departement})` : nom;
};

/** Profil d'un élu comparé : photo, nom, groupe, circonscription, et le bouton qui le retire. */
const Profil = ({
  chambre,
  elu,
  onRetirer,
}: {
  chambre: Chambre;
  elu: ParlementaireCompare;
  onRetirer: () => void;
}) => {
  const nom = `${elu.prenom} ${elu.nom}`;
  const lieu = territoire(chambre, elu);
  return (
    <li className={`${carte.carte} ${classes.profil}`}>
      <span className={classes.photo}>
        <ParlementaireAvatar nom={nom} photoUrl={elu.photoUrl} size="lg" decorative />
      </span>
      <h2 className={classes.nom}>
        <Link href={`${CHAMBRE_CONFIG[chambre].chemin}/${elu.slug}`} className={carte.lien}>
          {nom}
        </Link>
      </h2>
      {elu.groupe ? (
        <p className={classes.groupe}>
          <span
            className={classes.pastille}
            style={elu.groupe.couleur ? { backgroundColor: elu.groupe.couleur } : undefined}
            aria-hidden="true"
          />
          {elu.groupe.nom}
        </p>
      ) : null}
      {lieu ? <p className={classes.lieu}>{lieu}</p> : null}
      <button
        type="button"
        className={classes.retirer}
        aria-label={`Retirer ${nom}`}
        onClick={onRetirer}
      >
        <X aria-hidden="true" />
      </button>
    </li>
  );
};

/**
 * Comparateur de deux à quatre députés ou sénateurs, choisis dans l'URL (`?slugs=a,b`) :
 * profils, statistiques côte à côte, votes et amendements comparés. Fusionne /deputes/comparer et
 * /senateurs/comparer de apps/web.
 */
export const ComparateurScreen = ({
  chambre,
  params = {},
  initialData,
}: ComparateurScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const config = CHAMBRE_CONFIG[chambre];
  const filtres = parseComparateurParams(params);
  const assez = filtres.slugs.length >= MIN;
  const query = useApiQuery<ApiData<ParlementaireCompare[]>>(
    `${config.chemin}/compare`,
    compareQueryOf(filtres),
    { initialData, enabled: assez },
  );
  useActionForte((query.data?.data.length ?? 0) >= MIN);

  const aller = (suivants: ComparateurFiltres) =>
    navigate(buildHref(pathname, comparateurParamsOf(suivants)));
  const listeHref = (slugs: string[]) => buildHref(config.chemin, { compare: slugs.join(",") });
  const retirer = (slug: string) => {
    const restants = filtres.slugs.filter((candidat) => candidat !== slug);
    if (restants.length >= MIN) aller({ ...filtres, slugs: restants });
    else navigate(listeHref(restants));
  };

  // L'API renvoie les élus dans son ordre : on garde celui de l'URL.
  const elus = (query.data?.data ?? [])
    .slice()
    .sort((a, b) => filtres.slugs.indexOf(a.slug) - filtres.slugs.indexOf(b.slug));

  if (!assez) {
    return (
      <Container className={classes.page}>
        <h1 className="clair-visually-hidden">Comparaison de {config.pluriel}</h1>
        <SelectionInsuffisante
          titreAs="h2"
          message={`Veuillez sélectionner au moins ${MIN} ${config.pluriel} pour les comparer.`}
          liste={listeHref(filtres.slugs)}
        />
      </Container>
    );
  }

  return (
    <Container className={classes.page}>
      <EnTeteComparaison
        liste={config.chemin}
        titre={`Comparaison de ${config.pluriel}`}
        description="Comparez les statistiques, votes et amendements"
      />

      {query.isPending ? (
        <ChargementComparaison />
      ) : query.isError ? (
        <ErrorState
          message="Une erreur est survenue lors du chargement des données."
          onRetry={() => query.refetch()}
        />
      ) : elus.length < MIN ? (
        <EmptyState
          title={`${config.titre} introuvables`}
          description="Certains élus de l'adresse n'existent pas ou plus."
        />
      ) : (
        <div className={classes.blocs}>
          <section aria-label={`${config.titre} comparés`}>
            <ul className={classes.profils}>
              {elus.map((elu) => (
                <Profil
                  key={elu.slug}
                  chambre={chambre}
                  elu={elu}
                  onRetirer={() => retirer(elu.slug)}
                />
              ))}
              {filtres.slugs.length < MAX_COMPARAISON ? (
                <AjouterAComparer
                  href={listeHref(filtres.slugs)}
                  libelle={`Ajouter un ${config.singulier}`}
                />
              ) : null}
            </ul>
          </section>
          <StatsComparees elus={elus} chambre={chambre} />
          <VotesCompares
            chemin={config.chemin}
            elus={elus}
            divergents={filtres.divergents}
            onDivergentsChange={(divergents) => aller({ ...filtres, divergents })}
          />
          <AmendementsCompares chemin={config.chemin} elus={elus} />
        </div>
      )}
    </Container>
  );
};
