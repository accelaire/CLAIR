'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { HelpCircle } from 'lucide-react';

interface DidacticielTooltipProps {
  content: string;
  learnMoreHref?: string;
  learnMoreLabel?: string;
  position?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
  /**
   * La bulle s'affiche par-dessus la page (dans `document.body`, en position
   * fixe sous le bouton) au lieu d'être posée à côté de lui : pour une bulle
   * dans un conteneur qui défile ou rogne son contenu (un tableau large).
   */
  flottante?: boolean;
}

const positionClasses: Record<string, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
  left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  right: 'left-full top-1/2 -translate-y-1/2 ml-2',
};

/** Largeur de la bulle (w-64) et marge au bord de l'écran, en pixels. */
const LARGEUR = 256;
const MARGE = 8;

export function DidacticielTooltip({
  content,
  learnMoreHref,
  learnMoreLabel = 'En savoir plus',
  position = 'bottom',
  className = '',
  flottante = false,
}: DidacticielTooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [survol, setSurvol] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const bulle = useRef<HTMLDivElement>(null);

  // Click outside to close (mobile)
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(e: MouseEvent) {
      const cible = e.target as Node;
      if (ref.current && !ref.current.contains(cible) && !bulle.current?.contains(cible)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Bulle flottante : placée sous le bouton, gardée dans l'écran.
  const placer = useCallback(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(MARGE, r.left + r.width / 2 - LARGEUR / 2), window.innerWidth - LARGEUR - MARGE);
    setCoords({ top: r.bottom + MARGE, left });
  }, []);
  const visible = flottante && (isOpen || survol);
  // Elle suivrait mal un défilement : elle se ferme.
  useEffect(() => {
    if (!visible) return;
    const fermer = () => {
      setIsOpen(false);
      setSurvol(false);
    };
    window.addEventListener('scroll', fermer, true);
    window.addEventListener('resize', fermer);
    return () => {
      window.removeEventListener('scroll', fermer, true);
      window.removeEventListener('resize', fermer);
    };
  }, [visible]);

  const contenu = (
    <>
      <p className="leading-relaxed">{content}</p>
      {learnMoreHref && (
        <Link href={learnMoreHref} className="mt-2 inline-flex items-center text-xs font-medium text-primary hover:underline">
          {learnMoreLabel} &rarr;
        </Link>
      )}
    </>
  );

  return (
    <div
      ref={ref}
      className={`relative inline-flex group/tooltip ${className}`}
      onMouseEnter={
        flottante
          ? () => {
              placer();
              setSurvol(true);
            }
          : undefined
      }
      onMouseLeave={flottante ? () => setSurvol(false) : undefined}
    >
      <button
        type="button"
        onClick={() => {
          if (flottante && !isOpen) placer();
          setIsOpen(!isOpen);
        }}
        className="inline-flex items-center justify-center focus:outline-none"
        aria-label="Aide"
        aria-expanded={flottante ? isOpen : undefined}
      >
        <HelpCircle className="h-3.5 w-3.5 text-muted-foreground/60 hover:text-muted-foreground transition-colors" />
      </button>

      {flottante ? (
        visible &&
        coords &&
        createPortal(
          <div
            ref={bulle}
            role="tooltip"
            style={{ top: coords.top, left: coords.left, width: LARGEUR }}
            className="fixed z-50 rounded-lg border bg-popover p-3 text-left text-sm font-normal normal-case tracking-normal text-popover-foreground shadow-md"
          >
            {contenu}
          </div>,
          document.body,
        )
      ) : (
        /* Desktop: hover — Mobile: click toggle */
        <div
          className={`
            absolute z-50 w-64 rounded-lg border bg-popover p-3 shadow-md text-sm text-popover-foreground
            ${positionClasses[position]}
            hidden group-hover/tooltip:block
            ${isOpen ? '!block' : ''}
          `}
        >
          {contenu}
        </div>
      )}
    </div>
  );
}
