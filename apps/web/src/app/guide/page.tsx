import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightGlassIcon,
  BookOpenGlassIcon,
  CpuGlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  KeyGlassIcon,
  QrCodeGlassIcon,
  RocketGlassIcon,
  ShieldCheckGlassIcon,
} from "@thesvg/ui-react";
import { StartTourButton } from "@/components/guided-tour";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = {
  title: "Deployment Guide",
  description:
    "Step-by-step guide to deploying Next.js, Vite, Astro, and Static HTML apps to Internet Computer Asset Canisters with FalconCloud.",
};

const PIPELINE_STEPS = [
  {
    step: "01",
    icon: GitBranchGlassIcon,
    title: "Connect a GitHub Repository",
    body: "Paste any public or token-authenticated GitHub repository URL on the Deploy page. FalconCloud clones the selected branch into an isolated ephemeral sandbox and auto-detects your framework and package manager (npm, pnpm, yarn, or bun).",
  },
  {
    step: "02",
    icon: KeyGlassIcon,
    title: "Configure Encrypted .env Secrets",
    body: "Paste your .env file into the vault. Variables are encrypted at rest with AES-256-GCM, scanned for accidental secret leaks inside NEXT_PUBLIC_* / VITE_* keys, injected only during build, and wiped immediately afterward.",
  },
  {
    step: "03",
    icon: QrCodeGlassIcon,
    title: "Pay Exact Cycles via ICP QR Checkout",
    body: "Once your production static bundle is built, FalconCloud queries the live Cycles Minting Canister (CMC) rate and generates a deterministic ICP Ledger subaccount QR code. Send ICP from NNS, Plug, OISY, or any exchange.",
  },
  {
    step: "04",
    icon: CpuGlassIcon,
    title: "On-Chain Canister Provisioning & Asset Upload",
    body: "As soon as the ICP Ledger confirms payment, FalconCloud provisions or upgrades your Asset Canister, computes SHA-256 diffs, and commits assets via create_batch → create_chunk → commit_batch.",
  },
  {
    step: "05",
    icon: GlobeGlassIcon,
    title: "Custom Domains & icp-cli Lifecycle",
    body: "Your site goes live at https://<canister-id>.icp0.io. From the Canister & Cycles tab you can check status, stop/start, top up cycles via icp-cli, configure .well-known/ic-domains, or reclaim cycles.",
  },
] as const;

export default function GuidePage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <Badge variant="secondary" className="gap-1.5">
            <BookOpenGlassIcon className="size-3.5" />
            Documentation &amp; Walkthrough
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight">
            FalconCloud Deployment Guide
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Everything you need to ship static and hybrid frontends from GitHub
            directly to 100% on-chain Internet Computer Asset Canisters.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StartTourButton variant="outline" size="sm" label="Launch Interactive Tour" />
          <Button size="sm" render={<Link href="/deploy/new" />}>
            <RocketGlassIcon className="size-4" />
            Deploy Repo
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {PIPELINE_STEPS.map((item) => (
          <Card key={item.step} className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="font-mono text-xs">
                  STEP {item.step}
                </Badge>
                <item.icon className="size-4 text-primary" />
              </div>
              <CardTitle className="pt-2 text-base">{item.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {item.body}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Supported Frameworks &amp; Auto-Adapt</CardTitle>
          <CardDescription>
            FalconCloud automatically configures static export settings when
            needed so repositories deploy cleanly to ICP Asset Canisters.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-4">
            <p className="text-sm font-semibold">Next.js (App &amp; Pages Router)</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Automatically injects <code className="font-mono text-foreground">output: &quot;export&quot;</code>,{" "}
              <code className="font-mono text-foreground">trailingSlash: true</code>, and{" "}
              <code className="font-mono text-foreground">images.unoptimized: true</code> into{" "}
              <code className="font-mono text-foreground">next.config.*</code> inside the ephemeral build sandbox.
            </p>
          </div>
          <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-4">
            <p className="text-sm font-semibold">Vite / Astro / CRA / Static HTML</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Detects <code className="font-mono text-foreground">dist/</code>,{" "}
              <code className="font-mono text-foreground">build/</code>, or root{" "}
              <code className="font-mono text-foreground">index.html</code>, auto-injects{" "}
              <code className="font-mono text-foreground">.ic-assets.json5</code> security headers,
              and uploads via SHA-256 asset batch diffing.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheckGlassIcon className="size-4 text-primary" />
            icp-cli Canister Operations Reference
          </CardTitle>
          <CardDescription>
            FalconCloud uses the official <code className="font-mono">icp-cli</code>{" "}
            binary for canister lifecycle management (never deprecated dfx).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 font-mono text-xs leading-relaxed text-foreground">
{`# Check canister status & cycle balance on mainnet
icp canister status <canister-id> -n https://icp0.io -k mainnet

# Top up cycles directly from your icp-cli identity
icp canister topup <canister-id> 1000000000000 -n https://icp0.io -k mainnet

# Stop & delete a canister (reclaims cycles to controller)
icp canister stop <canister-id> -n https://icp0.io -k mainnet
icp canister delete <canister-id> -n https://icp0.io -k mainnet`}
          </pre>
          <Separator />
          <div id="custom-domains" className="space-y-3 pt-1">
            <h3 className="text-base font-semibold">
              Custom Domains &amp; Boundary Node SSL
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Connect any apex domain (<code className="font-mono text-foreground">myapp.com</code>) or subdomain (<code className="font-mono text-foreground">app.myapp.com</code>) to your Asset Canister with automated ACME TLS certificates:
            </p>
            <pre className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 font-mono text-xs leading-relaxed text-foreground">
{`# 1. Required DNS records at your registrar (Cloudflare: DNS only / gray cloud)
TXT    _canister-id      -> <your-canister-id>
CNAME  _acme-challenge   -> _acme-challenge.<domain>.icp2.io
CNAME  <subdomain>       -> <domain>.icp1.io        (or A @ -> 208.115.197.139)

# 2. Sync /.well-known/ic-domains & /.well-known/ii-alternative-origins (1-click in Custom Domains tab)
# 3. Validate & register with IC Boundary Node:
curl -sL "https://icp.net/custom-domains/v1/<domain>/validate"
curl -sL -X POST "https://icp.net/custom-domains/v1/<domain>"
curl -sL "https://icp.net/custom-domains/v1/<domain>"`}
            </pre>
          </div>
          <Separator />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Have more questions? Browse our <Link href="/faq" className="text-primary hover:underline">FAQ</Link> or{" "}
              <Link href="/security" className="text-primary hover:underline">Security &amp; Encryption</Link> policy.
            </p>
            <Button variant="outline" size="sm" render={<Link href="/deploy/new" />}>
              Start Deploying
              <ArrowRightGlassIcon className="size-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
