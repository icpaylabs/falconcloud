"use client";

import Link from "next/link";
import {
  ExternalLinkGlassIcon,
  RotateCcwGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import { StatusBadge } from "@/components/status-badge";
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
import { Spinner } from "@/components/ui/spinner";
import { formatBytes, formatDuration } from "@/lib/utils";
import type { DeploymentRow } from "@/services/projects/projectDetailService";

export interface ConfirmModalConfig {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface ProjectDeploymentsTabProps {
  deployments: DeploymentRow[];
  busy: boolean;
  activeAction: string | null;
  onRollback: (deploymentId: string) => Promise<void>;
  onDelete: (deploymentId: string) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectDeploymentsTab({
  deployments,
  busy,
  activeAction,
  onRollback,
  onDelete,
  onConfirm,
}: ProjectDeploymentsTabProps) {
  return (
    <Card className="pb-0">
      <CardHeader>
        <CardTitle>Deployment History &amp; 1-Click Rollback</CardTitle>
        <CardDescription>
          Every successful build is content-addressed by SHA-256 manifest hash for instant rollback.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {deployments.length > 0 ? (
          <div className="hidden grid-cols-[1.2fr_0.9fr_1fr_0.8fr_auto] gap-3 border-y border-border/60 bg-muted/20 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground md:grid">
            <span>Deployment</span>
            <span>Status</span>
            <span>Branch &amp; Commit</span>
            <span>Bundle</span>
            <span className="text-right">Actions</span>
          </div>
        ) : null}
        {deployments.map((dep, idx) => (
          <div key={dep.id}>
            {idx > 0 ? <Separator /> : null}
            <div className="grid grid-cols-1 items-center gap-3 p-4 md:grid-cols-[1.2fr_0.9fr_1fr_0.8fr_auto]">
              <div className="min-w-0 space-y-1">
                <Link
                  href={`/deployments/${dep.id}`}
                  className="block truncate font-mono text-sm font-semibold hover:text-primary"
                >
                  {dep.id}
                </Link>
                {dep.manifestHash ? (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    sha256:{dep.manifestHash.slice(0, 10)}
                  </Badge>
                ) : null}
              </div>

              <div>
                <StatusBadge status={dep.status} />
              </div>

              <div className="space-y-0.5 font-mono text-xs text-muted-foreground">
                <p className="truncate text-foreground/90">{dep.branch}</p>
                {dep.commitSha ? <p className="truncate">{dep.commitSha}</p> : null}
              </div>

              <div className="space-y-0.5 text-xs text-muted-foreground">
                <p>{dep.assetCount} files</p>
                <p>
                  {formatBytes(dep.totalBytes)} • {formatDuration(dep.durationMs)}
                </p>
              </div>

              <div className="flex items-center gap-2 md:justify-end">
                {dep.liveUrl ? (
                  <Button
                    variant="outline"
                    size="sm"
                    render={<a href={dep.liveUrl} target="_blank" rel="noreferrer" />}
                  >
                    Visit
                    <ExternalLinkGlassIcon className="size-3.5" />
                  </Button>
                ) : null}
                {dep.manifestHash ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onConfirm({
                        title: "Rollback to this Deployment?",
                        description: `Redeploy manifest ${dep.manifestHash?.slice(0, 12) ?? dep.id} to your live ICP Asset Canister.`,
                        confirmLabel: "Confirm Rollback",
                        destructive: false,
                        onConfirm: () => onRollback(dep.id),
                      })
                    }
                    disabled={busy}
                  >
                    {activeAction === `rollback:${dep.id}` ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <RotateCcwGlassIcon className="size-3.5" />
                    )}
                    Rollback
                  </Button>
                ) : null}
                {["cancelled", "failed", "expired"].includes(dep.status) ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() =>
                      onConfirm({
                        title: "Delete Deployment?",
                        description: `Remove ${dep.id} (${dep.status}) and its logs from deployment history.`,
                        confirmLabel: "Delete Deployment",
                        destructive: true,
                        onConfirm: () => onDelete(dep.id),
                      })
                    }
                    disabled={busy}
                  >
                    {activeAction === `delete-dep:${dep.id}` ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <TrashGlassIcon className="size-3.5" />
                    )}
                    Delete
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
