import "@fontsource-variable/dm-sans";
import "@fontsource-variable/jetbrains-mono";
import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { Footer } from "@/components/footer";
import { GuidedTourProvider } from "@/components/guided-tour";
import { Navbar } from "@/components/navbar";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://falconcloud.app";
const title = "FalconCloud — GitHub to On-Chain ICP Deployer";
const description =
  "Open-source, self-hostable GitHub-to-ICP Asset Canister deployer with automatic stack detection, encrypted .env vault, live build logs, and pay-per-deploy ICP QR checkout.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: title,
    template: "%s — FalconCloud",
  },
  description,
  applicationName: "FalconCloud",
  keywords: [
    "FalconCloud",
    "ICP deployer",
    "Internet Computer hosting",
    "Asset Canister",
    "icp-cli",
    "Next.js static export ICP",
    "pay per deploy ICP",
    "on-chain web hosting",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "FalconCloud",
    title,
    description,
    images: [
      {
        url: "/images/logo/icfalcon/icfalcon.png",
        width: 512,
        height: 512,
        alt: "FalconCloud — GitHub to On-Chain ICP Deployer",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/images/logo/icfalcon/icfalcon.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "FalconCloud",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Web",
  url: siteUrl,
  description,
  offers: {
    "@type": "Offer",
    priceCurrency: "ICP",
    price: "0.25",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col bg-background font-sans text-foreground antialiased selection:bg-primary/25">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          storageKey="falconcloud-theme"
        >
          <GuidedTourProvider>
            <Navbar />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
              {children}
            </main>
            <Footer />
            <Toaster richColors position="bottom-right" />
          </GuidedTourProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
