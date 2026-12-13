// =============================================================================
// Vecteurs d'embedding, gardés en base (`embeddings`) ; leurs appels vont au
// journal du passage (`journal.ts`)
// =============================================================================
//
// Un vecteur se réutilise tant que le texte embarqué ne change pas (même
// empreinte). Sans clé Mistral, ou si l'API ne répond pas, les textes sans
// vecteur sont simplement absents du résultat : l'appelant ne rattache pas
// leurs signaux par similarité, mais continue avec ceux qui ont un
// identifiant.
// =============================================================================

import { createHash } from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { embedTexts } from '../../sources/mistral/embeddings';
import { coutEstime } from '../../llm/tarifs';
import { logger } from '../../utils/logger';
import { normer } from './regles';
import type { Journal } from './journal';

const MODELE = 'mistral-embed';
const LOT = 32;

const empreinteTexte = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 32);

export class Vecteurs {
  /** Vrai dès qu'un lot n'a pas pu être embarqué */
  incomplet = false;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly fonction: string,
    private readonly journal: Journal,
  ) {}

  /** Les vecteurs normés des éléments, calculés pour ceux qui n'en ont pas (ou plus). */
  async de(entite: string, elements: { id: string; texte: string }[]): Promise<Map<string, Float32Array>> {
    const resultat = new Map<string, Float32Array>();
    if (elements.length === 0) return resultat;

    const voulus = new Map(elements.map((e) => [e.id, { texte: e.texte, empreinte: empreinteTexte(e.texte) }]));
    const ids = [...voulus.keys()];
    const connus = new Map<string, { empreinte: string; vecteur: number[] }>();
    for (let i = 0; i < ids.length; i += 5000) {
      const lignes = await this.prisma.embedding.findMany({
        where: { entite, modele: MODELE, entiteId: { in: ids.slice(i, i + 5000) } },
        select: { entiteId: true, empreinte: true, vecteur: true },
      });
      for (const l of lignes) connus.set(l.entiteId, l);
    }

    const aCalculer: string[] = [];
    for (const [id, v] of voulus) {
      const c = connus.get(id);
      if (c && c.empreinte === v.empreinte && c.vecteur.length > 0) resultat.set(id, normer(c.vecteur));
      else aCalculer.push(id);
    }

    for (let i = 0; i < aCalculer.length; i += LOT) {
      const lot = aCalculer.slice(i, i + LOT);
      const v = await embedTexts(
        lot.map((id) => voulus.get(id)!.texte),
        {
          timeoutMs: 60_000,
          onUsage: (u) =>
            this.journal.ajouter({
              fonction: this.fonction,
              fournisseur: 'mistral',
              modele: u.modele,
              jetonsEntree: u.jetons,
              jetonsSortie: 0,
              latenceMs: u.latenceMs,
              succes: u.succes,
              coutEstime: coutEstime(u.modele, u.jetons),
            }),
        },
      );
      if (!v) {
        this.incomplet = true;
        logger.warn({ entite, restants: aCalculer.length - i }, 'À la une : embeddings indisponibles, rattachement par similarité incomplet');
        break;
      }
      await this.prisma.$transaction([
        this.prisma.embedding.deleteMany({ where: { entite, modele: MODELE, entiteId: { in: lot } } }),
        this.prisma.embedding.createMany({
          data: lot.map((id, j) => ({ entite, entiteId: id, modele: MODELE, empreinte: voulus.get(id)!.empreinte, vecteur: v[j]! })),
        }),
      ]);
      lot.forEach((id, j) => resultat.set(id, normer(v[j]!)));
      if ((i / LOT) % 20 === 19) logger.info({ entite, faits: i + lot.length, total: aCalculer.length }, 'À la une : embeddings');
    }
    return resultat;
  }
}
