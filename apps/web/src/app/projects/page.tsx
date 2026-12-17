"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CpuGlassIcon,
  ExternalLinkGlassIcon,
  FolderGit2GlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  KeyGlassIcon,
  PlusGlassIcon,
  TrashGlassIcon,
  UploadGlassIcon,
} from "@thesvg/ui-react";
import { toast } from "@/components/ui/sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}?deleteCanister=false`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to delete project");
      }
      setProjects((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await fetch("/api/projects/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json()) as { ok: boolean; projectId?: string; error?: string };
      if (!res.ok || !data.ok || !data.projectId) {
        throw new Error(data.error ?? "Failed to restore backup");
      }
      toast.success("Project restored from backup!");
      router.push(`/projects/${data.projectId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid backup file");
      setRestoring(false);
    }
  };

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
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleRestoreFile(e)}
          />
          <Button
            variant="outline"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadGlassIcon className="size-4" />
            {restoring ? "Restoring..." : "Import Backup"}
          </Button>
          <Button render={<Link href="/deploy/new" />}>
            <PlusGlassIcon className="size-4" />
            New Project
          </Button>
        </div>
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

                  <div className="flex items-center gap-2">
                    {p.latestDeployment?.liveUrl ? (
                      <Button variant="outline" size="sm" render={<a href={p.latestDeployment.liveUrl}
                          target="_blank"
                          rel="noreferrer"
                         />}>
                          Visit Site
                          <ExternalLinkGlassIcon className="size-3.5" />
                        </Button>
                    ) : null}
                    {!p.latestDeployment ||
                    ["failed", "cancelled", "expired"].includes(p.latestDeployment.status) ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${p.name}`}
                        title={`Delete ${p.name}`}
                        onClick={() => setDeleteTarget(p)}
                      >
                        <TrashGlassIcon className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Project &ldquo;{deleteTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the project and its deployment history from FalconCloud.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleDeleteProject()}
            >
              {deleting ? "Deleting..." : "Delete Project"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
