import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  serverExternalPackages: ["better-sqlite3"],
  transpilePackages: [
    "@falconcloud/db",
    "@falconcloud/stack-detector",
    "@falconcloud/icp-deployer",
  ],
};

export default nextConfig;
