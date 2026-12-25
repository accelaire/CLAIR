"use client";

import { useApiQuery } from "@clair/api-client";
import type { ApiData, Chambre, GroupeAlliance, GroupeAlliances } from "@clair/data";
import { ErrorState, LoadingState, useNavigation } from "@clair/ui";
import { type LucideIcon, ThumbsDown, ThumbsUp, UsersRound } from "lucide-react";
import classes from "./GroupeFicheScreen.module.css";
import { LogoGroupe } from "./LogoGroupe.tsx";
import { SansDonnee, TitreSection } from "./TitreSection.tsx";

type AlliancesGroupeProps = {
  chambre: Chambre;
  slug: string;
  legislature: string;
};

/** Teinte du taux d'accord : 60 % et plus, moins de 40 %, entre les deux. */
const tonAccord = (taux: number) => (taux >= 60 ? "haut" : taux < 40 ? "bas" : "moyen");

const ListeAlliances = ({
  titre,
  icone: Icone,
  ton,
  alliances,
  chambre,
  vide,
}: {
  titre: string;
  icone: LucideIcon;
  ton: "haut" | "bas";
  alliances: GroupeAlliance[];
  chambre: Chambre;
  vide: string;
}) => {
  const { Link } = useNavigation();
  return (
    <div className={classes.carte}>
      <h3 className={classes.titreAlliances} data-ton={ton}>
        <Icone aria-hidden="true" />
        {titre}
      </h3>
      {alliances.length > 0 ? (
        <ul className={classes.alliances}>
          {alliances.map(({ groupe, tauxAccord, votesCommuns, votesTotaux }) => (
            <li key={groupe.id}>
              <Link href={`/groupes/${chambre}/${groupe.slug}`} className={classes.alliance}>
                <LogoGroupe groupe={groupe} taille="ligne" />
                <span className={classes.allianceTexte}>
                  <span className={classes.allianceNom}>{groupe.nom}</span>
                  <span className={classes.allianceVotes}>
                    {votesCommuns} / {votesTotaux} votes communs
                  </span>
                </span>
                <span className={classes.taux} data-ton={tonAccord(tauxAccord)}>
                  {tauxAccord}%<span className="clair-visually-hidden"> d'accord</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className={classes.vide}>{vide}</p>
      )}
    </div>
  );
};

/** Alliés et opposés du groupe : taux d'accord sur les scrutins où les deux groupes ont voté. */
export const AlliancesGroupe = ({ chambre, slug, legislature }: AlliancesGroupeProps) => {
  const query = useApiQuery<ApiData<GroupeAlliances>>(
    `/groupes/${chambre}/${encodeURIComponent(slug)}/alliances`,
    {
      legislature,
    },
  );
  const alliances = query.data?.data;
  return (
    <section aria-labelledby="alliances" className={classes.section}>
      <TitreSection id="alliances" icone={UsersRound}>
        Alliances et oppositions
      </TitreSection>
      {query.isPending ? (
        <LoadingState label="Chargement des alliances…" />
      ) : query.isError ? (
        <ErrorState
          message="Les alliances n'ont pas pu être chargées."
          onRetry={() => query.refetch()}
        />
      ) : alliances && (alliances.allies.length > 0 || alliances.opposes.length > 0) ? (
        <div className={classes.deuxColonnes}>
          <ListeAlliances
            titre="Alliés (>60%)"
            icone={ThumbsUp}
            ton="haut"
            alliances={alliances.allies}
            chambre={chambre}
            vide="Aucun groupe allié identifié"
          />
          <ListeAlliances
            titre="Opposés (<40%)"
            icone={ThumbsDown}
            ton="bas"
            alliances={alliances.opposes}
            chambre={chambre}
            vide="Aucun groupe opposé identifié"
          />
        </div>
      ) : (
        <SansDonnee icone={UsersRound}>Aucune donnée d'alliance disponible.</SansDonnee>
      )}
    </section>
  );
};
