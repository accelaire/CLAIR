import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Briefcase, ClipboardCheck, FileText, Gavel, Landmark, Mail, MessageSquare } from 'lucide-react';
import { fetchFromApi, fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { Portrait } from '@/components/gouvernements/portrait';
import { CarteAjouter, CarteComparee, SignalComparaison } from '@/components/gouvernements/cartes-comparees';
import { TableauComparatif, type Cellule, type Section } from '@/components/gouvernements/tableau-comparatif';
import { LigneSources, SOURCE_AN, SOURCE_SENAT, sourceLexImpact } from '@/components/ui/ligne-sources';
import { aujourdhui, dateLongue, duree, libellePoste, lienFiche, lienPersonne, nomComplet } from '@/lib/gouvernements';
import {
  COMPARER_MAX,
  COMPARER_MIN,
  DEFINITIONS,
  METHODOLOGIE_COMPARER,
  format,
  slugsDemandes,
  type Bloc,
  type ComparaisonMembres,
  type MembreCompare,
} from '@/lib/comparer';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';
const CHEMIN = '/gouvernements/membres/comparer';
const LISTE = '/gouvernements/membres';

// Une page à paramètres (`?slugs=…`, comme les comparateurs des
// parlementaires) : une seule adresse canonique, hors du sitemap (D9). On
// choisit les ministres dans leur liste, en mode comparaison.
export const metadata: Metadata = {
  title: 'Comparer des ministres : textes portés, questions, réponses en séance',
  description:
    'Deux à quatre membres du Gouvernement côte à côte, sur leurs postes ministériels : projets de loi portés, ' +
    'questions des parlementaires reçues et réponses, réponses en séance, application des lois issues de leurs projets.',
  alternates: { canonical: `${BASE_URL}${CHEMIN}` },
};

/** Retirer un membre : la comparaison sans lui, ou la liste en mode comparaison sous deux. */
const sans = (choisis: readonly string[], slug: string) => {
  const reste = choisis.filter((s) => s !== slug);
  return reste.length >= COMPARER_MIN ? `${CHEMIN}?slugs=${reste.join(',')}` : `${LISTE}?compare=${reste.join(',') || 'true'}`;
};

function c<T>(bloc: Bloc<T> | null, lire: (v: T) => number | null, options: { texte?: (v: T) => string | undefined; lien?: string } = {}): Cellule {
  if (!bloc) return { couverture: { etat: 'complete', perimetre: null }, valeur: null, texte: '—' };
  const v = bloc.valeurs;
  return { couverture: bloc.couverture, valeur: v === null ? null : lire(v), texte: v === null ? undefined : options.texte?.(v), lien: options.lien };
}
const pc = (v: number | null) => (v === null ? undefined : format.pourcent(v));
const dec = (v: number | null) => (v === null ? undefined : format.decimal(v));

function sections(ms: readonly MembreCompare[]): Section[] {
  const page = (m: MembreCompare) => lienPersonne(m.membre) ?? undefined;
  const ligne = (libelle: string, cellule: (m: MembreCompare) => Cellule, extra: { aide?: string; detail?: boolean; sansGras?: boolean; jauge?: boolean } = {}) => ({
    libelle,
    ...extra,
    cellules: ms.map(cellule),
  });
  const complete = { etat: 'complete' as const, perimetre: null };
  const liste: Section[] = [
    {
      titre: 'Au Gouvernement',
      icone: Landmark,
      lignes: [
        ligne('Temps au Gouvernement', (m) => ({ couverture: complete, valeur: m.jours, texte: format.duree(m.jours) }), { aide: DEFINITIONS.tempsAuGouvernement }),
        ligne('Postes', (m) => ({ couverture: complete, valeur: m.postes.length, lien: page(m) }), { aide: DEFINITIONS.postes }),
        ligne('Gouvernements', (m) => ({ couverture: complete, valeur: new Set(m.postes.map((p) => p.gouvernement?.slug)).size })),
      ],
    },
    {
      titre: 'Textes',
      icone: FileText,
      aide: DEFINITIONS.textesMembre,
      lignes: [
        ligne('Projets de loi portés', (m) => c(m.textes, (v) => v.chefDeFile.portes, { lien: page(m) })),
        ligne('dont promulgués', (m) => c(m.textes, (v) => v.chefDeFile.parStadePortes.promulgue), { detail: true }),
        ligne('Par mois', (m) => c(m.textes, (v) => v.portesParMois, { texte: (v) => dec(v.portesParMois) }), { detail: true, aide: DEFINITIONS.parMois }),
        ligne('Projets cosignés', (m) => c(m.textes, (v) => v.cosignataire)),
      ],
    },
    {
      titre: 'Questions écrites',
      icone: Mail,
      aide: DEFINITIONS.questionsEcrites,
      lignes: [
        ligne('Reçues', (m) => c(m.questions, (q) => q.ecrites.recues, { lien: page(m) })),
        ligne('dont déposées avant le début du poste', (m) => c(m.questions, (q) => q.ecrites.heritees.recues), { detail: true, aide: DEFINITIONS.heritees }),
        // Sénat avant 2017 (surtout avant juin 2002) : hors des chiffres d'une personne, et seulement quand un ministre en a.
        ...(ms.some((m) => (m.questions.valeurs?.deduites?.nombre ?? 0) > 0)
          ? [ligne('Attribuées par déduction, à part', (m) => c(m.questions, (q) => q.deduites?.nombre ?? 0), { detail: true, aide: DEFINITIONS.deduitesAPart })]
          : []),
        ligne('Répondues', (m) => c(m.questions, (q) => q.ecrites.repondues)),
        ligne('Taux de réponse, caduques comprises', (m) => c(m.questions, (q) => q.ecrites.tauxReponseCaduquesComprises, { texte: (q) => pc(q.ecrites.tauxReponseCaduquesComprises) }), {
          aide: DEFINITIONS.tauxCaduquesComprises,
          jauge: true,
        }),
        ligne('Caduques', (m) => c(m.questions, (q) => q.ecrites.caduques), { aide: DEFINITIONS.caduques }),
        ligne('Délai médian de réponse', (m) => c(m.questions, (q) => q.ecrites.delaiMedianJours, { texte: (q) => (q.ecrites.delaiMedianJours === null ? undefined : format.jours(q.ecrites.delaiMedianJours)) }), {
          aide: DEFINITIONS.delaiMedian,
        }),
        ligne('Répondues dans les deux mois', (m) => c(m.questions, (q) => q.ecrites.partDansLesDelais, { texte: (q) => pc(q.ecrites.partDansLesDelais) }), {
          aide: DEFINITIONS.dansLesDelais,
          jauge: true,
        }),
      ],
    },
    {
      titre: 'Questions orales et en séance',
      icone: MessageSquare,
      lignes: [
        ligne('Questions orales sans débat reçues', (m) => c(m.questions, (q) => q.orales.recues), { aide: DEFINITIONS.questionsOrales }),
        ligne('Taux de réponse, caduques comprises', (m) => c(m.questions, (q) => q.orales.tauxReponseCaduquesComprises, { texte: (q) => pc(q.orales.tauxReponseCaduquesComprises) }), {
          detail: true,
          aide: DEFINITIONS.tauxCaduquesComprises,
        }),
        ligne('Réponses en séance', (m) => c(m.reponsesSeance, (v) => v.total), { aide: DEFINITIONS.reponsesSeance }),
        ligne('Par mois', (m) => c(m.reponsesSeance, (v) => v.parMois, { texte: (v) => dec(v.parMois) }), { detail: true, aide: DEFINITIONS.parMois }),
      ],
    },
    {
      titre: 'Application des lois issues de ses projets',
      icone: ClipboardCheck,
      aide: DEFINITIONS.applicationMembre,
      lignes: [
        ligne('Lois (chef de file)', (m) => c(m.application, (v) => v.chefDeFile?.lois ?? 0)),
        ligne(
          'Appliquées dans les six mois',
          (m) =>
            c(m.application, (v) => v.chefDeFile?.sixMois.part ?? null, {
              texte: (v) =>
                v.chefDeFile && v.chefDeFile.sixMois.mesures > 0
                  ? v.chefDeFile.sixMois.part === null
                    ? `${format.nombre(v.chefDeFile.sixMois.appliquees)} sur ${format.nombre(v.chefDeFile.sixMois.mesures)}`
                    : format.pourcent(v.chefDeFile.sixMois.part)
                  : '—',
            }),
          { aide: DEFINITIONS.sixMois, jauge: true },
        ),
      ],
    },
  ];
  if (ms.some((m) => m.premierMinistre)) {
    liste.push({
      titre: 'Premier ministre',
      icone: Gavel,
      lignes: [
        ligne('Recours au 49.3', (m) => c(m.premierMinistre, (v) => v.engagements)),
        ligne('Motions de censure', (m) => c(m.premierMinistre, (v) => v.motions)),
        ligne('dont adoptées', (m) => c(m.premierMinistre, (v) => v.motionsAdoptees), { detail: true }),
      ],
    });
  }
  return liste;
}

/** La carte d'un membre comparé, comme celle d'un député : portrait, nom, dernier poste. */
function CarteMembre({ m, choisis }: { m: MembreCompare; choisis: readonly string[] }) {
  const lien = lienPersonne(m.membre);
  // Les postes arrivent du plus récent au plus ancien.
  const dernier = m.postes[0];
  const premier = m.postes.at(-1);
  return (
    <CarteComparee retirer={sans(choisis, m.membre.slug!)} libelleRetirer={`Retirer ${nomComplet(m.membre)}`}>
      <div className="flex flex-col items-center text-center">
        <Portrait personne={m.membre} taille="lg" />
        <h2 className="mt-3 font-semibold">
          {lien ? (
            <Link href={lien} className="hover:text-primary hover:underline">
              {nomComplet(m.membre)}
            </Link>
          ) : (
            nomComplet(m.membre)
          )}
        </h2>
        {dernier && <p className="mt-1 text-sm text-muted-foreground">{libellePoste(dernier.qualite, dernier.intituleCourt, dernier.intitule)}</p>}
        {dernier && premier && (
          <p className="mt-1 text-xs text-muted-foreground">
            {dernier.dateFin ? `${premier.dateDebut.slice(0, 4)} → ${dernier.dateFin.slice(0, 4)}` : `en fonction, depuis ${premier.dateDebut.slice(0, 4)}`}
          </p>
        )}
      </div>
    </CarteComparee>
  );
}

export default async function ComparerMembresPage({ searchParams }: { searchParams: { slugs?: string | string[] } }) {
  const liste = await fetchRessource<{ data: Array<{ slug: string }> }>('/gouvernements/membres');
  const choisis = slugsDemandes(searchParams.slugs, new Set((liste?.data ?? []).map((m) => m.slug)));
  const reponse = choisis.length >= 2 ? await fetchFromApi<ComparaisonMembres>(`/gouvernements/membres/comparer?slugs=${choisis.join(',')}`) : null;

  return (
    <div className="container mx-auto px-4 py-8">
      <BreadcrumbJsonLd
        items={[
          { name: 'Accueil', url: BASE_URL },
          { name: 'Gouvernements', url: `${BASE_URL}/gouvernements` },
          { name: 'Ministres', url: `${BASE_URL}${LISTE}` },
          { name: 'Comparer', url: `${BASE_URL}${CHEMIN}` },
        ]}
      />

      {choisis.length < 2 ? (
        // Comme le comparateur des députés : pas de comparaison sous deux.
        <div className="rounded-lg border border-orange-500/50 bg-orange-500/10 p-6 text-center">
          <AlertCircle className="mx-auto h-12 w-12 text-orange-500" />
          <h1 className="mt-4 text-lg font-semibold">Sélection insuffisante</h1>
          <p className="mt-2 text-muted-foreground">Veuillez sélectionner au moins 2 ministres pour les comparer.</p>
          <Link
            href={`${LISTE}?compare=${choisis.join(',') || 'true'}`}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90"
          >
            <ArrowLeft className="h-4 w-4" />
            Retour à la liste
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-8">
            <Link href={LISTE} className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ArrowLeft className="h-4 w-4" />
              Retour à la liste
            </Link>
            <h1 className="mt-2 text-3xl font-bold">Comparaison de ministres</h1>
            <p className="mt-1 text-muted-foreground">Comparez leurs postes, leurs textes, les questions des parlementaires et l’application de leurs lois</p>
            <LigneSources
              className="mt-1 text-xs text-muted-foreground"
              sources={[SOURCE_AN, SOURCE_SENAT, ...(reponse ? [sourceLexImpact(reponse.sources.application.url)] : [])]}
              methodologie={METHODOLOGIE_COMPARER}
            />
          </div>

          {reponse ? (
            <div className="space-y-8">
              <SignalComparaison />
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {reponse.data.map((m) => (
                  <CarteMembre key={m.membre.slug} m={m} choisis={choisis} />
                ))}
                {choisis.length < COMPARER_MAX && <CarteAjouter href={`${LISTE}?compare=${choisis.join(',')}`} libelle="Ajouter un ministre" />}
              </div>

              <TableauComparatif
                etiquette={`Comparaison de ${reponse.data.map((m) => nomComplet(m.membre)).join(', ')}`}
                colonnes={reponse.data.map((m) => ({ cle: m.membre.slug!, nom: nomComplet(m.membre) }))}
                sections={sections(reponse.data)}
              />

              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <Briefcase className="h-5 w-5" aria-hidden />
                  Leurs postes
                </h2>
                {(['assemblee', 'senat'] as const).map((chambre) => {
                  // Leur bilan de parlementaire se compare à part (D6), quand deux au moins siègent dans la même chambre.
                  const fiches = reponse.data.filter((m) => m.membre.parlementaire?.chambre === chambre).map((m) => m.membre.parlementaire!.slug);
                  if (fiches.length < 2) return null;
                  const base = chambre === 'senat' ? '/senateurs' : '/deputes';
                  return (
                    <p key={chambre} className="text-sm">
                      <Link href={`${base}/comparer?slugs=${fiches.slice(0, 4).join(',')}`} className="text-primary hover:underline">
                        Comparer aussi leurs fiches de {chambre === 'senat' ? 'sénateurs' : 'députés'}
                      </Link>
                    </p>
                  );
                })}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {reponse.data.map((m) => (
                    <div key={m.membre.slug} className="rounded-lg border bg-card p-4">
                      <p className="font-semibold">{nomComplet(m.membre)}</p>
                      {lienFiche(m.membre) && (
                        <Link href={lienFiche(m.membre)!} className="text-xs text-primary hover:underline">
                          Sa fiche de parlementaire
                        </Link>
                      )}
                      <ul className="mt-2 space-y-2 text-sm">
                        {m.postes.map((p) => (
                          <li key={p.uid}>
                            <p>{libellePoste(p.qualite, p.intituleCourt, p.intitule)}</p>
                            <p className="text-xs text-muted-foreground">
                              {p.gouvernement && (
                                <Link href={`/gouvernements/${p.gouvernement.slug}`} className="hover:text-foreground hover:underline">
                                  {p.gouvernement.nom}
                                </Link>
                              )}
                              {' · '}
                              {dateLongue(p.dateDebut)} → {p.dateFin ? dateLongue(p.dateFin) : 'en cours'} ({duree(p.dateDebut, p.dateFin ?? aujourdhui())})
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-6 text-center text-destructive">
              Une erreur est survenue lors du chargement des données. Réessayez dans un instant.
            </div>
          )}
        </>
      )}
    </div>
  );
}
