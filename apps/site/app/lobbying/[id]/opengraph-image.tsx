import type { LobbyisteDetail } from "@clair/data";
import { categorieEnLettres } from "@clair/screens";
import { fetchResource } from "@/lib/api-server.ts";
import {
  chargerPourOg,
  imageOg,
  introuvable,
  OG_CONTENT_TYPE,
  OG_COULEURS,
  OG_SIZE,
  OgLayout,
  OgPage,
} from "@/lib/og.tsx";

export const contentType = OG_CONTENT_TYPE;
export const size = OG_SIZE;
export const alt = "Représentant d'intérêts — Données HATVP — CLAIR.vote";

/** L'API n'accepte qu'un UUID (400 sinon) : toute autre adresse est une fiche inexistante. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Image d'un représentant d'intérêts : nom, catégorie et secteur (reprise de apps/web). */
const Image = async ({ params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  if (!UUID.test(id)) return introuvable();
  const reponse = await chargerPourOg(() =>
    fetchResource<{ data: LobbyisteDetail }>(`/lobbying/${id}`),
  );
  if (reponse === "absente") return introuvable();
  if (!reponse) {
    return imageOg(
      <OgPage
        badge="Lobbying"
        badgeColor={OG_COULEURS.lobbying}
        titre="Lobbying"
        sousTitre="Les représentants d'intérêts déclarés à la HATVP : dépenses, secteurs, activités déclarées."
      />,
    );
  }
  const lobbyiste = reponse.data;
  const precisions = [categorieEnLettres(lobbyiste), lobbyiste.secteur].filter(Boolean).join(" · ");
  return imageOg(
    <OgLayout badge="Lobbying · Données HATVP" badgeColor={OG_COULEURS.lobbying}>
      <span
        style={{
          fontSize: "48px",
          fontWeight: 700,
          lineHeight: 1.15,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {lobbyiste.nom}
      </span>
      {precisions ? (
        <span style={{ fontSize: "26px", color: OG_COULEURS.texteDoux }}>{precisions}</span>
      ) : null}
    </OgLayout>,
  );
};

export default Image;
