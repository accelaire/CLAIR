import { z } from 'zod';
import { NATURES_QUESTION, STATUTS_QUESTION } from './questions-stats';

export const questionParamsSchema = z.object({
  // AN : QANR5L17QE4224 ; Sénat : SEQ250303984.
  uid: z.string().min(1).max(64),
});

export const questionsParlementaireQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  nature: z.enum(NATURES_QUESTION).optional(),
  statut: z.enum(STATUTS_QUESTION).optional(),
  chambre: z.enum(['assemblee', 'senat']).optional(),
});

/** `GET /questions` : les questions reçues par un membre du Gouvernement, un gouvernement ou un poste. */
export const questionsRecuesQuerySchema = z
  .object({
    membre: z.string().min(1).max(200).optional(),
    gouvernement: z.string().min(1).max(200).optional(),
    domaine: z.string().min(1).max(64).optional(),
    poste: z.string().min(1).max(64).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    nature: z.enum(NATURES_QUESTION).optional(),
    statut: z.enum(STATUTS_QUESTION).optional(),
    horsDelai: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    chambre: z.enum(['assemblee', 'senat']).optional(),
  })
  .refine((q) => [q.membre, q.gouvernement, q.poste].filter(Boolean).length === 1, {
    message: 'Un et un seul de `membre`, `gouvernement` ou `poste`',
  })
  .refine((q) => !q.domaine || !!q.gouvernement, { message: '`domaine` va avec `gouvernement`' });
