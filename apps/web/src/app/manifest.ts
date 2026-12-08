import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FalconCloud — GitHub to On-Chain ICP Deployer",
    short_name: "FalconCloud",
    description:
      "Deploy GitHub repositories directly to Internet Computer Asset Canisters with automatic stack detection, encrypted .env vault, live build logs, and pay-per-deploy ICP QR checkout.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#ec4899",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
