import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: {
    position: "top-left",
  },
  async rewrites() {
    // In production, the FastAPI backend runs as a sidecar on port 8000.
    // In dev, it also runs on localhost:8000.
    const apiUrl = process.env.API_URL || "http://localhost:8000";
    return [
      {
        source: "/api/:path*",
        destination: `${apiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
