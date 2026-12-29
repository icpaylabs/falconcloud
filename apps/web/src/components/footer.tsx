import Image from "next/image";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";

const PRODUCT_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/projects", label: "Projects" },
  { href: "/deploy/new", label: "Deploy Repo" },
  { href: "/guide", label: "Deployment Guide" },
  { href: "/faq", label: "FAQ" },
  { href: "/settings", label: "Operator Settings" },
];

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/cookies", label: "Cookie Policy" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/security", label: "Security & Encryption" },
];

export function Footer() {
  return (
    <footer className="mt-16 border-t border-border/60 bg-background/60 backdrop-blur-sm">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="space-y-3 md:col-span-2">
            <Link href="/" className="inline-flex">
              <BrandLogo size={32} />
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Open-source, self-hostable GitHub-to-ICP Asset Canister deployer.
              Deterministic builds, AES-256-GCM encrypted environment vault,
              and pay-per-deploy ICP QR checkout.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <HoverCard>
                <HoverCardTrigger
                  render={
                    <Badge
                      variant="outline"
                      className="cursor-help gap-1.5 px-2.5 py-1 text-[11px]"
                    />
                  }
                >
                  <Image
                    src="/images/logo/icp/icp.svg"
                    alt="Internet Computer"
                    width={14}
                    height={14}
                    className="size-3.5 rounded-full object-contain"
                  />
                  100% On-Chain ICP
                </HoverCardTrigger>
                <HoverCardContent className="w-72 text-xs">
                  <p className="font-semibold text-foreground">
                    Internet Computer Asset Canisters
                  </p>
                  <p className="mt-1 leading-relaxed text-muted-foreground">
                    Your static build artifacts are uploaded directly via
                    certified asset batches to an ICP canister served over{" "}
                    <code className="font-mono text-foreground">*.icp0.io</code>{" "}
                    with zero centralized CDN lock-in.
                  </p>
                </HoverCardContent>
              </HoverCard>
              <Badge variant="secondary" className="text-[11px]">
                icp-cli Ready
              </Badge>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Platform
            </h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {PRODUCT_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition-colors hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Legal &amp; Trust
            </h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {LEGAL_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition-colors hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-border/50 pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>
            © {new Date().getFullYear()} FalconCloud. Open-source MIT License.
          </p>
          <p>
            Powered by{" "}
            <a
              href="https://icpay.cloud"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
            >
              ICPay
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
