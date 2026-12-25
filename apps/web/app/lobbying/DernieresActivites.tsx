'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Briefcase, Calendar } from 'lucide-react';
import { EtiquetteDomaine, LobbyisteLogo, type Activite } from '@/components/lobbying';
import { api } from '@/lib/api';
import { ciblesParType, publicationEnLettres } from '@/lib/lobbying';

interface ActiviteRecente extends Activite {
  lobbyiste: {
    id: string;
    nom: string;
    secteur: string | null;
    siteWeb: string | null;
  };
}

/** Les trois dernières activités publiées par la HATVP. */
export function DernieresActivites() {
  const { data: activitesRecentes } = useQuery<ActiviteRecente[]>({
    queryKey: ['lobbying-activites-recentes'],
    queryFn: () => api.get('/lobbying/activites/recentes', { params: { limit: 3 } }).then((res) => res.data.data),
  });
  if (!activitesRecentes || activitesRecentes.length === 0) return null;

  return (
    <div className="mb-8 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Briefcase className="h-5 w-5 text-primary" />
          Dernières activités publiées
        </h2>
        <Link
          href="/lobbying/actions"
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          Voir toutes les activités
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {activitesRecentes.map((action) => (
            <Link
              key={action.id}
              href={`/lobbying/${action.lobbyiste.id}`}
              className="group rounded-lg border bg-card p-4 transition-all hover:border-primary hover:shadow-md flex flex-col overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {action.domaines.slice(0, 2).map((d) => (
                  <EtiquetteDomaine key={d} domaine={d} />
                ))}
                <span className="flex items-center gap-1 text-muted-foreground text-xs">
                  <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {publicationEnLettres(action.datePublication, action.exerciceDebut, action.exerciceFin)}
                </span>
              </div>

              <p className="font-medium line-clamp-2 mb-1">{action.objet}</p>
              <p className="mb-3 flex-1 text-xs text-muted-foreground">
                Vise : {ciblesParType(action.cibles).map((c) => c.libelle).join(', ')}
              </p>

              {/* Lobbyiste (acteur) */}
              <div className="flex items-center justify-between pt-3 border-t border-border mt-auto">
                <div className="flex items-center gap-2 min-w-0">
                  <LobbyisteLogo siteWeb={action.lobbyiste.siteWeb} nom={action.lobbyiste.nom} size="sm" className="shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{action.lobbyiste.nom}</p>
                    {action.lobbyiste.secteur && (
                      <p className="text-xs text-muted-foreground truncate">{action.lobbyiste.secteur}</p>
                    )}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 ml-2" />
              </div>
            </Link>
        ))}
      </div>
    </div>
  );
}
