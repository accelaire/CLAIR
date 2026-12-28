import {
  type Chambre,
  type FonctionGouvernementale,
  type FonctionPresidence,
  PERIODE_FICHE,
  PRESENCE_HORS_CALCUL,
  PRESENCE_SENAT_EXPLICATION,
  PRESENCE_SENAT_NON_MESURABLE,
  presideUneAssemblee,
  SEUIL_SCRUTINS_CLASSEMENT,
  type StatsParlementaireDetail,
} from "@clair/data";
import { CircleQuestionMark, MessageSquare, ShieldCheck, Users, Vote } from "lucide-react";
import { type CarteChiffreProps, RangeeChiffres } from "../shared/carte-chiffre/CarteChiffre.tsx";
import { bilanDesPostes, cartesGouvernement } from "../shared/gouvernements/StatsGouvernement.tsx";
import { formatDate, formatNombre } from "../shared/parlementaires/chambre.ts";
import { detailParNature } from "../shared/questions/questions.ts";
import classes from "./ParlementaireFicheScreen.module.css";

type FicheStatistiquesProps = {
  stats: StatsParlementaireDetail;
  /** « Statistiques » pour un mandat en cours, « Bilan de son mandat » sinon. */
  titre: string;
  /** Date du dernier calcul. */
  calculeLe: string | null;
  chambre: Chambre;
  /** Fonctions de l'élu : un président d'assemblée en exercice ne vote pas, par usage. */
  fonctions?: readonly FonctionPresidence[];
  /** Adresse de l'onglet qui détaille une carte ; `undefined` si la fiche ne l'a pas. */
  listeHref?: (onglet: "votes" | "interventions" | "questions") => string | undefined;
  /** Postes au Gouvernement : leur bilan fait une seconde rangée de cartes. */
  fonctionsGouvernementales?: readonly FonctionGouvernementale[];
  /** Exerce aujourd'hui une fonction au Gouvernement : sa rangée passe en tête. */
  gouvernementEnCours?: boolean;
};

const CARRIERE =
  "Calculé sur l'ensemble de la carrière parlementaire, Assemblée et Sénat, tous mandats confondus.";

const taux = (valeur: number) => `${formatNombre(valeur)}% tous scrutins`;

type CartePresenceProps = Pick<FicheStatistiquesProps, "stats" | "chambre"> & {
  /** Préside son assemblée en ce moment. */
  preside: boolean;
};

/**
 * Carte de présence, la même structure dans les deux chambres (#108, portée de
 * `apps/web/components/parlementaire/stats-parlementaire.tsx`) : la présence aux votes solennels en
 * tête, le taux sur tous les scrutins en second. Au Sénat, ce second taux est une participation :
 * les scrutins ordinaires y sont votés par groupe.
 */
const cartePresence = ({ stats, chambre, preside }: CartePresenceProps): CarteChiffreProps => {
  const solennel = stats.presenceSolennel ?? null;
  const senat = chambre === "senat";
  const commun = { icon: <ShieldCheck /> };

  // Président d'assemblée en exercice : il ne vote pas. Sa présence de carrière aux votes
  // solennels, présidences exclues, reste lisible en second.
  if (preside) {
    const president = senat ? "le président du Sénat" : "le président de l'Assemblée";
    return {
      ...commun,
      label: "Présence",
      value: "Ne vote pas",
      detail: solennel === null ? undefined : `${formatNombre(solennel)}% hors présidence`,
      help:
        `Par usage, ${president} ne prend pas part aux votes : sa présence ne se mesure pas pendant sa présidence.` +
        (solennel === null
          ? ""
          : " Le second chiffre est sa présence aux scrutins solennels sur le reste de sa carrière parlementaire, présidences exclues."),
    };
  }
  // Aucun scrutin où il pouvait voter sur toute la carrière : ce n'est pas 0 %.
  if (stats.presence === null) {
    return {
      ...commun,
      label: "Présence",
      value: "Non mesurable",
      help: `Aucun scrutin où cet élu pouvait voter sur la période. ${PRESENCE_HORS_CALCUL}`,
    };
  }
  if (solennel !== null) {
    return {
      ...commun,
      label: "Présence",
      value: solennel,
      unit: "%",
      detail: taux(stats.presence),
      help: senat
        ? `Présence aux scrutins solennels : part de ceux où ce sénateur a voté en personne. Le second chiffre est sa participation à tous les scrutins publics. ${PRESENCE_SENAT_EXPLICATION} ${PERIODE_FICHE}`
        : `Présence aux scrutins solennels : part de ceux où ce député a voté (pour, contre ou abstention). Le second chiffre porte sur tous les scrutins publics. ${PRESENCE_HORS_CALCUL} ${PERIODE_FICHE}`,
    };
  }
  // Un taux sur 28 scrutins se lit autrement qu'un taux sur 8 000 : on le dit.
  const scrutins = stats.scrutins ?? null;
  const peuDeScrutins =
    !senat && scrutins !== null && scrutins < SEUIL_SCRUTINS_CLASSEMENT
      ? `sur ${formatNombre(scrutins)} scrutin${scrutins > 1 ? "s" : ""} seulement`
      : undefined;
  return {
    ...commun,
    label: senat ? "Participation" : "Présence",
    value: stats.presence,
    unit: "%",
    detail: peuDeScrutins,
    help: senat
      ? `Part des scrutins publics où un bulletin a été déposé pour ce sénateur. ${PRESENCE_SENAT_EXPLICATION} ${PRESENCE_SENAT_NON_MESURABLE}`
      : `Part des scrutins publics auxquels ce député a participé (pour, contre ou abstention). ${PRESENCE_HORS_CALCUL} Sur moins de ${SEUIL_SCRUTINS_CLASSEMENT} scrutins, il n'entre pas dans le classement. ${PERIODE_FICHE}`,
  };
};

