import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ClipboardCheck, FileText, Gavel, Mail, MessageSquare, Mic, Users } from 'lucide-react';
import { fetchFromApi, fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { LigneSources, SOURCE_AN, SOURCE_HISTORIQUE, SOURCE_SENAT, sourceLexImpact } from '@/components/ui/ligne-sources';
import { Portrait } from '@/components/gouvernements/portrait';
import { CarteAjouter, CarteComparee, SignalComparaison } from '@/components/gouvernements/cartes-comparees';
import { TableauComparatif, type Cellule, type Section } from '@/components/gouvernements/tableau-comparatif';
import { aujourdhui, dateLongue, duree, nomComplet, type GouvernementResume } from '@/lib/gouvernements';
import {
  COMPARER_MAX,
  COMPARER_MIN,
  DEFINITIONS,
  METHODOLOGIE_COMPARER,
  format,
  slugsDemandes,
  type Bloc,
  type ComparaisonGouvernements,
  type GouvernementCompare,
} from '@/lib/comparer';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';
const CHEMIN = '/gouvernements/comparer';

// Une page à paramètres (`?slugs=lecornu-2,bayrou`, comme les comparateurs des
// parlementaires), pas une page par combinaison : une seule adresse canonique,
// sans paramètre (D9). On choisit les gouvernements dans la liste, en mode
// comparaison.
export const metadata: Metadata = {
  title: 'Comparer les gouvernements : textes, 49.3, questions, application des lois',
  description:
    'Les chiffres de deux à quatre gouvernements côte à côte : composition, projets de loi portés, recours au 49.3, ' +
    'motions de censure, questions des parlementaires et réponses, application des lois. Rapportés au mois, ' +
    'sources et couverture indiquées case par case.',
  alternates: { canonical: `${BASE_URL}${CHEMIN}` },
};

/** Sans choix valable : le gouvernement en fonction et son prédécesseur ; avec un seul, son voisin. */
function choixParDefaut(liste: readonly GouvernementResume[], choisis: string[]): string[] {
  if (choisis.length >= 2) return choisis;
  if (choisis.length === 1) {
    const i = liste.findIndex((g) => g.slug === choisis[0]);
    const voisin = liste[i + 1] ?? liste[i - 1];
    return voisin ? [...choisis, voisin.slug] : choisis;
  }
  return liste.slice(0, 2).map((g) => g.slug);
}

/** Retirer un gouvernement : la comparaison sans lui, ou la liste en mode comparaison sous deux. */
const sans = (choisis: readonly string[], slug: string) => {
  const reste = choisis.filter((s) => s !== slug);
  return reste.length >= COMPARER_MIN ? `${CHEMIN}?slugs=${reste.join(',')}` : `/gouvernements?compare=${reste.join(',')}`;
};

/** Une case d'un bloc : la couverture du bloc, la valeur lue dans ses valeurs. */
function c<T>(bloc: Bloc<T>, lire: (v: T) => number | null, options: { texte?: (v: T) => string | undefined; lien?: string } = {}): Cellule {
  const v = bloc.valeurs;
  return {
    couverture: bloc.couverture,
    valeur: v === null ? null : lire(v),
    texte: v === null ? undefined : options.texte?.(v),
    lien: options.lien,
  };
}

const pc = (v: number | null) => (v === null ? undefined : format.pourcent(v));
const dec = (v: number | null) => (v === null ? undefined : format.decimal(v));
/** « 9 sur 19 » quand la part n'est pas donnée (moins de 20 éléments). */
const surSiPasDePart = (n: number, sur: number, partV: number | null) => (partV === null && sur > 0 ? `${format.nombre(n)} sur ${format.nombre(sur)}` : pc(partV));

function sections(gs: readonly GouvernementCompare[]): Section[] {
  const page = (g: GouvernementCompare, onglet: string) => `/gouvernements/${g.gouvernement.slug}#${onglet}`;
  const ligne = (libelle: string, cellule: (g: GouvernementCompare) => Cellule, extra: { aide?: string; detail?: boolean; sansGras?: boolean; jauge?: boolean } = {}) => ({
    libelle,
    ...extra,
    cellules: gs.map(cellule),
  });
  const natures = (cle: 'ecrites' | 'orales', titre: string, icone: Section['icone'], aide: string): Section => ({
    titre,
    icone,
    aide,
    lignes: [
      ligne('Reçues', (g) => c(g.questions, (q) => q[cle].recues, { lien: page(g, 'questions') })),
      ligne('dont déposées avant sa nomination', (g) => c(g.questions, (q) => q[cle].heritees.recues), { detail: true, aide: DEFINITIONS.heritees }),
      // Sénat avant 2017 (surtout avant juin 2002) : une fois, sous les écrites, et seulement quand un gouvernement en a.
      ...(cle === 'ecrites' && gs.some((g) => (g.questions.valeurs?.deduites?.nombre ?? 0) > 0)
        ? [ligne('Au ministre déduit, toutes natures', (g) => c(g.questions, (q) => q.deduites?.nombre ?? 0), { detail: true, aide: DEFINITIONS.deduitesComptees })]
        : []),
      ligne('Répondues', (g) => c(g.questions, (q) => q[cle].repondues)),
      ligne('Taux de réponse, caduques comprises', (g) => c(g.questions, (q) => q[cle].tauxReponseCaduquesComprises, { texte: (q) => pc(q[cle].tauxReponseCaduquesComprises) }), {
        aide: DEFINITIONS.tauxCaduquesComprises,
        jauge: true,
      }),
      ligne('Caduques', (g) => c(g.questions, (q) => q[cle].caduques), { aide: DEFINITIONS.caduques }),
      ligne('dont déposées avant sa nomination', (g) => c(g.questions, (q) => q[cle].heritees.caduques), { detail: true, aide: DEFINITIONS.heritees }),
      ligne('En attente', (g) => c(g.questions, (q) => q[cle].enAttente), { aide: DEFINITIONS.enAttente }),
      ligne('dont depuis plus de deux mois', (g) => c(g.questions, (q) => q[cle].enAttenteHorsDelai), { detail: true }),
      ligne('Délai médian de réponse', (g) => c(g.questions, (q) => q[cle].delaiMedianJours, { texte: (q) => (q[cle].delaiMedianJours === null ? undefined : format.jours(q[cle].delaiMedianJours!)) }), {
        aide: DEFINITIONS.delaiMedian,
      }),
      ligne('Répondues dans les deux mois', (g) => c(g.questions, (q) => q[cle].partDansLesDelais, { texte: (q) => pc(q[cle].partDansLesDelais) }), {
        aide: DEFINITIONS.dansLesDelais,
        jauge: true,
      }),
    ],
  });

  return [
    {
      titre: 'Composition',
      icone: Users,
      lignes: [
        ligne('Durée', (g) => ({ couverture: g.composition.couverture, valeur: g.jours, texte: duree(g.gouvernement.dateDebut, g.gouvernement.dateFin ?? aujourdhui()) })),
        ligne('Membres', (g) => c(g.composition, (v) => v.membres, { lien: page(g, 'composition') }), { aide: DEFINITIONS.membres }),
        ligne('Femmes', (g) => c(g.composition, (v) => v.femmes, { texte: (v) => `${format.nombre(v.femmes)}${v.partFemmes === null ? '' : ` (${format.pourcent(v.partFemmes)})`}` })),
        ligne('Postes', (g) => c(g.composition, (v) => v.postes, { lien: page(g, 'postes') }), { aide: DEFINITIONS.postes }),
        ligne('Changements de composition', (g) => c(g.composition, (v) => v.changements), { aide: DEFINITIONS.changements }),
        ligne('Membres ayant une fiche de parlementaire', (g) => c(g.composition, (v) => v.membresAvecFiche)),
      ],
    },
    {
      titre: 'Textes portés',
      icone: FileText,
      aide: DEFINITIONS.textesPortes,
      lignes: [
        ligne('Projets de loi', (g) => c(g.textes, (v) => v.portes, { lien: page(g, 'textes') })),
        ligne('dont promulgués', (g) => c(g.textes, (v) => v.parStadePortes.promulgue), { detail: true }),
        ligne('dont encore en navette', (g) => c(g.textes, (v) => v.parStadePortes.adopte + v.parStadePortes.examine + v.parStadePortes.depose), {
          detail: true,
          aide: DEFINITIONS.navette,
        }),
        ligne('Par mois', (g) => c(g.textes, (v) => v.portesParMois, { texte: (v) => dec(v.portesParMois) }), { detail: true, aide: DEFINITIONS.parMois }),
        ligne('Ratifications d’ordonnances', (g) => c(g.textes, (v) => v.parNature.ratification_ordonnance)),
        ligne('Conventions internationales', (g) => c(g.textes, (v) => v.parNature.convention)),
      ],
    },
    {
      titre: '49.3 et censure',
      icone: Gavel,
      lignes: [
        ligne('Recours au 49.3', (g) => c(g.censure, (v) => v.engagements, { lien: page(g, 'censure') })),
        ligne('Par mois', (g) => c(g.censure, (v) => v.engagementsParMois, { texte: (v) => dec(v.engagementsParMois) }), { detail: true, aide: DEFINITIONS.parMois }),
        ligne('Motions de censure', (g) => c(g.censure, (v) => v.motions, { lien: page(g, 'censure') })),
        ligne('dont adoptées', (g) => c(g.censure, (v) => v.motionsAdoptees), { detail: true }),
      ],
    },
    natures('ecrites', 'Questions écrites', Mail, DEFINITIONS.questionsEcrites),
    natures('orales', 'Questions orales sans débat', MessageSquare, DEFINITIONS.questionsOrales),
    {
      titre: 'En séance',
      icone: Mic,
      lignes: [
        ligne('Questions au Gouvernement', (g) => c(g.questions, (q) => q.gouvernement.recues, { lien: page(g, 'questions') }), { aide: DEFINITIONS.questionsAuGouvernement }),
        ligne('Par mois', (g) => c(g.questions, (q) => q.gouvernement.parMois, { texte: (q) => dec(q.gouvernement.parMois) }), { detail: true, aide: DEFINITIONS.parMois }),
        ligne('Réponses des ministres en séance', (g) => c(g.reponsesSeance, (v) => v.total), { aide: DEFINITIONS.reponsesSeance }),
        ligne('Par mois', (g) => c(g.reponsesSeance, (v) => v.parMois, { texte: (v) => dec(v.parMois) }), { detail: true, aide: DEFINITIONS.parMois }),
      ],
    },
    {
      titre: 'Application des lois',
      icone: ClipboardCheck,
      aide: DEFINITIONS.application,
      lignes: [
        ligne('Lois promulguées sous ce gouvernement', (g) => c(g.application, (v) => v.lois, { lien: page(g, 'application') })),
        ligne('Mesures attendues', (g) => c(g.application, (v) => v.mesuresAttendues)),
        ligne('Appliquées dans les six mois', (g) => c(g.application, (v) => v.sixMois.part, { texte: (v) => surSiPasDePart(v.sixMois.appliquees, v.sixMois.mesures, v.sixMois.part) }), {
          aide: DEFINITIONS.sixMois,
          jauge: true,
        }),
        ligne('Appliquées à son départ', (g) => c(g.application, (v) => v.auDepart?.taux ?? null, { texte: (v) => (v.auDepart ? surSiPasDePart(v.auDepart.appliquees, v.mesuresAttendues, v.auDepart.taux) : 'en fonction') }), {
          aide: DEFINITIONS.auDepart,
          jauge: true,
        }),
        ligne('Appliquées à ce jour', (g) => c(g.application, (v) => v.taux, { texte: (v) => surSiPasDePart(v.mesuresAppliquees, v.mesuresAttendues, v.taux) }), {
          jauge: true,
        }),
        ligne('Mesures en retard', (g) => c(g.application, (v) => v.enAttenteHorsDelai), { aide: DEFINITIONS.enRetard }),
      ],
    },
  ];
}

/** La carte d'un gouvernement comparé, comme celle d'un député : portrait, nom, repères. */
function CarteGouvernement({ g, choisis }: { g: GouvernementCompare; choisis: readonly string[] }) {
  const x = g.gouvernement;
  const pm = x.premierMinistre;
  return (
    <CarteComparee retirer={sans(choisis, x.slug)} libelleRetirer={`Retirer le gouvernement ${x.nom}`}>
      <div className="flex flex-col items-center text-center">
        {pm && <Portrait personne={pm} taille="lg" />}
        <h2 className="mt-3 font-semibold">
          <Link href={`/gouvernements/${x.slug}`} className="hover:text-primary hover:underline">
            Gouvernement {x.nom}
          </Link>
        </h2>
        {pm && <p className="mt-1 text-sm text-muted-foreground">{nomComplet(pm)}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          {x.dateFin ? `${dateLongue(x.dateDebut)} → ${dateLongue(x.dateFin)}` : `depuis le ${dateLongue(x.dateDebut)}`}
        </p>
        {x.enCours && (
          <span className="mt-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            En fonction : chiffres provisoires
          </span>
        )}
      </div>
    </CarteComparee>
  );
}

export default async function ComparerGouvernementsPage({ searchParams }: { searchParams: { slugs?: string | string[] } }) {
  const liste = await fetchRessource<{ data: GouvernementResume[] }>('/gouvernements');
  const gouvernements = liste?.data ?? [];
  const connus = new Set(gouvernements.map((g) => g.slug));
  // Du plus ancien au plus récent, de gauche à droite.
  const rang = new Map(gouvernements.map((g, i) => [g.slug, -i]));
  const choisis = choixParDefaut(gouvernements, slugsDemandes(searchParams.slugs, connus)).sort((a, b) => rang.get(a)! - rang.get(b)!);
  const reponse = choisis.length >= 2 ? await fetchFromApi<ComparaisonGouvernements>(`/gouvernements/comparer?slugs=${choisis.join(',')}`) : null;

  return (
    <div className="container mx-auto px-4 py-8">
      <BreadcrumbJsonLd
        items={[
          { name: 'Accueil', url: BASE_URL },
          { name: 'Gouvernements', url: `${BASE_URL}/gouvernements` },
          { name: 'Comparer', url: `${BASE_URL}${CHEMIN}` },
        ]}
      />
      <div className="mb-8">
        <Link href="/gouvernements" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Retour à la liste
        </Link>
        <h1 className="mt-2 text-3xl font-bold">Comparaison de gouvernements</h1>
        <p className="mt-1 text-muted-foreground">Comparez leur composition, leurs textes, le 49.3, les questions des parlementaires et l’application des lois</p>
        <LigneSources
          className="mt-1 text-xs text-muted-foreground"
          sources={[
            SOURCE_AN,
            // Un gouvernement d'avant 2007 : sa composition vient du relevé des décrets.
            ...(reponse?.data.some((g) => g.gouvernement.uid.startsWith('HIST-')) ? [SOURCE_HISTORIQUE] : []),
            SOURCE_SENAT,
            ...(reponse ? [sourceLexImpact(reponse.sources.application.url)] : []),
          ]}
          methodologie={METHODOLOGIE_COMPARER}
        />
      </div>

      {reponse ? (
        <div className="space-y-8">
          <SignalComparaison />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {reponse.data.map((g) => (
              <CarteGouvernement key={g.gouvernement.slug} g={g} choisis={choisis} />
            ))}
            {choisis.length < COMPARER_MAX && <CarteAjouter href={`/gouvernements?compare=${choisis.join(',')}`} libelle="Ajouter un gouvernement" />}
          </div>
          <TableauComparatif
            etiquette={`Comparaison des gouvernements ${reponse.data.map((g) => g.gouvernement.nom).join(', ')}`}
            colonnes={reponse.data.map((g) => ({ cle: g.gouvernement.slug, nom: g.gouvernement.nom }))}
            sections={sections(reponse.data)}
          />
        </div>
      ) : (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-6 text-center text-destructive">
          Une erreur est survenue lors du chargement des données. Réessayez dans un instant.
        </div>
      )}
    </div>
  );
}
