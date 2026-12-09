"use client";

import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type {
  CanisterManageAction,
  CanisterRuntimeInfo,
} from "@/services/projects/projectDetailService";

interface CanisterSnapshotsLogsProps {
  canisterId: string;
  rt?: CanisterRuntimeInfo;
  busy: boolean;
  activeAction: string | null;
  onAction: (
    canisterId: string,
    action: CanisterManageAction,
    extra?: { snapshotId?: string }
  ) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function CanisterSnapshotsLogs({
  canisterId,
  rt,
  busy,
  activeAction,
  onAction,
  onConfirm,
}: CanisterSnapshotsLogsProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold">Snapshots &amp; Canister Logs</p>
          <p className="text-[11px] text-muted-foreground">
            Backup/restore canister state or inspect runtime logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() =>
              onConfirm({
                title: `Create Snapshot of ${canisterId}?`,
                description:
                  "Captures an on-chain snapshot of the canister state using icp canister snapshot create.",
                confirmLabel: "Create Snapshot",
                destructive: false,
                onConfirm: () => onAction(canisterId, "snapshot_create"),
              })
            }
          >
            {activeAction === `canister:${canisterId}:snapshot_create` ? (
              <Spinner data-icon="inline-start" />
            ) : null}
            Create Snapshot
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void onAction(canisterId, "snapshot_list")}
          >
            {activeAction === `canister:${canisterId}:snapshot_list` ? (
              <Spinner data-icon="inline-start" />
            ) : null}
            List Snapshots
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void onAction(canisterId, "logs")}
          >
            {activeAction === `canister:${canisterId}:logs` ? (
              <Spinner data-icon="inline-start" />
            ) : null}
            Fetch Logs
          </Button>
        </div>
      </div>

      {rt?.snapshots && rt.snapshots.length > 0 ? (
        <div className="divide-y divide-border rounded-lg border border-border bg-muted/30">
          {rt.snapshots.map((snap) => (
            <div
              key={snap.id}
              className="flex items-center justify-between gap-2 px-3 py-2 font-mono text-[11px]"
            >
              <span className="truncate">{snap.raw}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  disabled={busy}
                  onClick={() =>
                    onConfirm({
                      title: "Restore Snapshot?",
                      description: `Restore canister ${canisterId} to snapshot ${snap.id}.`,
                      confirmLabel: "Restore",
                      destructive: false,
                      onConfirm: () =>
                        onAction(canisterId, "snapshot_restore", { snapshotId: snap.id }),
                    })
                  }
                >
                  Restore
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px] text-destructive"
                  disabled={busy}
                  onClick={() =>
                    onConfirm({
                      title: "Delete Snapshot?",
                      description: `Permanently delete snapshot ${snap.id}.`,
                      confirmLabel: "Delete",
                      destructive: true,
                      onConfirm: () =>
                        onAction(canisterId, "snapshot_delete", { snapshotId: snap.id }),
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {rt?.logs ? (
        <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
          {rt.logs}
        </pre>
      ) : null}
    </div>
  );
}
