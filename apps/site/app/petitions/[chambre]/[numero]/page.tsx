import {
  adressePetitionValide,
  cheminPetition,
  datePetition,
  filArianeJsonLd,
  libelleEtapePetition,
  PetitionFicheScreen,
  type PetitionReponse,
  signaturesEnClair,
} from "@clair/screens";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchResource } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

export const revalidate = 3600;

/** Aucune fiche au build : chacune est générée à la première visite, puis resservie. */
export const generateStaticParams = () => [];

type Props = { params: Promise<{ chambre: string; numero: string }> };

/** Un seul appel par rendu pour les métadonnées et la page ; `null` sur un vrai 404 seulement. */
const chargerPetition = cache(async (chambre: string, numero: string) =>
  adressePetitionValide(chambre, numero)
    ? fetchResource<PetitionReponse>(`/petitions/${chambre}/${numero}`)
    : null,
);

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => {
  const { chambre, numero } = await params;
  const p = (await chargerPetition(chambre, numero))?.data;
  if (!p) return {};
  const url = cheminPetition(p);
  const title = `Pétition : ${p.titre}`;
  const parcours = p.etape
    ? `${libelleEtapePetition(p.etape, p.etapeDate)}${p.etapeDate ? ` le ${datePetition(p.etapeDate)}` : ""}`
    : "aucune étape en commission";
  const description =
    `Pétition n° ${p.numero} déposée sur la plateforme ${p.chambre === "senat" ? "du Sénat" : "de l'Assemblée nationale"} : ` +
    `${signaturesEnClair(p.signatures)}, ${parcours}. Son parcours, daté et sourcé, sur CLAIR.vote.`;
  return {
    title,
    description,
    alternates: { canonical: url },
    // Seules les pétitions suivies (10 000 signatures ou une étape en commission) sont indexées :
    // les autres n'ont presque rien à apprendre à un moteur.
    ...(p.suivie ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title, description, url, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
};

const Page = async ({ params }: Props) => {
  const { chambre, numero } = await params;
  const reponse = await chargerPetition(chambre, numero);
  if (!reponse) notFound();
  const p = reponse.data;
  return (
    <>
      <JsonLd
        data={[
          filArianeJsonLd(SITE_URL, [
            { nom: "Pétitions", chemin: "/petitions" },
            { nom: p.titre, chemin: cheminPetition(p) },
          ]),
        ]}
      />
      <PetitionFicheScreen
        chambre={chambre}
        numero={numero}
        initialData={reponse}
        maintenant={Date.now()}
      />
    </>
  );
};

export default Page;
