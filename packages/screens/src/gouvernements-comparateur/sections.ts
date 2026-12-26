import type { GouvernementCompare } from "@clair/data";
import {
  ClipboardCheck,
  FileText,
  Gavel,
  type LucideIcon,
  Mail,
  MessageSquare,
  Mic,
  Users,
} from "lucide-react";
import {
  type Cellule,
  celluleDe,
  DEFINITIONS,
  enDecimal,
  enJours,
  enPourcent,
  format,
  partOuNombres,
} from "../shared/comparaison/comparer.ts";
import type { LigneComparee, SectionComparee } from "../shared/comparaison/TableauComparatif.tsx";
import { duree } from "../shared/gouvernements/gouvernements.ts";

/** Les chiffres comparés de gouvernements, section par section. `jour` : aujourd'hui, à Paris. */
export const sectionsGouvernements = (
  gs: readonly GouvernementCompare[],
  jour: string,
): SectionComparee[] => {
  const page = (g: GouvernementCompare, onglet: string) =>
    `/gouvernements/${g.gouvernement.slug}#${onglet}`;
  const ligne = (
    libelle: string,
    cellule: (g: GouvernementCompare) => Cellule,
    extra: Omit<LigneComparee, "libelle" | "cellules"> = {},
  ) => ({
    libelle,
    ...extra,
    cellules: gs.map(cellule),
  });
  const natures = (
    cle: "ecrites" | "orales",
    titre: string,
    icone: LucideIcon,
    aide: string,
  ): SectionComparee => ({
    titre,
    icone,
    aide,
    lignes: [
      ligne("Reçues", (g) =>
        celluleDe(g.questions, (q) => q[cle].recues, { lien: page(g, "questions") }),
      ),
      ligne(
        "dont déposées avant sa nomination",
        (g) => celluleDe(g.questions, (q) => q[cle].heritees.recues),
        { detail: true, aide: DEFINITIONS.heritees },
      ),
      // Sénat avant 2017 (surtout avant juin 2002) : une fois, sous les écrites, et seulement quand un gouvernement en a.
      ...(cle === "ecrites" && gs.some((g) => (g.questions.valeurs?.deduites?.nombre ?? 0) > 0)
        ? [
            ligne(
              "Au ministre déduit, toutes natures",
              (g) => celluleDe(g.questions, (q) => q.deduites?.nombre ?? 0),
              { detail: true, aide: DEFINITIONS.deduitesComptees },
            ),
          ]
        : []),
      ligne("Répondues", (g) => celluleDe(g.questions, (q) => q[cle].repondues)),
      ligne(
        "Taux de réponse, caduques comprises",
        (g) =>
          celluleDe(g.questions, (q) => q[cle].tauxReponseCaduquesComprises, {
            texte: (q) => enPourcent(q[cle].tauxReponseCaduquesComprises),
          }),
        {
          aide: DEFINITIONS.tauxCaduquesComprises,
          jauge: true,
        },
      ),
      ligne("Caduques", (g) => celluleDe(g.questions, (q) => q[cle].caduques), {
        aide: DEFINITIONS.caduques,
      }),
      ligne(
        "dont déposées avant sa nomination",
        (g) => celluleDe(g.questions, (q) => q[cle].heritees.caduques),
        { detail: true, aide: DEFINITIONS.heritees },
      ),
      ligne("En attente", (g) => celluleDe(g.questions, (q) => q[cle].enAttente), {
        aide: DEFINITIONS.enAttente,
      }),
      ligne(
        "dont depuis plus de deux mois",
        (g) => celluleDe(g.questions, (q) => q[cle].enAttenteHorsDelai),
        { detail: true },
      ),
      ligne(
        "Délai médian de réponse",
        (g) =>
          celluleDe(g.questions, (q) => q[cle].delaiMedianJours, {
            texte: (q) => enJours(q[cle].delaiMedianJours),
          }),
        {
          aide: DEFINITIONS.delaiMedian,
        },
      ),
      ligne(
        "Répondues dans les deux mois",
        (g) =>
          celluleDe(g.questions, (q) => q[cle].partDansLesDelais, {
            texte: (q) => enPourcent(q[cle].partDansLesDelais),
          }),
        {
          aide: DEFINITIONS.dansLesDelais,
          jauge: true,
        },
      ),
    ],
  });

  return [
    {
      titre: "Composition",
      icone: Users,
      lignes: [
        ligne("Durée", (g) => ({
          couverture: g.composition.couverture,
          valeur: g.jours,
          texte: duree(g.gouvernement.dateDebut, g.gouvernement.dateFin ?? jour),
        })),
        ligne(
          "Membres",
          (g) => celluleDe(g.composition, (v) => v.membres, { lien: page(g, "composition") }),
          { aide: DEFINITIONS.membres },
        ),
        ligne("Femmes", (g) =>
          celluleDe(g.composition, (v) => v.femmes, {
            texte: (v) =>
              `${format.nombre(v.femmes)}${v.partFemmes === null ? "" : ` (${format.pourcent(v.partFemmes)})`}`,
          }),
        ),
        ligne(
          "Postes",
          (g) => celluleDe(g.composition, (v) => v.postes, { lien: page(g, "postes") }),
          { aide: DEFINITIONS.postes },
        ),
        ligne("Changements de composition", (g) => celluleDe(g.composition, (v) => v.changements), {
          aide: DEFINITIONS.changements,
        }),
        ligne("Membres ayant une fiche de parlementaire", (g) =>
          celluleDe(g.composition, (v) => v.membresAvecFiche),
        ),
      ],
    },
    {
      titre: "Textes portés",
      icone: FileText,
      aide: DEFINITIONS.textesPortes,
      lignes: [
        ligne("Projets de loi", (g) =>
          celluleDe(g.textes, (v) => v.portes, { lien: page(g, "textes") }),
        ),
        ligne("dont promulgués", (g) => celluleDe(g.textes, (v) => v.parStadePortes.promulgue), {
          detail: true,
        }),
        ligne(
          "dont encore en navette",
          (g) =>
            celluleDe(
              g.textes,
              (v) => v.parStadePortes.adopte + v.parStadePortes.examine + v.parStadePortes.depose,
            ),
          {
            detail: true,
            aide: DEFINITIONS.navette,
          },
        ),
        ligne(
          "Par mois",
          (g) =>
            celluleDe(g.textes, (v) => v.portesParMois, {
              texte: (v) => enDecimal(v.portesParMois),
            }),
          { detail: true, aide: DEFINITIONS.parMois },
        ),
        ligne("Ratifications d’ordonnances", (g) =>
          celluleDe(g.textes, (v) => v.parNature.ratification_ordonnance),
        ),
        ligne("Conventions internationales", (g) =>
          celluleDe(g.textes, (v) => v.parNature.convention),
        ),
      ],
    },
    {
      titre: "49.3 et censure",
      icone: Gavel,
      lignes: [
        ligne("Recours au 49.3", (g) =>
          celluleDe(g.censure, (v) => v.engagements, { lien: page(g, "censure") }),
        ),
        ligne(
          "Par mois",
          (g) =>
            celluleDe(g.censure, (v) => v.engagementsParMois, {
              texte: (v) => enDecimal(v.engagementsParMois),
            }),
          { detail: true, aide: DEFINITIONS.parMois },
        ),
        ligne("Motions de censure", (g) =>
          celluleDe(g.censure, (v) => v.motions, { lien: page(g, "censure") }),
        ),
        ligne("dont adoptées", (g) => celluleDe(g.censure, (v) => v.motionsAdoptees), {
          detail: true,
        }),
      ],
    },
    natures("ecrites", "Questions écrites", Mail, DEFINITIONS.questionsEcrites),
    natures("orales", "Questions orales sans débat", MessageSquare, DEFINITIONS.questionsOrales),
    {
      titre: "En séance",
      icone: Mic,
      lignes: [
        ligne(
          "Questions au Gouvernement",
          (g) =>
            celluleDe(g.questions, (q) => q.gouvernement.recues, { lien: page(g, "questions") }),
          { aide: DEFINITIONS.questionsAuGouvernement },
        ),
        ligne(
          "Par mois",
          (g) =>
            celluleDe(g.questions, (q) => q.gouvernement.parMois, {
              texte: (q) => enDecimal(q.gouvernement.parMois),
            }),
          { detail: true, aide: DEFINITIONS.parMois },
        ),
        ligne(
          "Réponses des ministres en séance",
          (g) => celluleDe(g.reponsesSeance, (v) => v.total),
          { aide: DEFINITIONS.reponsesSeance },
        ),
        ligne(
          "Par mois",
          (g) =>
            celluleDe(g.reponsesSeance, (v) => v.parMois, { texte: (v) => enDecimal(v.parMois) }),
          { detail: true, aide: DEFINITIONS.parMois },
        ),
      ],
    },
    {
      titre: "Application des lois",
      icone: ClipboardCheck,
      aide: DEFINITIONS.application,
      lignes: [
        ligne("Lois promulguées sous ce gouvernement", (g) =>
          celluleDe(g.application, (v) => v.lois, { lien: page(g, "application") }),
        ),
        ligne("Mesures attendues", (g) => celluleDe(g.application, (v) => v.mesuresAttendues)),
        ligne(
          "Appliquées dans les six mois",
          (g) =>
            celluleDe(g.application, (v) => v.sixMois.part, {
              texte: (v) => partOuNombres(v.sixMois.appliquees, v.sixMois.mesures, v.sixMois.part),
            }),
          {
            aide: DEFINITIONS.sixMois,
            jauge: true,
          },
        ),
        ligne(
          "Appliquées à son départ",
          (g) =>
            celluleDe(g.application, (v) => v.auDepart?.taux ?? null, {
              texte: (v) =>
                v.auDepart
                  ? partOuNombres(v.auDepart.appliquees, v.mesuresAttendues, v.auDepart.taux)
                  : "en fonction",
            }),
          {
            aide: DEFINITIONS.auDepart,
            jauge: true,
          },
        ),
        ligne(
          "Appliquées à ce jour",
          (g) =>
            celluleDe(g.application, (v) => v.taux, {
              texte: (v) => partOuNombres(v.mesuresAppliquees, v.mesuresAttendues, v.taux),
            }),
          {
            jauge: true,
          },
        ),
        ligne("Mesures en retard", (g) => celluleDe(g.application, (v) => v.enAttenteHorsDelai), {
          aide: DEFINITIONS.enRetard,
        }),
      ],
    },
  ];
};
