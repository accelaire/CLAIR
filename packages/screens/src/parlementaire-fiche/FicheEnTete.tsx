import type {
  ApplicationDuMembre,
  Chambre,
  ParlementaireDetail,
  QuestionsDuMembre,
} from "@clair/data";
import { couleurGroupe, useNavigation } from "@clair/ui";
import { Briefcase, Calendar, Globe, Mail, MapPin, Users } from "lucide-react";
import type { ReactNode } from "react";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { fonctionEnCours } from "../shared/gouvernements/gouvernements.ts";
import {
  LigneSources,
  SOURCE_ASSEMBLEE,
  SOURCE_SENAT,
  sourceLexImpact,
} from "../shared/gouvernements/LigneSources.tsx";
import {
  CHAMBRE_CONFIG,
  fonctionDe,
  formatDate,
  groupeHref,
  majuscule,
} from "../shared/parlementaires/chambre.ts";
import {
  fonctionsLocalesEnVue,
  sourceMandatsLocaux,
} from "../shared/parlementaires/mandats-locaux.ts";
import { IconeFacebook, IconeTwitter } from "./icones.tsx";
import classes from "./ParlementaireFicheScreen.module.css";
import { TitresFiche } from "./TitresFiche.tsx";

/** Lien X (Twitter) d'un identifiant, avec ou sans « @ ». */
const lienX = (identifiant: string) => `https://x.com/${identifiant.replace(/^@/, "")}`;

/** Page Facebook : l'adresse complète, ou l'identifiant seul. */
const lienFacebook = (page: string) =>
  page.startsWith("http") ? page : `https://facebook.com/${page}`;

