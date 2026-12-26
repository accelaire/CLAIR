'use client';

import { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  ArrowLeft, ArrowRight, Vote, Loader2,
  Layers, ExternalLink, Target, BookOpen, FileText, Newspaper, ChevronDown, Info,
} from 'lucide-react';
import { api } from '@/lib/api';
import { scrutinHref } from '@/lib/scrutin-url';
import { NATURES_FILTRABLES, natureLabelsCourts } from '@/lib/nature-scrutin';
import { ParcoursParlementaire, type EtapeDuParcours } from '@/components/parcours/ParcoursParlementaire';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { DOSSIER_ETAT_CONFIG } from '@/lib/dossiers';
import { LegislativeStep } from '@/lib/legislative-steps';
import { LegislativeTimeline } from '@/components/LegislativeTimeline';
import { LoiPromulgueeCard } from '@/components/LoiPromulgueeCard';
import type { ApplicationDuDossier } from '@/lib/application-lois';
import { ContexteGouvernementalBandeau } from '@/components/gouvernements/contexte-gouvernemental';
import type { ContexteGouvernemental } from '@/lib/gouvernements';
import { PetitionsVisant } from '@/components/petitions/PetitionsVisant';
import { OrigineDesTextes } from '@/components/lobbying';
import type { OrigineDesTextes as Origine } from '@/lib/lobbying-accueil';
import type { PetitionVisant } from '@/lib/petitions';
import type { RenvoiDroit } from '@/lib/texte-amendement';
import { TexteAmendement } from '@/components/TexteAmendement';
import { classeBadgeChambreScrutin, libelleChambreScrutin } from '@/lib/chambre-scrutin';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SujetLien {
  id: string;
  famille: string;
  titre: string;
  url: string;
  source: string;
  sourceLabel: string | null;
  datePublication: string | null;
  ordre: number;
}

export interface SujetDetail {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  category: string | null;
  dossierCount: number;
  scrutinCount: number;
  matchMethod: string | null;
  status: string;
  dateDebut: string | null;
  dateFin: string | null;
  dateDernierVote: string | null;
  resume: string | null;
  enjeux: string | null;
  /** Articles et textes de loi cités que les dossiers du sujet citent aussi (#149). */
  renvoisResume?: RenvoiDroit[];
  renvoisEnjeux?: RenvoiDroit[];
  /** Projet de loi du Gouvernement, 49.3 et motions de censure parmi ses dossiers ; absent d'une réponse antérieure. */
  gouvernement?: ContexteGouvernemental | null;
  /** La loi issue du sujet et ses mesures d'application ; absent d'une réponse antérieure. */
  application?: ApplicationDuDossier | null;
  /** Pétitions suivies qui citent ou désignent l'un de ses dossiers ; absent d'une réponse antérieure. */
  petitionsVisant?: PetitionVisant[];
  /** Organisations que ses amendements citent ; absent tant que ces données ne sont pas ouvertes au public. */
  origine?: Origine | null;
  featured: boolean;
  liens?: {
    construction: SujetLien[];
    contexte: SujetLien[];
  };
}

interface SujetDossier {
  id: string;
  uid: string;
  titre: string;
  titreCourt: string | null;
  chambre: string;
  procedureCode: string | null;
  procedureLibelle: string | null;
  urlAN: string | null;
  urlSenat: string | null;
  etat: string | null;
  dateDepot: string | null;
  dateAdoption: string | null;
  loiNumero: string | null;
  loiTitre: string | null;
  loiDateJO: string | null;
  urlLegifrance: string | null;
  urlJournalOfficiel: string | null;
  scrutinCount: number;
  legislativeSteps: LegislativeStep[];
}

/** Préfixe le type de procédure si le titre commence par une minuscule */
const formatDossierTitre = (titre: string, procedureLibelle?: string | null): string => {
  const firstChar = titre.charAt(0);
  if (firstChar !== firstChar.toUpperCase() && procedureLibelle) {
    return `${procedureLibelle} ${titre}`;
  }
  return titre;
};

interface SujetScrutin {
  id: string;
  numero: number;
  chambre: string;
  session: string;
  date: string;
  titre: string;
  typeVote: string;
  sort: string;
  nombrePour: number;
  nombreContre: number;
  nombreAbstention: number;
  tags: string[];
  importance: number;
}

interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
  };
}

