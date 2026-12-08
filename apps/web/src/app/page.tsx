"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRightGlassIcon,
  CircleCheckGlassIcon,
  CpuGlassIcon,
  ExternalLinkGlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  LayersGlassIcon,
  LockGlassIcon,
  QrCodeGlassIcon,
  RocketGlassIcon,
  ShieldCheckGlassIcon,
  TerminalGlassIcon,
} from "@thesvg/ui-react";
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
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { FrameworkBadge } from "@/components/framework-badge";
import { GitHubConnectPicker } from "@/components/github-connect-picker";
import { StatusBadge } from "@/components/status-badge";
import { DEPLOYMENT_STATUS } from "@/lib/constants";
import { formatBytes, formatDuration } from "@/lib/utils";

interface RecentDeployment {
  id: string;
  projectId: string;
  projectName: string;
  framework: string;
  branch: string;
  status: string;
  liveUrl: string | null;
  totalBytes: number;
  durationMs: number | null;
  createdAt: string;
}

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
  const [deployments, setDeployments] = useState<RecentDeployment[]>([]);
  const [projectCount, setProjectCount] = useState(0);
  const [runnerHealthy, setRunnerHealthy] = useState<boolean | null>(null);
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [depRes, projRes, setRes] = await Promise.all([
          fetch("/api/deployments"),
          fetch("/api/projects"),
          fetch("/api/settings"),
        ]);
        const depData = (await depRes.json()) as {
          ok: boolean;
          deployments?: RecentDeployment[];
        };
        const projData = (await projRes.json()) as {
          ok: boolean;
          projects?: unknown[];
        };
        const setData = (await setRes.json()) as {
          ok: boolean;
          runnerHealthy?: boolean;
        };
        if (depData.ok && depData.deployments) {
          setDeployments(depData.deployments);
        }
        if (projData.ok && projData.projects) {
          setProjectCount(projData.projects.length);
        }
        if (setData.ok) {
          setRunnerHealthy(Boolean(setData.runnerHealthy));
        }
      } catch {
        // ignore initial fetch errors
      }
    })();
  }, []);

  const handleQuickStart = (e: React.FormEvent) => {
    e.preventDefault();
    setNavigating(true);
    const cleaned = repoUrl.trim();
    if (cleaned) {
      try {
        window.sessionStorage.setItem(
          "falconcloud-pending-deploy",
          JSON.stringify({ repo: cleaned, autoDetect: true })
        );
      } catch {
        // ignore storage errors
      }
    }
    router.push("/deploy/new");
  };

  const liveCount = deployments.filter(
    (d) => d.status === DEPLOYMENT_STATUS.LIVE
  ).length;

  return (
    <div className="space-y-12">
      <section className="relative py-8 sm:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-12 bottom-0 -z-10 bg-[radial-gradient(ellipse_65%_55%_at_50%_20%,color-mix(in_oklch,var(--primary)_12%,transparent),transparent_70%)]"
        />
        <div className="mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
          <Badge variant="secondary">
            <CpuGlassIcon className="size-3.5" />
            Open-Source Self-Hostable • 100% TypeScript • Zero Motoko Required
          </Badge>

          <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">
            Paste a GitHub Repo.{" "}
            <span className="whitespace-nowrap text-primary">
              Deploy 100% On-Chain.
            </span>
          </h1>

          <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
            Auto-detect Next.js, Vite, Astro, CRA, or Static HTML. Encrypt your{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-sm">.env</code>{" "}
            vault, watch live build logs, pay exact cycles via ICP QR code, and
            go live on an ICP Asset Canister automatically.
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
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                    {step.detail}
                  </p>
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
            Managed in local SQLite (Drizzle ORM)
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Live On-Chain Deployments</CardDescription>
            <CardTitle className="text-3xl font-bold text-success">
              {liveCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Served directly from ICP Asset Canisters
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Build Runner Status</CardDescription>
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

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Recent Deployments
            </h2>
            <p className="text-sm text-muted-foreground">
              Click any deployment to inspect live logs, ICP payment status, or
              open the live URL.
            </p>
          </div>
          <Button variant="outline" size="sm" render={<Link href="/projects" />}>View All Projects</Button>
        </div>

        <Card className="py-0">
          <CardContent className="p-0">
            {deployments.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                <TerminalGlassIcon className="size-8 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="text-sm font-medium">No deployments yet</p>
                  <p className="text-xs text-muted-foreground">
                    Paste a GitHub repository URL above to trigger your first
                    on-chain deployment.
                  </p>
                </div>
                <Button size="sm" render={<Link href="/deploy/new" />}>Start First Deployment</Button>
              </div>
            ) : (
              <div>
                {deployments.map((dep, idx) => (
                  <div key={dep.id}>
                    {idx > 0 ? <Separator /> : null}
                    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-muted/40 transition-colors">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <Link
                            href={`/deployments/${dep.id}`}
                            className="font-semibold hover:text-primary transition-colors"
                          >
                            {dep.projectName}
                          </Link>
                          <StatusBadge status={dep.status} />
                          <HoverCard>
                            <HoverCardTrigger
                              render={
                                <span className="inline-flex cursor-help" />
                              }
                            >
                              <FrameworkBadge framework={dep.framework} />
                            </HoverCardTrigger>
                            <HoverCardContent className="w-64 text-xs">
                              <p className="font-semibold text-foreground">
                                Build Artifact Summary
                              </p>
                              <div className="mt-1.5 space-y-1 text-muted-foreground">
                                <p>
                                  Framework:{" "}
                                  <span className="font-mono text-foreground">
                                    {dep.framework}
                                  </span>
                                </p>
                                <p>
                                  Branch:{" "}
                                  <span className="font-mono text-foreground">
                                    {dep.branch}
                                  </span>
                                </p>
                                {dep.totalBytes > 0 ? (
                                  <p>
                                    Bundle Size:{" "}
                                    <span className="font-mono text-foreground">
                                      {formatBytes(dep.totalBytes)}
                                    </span>
                                  </p>
                                ) : null}
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <span className="font-mono">{dep.id}</span>
                          <span>branch: {dep.branch}</span>
                          {dep.totalBytes > 0 ? (
                            <span>{formatBytes(dep.totalBytes)}</span>
                          ) : null}
                          {dep.durationMs ? (
                            <span>{formatDuration(dep.durationMs)}</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {dep.liveUrl ? (
                          <Button variant="outline" size="sm" render={<a href={dep.liveUrl}
                              target="_blank"
                              rel="noreferrer"
                             />}>
                              Visit Live
                              <ExternalLinkGlassIcon className="size-3.5" />
                            </Button>
                        ) : null}
                        <Button variant="secondary" size="sm" render={<Link href={`/deployments/${dep.id}`} />}>Inspect</Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
