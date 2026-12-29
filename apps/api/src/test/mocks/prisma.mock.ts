// =============================================================================
// Mock Prisma Client pour les tests unitaires
// =============================================================================

import { vi, type Mock } from 'vitest';

// Type helper pour créer des mocks Prisma avec méthodes Vitest
export type MockPrismaModel = {
  findMany: Mock;
  findUnique: Mock;
  findFirst: Mock;
  create: Mock;
  createMany: Mock;
  update: Mock;
  updateMany: Mock;
  delete: Mock;
  deleteMany: Mock;
  count: Mock;
  aggregate: Mock;
  groupBy: Mock;
};

function createMockModel(): MockPrismaModel {
  return {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
    aggregate: vi.fn(),
    // `groupBy` renvoie une liste : le défaut est le tableau vide, pas `undefined`.
    // Sans ça, tout appel non stubé explose sur `.filter` au lieu de se comporter
    // comme un résultat vide.
    groupBy: vi.fn().mockResolvedValue([]),
  };
}

export interface MockPrismaClient {
  parlementaire: MockPrismaModel;
  groupePolitique: MockPrismaModel;
  circonscription: MockPrismaModel;
  scrutin: MockPrismaModel;
  vote: MockPrismaModel;
  intervention: MockPrismaModel;
  amendement: MockPrismaModel;
  lobbyiste: MockPrismaModel;
  activiteLobby: MockPrismaModel;
  exerciceLobby: MockPrismaModel;
  clientLobby: MockPrismaModel;
  acteurCite: MockPrismaModel;
  amendementSource: MockPrismaModel;
  amendementJumeau: MockPrismaModel;
  concordance: MockPrismaModel;
  secteur: MockPrismaModel;
  user: MockPrismaModel;
  alerte: MockPrismaModel;
  favori: MockPrismaModel;
  sourceState: MockPrismaModel;
  dossierLegislatif: MockPrismaModel;
  posteMinisteriel: MockPrismaModel;
  presidence: MockPrismaModel;
  presidenceChambre: MockPrismaModel;
  membreGouvernement: MockPrismaModel;
  gouvernement: MockPrismaModel;
  question: MockPrismaModel;
  hatvpDeclaration: MockPrismaModel;
  mandatLocal: MockPrismaModel;
  dossierAuteur: MockPrismaModel;
  parcoursParlementaire: MockPrismaModel;
  loiApplication: MockPrismaModel;
  reunion: MockPrismaModel;
  auditionGouvernement: MockPrismaModel;
  projetLoi: MockPrismaModel;
  projetLoiSignataire: MockPrismaModel;
  engagementResponsabilite: MockPrismaModel;
  motionCensure: MockPrismaModel;
  $connect: Mock;
  $disconnect: Mock;
  $transaction: Mock;
  $queryRaw: Mock;
  $queryRawUnsafe: Mock;
  $executeRaw: Mock;
}

export function createMockPrismaClient(): MockPrismaClient {
  return {
    parlementaire: createMockModel(),
    groupePolitique: createMockModel(),
    circonscription: createMockModel(),
    scrutin: createMockModel(),
    vote: createMockModel(),
    intervention: createMockModel(),
    amendement: createMockModel(),
    lobbyiste: createMockModel(),
    activiteLobby: createMockModel(),
    exerciceLobby: createMockModel(),
    clientLobby: createMockModel(),
    acteurCite: createMockModel(),
    amendementSource: createMockModel(),
    amendementJumeau: createMockModel(),
    concordance: createMockModel(),
    secteur: createMockModel(),
    user: createMockModel(),
    alerte: createMockModel(),
    favori: createMockModel(),
    sourceState: createMockModel(),
    dossierLegislatif: createMockModel(),
    // Lus par chaque fiche parlementaire : vides par défaut, comme pour un
    // parlementaire qui n'a jamais été au gouvernement. Implémentation passée au
    // constructeur, que `vi.restoreAllMocks()` (setup.ts) conserve, et non par
    // `mockResolvedValue`, qu'il efface.
    posteMinisteriel: { ...createMockModel(), findMany: vi.fn(async () => []) },
    presidence: { ...createMockModel(), findMany: vi.fn(async () => []) },
    presidenceChambre: { ...createMockModel(), findMany: vi.fn(async () => []) },
    membreGouvernement: { ...createMockModel(), findMany: vi.fn(async () => []) },
    gouvernement: { ...createMockModel(), findMany: vi.fn(async () => []) },
    // La fiche compte les questions de l'auteur par nature : aucune par défaut.
    question: { ...createMockModel(), groupBy: vi.fn(async () => []), findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
    // Lois suivies par le baromètre de l'application des lois (G3) : aucune par défaut.
    loiApplication: { ...createMockModel(), findMany: vi.fn(async () => []) },
    // Déclarations HATVP de la fiche (G4) : aucune par défaut.
    hatvpDeclaration: { ...createMockModel(), findMany: vi.fn(async () => []) },
    // Mandats locaux de la fiche (#198) : aucun par défaut.
    mandatLocal: { ...createMockModel(), findMany: vi.fn(async () => []) },
    dossierAuteur: { ...createMockModel(), findMany: vi.fn(async () => []) },
    parcoursParlementaire: { ...createMockModel(), findUnique: vi.fn(async () => null) },
    // Agenda : réunions, auditions du Gouvernement et actes du bilan, aucun par défaut.
    reunion: { ...createMockModel(), findMany: vi.fn(async () => []) },
    auditionGouvernement: { ...createMockModel(), findMany: vi.fn(async () => []) },
    projetLoi: { ...createMockModel(), findMany: vi.fn(async () => []) },
    projetLoiSignataire: { ...createMockModel(), findMany: vi.fn(async () => []) },
    engagementResponsabilite: { ...createMockModel(), findMany: vi.fn(async () => []) },
    motionCensure: { ...createMockModel(), findMany: vi.fn(async () => []) },
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    $transaction: vi.fn(),
    // Une requête brute rend toujours un tableau : vide par défaut (une fiche
    // compte la taille de ses listes à chaque lecture).
    $queryRaw: vi.fn(async () => []),
    $queryRawUnsafe: vi.fn(async () => []),
    $executeRaw: vi.fn(),
  };
}
