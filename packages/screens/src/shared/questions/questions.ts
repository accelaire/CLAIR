import type {
  Chambre,
  FonctionGouvernementale,
  NatureQuestion,
  StatsNatureQuestions,
  StatsQuestions,
  StatutQuestion,
} from "@clair/data";

/**
 * Libellés et règles d'affichage des questions au Gouvernement (reprise de `lib/questions.ts`,
 * apps/web). Taux de réponse = répondues / (répondues + en attente depuis plus de deux mois). Les
 * caduques sont hors de ce taux mais leur nombre l'accompagne toujours ; pour un poste ou un
 * gouvernement terminé, on affiche le taux caduques comprises, l'autre valant presque toujours 100 %.
 */

export const NATURES_QUESTION: readonly NatureQuestion[] = ["ecrite", "orale", "gouvernement"];

export const LIBELLES_NATURE_QUESTION: Record<
  NatureQuestion,
  { singulier: string; pluriel: string; onglet: string }
> = {
  ecrite: { singulier: "Question écrite", pluriel: "questions écrites", onglet: "Écrites" },
  orale: {
    singulier: "Question orale sans débat",
    pluriel: "questions orales sans débat",
    onglet: "Orales sans débat",
  },
  gouvernement: {
    singulier: "Question au Gouvernement",
    pluriel: "questions au Gouvernement en séance",
    onglet: "En séance",
  },
};

export const LIBELLES_STATUT_QUESTION: Record<StatutQuestion, string> = {
  en_attente: "En attente de réponse",
  repondue: "Répondue",
  retiree: "Retirée",
  caduque: "Caduque, sans réponse",
  fin_mandat: "Close : fin du mandat de l’auteur",
  transformee: "Transformée",
  annulee: "Séance annulée",
};

/** Les statuts proposés en filtre, dans l'ordre où on les cherche. */
export const STATUTS_FILTRE: readonly StatutQuestion[] = [
  "repondue",
  "en_attente",
  "caduque",
  "retiree",
  "transformee",
  "fin_mandat",
  "annulee",
];

/** « QE n° 4224 », « QOSD n° 842 », « QG n° 1851 » : la référence que publient les deux chambres. */
export function referenceQuestion(q: {
  nature: NatureQuestion;
  numero: string;
  legislature: number | null;
  chambre: Chambre;
}): string {
  const sigle = q.nature === "ecrite" ? "QE" : q.nature === "orale" ? "QOSD" : "QG";
  const numero = q.numero.replace(/^0+(?=\d)/, "");
  return q.chambre === "assemblee" && q.legislature
    ? `${sigle} n° ${numero} (${q.legislature}e législature)`
    : `${sigle} n° ${numero}`;
}

/** 61,6 % ; « — » sans valeur. */
export function pourcentage(v: number | null): string {
  return v === null ? "—" : `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}\u00a0%`;
}

/** « le jour même », « 1 jour », « 126 jours ». */
export function delaiEnJours(jours: number | null): string | null {
  if (jours === null) return null;
  if (jours === 0) return "le jour même";
  return `${jours.toLocaleString("fr-FR")} jour${jours > 1 ? "s" : ""}`;
}

/** Une part en pourcentage à une décimale, comme l'API : 99,6 % ne s'arrondit pas en 100 %. */
function part(n: number, sur: number): number | null {
  return sur > 0 ? Math.round((n / sur) * 1000) / 10 : null;
}

const VIDE: StatsNatureQuestions = {
  recues: 0,
  parChambre: { assemblee: 0, senat: 0 },
  repondues: 0,
  tauxReponse: null,
  tauxReponseCaduquesComprises: null,
  caduques: 0,
  enAttente: 0,
  enAttenteHorsDelai: 0,
  closesSansReponse: { retirees: 0, transformees: 0, finMandat: 0, annulees: 0 },
  delaiMedianJours: null,
  reponduesDansLesDelais: 0,
  partDansLesDelais: null,
  signalement: { signalees: 0, repondues: 0, reponduesDansLesDixJours: 0, delaiMedianJours: null },
};

/**
 * La somme des statistiques de plusieurs postes (des postes reconduits d'un
 * gouvernement à l'autre, sur la frise d'une fiche). Les comptes s'ajoutent et
 * les taux se recalculent sur eux ; les médianes ne s'additionnent pas : null
 * dès qu'il y a plus d'un poste. Null si aucun poste n'a de données.
 */
