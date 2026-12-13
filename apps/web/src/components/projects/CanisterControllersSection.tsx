"use client";

import { PlusGlassIcon } from "@thesvg/ui-react";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type {
  CanisterManageAction,
  CanisterRuntimeInfo,
} from "@/services/projects/projectDetailService";

interface CanisterControllersSectionProps {
  canisterId: string;
  rt?: CanisterRuntimeInfo;
  controllerInput: string;
  setControllerInput: (v: string) => void;
  busy: boolean;
  activeAction: string | null;
  onAction: (
    canisterId: string,
    action: CanisterManageAction,
    extra?: { controllerPrincipal?: string }
  ) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function CanisterControllersSection({
  canisterId,
  rt,
  controllerInput,
  setControllerInput,
  busy,
  activeAction,
  onAction,
  onConfirm,
}: CanisterControllersSectionProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold">Controllers &amp; Settings</p>
          <p className="text-[11px] text-muted-foreground">
            Manage controller principals via <code className="font-mono">icp canister settings</code>.
          </p>
        </div>
        {rt?.moduleHash ? (
          <Badge variant="outline" className="font-mono text-[10px]">
            Module: {rt.moduleHash.slice(0, 12)}...
          </Badge>
        ) : null}
      </div>

      {rt?.controllers && rt.controllers.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {rt.controllers.map((ctrl) => (
            <div
              key={ctrl}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-[11px]"
            >
              <span>{ctrl}</span>
              <button
                type="button"
                aria-label={`Remove controller ${ctrl}`}
                disabled={busy}
                onClick={() =>
                  onConfirm({
                    title: "Remove Controller Principal?",
                    description: `Remove ${ctrl} from ${canisterId}. Ensure at least one controller remains or you could lose canister access.`,
                    confirmLabel: "Remove Controller",
                    destructive: true,
                    onConfirm: () =>
                      onAction(canisterId, "remove_controller", {
                        controllerPrincipal: ctrl,
                      }),
                  })
                }
                className="text-muted-foreground hover:text-destructive"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Click <strong>Refresh Status</strong> above to load active controller principals.
        </p>
      )}

      <div className="flex items-center gap-2">
        <Input
          value={controllerInput}
          onChange={(e) => setControllerInput(e.target.value)}
          placeholder="Add controller principal (e.g. xxxxx-xxxxx-...-cai)"
          className="h-8 font-mono text-xs"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !controllerInput.trim()}
          onClick={() =>
            onConfirm({
              title: "Add Controller Principal?",
              description: `Grant controller access on ${canisterId} to ${controllerInput.trim()}.`,
              confirmLabel: "Add Controller",
              destructive: false,
              onConfirm: () =>
                onAction(canisterId, "add_controller", {
                  controllerPrincipal: controllerInput.trim(),
                }),
            })
          }
        >
          {activeAction === `canister:${canisterId}:add_controller` ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <PlusGlassIcon className="size-3.5" />
          )}
          Add Controller
        </Button>
      </div>
    </div>
  );
}