/**
 * Les cartes de l'activité parlementaire. Sur la fiche d'un membre du Gouvernement (`masquerVides`),
 * les indicateurs vides n'apparaissent pas : « 0 vote » à côté de son bilan ne dit rien d'un
 * ministre. Les autres fiches gardent toutes leurs cartes : un député sans question posée, c'est une
 * information.
 */
const cartesParlement = (
  {
    stats,
    chambre,
    calculeLe,
    fonctions = [],
    listeHref,
  }: Pick<FicheStatistiquesProps, "stats" | "chambre" | "calculeLe" | "fonctions" | "listeHref">,
  masquerVides: boolean,
): CarteChiffreProps[] => {
  const preside = presideUneAssemblee(fonctions);
  const auGouvernement = stats.interventionsGouvernement ?? 0;
  const { loyaute, participation, interventions, questions } = stats;
  const calcul = calculeLe ? ` Calculé par CLAIR le ${formatDate(calculeLe)}.` : "";
  const cartes: Array<CarteChiffreProps & { vide: boolean }> = [
    {
      ...cartePresence({ stats, chambre, preside }),
      vide: !preside && stats.presence === null,
    },
    {
      label: "Loyauté au groupe",
      value: loyaute ?? "—",
      unit: loyaute === null ? undefined : "%",
      icon: <Users />,
      detail: loyaute === null ? "aucun vote à comparer" : undefined,
      help: `Part des votes conformes à la position majoritaire de son groupe au moment du vote. ${PERIODE_FICHE}${calcul}`,
      vide: loyaute === null,
    },
    {
      label: "Votes",
      value: participation,
      icon: <Vote />,
      href: participation > 0 ? listeHref?.("votes") : undefined,
      help: `Nombre de scrutins publics auxquels ce parlementaire a pris part. ${CARRIERE}${calcul}`,
      vide: participation === 0,
    },
    {
      label: "Interventions",
      value: interventions,
      icon: <MessageSquare />,
      href: interventions + auGouvernement > 0 ? listeHref?.("interventions") : undefined,
      detail:
        auGouvernement > 0 ? `(+ ${formatNombre(auGouvernement)} au Gouvernement)` : undefined,
      help: `Nombre de prises de parole en séance publique, hors interruptions et présidence de séance. ${CARRIERE}${
        auGouvernement > 0
          ? " Entre parenthèses, celles faites comme membre du Gouvernement (réponses, défense de ses textes) : elles ne comptent pas dans l'activité parlementaire ni dans les classements."
          : ""
      }${calcul}`,
      vide: interventions + auGouvernement === 0,
    },
    {
      label: "Questions posées",
      value: questions,
      icon: <CircleQuestionMark />,
      href: questions > 0 ? listeHref?.("questions") : undefined,
      help: [
        "Questions au Gouvernement déposées, quel que soit leur sort : écrites, orales sans débat et posées en séance publique.",
        detailParNature(stats.questionsParNature),
        `Données depuis la XIVe législature (juin 2012) à l’Assemblée et depuis 1978 au Sénat. ${CARRIERE}${calcul}`,
      ]
        .filter(Boolean)
        .join(" "),
      vide: questions === 0,
    },
  ];
  return cartes.flatMap(({ vide, ...carte }) => (masquerVides && vide ? [] : [carte]));
};

/**
 * Chiffres clés d'un parlementaire, sur toute sa carrière. Un membre du Gouvernement, en poste ou
 * ancien, a deux rangées, son bilan au Gouvernement et son activité au Parlement, la fonction en
 * cours d'abord ; les autres n'en ont qu'une. Ce sont des données calculées par CLAIR : la période,
 * la méthode et la date du calcul sont dans les bulles d'aide. Une carte dont la liste est dans un
 * onglet y mène.
 */
export const FicheStatistiques = ({
  titre,
  fonctionsGouvernementales = [],
  gouvernementEnCours = false,
  ...props
}: FicheStatistiquesProps) => {
  const ministre = fonctionsGouvernementales.some((f) => f.type === "poste_ministeriel");
  const bilan = bilanDesPostes(fonctionsGouvernementales);
  const rangees = [
    {
      cle: "gouvernement",
      titre: "Au gouvernement",
      cartes: bilan ? cartesGouvernement(bilan) : [],
    },
    { cle: "parlement", titre: "Au Parlement", cartes: cartesParlement(props, ministre) },
  ].filter(({ cartes }) => cartes.length > 0);
  if (!gouvernementEnCours) rangees.reverse();
  const [premiere, seconde] = rangees;
  if (!premiere) return null;
  return (
    <section aria-labelledby="statistiques">
      <h2 id="statistiques" className={classes.titreStats}>
        {/* « Bilan de son mandat » parlerait d'un mandat dont rien n'est montré. */}
        {!seconde && premiere.cle === "gouvernement" ? "Bilan au Gouvernement" : titre}
      </h2>
      {seconde ? (
        <div className={classes.rangees}>
          {rangees.map((rangee) => (
            <section key={rangee.cle} aria-labelledby={`statistiques-${rangee.cle}`}>
              <h3 id={`statistiques-${rangee.cle}`} className={classes.titreRangee}>
                {rangee.titre}
              </h3>
              <RangeeChiffres cartes={rangee.cartes} />
            </section>
          ))}
        </div>
      ) : (
        <RangeeChiffres cartes={premiere.cartes} />
      )}
    </section>
  );
};
