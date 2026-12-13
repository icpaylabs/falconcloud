"use client";

import { TerminalGlassIcon } from "@thesvg/ui-react";
import { CanisterSnapshotsLogs } from "@/components/projects/CanisterSnapshotsLogs";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  CanisterManageAction,
  CanisterRow,
  CanisterRuntimeInfo,
} from "@/services/projects/projectDetailService";

interface ProjectSnapshotsLogsTabProps {
  canisters: CanisterRow[];
  canisterRuntime: Record<string, CanisterRuntimeInfo>;
  busy: boolean;
  activeAction: string | null;
  onAction: (
    canisterId: string,
    action: CanisterManageAction,
    extra?: { snapshotId?: string }
  ) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectSnapshotsLogsTab({
  canisters,
  canisterRuntime,
  busy,
  activeAction,
  onAction,
  onConfirm,
}: ProjectSnapshotsLogsTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TerminalGlassIcon className="size-4 text-primary" />
          Snapshots &amp; Canister Logs
        </CardTitle>
        <CardDescription>
          Backup or restore on-chain canister state and inspect live runtime logs.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {canisters.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No canister provisioned yet. Complete a deployment to manage snapshots and logs.
          </p>
        ) : (
          <div className="space-y-4">
            {canisters.map((c) => {
              const rt = canisterRuntime[c.id] ?? canisterRuntime[c.canisterId];
              return (
                <div key={c.id} className="space-y-4 rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{c.canisterId}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {c.canisterType === "backend" ? "Backend (Motoko)" : "Frontend (Asset)"}
                    </Badge>
                    <Badge variant="secondary">{c.network}</Badge>
                  </div>

                  <CanisterSnapshotsLogs
                    canisterId={c.canisterId}
                    rt={rt}
                    busy={busy}
                    activeAction={activeAction}
                    onAction={onAction}
                    onConfirm={onConfirm}
                  />
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
