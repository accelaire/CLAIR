'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, FileText } from 'lucide-react';

import { api } from '@/lib/api';
import { dateLongue } from '@/lib/gouvernements';
import {
  estModification,
  etatDeclaration,
  LIBELLE_FONCTION,
  LIEU_FONCTION,
  MARQUE_NON_PUBLIE,
  METHODOLOGIE_DECLARATIONS,
  SECTIONS,
  SECTIONS_INTERETS,
  type ContenuInterets,
  type DeclarationHatvp,
  type ElementDeclare,
  type ReponseDeclarations,
} from '@/lib/declarations-hatvp';

// Les déclarations HATVP d'une personne (G4, #127) : le contenu de sa dernière
// déclaration d'intérêts, tel que saisi, puis la liste de ce que la HATVP liste,
// chaque déclaration avec son document officiel. Rien que la HATVP ne publie
// pas : le patrimoine d'un parlementaire n'est que consultable en préfecture.

/** Un texte saisi par le déclarant, tel quel ; la marque de la HATVP devient lisible. */
function Texte({ valeur }: { valeur: string }) {
  const morceaux = valeur.split(MARQUE_NON_PUBLIE);
  return (
    <>
      {morceaux.map((m, i) => (
        <Fragment key={i}>
          {i > 0 && <em className="text-muted-foreground">non publié par la HATVP</em>}
          {m}
        </Fragment>
      ))}
    </>
  );
}

/** « 44 571 » → « 44 571 € » ; un montant saisi autrement reste tel quel. */
const montant = (m: string) => (/^-?[\d\s.,]+$/.test(m) ? `${m} €` : m);

