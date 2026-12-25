"use client";

import type { DossierDetail } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight, BookOpen, Scale, Users } from "lucide-react";
import { ContexteGouvernementalBandeau } from "../shared/contexte-gouvernemental/ContexteGouvernemental.tsx";
import { EnClair } from "../shared/fiche/EnClair.tsx";
import { LoiPromulguee } from "../shared/loi-promulguee/LoiPromulguee.tsx";
import { Panneau } from "../shared/panneau/Panneau.tsx";
import { PastilleChambre } from "../shared/pastille/Pastille.tsx";
import { PetitionsVisant } from "../shared/petitions/PetitionsVisant.tsx";
import { cheminPetition, signaturesEnClair } from "../shared/petitions/petitions.ts";
import classes from "./DossierContexte.module.css";
import { TextesRepris } from "./TextesRepris.tsx";

const s = (n: number) => (n > 1 ? "s" : "");

/** Commissions saisies, la saisine au fond avant les saisines pour avis (ordre de l'API). */
const Commissions = ({ commissions }: { commissions: DossierDetail["commissions"] }) => {
  const { Link } = useNavigation();
  return (
    <section className={classes.carte} aria-labelledby="commissions">
      <h2 id="commissions" className={classes.titre}>
        <Users aria-hidden="true" />
        Commissions saisies
      </h2>
      <ul className={classes.commissions}>
        {commissions.map((commission) => (
          <li key={`${commission.slug}-${commission.role}`} className={classes.commission}>
            <span className={classes.role} data-role={commission.role}>
              {commission.role === "fond" ? "Fond" : "Avis"}
            </span>
            <span className={classes.commissionNom}>
              <Link href={`/commissions/${commission.slug}`} className={classes.commissionLien}>
                {commission.nom}
              </Link>
              <span className={classes.commissionChambre}>
                {commission.chambre === "senat" ? "Sénat" : "Assemblée nationale"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Pétitions dont ce dossier est le rapport : le lien inverse de leur fiche. */
const PetitionsExaminees = ({
  petitions,
}: {
  petitions: NonNullable<DossierDetail["petitions"]>;
}) => {
  const { Link } = useNavigation();
  return (
    <section className={classes.carte} aria-labelledby="petitions-examinees">
      <h2 id="petitions-examinees" className={classes.titre}>
        {petitions.length > 1 ? "Pétitions examinées" : "Pétition examinée"}
      </h2>
      <ul className={classes.petitions}>
        {petitions.map((petition) => (
          <li key={`${petition.chambre}-${petition.numero}`}>
            <Link href={cheminPetition(petition)}>
              Pétition n° {petition.numero} : {petition.titre}
            </Link>
            <span className={classes.commissionChambre}>
              {signaturesEnClair(petition.signatures)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Chiffres du dossier : scrutins (dont adoptés et rejetés) et amendements. */
const Chiffres = ({ dossier }: { dossier: DossierDetail }) => {
  const { totalAdopte, totalRejete } = dossier.stats;
  const chiffres = [
    { cle: "scrutins", valeur: dossier.scrutinsCount, mot: "Scrutin" },
    { cle: "adoptes", valeur: totalAdopte, mot: "Adopté" },
    { cle: "rejetes", valeur: totalRejete, mot: "Rejeté" },
    { cle: "amendements", valeur: dossier.amendementsCount, mot: "Amendement" },
  ];
  return (
    <section aria-labelledby="chiffres">
      <h2 id="chiffres" className="clair-visually-hidden">
        Chiffres du dossier
      </h2>
      <ul className={classes.chiffres}>
        {chiffres.map(({ cle, valeur, mot }) => (
          <li key={cle} data-chiffre={cle}>
            <strong>{valeur}</strong>
            <span>
              {mot}
              {s(valeur)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Barre adoptés / rejetés sous les chiffres. Décorative : les chiffres portent l'information. */
const RepartitionScrutins = ({ adoptes, rejetes }: { adoptes: number; rejetes: number }) => {
  const total = adoptes + rejetes;
  if (total === 0) return null;
  return (
    <div className={classes.repartition} aria-hidden="true">
      <p className={classes.legende}>
        <span className={classes.adopte}>
          {adoptes} adopté{s(adoptes)}
        </span>
        <span className={classes.rejete}>
          {rejetes} rejeté{s(rejetes)}
        </span>
      </p>
      <div className={classes.barre}>
        <span className={classes.partAdopte} style={{ width: `${(adoptes / total) * 100}%` }} />
        <span className={classes.partRejete} style={{ width: `${(rejetes / total) * 100}%` }} />
      </div>
    </div>
  );
};

/** Sur un rapport ou une mission : la loi dont il examine l'application. */
const LoiAppliquee = ({ loi }: { loi: NonNullable<DossierDetail["loiAppliquee"]> }) => {
  const { Link } = useNavigation();
  return (
    <Link href={`/dossiers/${encodeURIComponent(loi.uid)}`} className={classes.loiAppliquee}>
      <Scale className={classes.balance} aria-hidden="true" />
      <span className={classes.loiTexte}>
        <span className={classes.loiSurtitre}>
          Porte sur la loi{loi.loiNumero ? ` n°${loi.loiNumero}` : ""}
        </span>
        <span className={classes.loiTitre}>{loi.titre}</span>
        {loi.sujetSlug ? (
          <span className={classes.loiSujet}>Voir aussi l'analyse complète du sujet</span>
        ) : null}
      </span>
      <ArrowRight aria-hidden="true" />
    </Link>
  );
};

/** Rapports et missions d'application de la loi, sans vote propre. */
const TravauxApplication = ({ travaux }: { travaux: DossierDetail["travauxApplication"] }) => {
  const { Link } = useNavigation();
  return (
    <Panneau
      titre="Travaux d'application"
      icone={BookOpen}
      compte={travaux.length}
      mention="Rapports et missions portant sur cette loi, sans vote propre"
    >
      <ul className={classes.travaux}>
        {travaux.map((travail) => (
          <li key={travail.uid}>
            <Link href={`/dossiers/${encodeURIComponent(travail.uid)}`} className={classes.travail}>
              <span className={classes.travailTexte}>
                <span className={classes.travailReperes}>
                  <PastilleChambre chambre={travail.chambre} />
                  {travail.procedureLibelle}
                </span>
                <span className={classes.travailTitre}>{travail.titre}</span>
              </span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Panneau>
  );
};

/**
 * Contexte d'un dossier, entre l'en-tête et les onglets : commissions saisies, pétitions, « Le
 * Gouvernement et ce texte » (projet de loi, 49.3, motions), résumé IA (signalé), chiffres, loi
 * promulguée et son application, loi appliquée, travaux d'application et textes repris.
 */
export const DossierContexte = ({
  dossier,
  mesuresHref,
}: {
  dossier: DossierDetail;
  /** Adresse de l'onglet « Application », quand la loi attend des mesures. */
  mesuresHref?: string;
}) => (
  <>
    {dossier.commissions.length > 0 ? <Commissions commissions={dossier.commissions} /> : null}
    {dossier.petitions && dossier.petitions.length > 0 ? (
      <PetitionsExaminees petitions={dossier.petitions} />
    ) : null}
    <PetitionsVisant petitions={dossier.petitionsVisant} />
    <ContexteGouvernementalBandeau contexte={dossier.gouvernement} dossierUid={dossier.uid} />
    {dossier.resumeIA ? (
      <EnClair
        resume={dossier.resumeIA}
        renvois={dossier.renvoisResume}
        version="à la date du résumé"
      />
    ) : null}
    <Chiffres dossier={dossier} />
    <RepartitionScrutins adoptes={dossier.stats.totalAdopte} rejetes={dossier.stats.totalRejete} />
    {dossier.loiNumero || dossier.application?.numero ? (
      <div className={classes.bloc}>
        <LoiPromulguee
          loiNumero={dossier.loiNumero}
          loiTitre={dossier.loiTitre}
          loiDateJO={dossier.loiDateJO}
          urlLegifrance={dossier.urlLegifrance}
          urlJournalOfficiel={dossier.urlJournalOfficiel}
          application={dossier.application}
          mesuresHref={mesuresHref}
        />
      </div>
    ) : null}
    {dossier.loiAppliquee ? <LoiAppliquee loi={dossier.loiAppliquee} /> : null}
    {dossier.travauxApplication.length > 0 ? (
      <div className={classes.bloc}>
        <TravauxApplication travaux={dossier.travauxApplication} />
      </div>
    ) : null}
    <TextesRepris reprend={dossier.reprend} reprisPar={dossier.reprisPar} />
  </>
);
