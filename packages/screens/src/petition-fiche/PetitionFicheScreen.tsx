"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type { PetitionDetail } from "@clair/data";
import { Container, EmptyState, ErrorState, Link, LoadingState, useNavigation } from "@clair/ui";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  ExternalLink,
  PenLine,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { jourAParis } from "../shared/gouvernements/gouvernements.ts";
import { useMaintenant } from "../shared/maintenant.ts";
import { EtiquettePetition } from "../shared/petitions/EtiquettePetition.tsx";
import {
  courbeSignatures,
  dateLongue,
  LIBELLE_CHAMBRE,
  libelleEtape,
  TON_ETAPE,
} from "../shared/petitions/petitions.ts";
import type { ScreenProps } from "../shared/types.ts";
import { EvolutionSignatures } from "./EvolutionSignatures.tsx";
import { DossiersPetition, ParcoursPetition } from "./ParcoursPetition.tsx";
import classes from "./PetitionFicheScreen.module.css";
import { TextePetition } from "./TextePetition.tsx";
import { TextesVises } from "./TextesVises.tsx";

export type PetitionReponse = { data: PetitionDetail };

export type PetitionFicheScreenProps = ScreenProps<PetitionReponse> & {
  chambre: string;
  numero: string;
  /** Instant du rendu serveur (ms), passé par la route : étapes à venir. */
  maintenant?: number;
};

