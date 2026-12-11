'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, ExternalLink, X } from 'lucide-react';
import { ancreArticleConstitution } from '@/lib/constitution';
import { ficheDuRenvoi, segmenterTitre, type RenvoiTitre } from '@/lib/renvois-titre';

interface TitreScrutinProps {
  titre: string;
  renvois?: RenvoiTitre[];
  className?: string;
}

/**
 * Titre d'un scrutin dont les articles et textes de loi cités
 * (« l'article 49, alinéa 3, de la Constitution ») s'ouvrent sur une fiche,
 * juste sous le titre : ce que dit l'article en français courant, et le lien
 * Légifrance à la date du vote.
 *
 * Pas de lien dans le titre : la référence est soulignée en pointillé, de la
 * couleur du titre, et s'ouvre au clic ou au tap, jamais au survol (absent
 * sur mobile, intempestif pendant la lecture). La fiche s'insère sous le titre
 * plutôt que de flotter : rien ne déborde de l'écran d'un téléphone, rien du
 * titre n'est masqué. Une fiche ouverte à la fois ; Échap la ferme et rend la
 * main à la référence.
 *
 * Les références sont des `span role="button"` : un `<button>` est toujours
 * rendu en bloc en ligne et ne passerait pas à la ligne au milieu de
 * « l'article 47-1, alinéa 2, de la Constitution ».
 */
export function TitreScrutin({ titre, renvois = [], className }: TitreScrutinProps) {
  const segments = segmenterTitre(titre, renvois);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const references = useRef(new Map<string, HTMLSpanElement>());
  const idFiche = useId();
  const segmentOuvert = segments.find((s) => s.renvois && s.cle === ouverte);
  // Le premier article expliqué de la fiche : le lien vers /comprendre y mène.
  const explique = segmentOuvert?.renvois?.map((r) => ficheDuRenvoi(r).constitution).find(Boolean) ?? null;

  // Un autre scrutin (navigation client) : la fiche du précédent se ferme.
  useEffect(() => setOuverte(null), [titre]);

  const fermer = () => {
    if (ouverte) references.current.get(ouverte)?.focus();
    setOuverte(null);
  };
  const basculer = (cle: string) => setOuverte((o) => (o === cle ? null : cle));
  const auClavier = (cle: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      basculer(cle);
    } else if (e.key === 'Escape' && ouverte) {
      e.preventDefault();
      fermer();
    }
  };

  return (
    <>
      <h1 className={className}>
        {segments.map((s, i) =>
          s.renvois ? (
            <span
              key={s.cle}
              ref={(el) => {
                if (el) references.current.set(s.cle, el);
                else references.current.delete(s.cle);
              }}
              role="button"
              tabIndex={0}
              aria-expanded={ouverte === s.cle}
              aria-controls={ouverte === s.cle ? idFiche : undefined}
              onClick={() => basculer(s.cle)}
              onKeyDown={auClavier(s.cle)}
              className={`cursor-pointer rounded-sm underline decoration-dotted decoration-2 underline-offset-[5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                ouverte === s.cle
                  ? 'bg-primary/10 decoration-primary'
                  : 'decoration-muted-foreground/50 hover:decoration-primary'
              }`}
            >
              {s.texte}
            </span>
          ) : (
            <span key={i}>{s.texte}</span>
          ),
        )}
      </h1>

      {segmentOuvert?.renvois && (
        <div
          id={idFiche}
          role="region"
          aria-label="Référence citée dans le titre"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              fermer();
            }
          }}
          className="-mt-3 mb-6 rounded-lg border border-primary/20 bg-primary/5 p-4"
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-4">
              {segmentOuvert.renvois.map((r) => (
                <FicheRenvoi key={`${r.debut}-${r.fin}`} renvoi={r} />
              ))}
              {explique && (
                <Link
                  href={`/comprendre/scrutin#${ancreArticleConstitution(explique)}`}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  Tous les articles de la Constitution expliqués
                  <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={fermer}
              aria-label="Fermer"
              className="-m-1.5 flex-shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function FicheRenvoi({ renvoi }: { renvoi: RenvoiTitre }) {
  const fiche = ficheDuRenvoi(renvoi);
  return (
    <div>
      <p className="text-sm font-semibold">{fiche.titre}</p>
      {fiche.constitution && (
        <>
          <p className="mt-0.5 text-sm font-medium text-primary">{fiche.constitution.objet}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{fiche.constitution.explication}</p>
        </>
      )}
      <div className="mt-2 text-xs">
        <a
          href={fiche.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          {renvoi.type === 'article' ? 'Lire l’article sur Légifrance' : 'Lire le texte sur Légifrance'}
          <ExternalLink className="h-3 w-3" aria-hidden />
          <span className="sr-only">(nouvel onglet, version en vigueur le jour du vote)</span>
        </a>
      </div>
    </div>
  );
}
