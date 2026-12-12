import { z } from 'zod';

export const gouvernementDetailSchema = z.object({
  slug: z.string(),
});

export type GouvernementDetail = z.infer<typeof gouvernementDetailSchema>;

/** Bornes du comparateur, comme celui des parlementaires. */
export const COMPARER_MIN = 2;
export const COMPARER_MAX = 4;

/** `?slugs=a,b` : 2 à 4 slugs distincts, séparés par des virgules. */
export const comparerSchema = z.object({
  slugs: z
    .string()
    .transform((s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))])
    .refine((l) => l.length >= COMPARER_MIN && l.length <= COMPARER_MAX, {
      message: `entre ${COMPARER_MIN} et ${COMPARER_MAX} slugs distincts, séparés par des virgules`,
    }),
});
