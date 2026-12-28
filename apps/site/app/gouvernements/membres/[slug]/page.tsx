import type {
  ApplicationDuMembre,
  AuditionsDuMembre,
  MembreGouvernementDetailReponse,
  QuestionsDuMembre,
  ReponseDeclarations,
} from "@clair/data";
import {
  filArianeJsonLd,
  lectureDuMinistre,
  lienFicheDuMembre,
  MinistreFicheScreen,
  metaDuMinistre,
  ministreJsonLd,
  nomMembreGouvernement,
  rattachementDuMembre,
} from "@clair/screens";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchListe, fetchResource } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

export const revalidate = 3600;

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const cheminApi = (slug: string) => `/gouvernements/membres/${encodeURIComponent(slug)}`;

/** Un seul appel par rendu pour les métadonnées et la page ; `null` sur un vrai 404 seulement. */
const chargerMembre = cache((slug: string) =>
  fetchResource<MembreGouvernementDetailReponse>(cheminApi(slug)),
);

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => {
  const m = (await chargerMembre((await params).slug))?.data;
  if (!m || m.parlementaire) return {};
  const { title, description } = metaDuMinistre(m);
  const url = `/gouvernements/membres/${m.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url },
  };
};

/** Qui a une fiche d'élu y est redirigé : une seule page par personne. */
const Page = async ({ params, searchParams }: Props) => {
  const { slug } = await params;
  const membre = await chargerMembre(slug);
  if (!membre) notFound();
  const m = membre.data;
  const fiche = lienFicheDuMembre(m);
  if (fiche) permanentRedirect(fiche);
  const api = cheminApi(m.slug);
  // Une panne d'un de ces blocs ne fait pas tomber la page.
  const [questions, application, declarations, auditions] = await Promise.all([
    fetchListe<QuestionsDuMembre>(`${api}/questions`),
    fetchListe<ApplicationDuMembre>(`${api}/application-lois`),
    fetchListe<ReponseDeclarations>(`${api}/declarations`, { contenu: "dernier" }),
    fetchListe<AuditionsDuMembre>(`${api}/auditions`),
  ]);
  const rattachement = rattachementDuMembre(m);
  return (
    <>
      <JsonLd
        data={[
          filArianeJsonLd(SITE_URL, [
            { nom: "Gouvernements", chemin: "/gouvernements" },
            ...(rattachement ? [{ nom: rattachement.nom, chemin: rattachement.href }] : []),
            { nom: nomMembreGouvernement(m), chemin: `/gouvernements/membres/${m.slug}` },
          ]),
          ministreJsonLd(SITE_URL, m, lectureDuMinistre(m).enCours?.titre ?? null),
        ]}
      />
      <MinistreFicheScreen
        slug={m.slug}
        params={await searchParams}
        initialData={{
          membre,
          questions: questions ?? undefined,
          application: application ?? undefined,
          declarations: declarations ?? undefined,
          auditions: auditions ?? undefined,
        }}
      />
    </>
  );
};

export default Page;