const LienExterne = ({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
    {children}
    <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
  </a>
);

const EnTete = ({ petition: p, jour }: { petition: PetitionDetail; jour: string }) => {
  const { Link: Lien } = useNavigation();
  const ouverte = p.collecte === "ouverte";
  return (
    <header className={classes.entete}>
      <div className={classes.etiquettes}>
        <EtiquettePetition ton={p.chambre === "senat" ? "senat" : "assemblee"} taille="fiche">
          {LIBELLE_CHAMBRE[p.chambre]}
        </EtiquettePetition>
        <EtiquettePetition ton={ouverte ? "emeraude" : "neutre"} taille="fiche">
          {ouverte ? "Signatures ouvertes" : "Collecte close"}
        </EtiquettePetition>
        {p.etape ? (
          <EtiquettePetition ton={TON_ETAPE[p.etape]} taille="fiche">
            {libelleEtape(p.etape, p.etapeDate, jour)}
            {p.etapeDate ? ` · ${dateLongue(p.etapeDate)}` : null}
          </EtiquettePetition>
        ) : null}
        {p.typeSource ? (
          <EtiquettePetition ton="neutre" taille="fiche">
            {p.typeSource}
          </EtiquettePetition>
        ) : null}
      </div>
      <h1 className={classes.titre}>{p.titre}</h1>
      <div className={classes.reperes}>
        <span className={classes.repere}>
          <Calendar aria-hidden="true" />
          Publiée le {dateLongue(p.datePublication)}
          {p.legislature ? ` · ${p.legislature}e législature` : ""}
        </span>
        {p.commission || p.commissionSource ? (
          <span className={classes.repere}>
            <Users aria-hidden="true" />
            {p.commission ? (
              <Lien href={`/commissions/${p.commission.slug}#petitions`}>{p.commission.nom}</Lien>
            ) : (
              p.commissionSource
            )}
          </span>
        ) : null}
        <LienExterne href={p.url} className={classes.officielle}>
          <ExternalLink aria-hidden="true" /> Page officielle
        </LienExterne>
        {ouverte ? (
          <LienExterne href={p.url} className={classes.signer}>
            <PenLine aria-hidden="true" />
            Signer sur la plateforme officielle
            <ArrowRight aria-hidden="true" />
          </LienExterne>
        ) : null}
      </div>
    </header>
  );
};

const Chiffre = ({
  valeur,
  libelle,
  accent,
}: {
  valeur: string;
  libelle: string;
  accent?: boolean;
}) => (
  <div className={classes.chiffre} data-accent={accent || undefined}>
    <strong>{valeur}</strong>
    <span>{libelle}</span>
  </div>
);

const Chiffres = ({ petition: p }: { petition: PetitionDetail }) => {
  const ouverte = p.collecte === "ouverte";
  const etapes = p.etapes.length;
  return (
    <div className={classes.chiffres}>
      {p.signatures === null ? (
        <Chiffre valeur="—" libelle="Compteur non publié" accent />
      ) : (
        <Chiffre
          valeur={p.signatures.toLocaleString("fr-FR")}
          libelle={`Signature${p.signatures > 1 ? "s" : ""}`}
          accent
        />
      )}
      <Chiffre valeur={String(etapes)} libelle={`Étape${etapes > 1 ? "s" : ""} du parcours`} />
      <Chiffre
        valeur={ouverte ? "Ouverte" : "Close"}
        libelle={
          p.dateLimite
            ? `Collecte ${ouverte ? "jusqu'au" : "close le"} ${dateLongue(p.dateLimite)}`
            : "Collecte"
        }
      />
    </div>
  );
};

/** Le texte déposé, et ce qu'il faut en savoir. */
const BlocTexte = ({ petition: p }: { petition: PetitionDetail }) => (
  <section className={classes.bloc} aria-labelledby="texte-petition">
    <h2 id="texte-petition" className={classes.blocTitre}>
      <BookOpen aria-hidden="true" />
      Le texte de la pétition
    </h2>
    {/* `extrait` en repli : une réponse mise en cache avant l'ajout de `texte` n'en a pas. */}
    <TextePetition texte={p.texte || p.extrait} />
    {p.texteIncomplet ? (
      <p className={classes.note}>
        Le jeu de données coupe les textes vers 10 000 caractères : la fin de celui-ci peut manquer.
        Le texte intégral est sur la <LienExterne href={p.url}>page officielle</LienExterne>.
      </p>
    ) : null}
    <p className={classes.note}>
      Texte déposé par un citoyen et publié par{" "}
      {p.chambre === "senat" ? "le Sénat" : "l'Assemblée nationale"} après examen de sa
      recevabilité. Courriels et numéros de téléphone masqués par CLAIR.
    </p>
  </section>
);

/**
 * Fiche d'une pétition (`/petitions/:chambre/:numero`) : signatures dans le temps, texte, textes
 * parlementaires visés et surtout son parcours, daté et sourcé. Le statut de la plateforme n'est
 * jamais montré comme un fait : il vaut « ouverte » par défaut à la source.
 */
export const PetitionFicheScreen = ({
  chambre,
  numero,
  initialData,
  maintenant,
}: PetitionFicheScreenProps) => {
  const { Link: Lien } = useNavigation();
  const jour = jourAParis(useMaintenant(maintenant));
  const query = useApiQuery<PetitionReponse>(
    `/petitions/${encodeURIComponent(chambre)}/${encodeURIComponent(numero)}`,
    {},
    { initialData },
  );

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement de la pétition…" variant="skeleton" lines={6} />
      </Container>
    );
  }
  if (query.isError) {
    return (
      <Container className={classes.page}>
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <EmptyState
            title="Pétition introuvable"
            description="Cette pétition n'existe pas ou n'est plus publiée."
            action={<Link href="/petitions">Voir toutes les pétitions</Link>}
          />
        ) : (
          <ErrorState
            message="La pétition n'a pas pu être chargée. Vérifiez votre connexion puis réessayez."
            onRetry={() => query.refetch()}
          />
        )}
      </Container>
    );
  }

  const p = query.data.data;
  const courbe = courbeSignatures(p);
  return (
    <Container className={classes.page}>
      <nav aria-label="Fil d'Ariane" className={classes.fil}>
        <Lien href="/petitions" className={classes.retour} aria-label="Toutes les pétitions">
          <ArrowLeft aria-hidden="true" />
        </Lien>
        <Lien href="/petitions">Pétitions</Lien>
        <span aria-hidden="true">/</span>
        <span className={classes.courant} aria-current="page">
          n° {p.numero}
        </span>
      </nav>

      <EnTete petition={p} jour={jour} />
      <Chiffres petition={p} />
      {courbe ? (
        <EvolutionSignatures
          courbe={courbe}
          releves={p.releves}
          dernierFichier={p.fichiers?.dernierFichier ?? null}
        />
      ) : null}
      <BlocTexte petition={p} />
      {p.textes && p.textes.length > 0 ? <TextesVises textes={p.textes} /> : null}
      <ParcoursPetition petition={p} jour={jour} />
      <DossiersPetition etapes={p.etapes} />

      <p className={classes.sources}>
        Sources :{" "}
        {p.chambre === "senat"
          ? "jeu « Pétitions du Sénat »"
          : "jeu « Pétitions de l'Assemblée nationale »"}{" "}
        de data.gouv.fr (Licence Ouverte), mis à jour chaque semaine ; agenda des commissions et
        dossiers législatifs de l'Assemblée nationale ; page officielle de la pétition. Dernière
        mise à jour : {dateLongue(p.updatedAt)}.
      </p>
    </Container>
  );
};
