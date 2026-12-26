import type { Metadata } from 'next';
import Link from 'next/link';
import { Briefcase } from 'lucide-react';
import { statsSiOuvert } from '@/lib/lobbying-serveur';

export const metadata: Metadata = {
  title: 'Comprendre le lobbying',
  description:
    'Parcours guidé pour explorer les représentants d\u2019intérêts et leurs activités sur CLAIR.',
};

interface Etape {
  title: string;
  description: string;
}

const ETAPES: Etape[] = [
  {
    title: 'Accéder à la page Lobbying',
    description:
      'Rendez-vous sur la page Lobbying pour voir l\u2019ensemble des représentants d\u2019intérêts enregistrés auprès de la HATVP.',
  },
  {
    title: 'Lire les statistiques générales',
    description:
      'En haut de page, trois indicateurs : nombre d\u2019organisations inscrites, nombre d\u2019activités déclarées, et nombre de secteurs d\u2019activité représentés.',
  },
  {
    title: 'Filtrer par secteur ou type',
    description:
      'Utilisez les filtres pour explorer par secteur d\u2019activité (énergie, santé, numérique...) ou par type d\u2019organisation (entreprise, association, syndicat...).',
  },
  {
    title: 'Consulter une fiche lobbyiste',
    description:
      'Cliquez sur une organisation pour voir sa dernière déclaration : tranche de dépenses, effectif, activités déclarées avec tous les responsables publics visés, et clients pour un cabinet.',
  },
  {
    title: 'Lire les dates et les responsables visés',
    description:
      'La HATVP publie les types de responsables publics visés (un parlementaire, un membre du Gouvernement...), sans demander leur nom. Un nom cité dans l\u2019objet ou l\u2019observation l\u2019est par l\u2019organisation elle-même. La date affichée est celle de la publication de la déclaration : la date de l\u2019action n\u2019est pas publiée.',
  },
];

/** Ouverte sur les rapprochements, la page Lobbying ne commence plus par le répertoire. */
const ETAPES_AVEC_AMENDEMENTS: Etape[] = [
  {
    title: 'Lire un passage commun',
    description:
      'La page Lobbying s’ouvre sur des passages qu’on lit à la fois dans une déclaration à la HATVP et dans des amendements. Choisissez un domaine, puis comparez les deux textes. Un texte commun ne dit pas qui l’a écrit en premier.',
  },
  {
    title: 'Voir les élus qui citent leur source',
    description:
      'Certains auteurs écrivent avec qui ils ont préparé leur amendement. La liste donne la phrase exacte, l’organisation et le sort du texte. « Lire l’amendement en entier » déplie l’amendement sans quitter la page.',
  },
  {
    title: 'Partir d’un sujet ou d’un dossier',
    description:
      'La page d’un sujet et l’onglet Amendements d’un dossier disent quelles organisations y sont citées, et par quels groupes politiques.',
  },
  {
    title: 'Chercher une organisation',
    description:
      'Plus bas, le répertoire se filtre par secteur d’activité ou par type d’organisation, et se trie par nombre d’amendements qui la citent. Sa fiche donne sa tranche de dépenses, ses activités déclarées, ses clients et les amendements qui la citent.',
  },
];

export default async function ComprendreLeLobbyingPage() {
  const etapes = (await statsSiOuvert()) ? [...ETAPES_AVEC_AMENDEMENTS, ETAPES[ETAPES.length - 1]!] : ETAPES;
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="mx-auto max-w-4xl">
        <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight sm:text-4xl">
          <Briefcase className="h-8 w-8 text-primary" />
          Comprendre le lobbying
        </h1>
        <p className="mt-4 text-muted-foreground">
          En 5 étapes, apprenez à explorer les représentants d&apos;intérêts et leurs
          activités de lobbying sur CLAIR.
        </p>

        <div className="mt-10 space-y-6">
          {etapes.map((s, i) => (
            <div key={s.title} className="flex gap-6 rounded-lg border bg-card p-6">
              <span className="text-3xl font-bold text-primary/20">{i + 1}</span>
              <div>
                <h2 className="font-semibold">{s.title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{s.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12">
          <Link
            href="/lobbying"
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Commencer &rarr; Explorer le lobbying
          </Link>
        </div>
      </div>
    </div>
  );
}
