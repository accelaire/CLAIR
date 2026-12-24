import type { Metadata } from 'next';
import { BarChart3 } from 'lucide-react';
import { LigneSources } from '@/components/ui/ligne-sources';
import type { DonneesSondages } from '@/lib/sondages';
import donnees from './donnees.json';
import PageClient from './PageClient';

export const metadata: Metadata = {
  title: 'Sondages de la présidentielle 2027 (prototype)',
  robots: { index: false, follow: false },
};

export default function SondagesPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex items-center gap-3">
        <BarChart3 className="h-8 w-8 shrink-0 text-primary" />
        <div>
          <h1 className="text-3xl font-bold">
            Sondages de la présidentielle 2027
            <span className="ml-3 inline-block rounded bg-primary/10 px-2 py-0.5 align-middle text-xs font-medium text-primary">prototype</span>
          </h1>
          <p className="mt-1 text-muted-foreground">Ce que disent les instituts, scénario par scénario, et ce que valaient leurs chiffres en 2022.</p>
        </div>
      </div>
      <LigneSources
        className="mt-3 text-xs text-muted-foreground"
        sources={[
          { libelle: 'notices de la Commission des sondages', url: 'https://www.commission-des-sondages.fr/notices/' },
          { libelle: 'MieuxVoter', url: 'https://github.com/MieuxVoter/presidentielle2027' },
          { libelle: 'nsppolls (2022)', url: 'https://github.com/nsppolls/nsppolls' },
        ]}
      />
      <PageClient donnees={donnees as unknown as DonneesSondages} />
    </div>
  );
}
