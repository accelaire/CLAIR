"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type { ApiData, AvisCommission, MembreParlementaire, ReunionDetail } from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  Link,
  LoadingState,
  type TabItem,
  Tabs,
  useNavigation,
} from "@clair/ui";
import { ExternalLink, FileText, Video, Vote } from "lucide-react";
import type { ReactNode } from "react";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import { PastilleSort } from "../shared/pastille/Pastille.tsx";
import {
  libelleDeSeance,
  lienSur,
  pointsDeLOrdreDuJour,
  urlDuCompteRendu,
} from "../shared/reunions/reunions.ts";
import { parlementaireHref, scrutinHref } from "../shared/scrutins.ts";
import type { ScreenProps } from "../shared/types.ts";
import { DebatDeReunion } from "./DebatDeReunion.tsx";
import { useEluSuivi } from "./elu-suivi.ts";
import {
  ancreDuRang,
  ONGLETS_REUNION,
  type OngletReunion,
  ongletEffectif,
  pageDuDebat,
  pageDuRang,
  parseReunionParams,
  reunionParamsOf,
} from "./params.ts";
import classes from "./ReunionScreen.module.css";
import { SommaireDeSeance } from "./SommaireDeSeance.tsx";
import { titreDeReunion } from "./titre.ts";
import { VotesDUnElu } from "./VotesDUnElu.tsx";

export type ReunionScreenProps = ScreenProps<ApiData<ReunionDetail>> & {
  /** Identifiant de la réunion ou de la séance (`RUANR5L17S2026IDC…`). */
  uid: string;
};

const chambreDe = (reunion: ReunionDetail) =>
  reunion.commission?.chambre === "senat" ? "senat" : "assemblee";

/** Une ligne de la carte de la réunion. */
const Fait = ({ libelle, children }: { libelle: string; children: ReactNode }) => (
  <div className={classes.fait}>
    <dt>{libelle}</dt>
    <dd>{children}</dd>
  </div>
);

