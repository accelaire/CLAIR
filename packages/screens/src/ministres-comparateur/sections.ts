import type { MembreCompare } from "@clair/data";
import { ClipboardCheck, FileText, Gavel, Landmark, Mail, MessageSquare } from "lucide-react";
import {
  type Cellule,
  COUVERTURE_COMPLETE,
  celluleDe,
  DEFINITIONS,
  enDecimal,
  enJours,
  enPourcent,
  format,
  partOuNombres,
} from "../shared/comparaison/comparer.ts";
import type { LigneComparee, SectionComparee } from "../shared/comparaison/TableauComparatif.tsx";
import { lienPersonne } from "../shared/gouvernements/gouvernements.ts";

/** Les chiffres comparés de ministres, sur leurs seuls postes au Gouvernement. */
export const sectionsMinistres = (ms: readonly MembreCompare[]): SectionComparee[] => {
  const page = (m: MembreCompare) => lienPersonne(m.membre) ?? undefined;
  const ligne = (
    libelle: string,
    cellule: (m: MembreCompare) => Cellule,
    extra: Omit<LigneComparee, "libelle" | "cellules"> = {},
  ) => ({
    libelle,
    ...extra,
    cellules: ms.map(cellule),
  });
  const liste: SectionComparee[] = [
    {
      titre: "Au Gouvernement",
      icone: Landmark,
      lignes: [
        ligne(
          "Temps au Gouvernement",
          (m) => ({
            couverture: COUVERTURE_COMPLETE,
            valeur: m.jours,
            texte: format.duree(m.jours),
          }),
          { aide: DEFINITIONS.tempsAuGouvernement },
        ),
        ligne(
          "Postes",
          (m) => ({ couverture: COUVERTURE_COMPLETE, valeur: m.postes.length, lien: page(m) }),
          { aide: DEFINITIONS.postes },
        ),
        ligne("Gouvernements", (m) => ({
          couverture: COUVERTURE_COMPLETE,
          valeur: new Set(m.postes.map((p) => p.gouvernement?.slug)).size,
        })),
      ],
    },
    {
      titre: "Textes",
      icone: FileText,
      aide: DEFINITIONS.textesMembre,
      lignes: [
        ligne("Projets de loi portés", (m) =>
          celluleDe(m.textes, (v) => v.chefDeFile.portes, { lien: page(m) }),
        ),
        ligne(
          "dont promulgués",
          (m) => celluleDe(m.textes, (v) => v.chefDeFile.parStadePortes.promulgue),
          { detail: true },
        ),
        ligne(
          "Par mois",
          (m) =>
            celluleDe(m.textes, (v) => v.portesParMois, {
              texte: (v) => enDecimal(v.portesParMois),
            }),
          { detail: true, aide: DEFINITIONS.parMois },
        ),
        ligne("Projets cosignés", (m) => celluleDe(m.textes, (v) => v.cosignataire)),
      ],
    },
    {
      titre: "Questions écrites",
      icone: Mail,
      aide: DEFINITIONS.questionsEcrites,
      lignes: [
        ligne("Reçues", (m) => celluleDe(m.questions, (q) => q.ecrites.recues, { lien: page(m) })),
        ligne(
          "dont déposées avant le début du poste",
          (m) => celluleDe(m.questions, (q) => q.ecrites.heritees.recues),
          { detail: true, aide: DEFINITIONS.heritees },
        ),
        // Sénat avant 2017 (surtout avant juin 2002) : hors des chiffres d'une personne, et seulement quand un ministre en a.
        ...(ms.some((m) => (m.questions.valeurs?.deduites?.nombre ?? 0) > 0)
          ? [
              ligne(
                "Attribuées par déduction, à part",
                (m) => celluleDe(m.questions, (q) => q.deduites?.nombre ?? 0),
                { detail: true, aide: DEFINITIONS.deduitesAPart },
              ),
            ]
          : []),
        ligne("Répondues", (m) => celluleDe(m.questions, (q) => q.ecrites.repondues)),
        ligne(
          "Taux de réponse, caduques comprises",
          (m) =>
            celluleDe(m.questions, (q) => q.ecrites.tauxReponseCaduquesComprises, {
              texte: (q) => enPourcent(q.ecrites.tauxReponseCaduquesComprises),
            }),
          {
            aide: DEFINITIONS.tauxCaduquesComprises,
            jauge: true,
          },
        ),
        ligne("Caduques", (m) => celluleDe(m.questions, (q) => q.ecrites.caduques), {
          aide: DEFINITIONS.caduques,
        }),
        ligne(
          "Délai médian de réponse",
          (m) =>
            celluleDe(m.questions, (q) => q.ecrites.delaiMedianJours, {
              texte: (q) => enJours(q.ecrites.delaiMedianJours),
            }),
          {
            aide: DEFINITIONS.delaiMedian,
          },
        ),
        ligne(
          "Répondues dans les deux mois",
          (m) =>
            celluleDe(m.questions, (q) => q.ecrites.partDansLesDelais, {
              texte: (q) => enPourcent(q.ecrites.partDansLesDelais),
            }),
          {
            aide: DEFINITIONS.dansLesDelais,
            jauge: true,
          },
        ),
      ],
    },
    {
      titre: "Questions orales et en séance",
      icone: MessageSquare,
      lignes: [
        ligne(
          "Questions orales sans débat reçues",
          (m) => celluleDe(m.questions, (q) => q.orales.recues),
          { aide: DEFINITIONS.questionsOrales },
        ),
        ligne(
          "Taux de réponse, caduques comprises",
          (m) =>
            celluleDe(m.questions, (q) => q.orales.tauxReponseCaduquesComprises, {
              texte: (q) => enPourcent(q.orales.tauxReponseCaduquesComprises),
            }),
          {
            detail: true,
            aide: DEFINITIONS.tauxCaduquesComprises,
          },
        ),
        ligne("Réponses en séance", (m) => celluleDe(m.reponsesSeance, (v) => v.total), {
          aide: DEFINITIONS.reponsesSeance,
        }),
        ligne(
          "Par mois",
          (m) =>
            celluleDe(m.reponsesSeance, (v) => v.parMois, { texte: (v) => enDecimal(v.parMois) }),
          { detail: true, aide: DEFINITIONS.parMois },
        ),
      ],
    },
    {
      titre: "Application des lois issues de ses projets",
      icone: ClipboardCheck,
      aide: DEFINITIONS.applicationMembre,
      lignes: [
        ligne("Lois (chef de file)", (m) =>
          celluleDe(m.application, (v) => v.chefDeFile?.lois ?? 0),
        ),
        ligne(
          "Appliquées dans les six mois",
          (m) =>
            celluleDe(m.application, (v) => v.chefDeFile?.sixMois.part ?? null, {
              texte: ({ chefDeFile }) =>
                chefDeFile
                  ? partOuNombres(
                      chefDeFile.sixMois.appliquees,
                      chefDeFile.sixMois.mesures,
                      chefDeFile.sixMois.part,
                    )
                  : undefined,
            }),
          { aide: DEFINITIONS.sixMois, jauge: true },
        ),
      ],
    },
  ];
  if (ms.some((m) => m.premierMinistre)) {
    liste.push({
      titre: "Premier ministre",
      icone: Gavel,
      lignes: [
        ligne("Recours au 49.3", (m) => celluleDe(m.premierMinistre, (v) => v.engagements)),
        ligne("Motions de censure", (m) => celluleDe(m.premierMinistre, (v) => v.motions)),
        ligne("dont adoptées", (m) => celluleDe(m.premierMinistre, (v) => v.motionsAdoptees), {
          detail: true,
        }),
      ],
    });
  }
  return liste;
};
