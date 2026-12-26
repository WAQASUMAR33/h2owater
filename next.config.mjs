/** @type {import('next').NextConfig} */
const nextConfig = {
  compress: true,
  poweredByHeader: false,
  reactStrictMode: false,
  serverExternalPackages: ['@prisma/client'],
  experimental: {
    optimizePackageImports: [
      '@mui/material',
      '@mui/icons-material',
      '@mui/lab',
      'lucide-react',
    ],
  },
  // Do not long-cache HTML document responses so deploys never serve stale chunk URLs.
  // /_next/static/* assets still use immutable long-term caching automatically.
  async headers() {
    const noHtmlCache = {
      key: 'Cache-Control',
      value: 'no-store, no-cache, must-revalidate, max-age=0',
    };
    return [
      { source: '/', headers: [noHtmlCache] },
      { source: '/login', headers: [noHtmlCache] },
      { source: '/dashboard/:path*', headers: [noHtmlCache] },
    ];
  },
};

export default nextConfig;
