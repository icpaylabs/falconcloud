"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRightGlassIcon,
  CircleCheckGlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  LayersGlassIcon,
  LockGlassIcon,
  QrCodeGlassIcon,
  RocketGlassIcon,
  ShieldCheckGlassIcon,
} from "@thesvg/ui-react";
import { GitHubConnectPicker } from "@/components/github-connect-picker";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { RecentDeploymentsSection } from "@/components/overview/RecentDeploymentsSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useOverviewData } from "@/hooks/overview/useOverviewData";
import { DEPLOYMENT_STATUS } from "@/lib/constants";
import { setPendingRepo } from "@/lib/pending-repo";

const WORKFLOW_STEPS = [
  {
    icon: LayersGlassIcon,
    label: "1. Auto-Detect Stack",
    detail:
      "Inspects package.json and lockfiles to configure Next.js static export, Vite, Astro, CRA, or plain HTML automatically.",
  },
  {
    icon: LockGlassIcon,
    label: "2. AES-256 .env Vault",
    detail:
      "Secrets are encrypted at rest with AES-256-GCM, injected only inside the ephemeral build sandbox, and wiped immediately after build.",
  },
  {
    icon: QrCodeGlassIcon,
    label: "3. ICP QR Checkout",
    detail:
      "Quotes exact cycles via the Cycles Minting Canister (CMC) and derives a deterministic ICP Ledger subaccount QR for pay-per-deploy.",
  },
  {
    icon: GlobeGlassIcon,
    label: "4. Live .icp0.io URL",
    detail:
      "Uploads SHA-256 diffed asset batches directly to an Internet Computer Asset Canister with certified HTTPS and custom domain support.",
  },
] as const;

export default function HomePage() {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");
  const [navigating, setNavigating] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const { deployments, projectCount, runnerHealthy } = useOverviewData();

  useEffect(() => {
    const forceOnboarding =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("onboarding") === "1";
    if (forceOnboarding) {
      setOnboardingOpen(true);
      return;
    }
    let active = true;
    void fetch("/api/onboarding", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { ok?: boolean; completed?: boolean }) => {
        if (active && d.ok && !d.completed) {
          setOnboardingOpen(true);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleQuickStart = (e: React.FormEvent) => {
    e.preventDefault();
    setNavigating(true);
    const cleaned = repoUrl.trim();
    if (cleaned) {
      setPendingRepo(cleaned);
      router.push(`/deploy/new?repo=${encodeURIComponent(cleaned)}`);
      return;
    }
    router.push("/deploy/new");
  };

  const liveCount = deployments.filter((d) => d.status === DEPLOYMENT_STATUS.LIVE).length;

  return (
    <div className="space-y-12">
      <OnboardingWizard
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
      />
      <section className="relative py-8 sm:py-14">
        <div className="mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
          <Badge variant="secondary">
            Open-Source • 100% TypeScript • On-Chain ICP
          </Badge>

          <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">
            Paste a GitHub Repository.{" "}
            <span className="whitespace-nowrap text-primary">Deploy On-Chain.</span>
          </h1>

          <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
            Auto-detect frameworks, encrypt{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-sm">.env</code> variables, monitor
            live builds, and deploy directly to Internet Computer canisters.
          </p>

          <form
            onSubmit={handleQuickStart}
            className="flex w-full max-w-xl flex-col gap-3 pt-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <GitBranchGlassIcon className="pointer-events-none absolute left-3.5 top-3 size-4 text-muted-foreground" />
              <Input
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="h-10 pl-10 text-sm"
              />
            </div>
            <Button type="submit" size="lg" disabled={navigating}>
              {navigating ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Deploying...
                </>
              ) : (
                <>
                  <RocketGlassIcon className="size-4" />
                  Deploy
                  <ArrowRightGlassIcon className="size-4" />
                </>
              )}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-4">
            {WORKFLOW_STEPS.map((step) => (
              <HoverCard key={step.label}>
                <HoverCardTrigger
                  render={
                    <div className="inline-flex cursor-help items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-muted/70" />
                  }
                >
                  <step.icon className="size-3.5 shrink-0 text-primary" />
                  <span>{step.label}</span>
                </HoverCardTrigger>
                <HoverCardContent className="w-72 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <step.icon className="size-3.5 text-primary" />
                    {step.label}
                  </div>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">{step.detail}</p>
                </HoverCardContent>
              </HoverCard>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Projects</CardDescription>
            <CardTitle className="text-3xl font-bold">{projectCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Stored in local SQLite
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Live Deployments</CardDescription>
            <CardTitle className="text-3xl font-bold text-success">{liveCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Served from ICP canisters
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Build Runner</CardDescription>
            <CardTitle className="flex items-center gap-2 text-xl font-bold">
              {runnerHealthy === null ? (
                "Checking..."
              ) : runnerHealthy ? (
                <>
                  <CircleCheckGlassIcon className="size-5 text-success" />
                  Connected
                </>
              ) : (
                <>
                  <ShieldCheckGlassIcon className="size-5 text-warning" />
                  Offline
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            <Link href="/settings" className="text-primary hover:underline">
              Configure runner &amp; ICP ledger →
            </Link>
          </CardContent>
        </Card>
      </section>

      <GitHubConnectPicker mode="navigate" returnTo="/" />

      <RecentDeploymentsSection deployments={deployments} />
    </div>
  );
}
