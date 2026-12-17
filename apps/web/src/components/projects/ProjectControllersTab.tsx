"use client";

import { KeyGlassIcon, RefreshCwGlassIcon } from "@thesvg/ui-react";
import { CanisterControllersSection } from "@/components/projects/CanisterControllersSection";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

interface ProjectControllersTabProps {
  canisters: CanisterRow[];
  canisterRuntime: Record<string, CanisterRuntimeInfo>;
  controllerInput: string;
  setControllerInput: (v: string) => void;
  busy: boolean;
  activeAction: string | null;
  onAction: (
    canisterId: string,
    action: CanisterManageAction,
    extra?: { controllerPrincipal?: string; snapshotId?: string }
  ) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectControllersTab({
  canisters,
  canisterRuntime,
  controllerInput,
  setControllerInput,
  busy,
  activeAction,
  onAction,
  onConfirm,
}: ProjectControllersTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyGlassIcon className="size-4 text-primary" />
          Canister Controllers &amp; Access Control
        </CardTitle>
        <CardDescription>
          Inspect, add, or remove controller principals for each canister via{" "}
          <code className="font-mono">icp canister settings</code>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {canisters.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No canisters provisioned yet. Deploy your project first to manage
            controllers.
          </p>
        ) : (
          <div className="space-y-4">
            {canisters.map((c) => {
              const rt = canisterRuntime[c.id] ?? canisterRuntime[c.canisterId];
              return (
                <div
                  key={c.id}
                  className="space-y-4 rounded-lg border border-border p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold">
                        {c.canisterId}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {c.canisterType === "backend"
                          ? "Backend (Motoko)"
                          : "Frontend (Asset)"}
                      </Badge>
                      <Badge variant="secondary">{c.network}</Badge>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void onAction(c.canisterId, "status")}
                    >
                      <RefreshCwGlassIcon className="size-3.5" />
                      Load Controllers
                    </Button>
                  </div>

                  <CanisterControllersSection
                    canisterId={c.canisterId}
                    rt={rt}
                    controllerInput={controllerInput}
                    setControllerInput={setControllerInput}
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
