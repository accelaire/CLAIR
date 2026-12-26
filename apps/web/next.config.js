const { SUJET_SLUG_REDIRECTS } = require('./lib/sujet-slug-redirects');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    // 301 sur les sujets renommés (slug technique → slug lisible). Traité à
    // l'edge, avant tout rendu : aucune requête API pour les anciennes URLs.
    return [
      ...SUJET_SLUG_REDIRECTS.map(({ from, to }) => ({
        source: `/sujets/${from}`,
        destination: `/sujets/${to}`,
        permanent: true,
      })),
      // « action » laissait croire à un geste daté : la HATVP publie des fiches
      // d'activité, par exercice. Les filtres de l'URL sont conservés.
      { source: '/lobbying/actions', destination: '/lobbying/activites', permanent: true },
      // Les aperçus des résultats des sénatoriales, relus la veille du scrutin
      // puis fondus dans les pages publiques. Déclarés avant la route
      // `[departement]`, qui sinon répondrait 404 à `apercu-resultats`.
      {
        source: '/senatoriales-2026/apercu-resultats',
        destination: '/senatoriales-2026',
        permanent: true,
      },
      {
        source: '/senatoriales-2026/apercu-resultats/:departement',
        destination: '/senatoriales-2026/:departement',
        permanent: true,
      },
      // Fiche provisoire d'une élue du 27 septembre, dont le ministère écrit le
      // prénom « Chistine » : le Sénat lui a donné sa fiche sous la bonne graphie.
      {
        source: '/senateurs/chistine-bost',
        destination: '/senateurs/christine-bost',
        permanent: true,
      },
      // Anciens sénateurs devenus députés, qui avaient reçu une seconde fiche
      // (import ODSEN du 22/07/2026) : fondue dans leur fiche de député.
      ...[
        ['dominique-voynet-04082l', 'dominique-voynet'],
        ['philippe-bonnecarrere-14089y', 'philippe-bonnecarrere'],
        ['sophie-taille-polian-19689q', 'sophie-taille-polian'],
        ['stephane-mazars-12039e', 'stephane-mazars'],
        ['valerie-letard-01043q', 'valerie-letard'],
      ].map(([from, to]) => ({ source: `/senateurs/${from}`, destination: `/deputes/${to}`, permanent: true })),
    ];
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'www2.assemblee-nationale.fr',
        pathname: '/static/tribun/**',
      },
      {
        protocol: 'https',
        hostname: 'www.assemblee-nationale.fr',
        pathname: '/dyn/**',
      },
      {
        protocol: 'https',
        hostname: 'www.senat.fr',
        pathname: '/senimg/**',
      },
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
        pathname: '/**',
      },
    ],
  },
  // Plus de rewrite `/api/:path*` vers l'API : le proxy
  // `app/api/v1/[...path]/route.ts` le remplace. Un rewrite ne peut pas ajouter
  // d'en-tête à la requête sortante, il ne pouvait donc pas porter le secret
  // interne — c'est précisément ce qu'il fallait pour authentifier le frontend.
};

module.exports = nextConfig;