interface GroupeVoteStats {
  nom: string;
  slug: string;
  couleur: string;
  chambre: string;
  votes: { pour: number; contre: number; abstention: number; absent: number };
  amendements: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const etatLabels = DOSSIER_ETAT_CONFIG;

const formatDate = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const formatDateShort = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

const STATUS_CONFIG: Record<string, { label: string; color: string; dot: string }> = {
  en_cours:  { label: 'En cours',   color: 'text-amber-700',  dot: 'bg-amber-500' },
  adopte:    { label: 'Adopté',     color: 'text-blue-700',   dot: 'bg-blue-500' },
  rejete:    { label: 'Rejeté',     color: 'text-red-700',    dot: 'bg-red-500' },
  promulgue: { label: 'Promulgué',  color: 'text-green-700',  dot: 'bg-green-500' },
  caduc:     { label: 'Caduc',      color: 'text-muted-foreground',   dot: 'bg-muted-foreground' },
  retire:    { label: 'Retiré',     color: 'text-orange-700', dot: 'bg-orange-500' },
};

// ---------------------------------------------------------------------------
// Parliamentary Journey Timeline
// ---------------------------------------------------------------------------

// Builds fallback LegislativeStep[] from dossier etat data (for Sénat-only dossiers
// without actesLegislatifs, or any dossier where legislativeSteps is empty).
function buildFallbackSteps(
  dossiers: SujetDossier[],
  sujet: SujetDetail,
): LegislativeStep[] {
  const anDossiers = dossiers.filter(d => d.chambre === 'assemblee');
  const senatDossiers = dossiers.filter(d => d.chambre === 'senat');

  const allEtats = dossiers.map(d => d.etat).filter(Boolean);
  const hasPromulgue = allEtats.includes('promulgue');
  const hasAdopte = allEtats.includes('adopte');
  const allRejete = allEtats.length > 0 && allEtats.every(e => e === 'rejete');

  const depotDates = dossiers
    .map(d => d.dateDepot)
    .filter((d): d is string => d !== null)
    .sort();

  const etatToOutcome = (etat: string | null): LegislativeStep['outcome'] => {
    if (etat === 'adopte') return 'adopted';
    if (etat === 'rejete') return 'rejected';
    if (etat === 'promulgue') return 'adopted';
    return null;
  };

  const result: LegislativeStep[] = [];

  // Dépôt
  result.push({
    code: 'DEPOT',
    label: 'Dépôt',
    chambre: anDossiers.length > 0 && senatDossiers.length > 0 ? 'both' : anDossiers.length > 0 ? 'assemblee' : 'senat',
    status: 'done',
    outcome: null,
    date: depotDates[0] ?? null,
    detail: null,
  });

  if (sujet.matchMethod === 'cross_ref') {
    const anEtat = anDossiers[0]?.etat ?? null;
    const senatEtat = senatDossiers[0]?.etat ?? null;
    const anAdoption = anDossiers.find(d => d.dateAdoption)?.dateAdoption ?? null;
    const senatAdoption = senatDossiers.find(d => d.dateAdoption)?.dateAdoption ?? null;

    result.push({
      code: 'AN1',
      label: 'Assemblée nationale',
      chambre: 'assemblee',
      status: anEtat && anEtat !== 'en_cours' ? 'done' : anEtat === 'en_cours' ? 'active' : 'pending',
      outcome: etatToOutcome(anEtat),
      date: anAdoption,
      detail: anDossiers.length > 0 ? `${anDossiers.reduce((s, d) => s + d.scrutinCount, 0)} scrutins` : null,
    });

    result.push({
      code: 'SN1',
      label: 'Sénat',
      chambre: 'senat',
      status: senatEtat && senatEtat !== 'en_cours' ? 'done' : senatEtat === 'en_cours' ? 'active' : 'pending',
      outcome: etatToOutcome(senatEtat),
      date: senatAdoption,
      detail: senatDossiers.length > 0 ? `${senatDossiers.reduce((s, d) => s + d.scrutinCount, 0)} scrutins` : null,
    });

    if (hasPromulgue || hasAdopte) {
      result.push({
        code: 'ADOPT_DEF',
        label: 'Adoption définitive',
        chambre: 'both',
        status: 'done',
        outcome: 'adopted_definitive',
        date: null,
        detail: null,
      });
    } else if (!allRejete) {
      result.push({
        code: 'ADOPT_DEF',
        label: 'Adoption définitive',
        chambre: 'both',
        status: 'pending',
        outcome: null,
        date: null,
        detail: null,
      });
    }
  } else {
    // Solo — always show full journey: Examen → Adoption/Rejeté
    const chambre: 'assemblee' | 'senat' = anDossiers.length > 0 ? 'assemblee' : 'senat';
    const etat = dossiers[0]?.etat ?? null;
    const adoption = dossiers.find(d => d.dateAdoption)?.dateAdoption ?? null;
    const isDone = etat && etat !== 'en_cours';

    result.push({
      code: 'EXAM',
      label: 'Examen',
      chambre,
      status: isDone ? 'done' : 'active',
      outcome: null,
      date: sujet.dateDernierVote ?? null,
      detail: `${sujet.scrutinCount} scrutin${sujet.scrutinCount > 1 ? 's' : ''}`,
    });

    if (etat === 'rejete') {
      result.push({
        code: 'REJETE',
        label: 'Rejeté',
        chambre,
        status: 'done',
        outcome: 'rejected',
        date: adoption,
        detail: null,
      });
    } else {
      result.push({
        code: 'ADOPT',
        label: 'Adoption',
        chambre,
        status: isDone ? 'done' : 'pending',
        outcome: isDone ? etatToOutcome(etat) : null,
        date: isDone ? adoption : null,
        detail: null,
      });
    }
  }

  // Promulgation — always show as last step (done or pending), unless all rejected
  if (hasPromulgue) {
    const loiNumero = dossiers.find(d => d.loiNumero)?.loiNumero ?? null;
    const loiDateJO = dossiers.find(d => d.loiDateJO)?.loiDateJO ?? null;
    result.push({
      code: 'PROMULGATION',
      label: 'Promulgation',
      chambre: 'both',
      status: 'done',
      outcome: 'adopted',
      date: loiDateJO ?? sujet.dateFin ?? null,
      detail: loiNumero ? `Loi n°${loiNumero}` : null,
    });
  } else if (!allRejete) {
    result.push({
      code: 'PROMULGATION',
      label: 'Promulgation',
      chambre: 'both',
      status: 'pending',
      outcome: null,
      date: null,
      detail: null,
    });
  }

  return result;
}

function ParliamentaryTimeline({
  dossiers,
  sujet,
  children,
}: {
  dossiers: SujetDossier[];
  sujet: SujetDetail;
  children?: React.ReactNode;
}) {
  // Prefer AN dossier (DLR prefix) for cross_ref sujets that have both AN and Sénat dossiers
  const dossierWithSteps =
    dossiers.find(d => d.uid.startsWith('DLR') && d.legislativeSteps.length > 0) ??
    dossiers.find(d => d.legislativeSteps.length > 0);

  const steps = useMemo(
    () => dossierWithSteps ? dossierWithSteps.legislativeSteps : buildFallbackSteps(dossiers, sujet),
    [dossierWithSteps, dossiers, sujet],
  );

  return <LegislativeTimeline steps={steps}>{children}</LegislativeTimeline>;
}

// ---------------------------------------------------------------------------
// Context Section — Law info (promulgué) or procedure info (en cours)
// ---------------------------------------------------------------------------

function ContextSection({ sujet, dossiers }: { sujet: SujetDetail; dossiers: SujetDossier[] }) {
  // Les infos loi peuvent être éclatées entre dossiers AN/Sénat : on agrège
  // chaque champ depuis le dossier qui le porte (n° souvent côté Sénat, URLs côté AN).
  const loiNumero = dossiers.find(d => d.loiNumero)?.loiNumero ?? null;
  const loiTitre = dossiers.find(d => d.loiTitre)?.loiTitre ?? null;
  const loiDateJO = dossiers.find(d => d.loiDateJO)?.loiDateJO ?? null;
  const loiUrlLegifrance = dossiers.find(d => d.urlLegifrance)?.urlLegifrance ?? null;
  const loiUrlJournalOfficiel = dossiers.find(d => d.urlJournalOfficiel)?.urlJournalOfficiel ?? null;

  // Deduplicate external links by URL
  const uniqueLinks = (() => {
    const seen = new Set<string>();
    const links: Array<{ url: string; label: string; color: string }> = [];

    // Légifrance first
    for (const d of dossiers) {
      if (d.urlLegifrance && !seen.has(d.urlLegifrance)) {
        seen.add(d.urlLegifrance);
        links.push({ url: d.urlLegifrance, label: 'Consulter sur Légifrance', color: 'text-green-700 hover:text-green-800' });
      }
    }
    // AN — only from AN dossiers
    for (const d of dossiers.filter(d => d.chambre === 'assemblee')) {
      if (d.urlAN && !seen.has(d.urlAN)) {
        seen.add(d.urlAN);
        links.push({ url: d.urlAN, label: 'Dossier Assemblée nationale', color: 'text-purple-600 hover:text-purple-800' });
      }
    }
    // Sénat — only from Sénat dossiers
    for (const d of dossiers.filter(d => d.chambre === 'senat')) {
      if (d.urlSenat && !seen.has(d.urlSenat)) {
        seen.add(d.urlSenat);
        links.push({ url: d.urlSenat, label: 'Dossier Sénat', color: 'text-blue-600 hover:text-blue-800' });
      }
    }
    return links;
  })();

  const sections: React.ReactNode[] = [];

  // LLM-generated content (can coexist with law info)
  if (sujet.resume || sujet.enjeux) {
    sections.push(
      <div key="llm" className="rounded-lg border bg-card p-5 space-y-4">
        {sujet.resume && (
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2 mb-2">
              <BookOpen className="h-4 w-4" />
              Résumé
            </h2>
            <TexteAmendement
              texte={sujet.resume}
              renvois={sujet.renvoisResume}
              brut
              titreLien="Sur Légifrance, dans la version en vigueur à la date du résumé"
              className="text-sm text-muted-foreground leading-relaxed"
            />
          </div>
        )}
        {sujet.enjeux && (
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2 mb-2">
              <Target className="h-4 w-4" />
              Enjeux
            </h2>
            <TexteAmendement
              texte={sujet.enjeux}
              renvois={sujet.renvoisEnjeux}
              brut
              titreLien="Sur Légifrance, dans la version en vigueur à la date du résumé"
              className="text-sm text-muted-foreground leading-relaxed"
            />
          </div>
        )}
        <Link
          href="/methodologie#enrichissement-ia"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground/60 hover:text-muted-foreground hover:underline"
        >
          <Info className="h-3 w-3" />
          Résumé généré par IA
        </Link>
      </div>,
    );
  }

  // Promulgué — carte loi (composant partagé avec la page dossier), avec où en
  // sont ses mesures d'application. Le baromètre peut connaître la loi avant
  // nos dossiers : la carte vient alors de lui. Les mesures sont listées sur la
  // page du dossier.
  const application = sujet.application ?? null;
  if ((sujet.status === 'promulgue' && loiNumero) || application) {
    const dossierDesMesures = application ? application.dossiers.assemblee ?? application.dossiers.senat : null;
    sections.push(
      <LoiPromulgueeCard
        key="loi"
        loiNumero={loiNumero}
        loiTitre={loiTitre}
        loiDateJO={loiDateJO}
        urlLegifrance={loiUrlLegifrance}
        urlJournalOfficiel={loiUrlJournalOfficiel}
        application={application}
        mesuresHref={dossierDesMesures ? `/dossiers/${dossierDesMesures}#application` : undefined}
      />,
    );
  }

  // En cours — procedure info
  if (sujet.status === 'en_cours') {
    const procedure = dossiers.find(d => d.procedureLibelle)?.procedureLibelle;
    sections.push(
      <div key="en-cours" className="rounded-lg border bg-card p-5">
        <h2 className="text-sm font-semibold flex items-center gap-2 mb-3">
          <BookOpen className="h-4 w-4" />
          Texte en cours d&apos;examen
        </h2>
        <div className="space-y-2">
          {procedure && (
            <p className="text-sm text-muted-foreground">
              Procédure : <span className="font-medium text-foreground">{procedure}</span>
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {sujet.scrutinCount} scrutin{sujet.scrutinCount > 1 ? 's' : ''} enregistré{sujet.scrutinCount > 1 ? 's' : ''}
            {sujet.dateDernierVote && <>, dernier vote le {formatDate(sujet.dateDernierVote)}</>}
          </p>
          {uniqueLinks.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-1">
              {uniqueLinks.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 text-sm ${link.color} hover:underline`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {link.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>,
    );
  }

  if (sections.length === 0) return null;

  return <div className="mb-8 space-y-4">{sections}</div>;
}

// ---------------------------------------------------------------------------
// Ressources externes — liens sortants par famille (construction / contexte)
// ---------------------------------------------------------------------------

const LIEN_FAMILLE_CONFIG: Record<
  'construction' | 'contexte' | 'presse',
  { titre: string; icon: typeof FileText; hint: string }
> = {
  construction: {
    titre: 'Documents officiels',
    icon: FileText,
    hint: "Les textes, études d'impact et rapports déposés au Parlement.",
  },
  contexte: {
    titre: 'Pour aller plus loin',
    icon: BookOpen,
    hint: 'Ressources de référence neutres pour situer le texte.',
  },
  presse: {
    titre: 'Dans les médias',
    icon: Newspaper,
    hint: 'Articles de presse sur le sujet.',
  },
};

type FamilleKey = keyof typeof LIEN_FAMILLE_CONFIG;

const LIENS_INITIAL_VISIBLE = 5;

function LiensList({ liens }: { liens: SujetLien[] }) {
  const [expanded, setExpanded] = useState(false);
  if (liens.length === 0) return null;

  const visible = expanded ? liens : liens.slice(0, LIENS_INITIAL_VISIBLE);
  const hiddenCount = liens.length - LIENS_INITIAL_VISIBLE;

  return (
    <div className="flex flex-col gap-2">
      {visible.map((lien) => (
        <a
          key={lien.id}
          href={lien.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5 flex-shrink-0" />
          <span>{lien.titre}</span>
          {lien.sourceLabel && (
            <span className="text-xs text-muted-foreground">· {lien.sourceLabel}</span>
          )}
        </a>
      ))}
      {hiddenCount > 0 && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-1 inline-flex items-center gap-1.5 text-sm text-primary hover:underline self-start"
        >
          {expanded ? 'Voir moins' : `Voir les ${hiddenCount} autres`}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
}

// Famille « Presse » — articles récupérés en live (Google Actualités), cache
// côté API. Fetch client-side dédié avec son propre état de chargement.
interface PressArticle {
  titre: string;
  media: string | null;
  url: string;
  date: string | null;
}

const PRESSE_INITIAL_VISIBLE = 4;

function PresseList({ slug }: { slug: string }) {
  const [expanded, setExpanded] = useState(false);

  const { data, isLoading, isError } = useQuery<{ data: PressArticle[] }>({
    queryKey: ['sujet-presse', slug],
    queryFn: () => api.get(`/sujets/${slug}/presse`).then((res) => res.data),
    staleTime: 1000 * 60 * 30,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-4 w-full rounded bg-muted animate-pulse" />
        ))}
      </div>
    );
  }

  const articles = data?.data ?? [];
  if (isError || articles.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun article récent.</p>;
  }

  const visible = expanded ? articles : articles.slice(0, PRESSE_INITIAL_VISIBLE);
  const hiddenCount = articles.length - PRESSE_INITIAL_VISIBLE;

  return (
    <div className="flex flex-col gap-3">
      {visible.map((article) => (
        <a
          key={article.url}
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex flex-col gap-0.5"
        >
          <span className="flex items-start gap-1.5 text-sm text-primary group-hover:underline">
            <ExternalLink className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
            <span className="line-clamp-2">{article.titre}</span>
          </span>
          {(article.media || article.date) && (
            <span className="pl-5 text-xs text-muted-foreground">
              {article.media}
              {article.media && article.date && ' · '}
              {article.date && formatDateShort(article.date)}
            </span>
          )}
        </a>
      ))}
      {hiddenCount > 0 && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-1 inline-flex items-center gap-1.5 text-sm text-primary hover:underline self-start"
        >
          {expanded ? 'Voir moins' : `Voir les ${hiddenCount} autres`}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
      <p className="mt-1 text-xs text-muted-foreground/60">Source : Google Actualités</p>
    </div>
  );
}

function FamilleBody({ fam, slug, liens }: { fam: FamilleKey; slug: string; liens?: SujetDetail['liens'] }) {
  if (fam === 'presse') {
    return <PresseList slug={slug} />;
  }
  return <LiensList liens={liens?.[fam] ?? []} />;
}

function RessourcesSujet({ slug, liens }: { slug: string; liens?: SujetDetail['liens'] }) {
  const construction = liens?.construction ?? [];
  const contexte = liens?.contexte ?? [];

  // Colonnes : familles stockées avec contenu + Presse (live, toujours présente)
  const columns = useMemo<FamilleKey[]>(() => {
    const c: FamilleKey[] = [];
    if (construction.length) c.push('construction');
    if (contexte.length) c.push('contexte');
    c.push('presse');
    return c;
  }, [construction.length, contexte.length]);

  const [activeTab, setActiveTab] = useState<FamilleKey>('construction');
  const effectiveTab = columns.includes(activeTab) ? activeTab : columns[0];

  const countOf = (fam: FamilleKey): number | null =>
    fam === 'construction' ? construction.length : fam === 'contexte' ? contexte.length : null;

  const gridCols =
    columns.length >= 3 ? 'md:grid-cols-3' : columns.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-1';

  return (
    <div className="mb-8">
      {/* Mobile : onglets (un par section) */}
      <div className="md:hidden">
        <div className="flex gap-1 border-b mb-3 overflow-x-auto">
          {columns.map((fam) => {
            const cfg = LIEN_FAMILLE_CONFIG[fam];
            const Icon = cfg.icon;
            const count = countOf(fam);
            const active = fam === effectiveTab;
            return (
              <button
                key={fam}
                onClick={() => setActiveTab(fam)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                  active
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
                {cfg.titre}
                {count !== null && <span className="text-xs text-muted-foreground">{count}</span>}
              </button>
            );
          })}
        </div>
        <div className="rounded-lg border bg-card p-5">
          <p className="text-xs text-muted-foreground mb-3">
            {LIEN_FAMILLE_CONFIG[effectiveTab].hint}
          </p>
          <FamilleBody fam={effectiveTab} slug={slug} liens={liens} />
        </div>
      </div>

      {/* Desktop : colonnes côte à côte */}
      <div className={`hidden md:grid ${gridCols} gap-4 items-start`}>
        {columns.map((fam) => {
          const cfg = LIEN_FAMILLE_CONFIG[fam];
          const Icon = cfg.icon;
          const count = countOf(fam);
          return (
            <div key={fam} className="rounded-lg border bg-card p-5">
              <h2 className="text-sm font-semibold flex items-center gap-2 mb-1">
                <Icon className="h-4 w-4" />
                {cfg.titre}
                {count !== null && (
                  <span className="text-xs font-normal text-muted-foreground">({count})</span>
                )}
              </h2>
              <p className="text-xs text-muted-foreground mb-3">{cfg.hint}</p>
              <FamilleBody fam={fam} slug={slug} liens={liens} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scrutins Panel
// ---------------------------------------------------------------------------

function ScrutinsPanel({ slug, totalScrutins }: { slug: string; totalScrutins: number }) {
  const [chambreFilter, setChambreFilter] = useState<string>('all');
  // Objet du vote ('' = tous). Un sujet agrège les scrutins de plusieurs
  // dossiers et dépasse vite le millier, dont une poignée d'adoptions de texte.
  const [natureFilter, setNatureFilter] = useState<string>('');

  const {
    data: scrutinsPages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<PaginatedResponse<SujetScrutin>>({
    // Les deux filtres partent au serveur. Filtrer en JS ne portait que sur les
    // pages déjà chargées : « Sénat » n'affichait que les scrutins Sénat des 20
    // premiers résultats, pas ceux du sujet.
    queryKey: ['sujet-scrutins', slug, chambreFilter, natureFilter],
    queryFn: ({ pageParam = 1 }) =>
      api.get(`/sujets/${slug}/scrutins`, {
        params: {
          page: pageParam,
          limit: 20,
          chambre: chambreFilter === 'all' ? undefined : chambreFilter,
          nature: natureFilter || undefined,
        },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNext ? lastPage.meta.page + 1 : undefined,
    initialPageParam: 1,
  });

  const { loadMoreRef } = useInfiniteScroll({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  });

  const filteredScrutins = scrutinsPages?.pages.flatMap((p) => p.data) ?? [];
  const filtreActif = chambreFilter !== 'all' || natureFilter !== '';
  // Sous filtre, le compteur d'en-tête doit refléter le résultat, pas le sujet.
  const totalAffiche = filtreActif
    ? scrutinsPages?.pages[0]?.meta.total ?? 0
    : totalScrutins;

  return (
    <div className="rounded-lg border bg-card flex flex-col min-h-0">
      {/* Deux menus à côté d'un titre ne tiennent pas sur un écran de téléphone :
          en dessous de `sm` le titre garde sa ligne et les filtres passent en
          dessous, en deux colonnes de largeur égale. */}
      <div className="px-4 py-3 border-b flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Vote className="h-4 w-4" />
          Scrutins
          <span className="text-xs font-normal text-muted-foreground">
            ({totalAffiche}{filtreActif && totalAffiche !== totalScrutins ? ` sur ${totalScrutins}` : ''})
          </span>
        </h2>
        {/* Chambre en premier, comme dans l'en-tête « Stats par groupe » : les
            deux panneaux se lisent côte à côte, leurs filtres doivent s'aligner. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <select
            value={chambreFilter}
            onChange={(e) => setChambreFilter(e.target.value)}
            aria-label="Filtrer par chambre"
            className="min-w-0 text-xs border rounded-md px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">Chambre</option>
            <option value="assemblee">Assemblée nationale</option>
            <option value="senat">Sénat</option>
          </select>
          <select
            value={natureFilter}
            onChange={(e) => setNatureFilter(e.target.value)}
            aria-label="Filtrer par objet du vote"
            className="min-w-0 text-xs border rounded-md px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">Objet du vote</option>
            {NATURES_FILTRABLES.map((n) => (
              <option key={n} value={n}>
                {natureLabelsCourts[n]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-y-auto flex-1 max-h-[600px]">
        {filteredScrutins.length > 0 ? (
          <div className="divide-y">
            {filteredScrutins.map((scrutin) => {
              const total = scrutin.nombrePour + scrutin.nombreContre + scrutin.nombreAbstention;
              const pourPct = total > 0 ? (scrutin.nombrePour / total) * 100 : 0;
              const contrePct = total > 0 ? (scrutin.nombreContre / total) * 100 : 0;

              return (
                <Link
                  key={scrutin.id}
                  href={scrutinHref(scrutin)}
                  className="block px-4 py-3 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs text-muted-foreground">{formatDateShort(scrutin.date)}</span>
                    <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${classeBadgeChambreScrutin(scrutin.chambre)}`}>
                      {libelleChambreScrutin(scrutin.chambre)}
                    </span>
                    <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      scrutin.sort === 'adopte' ? 'badge-adopte' : 'badge-rejete'
                    }`}>
                      {scrutin.sort === 'adopte' ? 'Adopté' : 'Rejeté'}
                    </span>
                  </div>

                  <p className="text-sm font-medium leading-tight line-clamp-2 mb-2">
                    {scrutin.titre}
                  </p>

                  <div className="flex items-center gap-2">
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden flex flex-1">
                      <div className="bg-green-500" style={{ width: `${pourPct}%` }} />
                      <div className="bg-red-500" style={{ width: `${contrePct}%` }} />
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground flex-shrink-0">
                      <span className="text-green-600 font-medium">{scrutin.nombrePour}</span>
                      <span>/</span>
                      <span className="text-red-600 font-medium">{scrutin.nombreContre}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="py-8 text-center text-muted-foreground text-sm">
            <Vote className="h-8 w-8 mx-auto mb-2 opacity-40" />
            Aucun scrutin.
          </div>
        )}

        <div ref={loadMoreRef} className="py-3 flex justify-center">
          {isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dossiers Panel
// ---------------------------------------------------------------------------

function DossiersPanel({ dossiers }: { dossiers: SujetDossier[] }) {
  if (dossiers.length === 0) return null;

  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Layers className="h-4 w-4" />
          Dossiers législatifs
          <span className="text-xs font-normal text-muted-foreground">({dossiers.length})</span>
        </h2>
      </div>

      <div className="divide-y">
        {dossiers.map((dossier) => (
          <Link
            key={dossier.id}
            href={`/dossiers/${dossier.uid}`}
            className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${dossier.chambre === 'senat' ? 'badge-senat' : 'badge-assemblee'}`}>
                  {dossier.chambre === 'senat' ? 'Sénat' : 'AN'}
                </span>
                {dossier.etat && etatLabels[dossier.etat] && (
                  <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${etatLabels[dossier.etat].color}`}>
                    {etatLabels[dossier.etat].label}
                  </span>
                )}
                {dossier.loiNumero && (
                  <span className="text-[10px] font-medium text-green-700">
                    Loi n°{dossier.loiNumero}
                  </span>
                )}
              </div>
              <p className="text-sm font-medium leading-tight line-clamp-2">
                {formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stats Panel
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Documents liés — rapports d'application et textes non votés
// ---------------------------------------------------------------------------

interface DocumentLie {
  uid: string;
  titre: string;
  procedureLibelle: string | null;
  chambre: string;
  dateDepot: string | null;
  loiRef: string;
}

/**
 * La liste des dossiers d'un sujet n'affiche que ceux ayant au moins un scrutin.
 * Les rapports d'application et missions d'information en sont donc absents,
 * alors qu'ils portent précisément sur la loi du sujet. Ce panneau les rend
 * atteignables. Il ne s'affiche que s'il y a quelque chose à montrer — c'est le
 * cas d'une minorité de sujets.
 */
function DocumentsLiesPanel({ slug }: { slug: string }) {
  const { data } = useQuery<{ data: DocumentLie[] }>({
    queryKey: ['sujet-documents-lies', slug],
    queryFn: () => api.get(`/sujets/${slug}/documents-lies`).then((res) => res.data),
    staleTime: 1000 * 60 * 30,
  });

  const documents = data?.data ?? [];
  if (documents.length === 0) return null;

  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <BookOpen className="h-4 w-4" />
          Documents liés
          <span className="text-xs font-normal text-muted-foreground">({documents.length})</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-1">
          Travaux parlementaires sur cette loi, sans vote propre
        </p>
      </div>

      <div className="divide-y">
        {documents.map((doc) => (
          <Link
            key={doc.uid}
            href={`/dossiers/${doc.uid}`}
            className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${doc.chambre === 'senat' ? 'badge-senat' : 'badge-assemblee'}`}>
                  {doc.chambre === 'senat' ? 'Sénat' : 'AN'}
                </span>
                {doc.procedureLibelle && (
                  <span className="text-[10px] text-muted-foreground">
                    {doc.procedureLibelle}
                  </span>
                )}
              </div>
              <p className="text-sm font-medium leading-tight line-clamp-2">
                {doc.titre}
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function StatsPanel({ slug, dossiers }: { slug: string; dossiers: SujetDossier[] }) {
  const [sortBy, setSortBy] = useState<'votes' | 'chambre' | 'amendements'>('amendements');
  const [statsChambreFilter, setStatsChambreFilter] = useState<string>('all');

  const { data: statsData, isLoading } = useQuery<{ data: GroupeVoteStats[]; groupeAmendementDescriptions: Record<string, string> }>({
    queryKey: ['sujet-stats', slug],
    queryFn: () => api.get(`/sujets/${slug}/stats`).then((res) => res.data),
  });

  const groupeStats = useMemo(() => statsData?.data ?? [], [statsData]);
  const groupeDescriptions = statsData?.groupeAmendementDescriptions ?? {};
  const hasDescriptions = Object.keys(groupeDescriptions).length > 0;

  const sorted = useMemo(() => {
    let filtered = [...groupeStats];

    if (statsChambreFilter !== 'all') {
      filtered = filtered.filter(g => g.chambre === statsChambreFilter);
    }

    if (sortBy === 'votes') {
      filtered.sort((a, b) => {
        const totalA = a.votes.pour + a.votes.contre + a.votes.abstention + a.votes.absent;
        const totalB = b.votes.pour + b.votes.contre + b.votes.abstention + b.votes.absent;
        return totalB - totalA;
      });
    } else if (sortBy === 'chambre') {
      filtered.sort((a, b) => a.chambre.localeCompare(b.chambre) || a.nom.localeCompare(b.nom));
    } else if (sortBy === 'amendements') {
      filtered.sort((a, b) => b.amendements - a.amendements);
    }

    return filtered;
  }, [groupeStats, sortBy, statsChambreFilter]);

  if (isLoading) {
    return (
      <div className="rounded-lg border bg-card p-5">
        <div className="animate-pulse space-y-4">
          <div className="h-4 w-32 rounded bg-muted" />
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-4 w-2/3 rounded bg-muted" />
              <div className="h-2 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-card flex flex-col min-h-0">
      <div className="px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Stats par groupe politique</h2>
        {/* Deux colonnes égales sous `sm` : côte à côte sur une seule ligne, les
            deux menus débordaient de la carte sur un écran de téléphone. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <select
            value={statsChambreFilter}
            onChange={(e) => setStatsChambreFilter(e.target.value)}
            aria-label="Filtrer par chambre"
            className="min-w-0 text-xs border rounded-md px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">Chambre</option>
            <option value="assemblee">Assemblée nationale</option>
            <option value="senat">Sénat</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'votes' | 'chambre' | 'amendements')}
            aria-label="Trier les groupes"
            className="min-w-0 text-xs border rounded-md px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="votes">Par votes</option>
            <option value="chambre">Par chambre</option>
            <option value="amendements">Par amendements</option>
          </select>
        </div>
      </div>

      <div className="overflow-y-auto flex-1 max-h-[600px] divide-y">
        {sorted.length > 0 ? sorted.map((groupe) => {
          const targetDossier = groupe.amendements > 0
            ? (dossiers.find(d => d.chambre === groupe.chambre) ?? dossiers[0])
            : null;

          const content = (
            <div className={`px-4 py-3 ${targetDossier ? 'hover:bg-muted/50 transition-colors' : ''}`}>
              <div className="flex items-center gap-2 mb-2">
                <div
                  className="h-3 w-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: groupe.couleur }}
                />
                <span className="text-sm font-semibold truncate">{groupe.nom}</span>
                <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded flex-shrink-0 ${
                  groupe.chambre === 'senat' ? 'badge-senat' : 'badge-assemblee'
                }`}>
                  {groupe.chambre === 'senat' ? 'Sénat' : 'Assemblée Nationale'}
                </span>
                {groupe.amendements > 0 && (
                  <span className="ml-auto text-xs text-muted-foreground flex-shrink-0">
                    {groupe.amendements} amendement{groupe.amendements > 1 ? 's' : ''} →
                  </span>
                )}
              </div>

              {groupeDescriptions[`${groupe.slug}-${groupe.chambre}`] && (
                <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                  {groupeDescriptions[`${groupe.slug}-${groupe.chambre}`]}
                </p>
              )}
            </div>
          );

          return targetDossier ? (
            <Link
              key={`${groupe.slug}-${groupe.chambre}`}
              href={`/dossiers/${targetDossier.uid}?groupe=${groupe.slug}&tab=amendements`}
              className="block"
            >
              {content}
            </Link>
          ) : (
            <div key={`${groupe.slug}-${groupe.chambre}`}>
              {content}
            </div>
          );
        }) : (
          <div className="py-8 text-center text-muted-foreground text-sm">
            Aucune statistique disponible.
          </div>
        )}
      </div>
      {hasDescriptions && (
        <Link
          href="/methodologie#enrichissement-ia"
          className="flex items-center gap-1 border-t px-4 py-2.5 text-xs text-muted-foreground/60 hover:text-muted-foreground hover:underline"
        >
          <Info className="h-3 w-3 flex-shrink-0" />
          Descriptions des positions générées par IA
        </Link>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

/**
 * Les séances et réunions du sujet : toutes les étapes de tous ses textes.
 *
 * Rendues au pied de la frise « Parcours parlementaire », dans la même carte :
 * la frise dit où en est la procédure, cette liste dit ce qui s'est réellement
 * tenu, séance par séance. Deux blocs séparés laissaient croire à deux parcours.
 *
 * Chargé à part du détail : il interroge quatre tables pour chaque dossier du
 * sujet, et la page se lit très bien sans lui le temps qu'il arrive.
 */
function SeancesDuSujet({ slug }: { slug: string }) {
  // REPLIÉE PAR DÉFAUT, ET BORNÉE EN HAUTEUR UNE FOIS OUVERTE. Un sujet compte
  // jusqu'à soixante étapes : dépliée d'office, la section poussait tout le
  // reste de la page — loi promulguée, dossiers, scrutins — hors de vue.
  const [ouverte, setOuverte] = useState(false);

  const { data, isLoading } = useQuery<{ data: EtapeDuParcours[] }>({
    queryKey: ['sujet-parcours', slug],
    queryFn: () => api.get(`/sujets/${encodeURIComponent(slug)}/chronologie`).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });

  const etapes = data?.data ?? [];
  if (isLoading || etapes.length === 0) return null;

  const seances = etapes.filter((e) => e.type === 'seance').length;
  const commissions = etapes.length - seances;

  return (
    <div className="mt-4 border-t pt-3">
      <button
        onClick={() => setOuverte((o) => !o)}
        aria-expanded={ouverte}
        className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
      >
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${ouverte ? '' : '-rotate-90'}`}
        />
        <span className="min-w-0 flex-1">
          <span className="text-sm font-medium">Séances et réunions</span>
          <span className="ml-2 text-xs text-muted-foreground">
            {seances > 0 && `${seances} séance${seances > 1 ? 's' : ''} publique${seances > 1 ? 's' : ''}`}
            {seances > 0 && commissions > 0 && ' · '}
            {commissions > 0 && `${commissions} réunion${commissions > 1 ? 's' : ''} de commission`}
          </span>
        </span>
      </button>

      {ouverte && (
        <>
          <p className="mt-2 text-xs text-muted-foreground">
            Où les textes de ce sujet ont été examinés, dans l&apos;ordre : ce qui s&apos;y est
            dit, ce qui s&apos;y est voté. Chaque étape mène à son débat complet.
          </p>
          <div className="mt-2 max-h-[28rem] overflow-y-auto rounded-lg">
            <ParcoursParlementaire etapes={etapes} />
          </div>
        </>
      )}
    </div>
  );
}

export default function PageClient({ initialData }: { initialData?: { data: SujetDetail } }) {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;

  const { data: sujetData, isLoading, error } = useQuery<{ data: SujetDetail }>({
    queryKey: ['sujet', slug],
    queryFn: () => api.get(`/sujets/${slug}`).then((res) => res.data),
    initialData,
  });
  const sujet = sujetData?.data;

  const { data: dossiersData } = useQuery<PaginatedResponse<SujetDossier>>({
    queryKey: ['sujet-dossiers', slug],
    queryFn: () => api.get(`/sujets/${slug}/dossiers`, { params: { limit: 50 } }).then((res) => res.data),
    enabled: !!sujet,
  });

  const dossiers = dossiersData?.data ?? [];

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-6 w-1/3 rounded bg-muted" />
          <div className="h-8 w-2/3 rounded bg-muted" />
          <div className="h-24 rounded-lg bg-muted" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-64 rounded-lg bg-muted" />
            <div className="h-64 rounded-lg bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !sujet) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
          Sujet non trouvé.
        </div>
      </div>
    );
  }

  const statusCfg = STATUS_CONFIG[sujet.status] ?? STATUS_CONFIG.en_cours;

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-muted-foreground mb-6 min-w-0">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-muted transition-colors flex-shrink-0"
          aria-label="Retour"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Link href="/sujets" className="hover:text-foreground transition-colors flex-shrink-0">Sujets</Link>
        <span className="flex-shrink-0">/</span>
        <span className="text-foreground font-medium truncate">{sujet.label}</span>
      </nav>

      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          {/* Global status */}
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-sm font-medium rounded-full bg-card border ${statusCfg.color}`}>
            <span className={`h-2 w-2 rounded-full ${statusCfg.dot}`} />
            {statusCfg.label}
          </span>
          {sujet.category && (
            <span className="px-3 py-1 text-sm font-medium badge-important rounded-full">
              {sujet.category}
            </span>
          )}
        </div>

        <h1 className="text-2xl md:text-3xl font-bold mb-3">{sujet.label}</h1>

        {sujet.description && (
          <p className="text-muted-foreground mb-3">{sujet.description}</p>
        )}

        {/* Key dates */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
          {sujet.dateDebut && (
            <span>Déposé le {formatDate(sujet.dateDebut)}</span>
          )}
          {sujet.dateDebut && sujet.dateDernierVote && <span>•</span>}
          {sujet.dateDernierVote && (
            <span>Dernier vote le {formatDate(sujet.dateDernierVote)}</span>
          )}
          {(sujet.dateDebut || sujet.dateDernierVote) && sujet.dateFin && sujet.status === 'promulgue' && <span>•</span>}
          {sujet.dateFin && sujet.status === 'promulgue' && (
            <span className="text-green-700 font-medium">Promulgué le {formatDate(sujet.dateFin)}</span>
          )}
        </div>
      </div>

      {/* Le Gouvernement et ce texte : qui l'a porté, 49.3, motions de censure. */}
      <ContexteGouvernementalBandeau contexte={sujet.gouvernement} />

      {/* Pétitions suivies qui citent ou désignent ce texte. */}
      <PetitionsVisant petitions={sujet.petitionsVisant} />

      {/* Parcours parlementaire : la frise des étapes, et dessous, dans la même
          carte, les séances et réunions qui s'y sont réellement tenues. */}
      {dossiers.length > 0 && (
        <div className="mb-8">
          <ParliamentaryTimeline dossiers={dossiers} sujet={sujet}>
            <SeancesDuSujet slug={slug} />
          </ParliamentaryTimeline>
        </div>
      )}

      {/* Context section — law info or procedure info */}
      <ContextSection sujet={sujet} dossiers={dossiers} />

      {/* Qui les auteurs des amendements citent, et les passages communs avec la HATVP. */}
      <OrigineDesTextes origine={sujet.origine} filtre={`sujet=${encodeURIComponent(sujet.slug)}`} />

      {/* Ressources externes — documents officiels / pour comprendre / presse */}
      <RessourcesSujet slug={slug} liens={sujet.liens} />

      {/* Dashboard: mobile order = Dossiers → Stats → Scrutins; desktop = 2 cols */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="order-1 lg:col-start-1 flex flex-col gap-6">
          <DossiersPanel dossiers={dossiers} />
          <DocumentsLiesPanel slug={slug} />
        </div>
        <div className="order-2 lg:order-none lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <StatsPanel slug={slug} dossiers={dossiers} />
        </div>
        <div className="order-3 lg:col-start-1">
          <ScrutinsPanel slug={slug} totalScrutins={sujet.scrutinCount} />
        </div>
      </div>
    </div>
  );
}
