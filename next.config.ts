import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@remotion/renderer"],
  devIndicators: false,
};

export default nextConfig;
