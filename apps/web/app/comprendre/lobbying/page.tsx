import type { Metadata } from 'next';
import Link from 'next/link';
import { Briefcase, Building2, TrendingUp, Users } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Le lobbying en France',
  description:
    'Comprendre le lobbying en France : loi Sapin II, HATVP, déclarations et statistiques.',
};

const statsExplained = [
  {
    icon: TrendingUp,
    title: 'Dépenses déclarées',
    description:
      'Sur chaque fiche, la tranche de dépenses du dernier exercice déclaré (ex : entre 100 000 € et 200 000 €). La HATVP ne publie pas de montant exact : CLAIR n\u2019en calcule donc aucun total.',
  },
  {
    icon: Building2,
    title: 'Organisations inscrites',
    description:
      'Nombre de représentants d\u2019intérêts inscrits au répertoire de la HATVP : entreprises, associations, cabinets de conseil, syndicats, organisations professionnelles.',
  },
  {
    icon: Briefcase,
    title: 'Activités déclarées',
    description:
      'Les fiches d\u2019activité publiées par la HATVP. Une organisation en remplit une par activité et par exercice.',
  },
  {
    icon: Users,
    title: 'Secteurs',
    description:
      'Les domaines d\u2019activité déclarés par les représentants d\u2019intérêts : énergie, santé, numérique, agriculture, etc.',
  },
];

export default function LobbyingComprendrePage() {
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="mx-auto max-w-4xl">
        <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight sm:text-4xl">
          <Briefcase className="h-8 w-8 text-primary" />
          Le lobbying en France
        </h1>

        {/* Contexte */}
        <section className="mt-10">
          <h2 className="text-2xl font-bold">Cadre légal</h2>
          <div className="mt-4 space-y-3 text-muted-foreground">
            <p>
              Depuis la <strong className="text-foreground">loi Sapin II (2016)</strong>, les
              représentants d&apos;intérêts (lobbyistes) doivent s&apos;inscrire sur un registre
              tenu par la <strong className="text-foreground">HATVP</strong> (Haute Autorité pour
              la Transparence de la Vie Publique).
            </p>
            <p>
              Cette obligation de transparence concerne toute personne morale ou physique qui
              entre en contact avec un décideur public (parlementaire, ministre, haut fonctionnaire)
              pour influencer une décision publique.
            </p>
          </div>
        </section>

        {/* Ce qui est déclaré */}
        <section className="mt-10">
          <h2 className="text-2xl font-bold">Ce qui est déclaré</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold">Activités de lobbying</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Une fiche par activité et par exercice : son objet, les responsables publics et les
                décisions visés, les actions menées. La date de l&apos;action n&apos;est pas publiée.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold">Responsables publics visés</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Un ou plusieurs types de responsables : parlementaires, ministres, conseillers, administration.
                Le répertoire ne demande pas le nom de la personne contactée. Certaines organisations
                le citent dans l&apos;objet ou l&apos;observation, qu&apos;elles rédigent librement.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold">Dépenses</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Les dépenses de lobbying de chaque exercice, déclarées par tranches.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold">Identité</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Nom, type d&apos;organisation (entreprise, association, syndicat...), secteur
                d&apos;activité, effectif consacré au lobbying.
              </p>
            </div>
          </div>
        </section>

        {/* Stats CLAIR */}
        <section className="mt-10">
          <h2 className="text-2xl font-bold">Les statistiques sur CLAIR</h2>
          <p className="mt-4 text-muted-foreground">
            Sur la page Lobbying, CLAIR affiche des indicateurs tirés du registre HATVP.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {statsExplained.map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.title} className="rounded-lg border bg-card p-4">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-primary" />
                    <h3 className="font-semibold">{stat.title}</h3>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{stat.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* CTA */}
        <div className="mt-12">
          <Link
            href="/lobbying"
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Explorer le lobbying
          </Link>
        </div>
      </div>
    </div>
  );
}
