import { libelleCourtDuVote } from '@/lib/titre-scrutin-dossier';

/** Un numéro d'amendement à préfixe : « I-200 », « II-1889 », « A-1 ». */
const NUMERO_A_PREFIXE = /(\b[A-Z]{1,3}-\d+\b)/;

/**
 * Le libellé court d'un vote (`libelleCourtDuVote`), sans que « I-200 » se
 * coupe au trait d'union : « I- » restait en fin de ligne, « 200 » passait à la
 * suivante. Le numéro est tenu dans un `<span>` insécable plutôt que réécrit
 * avec un trait insécable, pour que Ctrl+F « I-200 » le trouve encore.
 */
export function LibelleCourtDuVote({ titre }: { titre: string }) {
  return (
    <>
      {libelleCourtDuVote(titre)
        .split(NUMERO_A_PREFIXE)
        .map((morceau, i) =>
          // `split` avec un groupe capturant : les numéros tombent aux rangs impairs.
          i % 2 === 1 ? (
            <span key={i} className="whitespace-nowrap">
              {morceau}
            </span>
          ) : (
            morceau
          ),
        )}
    </>
  );
}