/** Ce que la commission recommande sur chaque amendement ; le libellé du compte rendu fait foi. */
const AvisDeLaCommission = ({ avis }: { avis: AvisCommission[] }) => (
  <section className={classes.section} aria-labelledby="avis-de-la-commission">
    <h2 id="avis-de-la-commission" className={classes.titreSection} data-aide="">
      Avis sur les amendements — {avis.length}
    </h2>
    <p className={classes.aide}>
      Examinés en application de l'article 88 du Règlement : la commission annonce ce qu'elle
      recommandera en séance, sans pouvoir rejeter elle-même l'amendement. Les libellés sont ceux du
      compte rendu — « Accepté » et « Avis favorable » veulent dire la même chose.
    </p>
    {/* biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, à faire défiler au clavier */}
    <section className={classes.cadreTable} aria-label="Tableau des avis" tabIndex={0}>
      <table className={classes.table}>
        <caption className="clair-visually-hidden">
          Avis de la commission sur les amendements
        </caption>
        <thead>
          <tr>
            {["N°", "Place", "Auteur", "Groupe", "Avis"].map((titre) => (
              <th key={titre} scope="col">
                {titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {avis.map((ligne) => (
            <tr key={ligne.id}>
              <th scope="row">{ligne.numero}</th>
              <td data-discret="">{ligne.place || "—"}</td>
              <td data-souple="">{ligne.auteur || "—"}</td>
              <td data-discret="">{ligne.groupe || "—"}</td>
              <td>
                <span className={classes.avis} data-sens={ligne.sens}>
                  {ligne.position}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  </section>
);

const Participants = ({ participants }: { participants: MembreParlementaire[] }) => {
  const { Link: Lien } = useNavigation();
  return (
    <section className={classes.section} aria-labelledby="participants">
      <h2 id="participants" className={classes.titreSection}>
        Participants
      </h2>
      <ul className={classes.participants}>
        {participants.map((p) => (
          <li key={p.id}>
            <Lien href={parlementaireHref(p.chambre, p.slug)} className={classes.participant}>
              <span className={classes.photo} aria-hidden="true">
                {p.photoUrl ? <img src={p.photoUrl} alt="" loading="lazy" /> : null}
              </span>
              {p.prenom} {p.nom}
            </Lien>
          </li>
        ))}
      </ul>
    </section>
  );
};

/**
 * Page d'une réunion de commission ou d'une séance publique : les faits à gauche, puis deux
 * onglets, le sommaire (ordre du jour, votes d'un élu, points et leurs votes, avis, participants)
 * et le débat, avec les votes à leur place. L'onglet, le vote suivi et le point de départ du débat
 * vivent dans l'URL (`onglet`, `vote`, `rang`, `debat`).
 */
export const ReunionScreen = ({ uid, params: rawParams, initialData }: ReunionScreenProps) => {
  const { pathname } = useNavigation();
  const params = parseReunionParams(rawParams);
  const query = useApiQuery<ApiData<ReunionDetail>>(
    `/agenda/${encodeURIComponent(uid)}`,
    {},
    { initialData },
  );
  // Anciens liens d'apps/web : `#sommaire`, `#debat`.
  const barreOnglets = useOngletAncre(ONGLETS_REUNION, (onglet) =>
    buildHref(pathname, reunionParamsOf({ ...params, onglet })),
  );

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement de la réunion…" variant="skeleton" lines={6} />
      </Container>
    );
  }
  if (query.isError) {
    return (
      <Container className={classes.page}>
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <EmptyState
            title="Réunion introuvable"
            description="Cette réunion n'existe pas ou n'est plus référencée."
            action={<Link href="/agenda">Consulter l'agenda parlementaire</Link>}
          />
        ) : (
          <ErrorState
            message="La réunion n'a pas pu être chargée. Vérifiez votre connexion puis réessayez."
            onRetry={() => query.refetch()}
          />
        )}
      </Container>
    );
  }

  return <Reunion reunion={query.data.data} params={params} barreOnglets={barreOnglets} />;
};

const Reunion = ({
  reunion,
  params,
  barreOnglets,
}: {
  reunion: ReunionDetail;
  params: ReturnType<typeof parseReunionParams>;
  barreOnglets: ReturnType<typeof useOngletAncre>;
}) => {
  const { Link: Lien, navigate, pathname } = useNavigation();
  const seance = reunion.type === "seance";
  const chambre = chambreDe(reunion);
  const [elu, choisirElu] = useEluSuivi(chambre);
  const quand = libelleDeSeance(reunion.dateDebut);
  const compteRendu = urlDuCompteRendu(reunion.compteRenduRef) ?? lienSur(reunion.compteRenduUrl);
  const video = lienSur(reunion.urlVideo);
  const points = pointsDeLOrdreDuJour(reunion.odjResume, reunion.odjComplet);
  const scrutins = reunion.scrutins ?? [];
  const sommaire = reunion.sommaire ?? [];
  const nbPrises = reunion.nbInterventions ?? 0;
  const { participants, avisCommission } = reunion;
  const voteSuivi = params.vote ? (scrutins.find((s) => s.id === params.vote) ?? null) : null;

  const aDebat = nbPrises > 0;
  const avecElu = seance && (scrutins.length > 0 || aDebat);
  const aSommaire =
    points.length > 0 ||
    avecElu ||
    sommaire.length > 0 ||
    avisCommission.length > 0 ||
    participants.length > 0;
  const disponibles = ONGLETS_REUNION.filter((cle) => (cle === "debat" ? aDebat : aSommaire));
  const onglet = ongletEffectif(params, disponibles);

  const hrefOnglet = (cle: OngletReunion) =>
    buildHref(pathname, reunionParamsOf({ ...params, onglet: cle }));
  const hrefDebat = (page: number) =>
    buildHref(pathname, reunionParamsOf({ ...params, onglet: "debat", debat: page }));
  const hrefDuRang = (rang: number) => `${hrefDebat(pageDuRang(rang))}#${ancreDuRang(rang)}`;

  const contenus: Record<OngletReunion, ReactNode> = {
    sommaire: (
      <>
        {points.length > 0 ? (
          <section className={classes.section} aria-labelledby="ordre-du-jour">
            <h2 id="ordre-du-jour" className={classes.titreSection}>
              Ordre du jour
            </h2>
            <ul className={classes.odj}>
              {points.map((point, index) => (
                <li key={index}>
                  <span aria-hidden="true">•</span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {avecElu ? (
          <VotesDUnElu
            uid={reunion.uid}
            chambre={chambre}
            scrutins={scrutins}
            avecDebat={aDebat}
            elu={elu}
            choisir={choisirElu}
            hrefDuRang={hrefDuRang}
          />
        ) : null}
        <SommaireDeSeance
          entrees={sommaire}
          votesDuJour={reunion.votesDuJour ?? false}
          hrefDuRang={aDebat ? hrefDuRang : null}
        />
        {avisCommission.length > 0 ? <AvisDeLaCommission avis={avisCommission} /> : null}
        {participants.length > 0 ? (
          <Participants participants={participants.map(({ parlementaire }) => parlementaire)} />
        ) : null}
      </>
    ),
    debat: aDebat ? (
      <>
        {elu && avecElu ? (
          <p className={classes.legende}>
            <span aria-hidden="true" />
            Les prises de parole de {elu.prenom} {elu.nom} sont surlignées.
          </p>
        ) : null}
        <DebatDeReunion
          key={pageDuDebat(params)}
          uid={reunion.uid}
          total={nbPrises}
          scrutins={scrutins}
          page={pageDuDebat(params)}
          hrefFor={hrefDebat}
          voteSuivi={voteSuivi?.id ?? null}
          rangCible={params.rang}
          eluSuivi={avecElu ? (elu?.slug ?? null) : null}
        />
      </>
    ) : null,
  };
  const items: TabItem[] = disponibles.map((cle) => ({
    value: cle,
    label: cle === "sommaire" ? "Sommaire" : "Débat",
    count: cle === "debat" ? nbPrises : scrutins.length || undefined,
    // Seul l'onglet ouvert est rendu : le débat ne se charge qu'à la demande.
    content: cle === onglet ? contenus[cle] : null,
  }));

  return (
    <Container className={classes.page}>
      <FilFiche
        parents={
          seance
            ? [{ label: "Agenda", href: "/agenda" }]
            : [
                { label: "Commissions", href: "/commissions" },
                ...(reunion.commission?.slug
                  ? [
                      {
                        label: reunion.commission.nom,
                        href: `/commissions/${reunion.commission.slug}`,
                      },
                    ]
                  : []),
              ]
        }
        courant={quand}
      />

      <header className={classes.entete}>
        <p className={classes.chambre}>{chambre === "senat" ? "Sénat" : "Assemblée nationale"}</p>
        <h1 className={classes.titre}>{titreDeReunion(reunion)}</h1>
        <p className={classes.quand}>
          <time dateTime={reunion.dateDebut}>{quand}</time>
          {reunion.etat === "annule" ? (
            <span className="clair-visually-hidden"> · Annulée</span>
          ) : null}
        </p>
      </header>

      {voteSuivi ? (
        <aside className={classes.suivi} aria-label="Vote suivi">
          <p className={classes.suiviEntete}>
            <Vote aria-hidden="true" />
            <span>
              Vous suivez le <strong>vote n°{voteSuivi.numero}</strong>
            </span>
            <PastilleSort sort={voteSuivi.sort} taille="sm" />
          </p>
          <p className={classes.suiviTitre}>{voteSuivi.titre}</p>
          <p className={classes.suiviLiens}>
            {params.rang !== null && aDebat ? (
              <Lien href={hrefDuRang(params.rang)}>Aller à son débat</Lien>
            ) : null}
            <Lien href={scrutinHref(voteSuivi)}>Revenir au vote</Lien>
          </p>
        </aside>
      ) : null}

      <div className={classes.colonnes}>
        <aside className={classes.cote} aria-label={seance ? "La séance" : "La réunion"}>
          <div className={classes.faits}>
            <p className={classes.titreFaits}>{seance ? "La séance" : "La réunion"}</p>
            <dl>
              {reunion.lieu ? <Fait libelle="Lieu">{reunion.lieu}</Fait> : null}
              {scrutins.length > 0 ? (
                <>
                  <Fait libelle={reunion.votesDuJour ? "Votes de la journée" : "Votes"}>
                    <Lien href={hrefOnglet("sommaire")}>{scrutins.length}</Lien>
                  </Fait>
                  <Fait libelle="dont adoptés">
                    {scrutins.filter(({ sort }) => sort === "adopte").length}
                  </Fait>
                </>
              ) : null}
              {aDebat ? (
                <Fait libelle="Prises de parole">
                  <Lien href={hrefOnglet("debat")}>{nbPrises.toLocaleString("fr-FR")}</Lien>
                </Fait>
              ) : null}
              {participants.length > 0 ? (
                <Fait libelle="Participants">{participants.length}</Fait>
              ) : null}
            </dl>
            {video || compteRendu ? (
              <div className={classes.liens}>
                {video ? (
                  <a
                    href={video}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={classes.video}
                  >
                    <Video aria-hidden="true" />
                    Voir la vidéo
                    <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
                  </a>
                ) : null}
                {compteRendu ? (
                  <a
                    href={compteRendu}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={classes.compteRendu}
                  >
                    <FileText aria-hidden="true" />
                    Compte rendu intégral
                    <ExternalLink aria-hidden="true" data-petit="" />
                    <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </aside>

        <section
          ref={barreOnglets}
          className={classes.contenu}
          aria-label={seance ? "Contenu de la séance" : "Contenu de la réunion"}
        >
          {disponibles.length > 1 ? (
            <Tabs
              label={seance ? "Contenu de la séance" : "Contenu de la réunion"}
              value={onglet}
              items={items}
              onChange={(cle) => navigate(hrefOnglet(cle === "debat" ? "debat" : "sommaire"))}
            />
          ) : (
            contenus[onglet]
          )}
        </section>
      </div>
    </Container>
  );
};
