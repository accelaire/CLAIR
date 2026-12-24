import { ImageResponse } from 'next/og';
import { fetchFromApi } from '@/lib/api-server';
import { TYPES_LOBBYISTE } from '@/lib/lobbying';
import { OgLayout, OG_SIZE, loadFont } from '@/lib/og';

export const runtime = 'nodejs';
export const contentType = 'image/png';
export const size = OG_SIZE;

interface LobbyisteOg {
  id: string;
  nom: string;
  type: string | null;
  secteur: string | null;
  categorieLibelle?: string | null;
}

export default async function Image({
  params,
}: {
  params: { id: string };
}) {
  const [font, res] = await Promise.all([
    loadFont(),
    fetchFromApi<{ data: LobbyisteOg }>(`/lobbying/${params.id}`),
  ]);
  const data = res?.data;
  if (!data) return new Response('Not found', { status: 404 });

  const typeLabel = data.categorieLibelle ?? (data.type ? TYPES_LOBBYISTE[data.type] : null);

  return new ImageResponse(
    (
      <OgLayout badge="Lobbying · Données HATVP" badgeColor="#f59e0b">
        {/* Name */}
        <span
          style={{
            fontSize: '48px',
            fontWeight: 700,
            lineHeight: 1.15,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {data.nom}
        </span>

        {/* Type + sector */}
        <div style={{ display: 'flex', gap: '16px', fontSize: '26px', color: '#cbd5e1' }}>
          {typeLabel && <span>{typeLabel}</span>}
          {data.secteur && (
            <>
              {typeLabel && <span style={{ color: '#475569' }}>·</span>}
              <span>{data.secteur}</span>
            </>
          )}
        </div>

      </OgLayout>
    ),
    {
      ...size,
      fonts: [{ name: 'Inter', data: font, weight: 600 }],
    },
  );
}
