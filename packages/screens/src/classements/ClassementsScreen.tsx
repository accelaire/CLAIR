"use client";

import { buildHref, Container, Link, ShareButton, Tabs, useNavigation } from "@clair/ui";
import { BarChart3, Users } from "lucide-react";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./ClassementsScreen.module.css";
import { OngletGroupes } from "./OngletGroupes.tsx";
import { OngletParlementaires } from "./OngletParlementaires.tsx";
import { type ClassementsParams, classementsParamsOf, parseClassementsParams } from "./params.ts";

export type ClassementsScreenProps = ScreenProps;

/**
 * Classements des parlementaires et des groupes politiques. Même présentation que apps/web.
 * Onglet, chambre,
 * critère, ordre, période, groupe, page et élément mis en avant vivent dans l'URL, avec les clés
 * de apps/web (`tab`, `chambre`, `sort`, `order`, `periode`, `groupe`, `page`, `highlight`,
 * `rank`, `groupeSort`). Remplace `app/classements/PageClient.tsx` de apps/web.
 */
export const ClassementsScreen = ({ params: rawParams }: ClassementsScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseClassementsParams(rawParams);
  /** Tout changement de filtre revient à la première page. */
  const hrefFor = (patch: Partial<ClassementsParams>) =>
    buildHref(pathname, classementsParamsOf({ ...params, page: null, ...patch }));
  const update = (patch: Partial<ClassementsParams>) => navigate(hrefFor(patch));

  return (
    <Container className={classes.page}>
      <header className={classes.entete}>
        <div className={classes.titre}>
          <h1>Classements parlementaires</h1>
          <ShareButton title="Classements parlementaires — CLAIR" />
        </div>
        <p className={classes.lead}>
          Comparez l'activité des parlementaires et des groupes politiques
        </p>
        <p className={classes.sources}>
          Données mises à jour quotidiennement ·{" "}
          <Link href="/comprendre/parlementaire">Comprendre les indicateurs</Link>
        </p>
      </header>
      <Tabs
        label="Type de classement"
        value={params.tab}
        onChange={(tab) =>
          update({
            tab: tab === "groupes" ? "groupes" : "parlementaires",
            highlight: "",
            rank: null,
          })
        }
        items={[
          {
            value: "parlementaires",
            label: "Parlementaires",
            icon: <Users />,
            content:
              params.tab === "parlementaires" ? (
                <OngletParlementaires params={params} update={update} hrefFor={hrefFor} />
              ) : null,
          },
          {
            value: "groupes",
            label: "Groupes politiques",
            icon: <BarChart3 />,
            content:
              params.tab === "groupes" ? <OngletGroupes params={params} update={update} /> : null,
          },
        ]}
      />
    </Container>
  );
};
