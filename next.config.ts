import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  redirects: async () => [
    { source: "/select-role", destination: "/start", permanent: false },
  ],
};

export default nextConfig;