/** Un lien de contact, réduit à son icône : le libellé est lu par les lecteurs d'écran. */
const Contact = ({
  href,
  label,
  externe = true,
  children,
}: {
  href: string;
  label: string;
  externe?: boolean;
  children: ReactNode;
}) => (
  <li>
    <a
      href={href}
      className={classes.contact}
      title={label}
      {...(externe ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
      <span className="clair-visually-hidden">
        {label}
        {externe ? " (nouvelle fenêtre)" : ""}
      </span>
    </a>
  </li>
);

/**
 * En-tête de la fiche, dans l'ordre d'apps/web : fil, photo, nom (unique `h1`), titres en cours,
 * mention d'un mandat terminé, groupe, circonscription, profession, naissance, contacts, source.
 */
export const FicheEnTete = ({
  fiche,
  chambre,
  questionsRecues,
  applicationLois,
}: {
  fiche: ParlementaireDetail;
  chambre: Chambre;
  /** Blocs du Gouvernement présents sur la fiche : leurs sources sont citées ici. */
  questionsRecues?: QuestionsDuMembre;
  applicationLois?: ApplicationDuMembre;
}) => {
  const { Link } = useNavigation();
  const config = CHAMBRE_CONFIG[chambre];
  const nom = `${fiche.prenom} ${fiche.nom}`;
  const senat = chambre === "senat";
  const circonscription = fiche.circonscription
    ? senat
      ? fiche.circonscription.nom
      : `${fiche.circonscription.nom} (${fiche.circonscription.departement})`
    : null;
  const infos = [
    circonscription ? { cle: "lieu", icone: <MapPin />, texte: circonscription } : null,
    senat && fiche.serie ? { cle: "serie", texte: `Série ${fiche.serie}`, petit: true } : null,
    senat && fiche.commissionPermanente
      ? { cle: "commission", texte: fiche.commissionPermanente, petit: true }
      : null,
    fiche.profession ? { cle: "profession", icone: <Briefcase />, texte: fiche.profession } : null,
    fiche.dateNaissance
      ? {
          cle: "naissance",
          icone: <Calendar />,
          texte: formatDate(fiche.dateNaissance),
          annonce: `${fiche.sexe === "F" ? "Née" : "Né"} le `,
        }
      : null,
  ].filter((info) => info !== null);
  const auGouvernement = fonctionEnCours(fiche.fonctionsGouvernementales, fiche.sexe) !== null;
  const maireOuPresident = fonctionsLocalesEnVue(fiche.mandatsLocaux?.mandats).length > 0;
  // Sous un titre, « Mandat terminé » ne dirait pas quel mandat.
  const finDeMandat =
    auGouvernement || maireOuPresident
      ? majuscule(fonctionDe(chambre, fiche.sexe, false))
      : "Mandat terminé";
  const fonctions = fiche.fonctionsGouvernementales ?? [];
  const lois = applicationLois?.data;
  // Les fonctions au Gouvernement viennent de l'Assemblée, leur bilan et les questions reçues des
  // deux chambres, l'application des lois de LexImpact.
  const sources = [
    senat ? SOURCE_SENAT : SOURCE_ASSEMBLEE,
    ...(fonctions.length > 0 ? [SOURCE_ASSEMBLEE] : []),
    ...(questionsRecues || fonctions.some((f) => f.bilan) ? [SOURCE_ASSEMBLEE, SOURCE_SENAT] : []),
    ...(applicationLois && (lois?.chefDeFile || lois?.cosignataire)
      ? [sourceLexImpact(applicationLois.source.url)]
      : []),
    ...sourceMandatsLocaux(fiche.mandatsLocaux),
  ];

  return (
    <>
      <FilFiche parents={[{ label: config.titre, href: config.chemin }]} courant={nom} />
      <header className={classes.identite}>
        <div className={classes.photo}>
          {fiche.photoUrl ? (
            <img src={fiche.photoUrl} alt="" />
          ) : (
            <Users aria-hidden="true" className={classes.sansPhoto} />
          )}
        </div>
        <div className={classes.infos}>
          <h1 className={classes.nom}>{nom}</h1>
          <TitresFiche fiche={fiche} />
          {fiche.actif ? null : (
            <p className={classes.finDeMandat}>
              {finDeMandat}
              {fiche.groupe ? " · dernier groupe :" : ""}
            </p>
          )}
          {fiche.groupe ? (
            <Link href={groupeHref(chambre, fiche.groupe.slug)} className={classes.groupe}>
              <span
                className={classes.pastille}
                style={{ backgroundColor: couleurGroupe(fiche.groupe.nom, fiche.groupe.couleur) }}
                aria-hidden="true"
              />
              {fiche.groupe.nomComplet ?? fiche.groupe.nom}
            </Link>
          ) : null}
          {infos.length > 0 ? (
            <ul className={classes.details}>
              {infos.map((info) => (
                <li key={info.cle} data-petit={info.petit || undefined}>
                  {info.icone}
                  <span>
                    {info.annonce ? (
                      <span className="clair-visually-hidden">{info.annonce}</span>
                    ) : null}
                    {info.texte}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {fiche.twitter || fiche.facebook || fiche.email || fiche.siteWeb ? (
            <ul className={classes.contacts} aria-label="Contacts">
              {fiche.twitter ? (
                <Contact href={lienX(fiche.twitter)} label="X (Twitter)">
                  <IconeTwitter />
                </Contact>
              ) : null}
              {fiche.facebook ? (
                <Contact href={lienFacebook(fiche.facebook)} label="Facebook">
                  <IconeFacebook />
                </Contact>
              ) : null}
              {fiche.email ? (
                <Contact href={`mailto:${fiche.email}`} label="Courriel" externe={false}>
                  <Mail aria-hidden="true" />
                </Contact>
              ) : null}
              {fiche.siteWeb ? (
                <Contact href={fiche.siteWeb} label="Site web">
                  <Globe aria-hidden="true" />
                </Contact>
              ) : null}
            </ul>
          ) : null}
          <div className={classes.source}>
            <LigneSources
              sources={sources}
              methodologie={fonctions.length > 0 ? "/methodologie#gouvernements" : undefined}
            />
          </div>
        </div>
      </header>
    </>
  );
};
