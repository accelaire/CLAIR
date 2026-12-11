// =============================================================================
// Articles de la Constitution cités dans les titres des votes (T5, #46)
// =============================================================================
//
// Les titres des scrutins citent la Constitution pour la procédure suivie
// (« la motion de censure déposée en application de l'article 49, alinéa 3, de
// la Constitution ») : 708 titres en décembre 2026, dont 303 pour le 49.3, 113
// pour le 47-1 et 146 pour le 34-1. Le lien Légifrance donne le texte exact ;
// ces explications disent ce qu'il veut dire. Une seule source pour la fiche
// sous le titre d'un scrutin et pour la page /comprendre/scrutin.

export interface ArticleConstitution {
  /** Numéro de l'article (« 49 », « 34-1 »). */
  numero: string;
  /** Alinéa expliqué à part (3 pour le 49.3) ; absent pour l'article entier. */
  alinea?: number;
  /** Ce que règle l'article, en quelques mots. */
  objet: string;
  /** Ce qu'il dit, en français courant. */
  explication: string;
}

/** Dans l'ordre de la Constitution, celui de /comprendre/scrutin. */
export const ARTICLES_CONSTITUTION: readonly ArticleConstitution[] = [
  {
    numero: '1',
    objet: 'Les principes de la République',
    explication:
      'La France est une République indivisible, laïque, démocratique et sociale. Elle assure l’égalité '
      + 'devant la loi de tous les citoyens et favorise l’égal accès des femmes et des hommes aux mandats et '
      + 'aux responsabilités.',
  },
  {
    numero: '11',
    objet: 'Le référendum',
    explication:
      'Le Président de la République peut soumettre au référendum un projet de loi sur l’organisation des '
      + 'pouvoirs publics, la politique économique, sociale ou environnementale, ou la ratification d’un '
      + 'traité, sur proposition du Gouvernement ou des deux assemblées. Depuis 2008, un référendum peut aussi '
      + 'naître de l’initiative d’un cinquième des parlementaires, soutenue par un dixième des électeurs.',
  },
  {
    numero: '13',
    objet: 'Les nominations du Président de la République',
    explication:
      'Pour les nominations les plus importantes (autorités indépendantes, grandes entreprises publiques…), '
      + 'la commission compétente de chaque assemblée donne son avis. La nomination est impossible si les votes '
      + 'contre atteignent trois cinquièmes des suffrages exprimés dans les deux commissions réunies.',
  },
  {
    numero: '25',
    objet: 'Les parlementaires et le découpage électoral',
    explication:
      'Une loi organique fixe la durée du mandat de chaque assemblée, le nombre de ses membres et les '
      + 'conditions d’éligibilité. Une commission indépendante donne son avis sur le découpage des '
      + 'circonscriptions.',
  },
  {
    numero: '34-1',
    objet: 'Les résolutions',
    explication:
      'Les assemblées peuvent voter des résolutions : elles expriment un avis ou un souhait, sans valeur '
      + 'contraignante. Le Gouvernement peut refuser l’inscription d’une résolution qui mettrait en cause sa '
      + 'responsabilité ou contiendrait des injonctions à son égard.',
  },
  {
    numero: '35',
    objet: 'L’intervention des forces armées',
    explication:
      'La déclaration de guerre est autorisée par le Parlement. Le Gouvernement informe le Parlement de toute '
      + 'intervention des forces armées à l’étranger ; au-delà de quatre mois, sa prolongation doit être '
      + 'autorisée par le Parlement.',
  },
  {
    numero: '39',
    objet: 'L’initiative des lois',
    explication:
      'Les lois naissent d’un projet du Gouvernement ou d’une proposition de parlementaires. Les projets de '
      + 'loi de finances et de financement de la sécurité sociale sont d’abord soumis à l’Assemblée nationale.',
  },
  {
    numero: '40',
    objet: 'L’irrecevabilité financière',
    explication:
      'Une proposition ou un amendement de parlementaire n’est pas recevable s’il diminue les ressources '
      + 'publiques, ou s’il crée ou aggrave une charge publique.',
  },
  {
    numero: '44',
    objet: 'Le droit d’amendement',
    explication: 'Les parlementaires et le Gouvernement ont le droit de modifier les textes par des amendements.',
  },
  {
    numero: '44',
    alinea: 3,
    objet: 'Le vote bloqué',
    explication:
      'Le Gouvernement peut demander à l’assemblée de se prononcer par un seul vote sur tout ou partie du texte, '
      + 'en ne retenant que les amendements qu’il a proposés ou acceptés.',
  },
  {
    numero: '47',
    objet: 'Le vote du budget de l’État',
    explication:
      'Le Parlement a 70 jours pour se prononcer sur le projet de loi de finances. Si l’Assemblée nationale '
      + 'n’a pas fini sa première lecture au bout de 40 jours, le Gouvernement saisit le Sénat, qui a 15 jours '
      + 'pour statuer. Passé 70 jours, le budget peut être mis en vigueur par ordonnance.',
  },
  {
    numero: '47-1',
    objet: 'Le vote du budget de la Sécurité sociale',
    explication:
      'Le Parlement a 50 jours pour se prononcer sur le projet de loi de financement de la sécurité sociale. '
      + 'Si l’Assemblée nationale n’a pas fini sa première lecture au bout de 20 jours, le Gouvernement saisit '
      + 'le Sénat, qui a 15 jours pour statuer. Passé 50 jours, le texte peut être mis en vigueur par ordonnance.',
  },
  {
    numero: '49',
    objet: 'La responsabilité du Gouvernement',
    explication:
      'Le Gouvernement est responsable devant l’Assemblée nationale : question de confiance (alinéa 1), '
      + 'motion de censure (alinéa 2), engagement de responsabilité sur un texte, le « 49.3 » (alinéa 3).',
  },
  {
    numero: '49',
    alinea: 1,
    objet: 'La question de confiance',
    explication:
      'Le Premier ministre engage la responsabilité du Gouvernement devant l’Assemblée nationale sur son '
      + 'programme ou sur une déclaration de politique générale. Si une majorité vote contre, le Gouvernement '
      + 'doit démissionner.',
  },
  {
    numero: '49',
    alinea: 2,
    objet: 'La motion de censure',
    explication:
      'Les députés peuvent renverser le Gouvernement en votant une motion de censure, signée par un dixième '
      + 'd’entre eux au moins. Seuls les votes pour sont comptés : elle n’est adoptée qu’à la majorité des '
      + 'membres de l’Assemblée, 289 voix quand tous les sièges sont pourvus.',
  },
  {
    numero: '49',
    alinea: 3,
    objet: 'Le « 49.3 »',
    explication:
      'Le Premier ministre engage la responsabilité du Gouvernement sur un texte, qui est alors considéré comme '
      + 'adopté sans vote, sauf si une motion de censure, déposée dans les 24 heures, est votée. Depuis 2008, il '
      + 'ne peut y recourir que pour les budgets de l’État et de la Sécurité sociale, et pour un autre texte par '
      + 'session.',
  },
  {
    numero: '49',
    alinea: 4,
    objet: 'L’approbation par le Sénat',
    explication:
      'Le Premier ministre peut demander au Sénat d’approuver une déclaration de politique générale. Ce vote '
      + 'n’engage pas la responsabilité du Gouvernement : le Sénat ne peut pas le renverser.',
  },
  {
    numero: '50-1',
    objet: 'La déclaration du Gouvernement',
    explication:
      'Le Gouvernement peut faire devant l’une ou l’autre assemblée une déclaration sur un sujet précis, '
      + 'suivie d’un débat et, s’il le décide, d’un vote. Ce vote n’engage pas sa responsabilité.',
  },
  {
    numero: '61-1',
    objet: 'La question prioritaire de constitutionnalité',
    explication:
      'Au cours d’un procès, chacun peut soutenir qu’une loi porte atteinte aux droits et libertés que la '
      + 'Constitution garantit. Le Conseil d’État ou la Cour de cassation peut alors saisir le Conseil '
      + 'constitutionnel, qui peut abroger la loi.',
  },
  {
    numero: '65',
    objet: 'Le Conseil supérieur de la magistrature',
    explication:
      'Le Conseil supérieur de la magistrature intervient dans la nomination des magistrats et statue sur '
      + 'leur discipline.',
  },
  {
    numero: '68',
    objet: 'La destitution du Président de la République',
    explication:
      'Le Président de la République ne peut être destitué qu’en cas de manquement à ses devoirs manifestement '
      + 'incompatible avec l’exercice de son mandat. Le Parlement, réuni en Haute Cour, se prononce à la '
      + 'majorité des deux tiers.',
  },
  {
    numero: '72',
    objet: 'Les collectivités territoriales',
    explication:
      'Communes, départements, régions et collectivités à statut particulier s’administrent librement par des '
      + 'conseils élus. La loi peut les autoriser à déroger, à titre expérimental, aux règles de leurs '
      + 'compétences.',
  },
  {
    numero: '73',
    objet: 'Les départements et régions d’outre-mer',
    explication:
      'En Guadeloupe, en Guyane, en Martinique, à La Réunion et à Mayotte, les lois s’appliquent de plein '
      + 'droit, avec des adaptations possibles aux caractéristiques locales.',
  },
  {
    numero: '74',
    objet: 'Les collectivités d’outre-mer',
    explication:
      'Saint-Barthélemy, Saint-Martin, Saint-Pierre-et-Miquelon, Wallis-et-Futuna et la Polynésie française '
      + 'ont un statut propre, fixé par une loi organique, qui tient compte de leurs intérêts.',
  },
  {
    numero: '77',
    objet: 'La Nouvelle-Calédonie',
    explication:
      'Une loi organique fixe les institutions de la Nouvelle-Calédonie et le transfert de compétences de '
      + 'l’État, dans le cadre de l’accord de Nouméa.',
  },
  {
    numero: '89',
    objet: 'La révision de la Constitution',
    explication:
      'Une révision est votée dans les mêmes termes par les deux assemblées, puis approuvée par référendum ou, '
      + 'pour un projet du Gouvernement, par le Parlement réuni en Congrès à la majorité des trois cinquièmes.',
  },
];

/** L'explication d'un article cité : celle de l'alinéa s'il y en a une, de l'article sinon. */
export function articleConstitution(numero: string, alinea: number | null): ArticleConstitution | null {
  return (alinea !== null && ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === alinea))
    || ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === undefined)
    || null;
}

/** Ancre d'une explication sur /comprendre/scrutin (« constitution-49-alinea-3 »). */
export function ancreArticleConstitution(a: Pick<ArticleConstitution, 'numero' | 'alinea'>): string {
  return `constitution-${a.numero}${a.alinea === undefined ? '' : `-alinea-${a.alinea}`}`;
}

/** « Article 49, alinéa 3 », « Article 1er ». */
export function libelleArticle(numero: string, alinea: number | null = null): string {
  const n = numero === '1' ? '1er' : numero;
  return alinea === null ? `Article ${n}` : `Article ${n}, alinéa ${alinea}`;
}
