/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  images: { remotePatterns: [{ protocol: 'https', hostname: '**' }] },
  async rewrites() {
    // Browser never talks to the backend directly — the dashboard dev server
    // proxies /api to the BFF (see docs/architecture.md §14).
    return [{ source: '/api/:path*', destination: `${process.env.NEXT_PUBLIC_API_BASE ?? 'http://api-gateway:8080'}/api/:path*` }];
  },
};

export default nextConfig;
