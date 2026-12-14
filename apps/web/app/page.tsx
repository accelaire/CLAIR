import { fetchFromApi } from '@/lib/api-server';
import { REVALIDATE_A_LA_UNE_S, type ALaUneReponse } from '@/lib/a-la-une';
import HomePageClient from './HomePageClient';

// L'encart « À la une » est rendu côté serveur pour être vu des moteurs ; le
// reste de l'accueil se charge comme avant, côté client.
export const revalidate = 300;

export default async function HomePage() {
  const aLaUne = await fetchFromApi<ALaUneReponse>('/a-la-une', REVALIDATE_A_LA_UNE_S);
  return <HomePageClient aLaUne={aLaUne} />;
}