function Element({ element, champs }: { element: ElementDeclare; champs: Array<[string, string]> }) {
  const [principal, ...autres] = champs;
  const titre = principal ? element.champs[principal[0]] : null;
  const debut = element.champs.debut;
  const fin = element.champs.fin;
  const details = autres.filter(([cle]) => cle !== 'debut' && cle !== 'fin' && element.champs[cle]);
  const r = element.remuneration;
  return (
    <li className="rounded-lg border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="whitespace-pre-line font-medium">{titre ? <Texte valeur={titre} /> : <span className="text-muted-foreground">Sans intitulé</span>}</p>
        {(debut || fin || element.conservee !== null) && (
          <p className="text-xs text-muted-foreground">
            {(debut || fin) && <>{debut ?? '?'} – {fin ?? 'en cours'}</>}
            {(debut || fin) && element.conservee !== null && ' · '}
            {element.conservee === true && 'conservée'}
            {element.conservee === false && 'non conservée'}
          </p>
        )}
      </div>
      {details.length > 0 && (
        <dl className="mt-1 grid gap-x-3 gap-y-0.5 text-xs sm:grid-cols-[auto_1fr]">
          {details.map(([cle, libelle]) => (
            <Fragment key={cle}>
              <dt className="text-muted-foreground">{libelle}</dt>
              <dd className="whitespace-pre-line">
                <Texte valeur={element.champs[cle]!} />
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {r && (
        <p className="mt-1 text-xs">
          <span className="text-muted-foreground">Rémunération{r.brutNet ? ` (${r.brutNet.toLowerCase()})` : ''} : </span>
          {r.texte ? (
            <span className="whitespace-pre-line">
              <Texte valeur={r.texte} />
            </span>
          ) : (
            r.montants.map((m, i) => (
              <Fragment key={`${m.annee}-${i}`}>
                {i > 0 && ' · '}
                {m.annee} : {m.montant ? montant(m.montant) : '?'}
              </Fragment>
            ))
          )}
        </p>
      )}
      {element.commentaire && (
        <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
          <Texte valeur={element.commentaire} />
        </p>
      )}
    </li>
  );
}

export function ContenuDeclaration({ contenu, gouvernement }: { contenu: ContenuInterets; gouvernement: boolean }) {
  const remplies = SECTIONS_INTERETS.filter((c) => (contenu.sections[c]?.elements.length ?? 0) > 0);
  const neant = SECTIONS_INTERETS.filter((c) => contenu.sections[c]?.neant);
  return (
    <div className="space-y-6">
      {remplies.map((cle) => {
        const def = SECTIONS[cle];
        return (
          <section key={cle}>
            <h4 className="mb-2 text-sm font-semibold">{(gouvernement && def.titreGouvernement) || def.titre}</h4>
            <ul className="space-y-2">
              {contenu.sections[cle]!.elements.map((e, i) => (
                <Element key={i} element={e} champs={def.champs} />
              ))}
            </ul>
          </section>
        );
      })}
      {neant.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Néant : {neant.map((c) => ((gouvernement && SECTIONS[c].titreGouvernement) || SECTIONS[c].titre).toLowerCase()).join(' ; ')}.
        </p>
      )}
    </div>
  );
}

/**
 * Une version, en peu de mots : « Modification du 28 mars 2026 ». Le lieu de
 * la fonction (« Gouvernement, modification du… ») seulement si la personne
 * en déclare plusieurs. La date est celle du dépôt, la date du déclarant.
 */
function intitule(d: DeclarationHatvp, plusieursFonctions: boolean): string {
  const nature = estModification(d.typeDocument) ? 'modification' : 'déclaration';
  const date = d.dateDepot ? `${nature} du ${dateLongue(d.dateDepot)}` : nature;
  const texte = plusieursFonctions ? `${LIEU_FONCTION[d.typeMandat] ?? d.typeMandat}, ${date}` : date;
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

export function DeclarationsHatvp({
  declarations,
  source,
  cheminApi,
}: {
  declarations: DeclarationHatvp[];
  source: ReponseDeclarations['source'] | null;
  /** Route de l'API qui sert le contenu de toutes les versions (`/deputes/:slug/declarations`) */
  cheminApi: string;
}) {
  // Les déclarations d'intérêts dont la HATVP publie le contenu, la plus récente d'abord
  const avecContenu = declarations.filter((d) => d.contenuDisponible);
  const [choisie, setChoisie] = useState<string | null>(avecContenu[0]?.id ?? null);
  const courante = avecContenu.find((d) => d.id === choisie) ?? null;
  // Seul le contenu de la plus récente vient avec la page : les autres versions à la demande.
  const manquant = !!courante && !courante.contenu;
  const { data: toutes, isLoading, isError } = useQuery({
    queryKey: ['declarations-hatvp', cheminApi, 'tous'],
    queryFn: () => api.get(cheminApi, { params: { contenu: 'tous' } }).then((r) => (r.data as ReponseDeclarations).data.declarations),
    enabled: manquant,
    staleTime: 60 * 60 * 1000,
  });
  const contenu = courante?.contenu ?? toutes?.find((d) => d.id === courante?.id)?.contenu ?? null;
  const plusieursFonctions = new Set(avecContenu.map((d) => d.typeMandat)).size > 1;
  const prefecture = declarations.some((d) => d.publication === 'prefecture' || d.publication === 'prefecture_a_venir');

  return (
    <div className="space-y-8">
      {courante && (
        <section aria-labelledby="titre-interets">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 id="titre-interets" className="text-lg font-semibold">
              Ses intérêts déclarés
            </h3>
            {courante.document && (
              <a
                href={courante.document}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
              >
                Document officiel
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
          {/* Les versions en pastilles, qui défilent sur mobile ; une seule : son intitulé. */}
          {avecContenu.length > 1 ? (
            <div
              role="group"
              aria-label="Version de la déclaration"
              className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none sm:mx-0 sm:flex-wrap sm:px-0"
            >
              {avecContenu.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setChoisie(d.id)}
                  aria-pressed={d.id === courante.id}
                  title={etatDeclaration(d)}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-sm transition-colors ${
                    d.id === courante.id
                      ? 'border-primary bg-primary/10 font-medium text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {intitule(d, plusieursFonctions)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mb-5 text-sm text-muted-foreground">{intitule(courante, false)}</p>
          )}
          {contenu ? (
            <ContenuDeclaration contenu={contenu} gouvernement={courante.typeMandat === 'gouvernement'} />
          ) : isLoading ? (
            <div className="h-24 animate-pulse rounded-lg bg-muted" />
          ) : isError ? (
            <p className="text-sm text-muted-foreground">Le contenu de cette version n’a pas pu être chargé. Le document officiel reste en lien.</p>
          ) : null}
        </section>
      )}

      <section aria-labelledby="titre-liste-declarations">
        <h3 id="titre-liste-declarations" className="mb-3 text-lg font-semibold">
          Ses déclarations
        </h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {declarations.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-lg border bg-card p-3">
              <FileText className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{d.libelle}</p>
                <p className="text-xs text-muted-foreground">
                  {d.qualite ?? LIBELLE_FONCTION[d.typeMandat] ?? d.typeMandat} · {etatDeclaration(d)}
                </p>
              </div>
              <a
                href={d.document ?? d.urlDossier}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-shrink-0 rounded-lg border p-2 transition-colors hover:bg-accent"
                title={d.document ? 'Document officiel sur hatvp.fr' : 'Page de la personne sur hatvp.fr'}
                aria-label={d.document ? `${d.libelle} : document officiel sur hatvp.fr` : `${d.libelle} : page sur hatvp.fr`}
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </li>
          ))}
        </ul>
        {prefecture && (
          <p className="mt-3 text-xs text-muted-foreground">
            Le patrimoine d’un parlementaire n’est pas publié : la loi le rend seulement consultable en préfecture.
          </p>
        )}
      </section>

      {/* Ce que CLAIR montre et pourquoi (retraits, patrimoine) : sur la page de méthodologie. */}
      <p className="text-xs text-muted-foreground">
        Source :{' '}
        <a href={source?.url ?? 'https://www.hatvp.fr/open-data/'} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
          open data de la HATVP
        </a>
        {source?.miseAJour && <>, fichier du {dateLongue(source.miseAJour)}</>} (Licence Ouverte) ·{' '}
        <Link href={METHODOLOGIE_DECLARATIONS} className="underline hover:text-foreground">
          Méthodologie
        </Link>
      </p>
    </div>
  );
}
