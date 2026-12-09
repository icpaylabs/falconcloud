"use client";

import Link from "next/link";
import { ExternalLinkGlassIcon, RotateCcwGlassIcon } from "@thesvg/ui-react";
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
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectDeploymentsTab({
  deployments,
  busy,
  activeAction,
  onRollback,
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
        {deployments.map((dep, idx) => (
          <div key={dep.id}>
            {idx > 0 ? <Separator /> : null}
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/deployments/${dep.id}`}
                    className="font-mono text-sm font-semibold hover:text-primary"
                  >
                    {dep.id}
                  </Link>
                  <StatusBadge status={dep.status} />
                  {dep.manifestHash ? (
                    <Badge variant="outline" className="font-mono text-[11px]">
                      sha256:{dep.manifestHash.slice(0, 10)}
                    </Badge>
                  ) : null}
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>branch: {dep.branch}</span>
                  {dep.commitSha ? <span>commit {dep.commitSha}</span> : null}
                  <span>{dep.assetCount} files</span>
                  <span>{formatBytes(dep.totalBytes)}</span>
                  <span>{formatDuration(dep.durationMs)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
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
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
