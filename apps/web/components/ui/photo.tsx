'use client';

import Image, { type ImageProps } from 'next/image';
import { User } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';

/**
 * La photo d'une personne, ou `repli` (une silhouette par défaut) quand elle
 * n'en a pas ou que son adresse ne répond pas : les photos sont servies par les
 * sites de l'Assemblée, du Sénat et de Wikimedia, dont la panne ne doit pas
 * laisser d'images cassées. Le conteneur, en `relative`, donne la taille.
 */
export function Photo({
  src,
  alt,
  repli = <User className="absolute inset-0 m-auto h-1/2 w-1/2 text-muted-foreground" aria-hidden />,
  ...image
}: Omit<ImageProps, 'src' | 'onError' | 'fill'> & { src: string | null | undefined; repli?: ReactNode }) {
  // L'adresse en échec, et non un booléen : une autre photo repart de zéro.
  const [enEchec, setEnEchec] = useState<string | null>(null);
  // Stable : `next/image` recharge l'image à chaque changement de `onError`.
  const noterEchec = useCallback(() => setEnEchec(src ?? null), [src]);

  if (!src || enEchec === src) return <>{repli}</>;
  return <Image src={src} alt={alt} fill onError={noterEchec} {...image} />;
}
