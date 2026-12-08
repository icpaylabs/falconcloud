"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CpuGlassIcon,
  ExternalLinkGlassIcon,
  FolderGit2GlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  KeyGlassIcon,
  PlusGlassIcon,
} from "@thesvg/ui-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { FrameworkBadge } from "@/components/framework-badge";
import { StatusBadge } from "@/components/status-badge";

interface ProjectItem {
  id: string;
  name: string;
  slug: string;
  repoUrl: string;
  branch: string;
  framework: string;
  packageManager: string;
  envCount: number;
  domainCount: number;
  canisters: Array<{ canisterId: string; cyclesBalance: string; network: string }>;
  latestDeployment: {
    id: string;
    status: string;
    liveUrl: string | null;
    createdAt: string;
  } | null;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/projects");
        const data = (await res.json()) as {
          ok: boolean;
          projects?: ProjectItem[];
        };
        if (data.ok && data.projects) {
          setProjects(data.projects);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            Manage your on-chain ICP websites, encrypted{" "}
            <code className="text-xs">.env</code> vaults, custom domains, and
            deployment rollbacks.
          </p>
        </div>
        <Button render={<Link href="/deploy/new" />}>
            <PlusGlassIcon className="size-4" />
            New Project
          </Button>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      ) : projects.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <FolderGit2GlassIcon className="size-10 text-muted-foreground" />
            <div>
              <p className="font-semibold">No projects deployed yet</p>
              <p className="text-xs text-muted-foreground">
                Paste a GitHub repository URL to deploy your first site on-chain.
              </p>
            </div>
            <Button size="sm" render={<Link href="/deploy/new" />}>Deploy First Repo</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <Card
              key={p.id}
              className="hover:border-primary/40 transition-colors"
            >
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <Link
                      href={`/projects/${p.id}`}
                      className="text-base font-semibold hover:text-primary transition-colors block truncate"
                    >
                      {p.name}
                    </Link>
                    <CardDescription className="truncate font-mono text-xs">
                      {p.repoUrl}
                    </CardDescription>
                  </div>
                  {p.latestDeployment ? (
                    <StatusBadge status={p.latestDeployment.status} />
                  ) : (
                    <Badge variant="outline">Idle</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <FrameworkBadge framework={p.framework} />
                  <span className="inline-flex items-center gap-1">
                    <GitBranchGlassIcon className="size-3.5" />
                    {p.branch}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <KeyGlassIcon className="size-3.5" />
                    {p.envCount} env
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <GlobeGlassIcon className="size-3.5" />
                    {p.domainCount} domains
                  </span>
                </div>

                {p.canisters[0] ? (
                  <HoverCard>
                    <HoverCardTrigger
                      render={
                        <div className="flex cursor-help items-center gap-2 rounded-md border border-border bg-muted/50 px-2.5 py-1.5 font-mono text-xs transition-colors hover:border-primary/40" />
                      }
                    >
                      <CpuGlassIcon className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">
                        {p.canisters[0].canisterId}
                      </span>
                    </HoverCardTrigger>
                    <HoverCardContent className="w-72 text-xs">
                      <p className="font-semibold text-foreground">
                        ICP Asset Canister
                      </p>
                      <div className="mt-1.5 space-y-1 text-muted-foreground">
                        <p>
                          Canister ID:{" "}
                          <span className="font-mono text-foreground">
                            {p.canisters[0].canisterId}
                          </span>
                        </p>
                        <p>
                          Network:{" "}
                          <span className="font-mono text-foreground">
                            {p.canisters[0].network}
                          </span>
                        </p>
                        <p>
                          Cycles:{" "}
                          <span className="font-mono text-foreground">
                            {p.canisters[0].cyclesBalance}
                          </span>
                        </p>
                      </div>
                    </HoverCardContent>
                  </HoverCard>
                ) : null}

                <div className="flex items-center justify-between pt-1">
                  <Button variant="secondary" size="sm" render={<Link href={`/projects/${p.id}`} />}>Manage Project</Button>

                  {p.latestDeployment?.liveUrl ? (
                    <Button variant="outline" size="sm" render={<a href={p.latestDeployment.liveUrl}
                        target="_blank"
                        rel="noreferrer"
                       />}>
                        Visit Site
                        <ExternalLinkGlassIcon className="size-3.5" />
                      </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
