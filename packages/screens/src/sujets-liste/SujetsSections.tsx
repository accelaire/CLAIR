"use client";

import type { SujetListItem } from "@clair/data";
import { CircleCheck } from "lucide-react";
import { useMaintenant } from "../shared/maintenant.ts";
import { SectionRepliable } from "./SectionRepliable.tsx";
import { SujetCard } from "./SujetCard.tsx";
import classes from "./SujetsListeScreen.module.css";
import { sectionsDe } from "./sections.ts";

/** Sujets répartis en sections : à la une, récemment promulgués, puis par issue. */
export const SujetsSections = ({
  sujets,
  recherche,
  maintenant: initial,
}: {
  sujets: SujetListItem[];
  recherche: boolean;
  /** Instant du rendu serveur (ms), pour que « à la une » soit le même des deux côtés. */
  maintenant?: number;
}) => {
  const maintenant = useMaintenant(initial);
  const { aLaUne, recemmentPromulgues, enDiscussion, promulgues, rejetes, autres } = sectionsDe(
    sujets,
    { recherche, maintenant },
  );

  return (
    <div className={classes.sections}>
      {aLaUne ? (
        <section aria-label="À la une">
          <ul className={classes.list}>
            <SujetCard sujet={aLaUne} variante="une" titleAs="h2" />
          </ul>
          <p className="clair-visually-hidden">
            Choisi automatiquement chaque jour parmi les sujets en discussion votés récemment.
          </p>
        </section>
      ) : null}

      {recemmentPromulgues.length > 0 ? (
        <section aria-labelledby="recemment-promulgues">
          <div className={classes.recentsTete}>
            <CircleCheck aria-hidden="true" />
            <h2 id="recemment-promulgues">Récemment promulgués</h2>
            <span className={classes.count}>
              {recemmentPromulgues.length}
              <span className="clair-visually-hidden"> sujets</span>
            </span>
          </div>
          <ul className={classes.bande}>
            {recemmentPromulgues.map((sujet) => (
              <SujetCard key={sujet.id} sujet={sujet} variante="promulgue" />
            ))}
          </ul>
        </section>
      ) : null}

      {enDiscussion.length > 0 ? (
        <SectionRepliable titre="En cours de discussion" sujets={enDiscussion} />
      ) : null}
      {promulgues.length > 0 ? (
        <SectionRepliable titre="Promulgués" sujets={promulgues} ouverteParDefaut={false} />
      ) : null}
      {rejetes.length > 0 ? (
        <SectionRepliable titre="Rejetés" sujets={rejetes} ouverteParDefaut={false} />
      ) : null}
      {autres.length > 0 ? (
        <SectionRepliable titre="Caducs et retirés" sujets={autres} ouverteParDefaut={false} />
      ) : null}
    </div>
  );
};
