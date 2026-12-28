import {
  adressePetitionValide,
  CHAMBRE_PETITION,
  datePetition,
  libelleEtapePetition,
  type PetitionReponse,
} from "@clair/screens";
import { fetchResource } from "@/lib/api-server.ts";
import {
  chargerPourOg,
  imageOg,
  introuvable,
  OG_CONTENT_TYPE,
  OG_SIZE,
  OgLayout,
  OgPage,
  OgStat,
  ogNombre,
} from "@/lib/og.tsx";

export const contentType = OG_CONTENT_TYPE;
export const size = OG_SIZE;
export const alt = "Pétition sur CLAIR.vote";

type Props = { params: Promise<{ chambre: string; numero: string }> };

/** Image d'une pétition : titre, signatures et dernière étape (reprise de apps/web). */
const Image = async ({ params }: Props) => {
  const { chambre, numero } = await params;
  if (!adressePetitionValide(chambre, numero)) return introuvable();
  const reponse = await chargerPourOg(() =>
    fetchResource<PetitionReponse>(`/petitions/${chambre}/${numero}`),
  );
  if (reponse === "absente") return introuvable();
  if (!reponse) {
    return imageOg(
      <OgPage
        badge="Pétitions"
        titre="Pétitions citoyennes"
        sousTitre="Ce que deviennent les pétitions déposées à l'Assemblée nationale et au Sénat."
      />,
    );
  }
  const p = reponse.data;
  const etape = p.etape
    ? `${libelleEtapePetition(p.etape, p.etapeDate)}${p.etapeDate ? ` · ${datePetition(p.etapeDate)}` : ""}`
    : "Aucune étape en commission";
  return imageOg(
    <OgLayout badge={`Pétition n° ${p.numero} · ${CHAMBRE_PETITION[p.chambre]}`}>
      <span
        style={{
          fontSize: "46px",
          fontWeight: 700,
          lineHeight: 1.2,
          display: "-webkit-box",
          WebkitLineClamp: 3,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {p.titre}
      </span>
      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
        <OgStat label="signatures" value={p.signatures === null ? "—" : ogNombre(p.signatures)} />
        <OgStat label="" value={etape} />
      </div>
    </OgLayout>,
  );
};

export default Image;