export function cumulerStatsQuestions(
  liste: ReadonlyArray<StatsQuestions | null | undefined>,
): StatsQuestions | null {
  const avec = liste.filter((s): s is StatsQuestions => !!s);
  const [premier, ...suite] = avec;
  if (!premier) return null;
  if (suite.length === 0) return premier;
  const nature = (cle: "ecrites" | "orales"): StatsNatureQuestions => {
    const t = avec.reduce<StatsNatureQuestions>((a, s) => {
      const b = s[cle];
      return {
        ...a,
        recues: a.recues + b.recues,
        parChambre: {
          assemblee: a.parChambre.assemblee + b.parChambre.assemblee,
          senat: a.parChambre.senat + b.parChambre.senat,
        },
        repondues: a.repondues + b.repondues,
        caduques: a.caduques + b.caduques,
        enAttente: a.enAttente + b.enAttente,
        enAttenteHorsDelai: a.enAttenteHorsDelai + b.enAttenteHorsDelai,
        closesSansReponse: {
          retirees: a.closesSansReponse.retirees + b.closesSansReponse.retirees,
          transformees: a.closesSansReponse.transformees + b.closesSansReponse.transformees,
          finMandat: a.closesSansReponse.finMandat + b.closesSansReponse.finMandat,
          annulees: a.closesSansReponse.annulees + b.closesSansReponse.annulees,
        },
        reponduesDansLesDelais: a.reponduesDansLesDelais + b.reponduesDansLesDelais,
        signalement: {
          signalees: a.signalement.signalees + b.signalement.signalees,
          repondues: a.signalement.repondues + b.signalement.repondues,
          reponduesDansLesDixJours:
            a.signalement.reponduesDansLesDixJours + b.signalement.reponduesDansLesDixJours,
          delaiMedianJours: null,
        },
      };
    }, VIDE);
    return {
      ...t,
      tauxReponse: part(t.repondues, t.repondues + t.enAttenteHorsDelai),
      tauxReponseCaduquesComprises: part(
        t.repondues,
        t.repondues + t.enAttenteHorsDelai + t.caduques,
      ),
      partDansLesDelais: part(t.reponduesDansLesDelais, t.repondues),
      delaiMedianJours: null,
    };
  };
  return {
    ecrites: nature("ecrites"),
    orales: nature("orales"),
    gouvernement: avec.reduce(
      (a, s) => ({
        recues: a.recues + s.gouvernement.recues,
        parChambre: {
          assemblee: a.parChambre.assemblee + s.gouvernement.parChambre.assemblee,
          senat: a.parChambre.senat + s.gouvernement.parChambre.senat,
        },
      }),
      { recues: 0, parChambre: { assemblee: 0, senat: 0 } },
    ),
  };
}

/**
 * « Dont 81 écrites, 2 orales sans débat et 3 posées en séance. », dans
 * l'infobulle de la carte de la fiche : les natures présentes seulement, rien
 * s'il n'y en a qu'une.
 */
export function detailParNature(
  n: Record<NatureQuestion, number> | null | undefined,
): string | undefined {
  if (!n) return undefined;
  const fr = (v: number) => v.toLocaleString("fr-FR");
  const morceaux = [
    n.ecrite > 0 && `${fr(n.ecrite)} écrite${n.ecrite > 1 ? "s" : ""}`,
    n.orale > 0 && `${fr(n.orale)} orale${n.orale > 1 ? "s" : ""} sans débat`,
    n.gouvernement > 0 && `${fr(n.gouvernement)} posée${n.gouvernement > 1 ? "s" : ""} en séance`,
  ].filter((m): m is string => !!m);
  if (morceaux.length < 2) return undefined;
  return `Dont ${morceaux.slice(0, -1).join(", ")} et ${morceaux[morceaux.length - 1]}.`;
}

/** Questions reçues, toutes natures. */
export function totalRecues(s: StatsQuestions | null | undefined): number {
  return s ? s.ecrites.recues + s.orales.recues + s.gouvernement.recues : 0;
}

/**
 * Le taux de réponse à afficher, et ce qui doit l'accompagner (D3, D3 bis).
 *
 * En fonction : répondues / (répondues + en attente hors délai), les caduques
 * comptées à côté. Terminé : ce taux vaut presque toujours 100 % (ce qui n'a
 * pas eu de réponse est devenu caduc ou a suivi le ministère), d'où le taux
 * caduques comprises.
 */
export function tauxAffiche(
  s: StatsNatureQuestions,
  termine: boolean,
): {
  valeur: number | null;
  libelle: string;
  caduques: string;
} {
  return {
    valeur: termine ? s.tauxReponseCaduquesComprises : s.tauxReponse,
    libelle: termine ? "Taux de réponse, caduques comprises" : "Taux de réponse",
    caduques: `${s.caduques.toLocaleString("fr-FR")} caduque${s.caduques > 1 ? "s" : ""} sans réponse`,
  };
}

/**
 * Le membre du Gouvernement dont la fiche doit montrer les questions reçues :
 * celui d'un poste couvert par les données (depuis juin 2017). Null sinon, et
 * aucune requête n'est faite.
 */
export function membreAvecQuestions(
  fonctions: readonly FonctionGouvernementale[] | null | undefined,
): string | null {
  return fonctions?.find((f) => f.membreSlug && f.questions)?.membreSlug ?? null;
}
