"use client";

import {
  CpuGlassIcon,
  PlusGlassIcon,
  RefreshCwGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import { CanisterSnapshotsLogs } from "@/components/projects/CanisterSnapshotsLogs";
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
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { formatCycles, parseSafeBigInt } from "@/lib/utils";
import type {
  CanisterManageAction,
  CanisterRow,
  CanisterRuntimeInfo,
} from "@/services/projects/projectDetailService";

interface ProjectCanisterTabProps {
  canisters: CanisterRow[];
  canisterRuntime: Record<string, CanisterRuntimeInfo>;
  topupCycles: string;
  setTopupCycles: (v: string) => void;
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

export function ProjectCanisterTab({
  canisters,
  canisterRuntime,
  topupCycles,
  setTopupCycles,
  controllerInput,
  setControllerInput,
  busy,
  activeAction,
  onAction,
  onConfirm,
}: ProjectCanisterTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CpuGlassIcon className="size-4 text-primary" />
          ICP Asset Canisters, Cycles &amp; Lifecycle Control
        </CardTitle>
        <CardDescription>
          Inspect live canister status, pause/resume traffic, top up cycles, or delete the canister
          to reverse remaining cycles back to your controller wallet.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {canisters.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No canister provisioned yet. Complete a deployment to provision an ICP Asset Canister.
          </p>
        ) : (
          <div className="space-y-4">
            {canisters.map((c) => {
              const rt = canisterRuntime[c.id] ?? canisterRuntime[c.canisterId];
              const cyclesBig = parseSafeBigInt(c.cyclesBalance);
              const progressPct = Math.min(100, Math.max(5, Number(cyclesBig / 20_000_000_000n)));

              return (
                <div key={c.id} className="space-y-4 rounded-lg border border-border p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <HoverCard>
                          <HoverCardTrigger
                            render={
                              <span className="cursor-help font-mono text-sm font-semibold underline decoration-dotted underline-offset-4" />
                            }
                          >
                            {c.canisterId}
                          </HoverCardTrigger>
                          <HoverCardContent className="w-72 text-xs">
                            <p className="font-semibold text-foreground">Canister Endpoint</p>
                            <p className="mt-1 font-mono text-[11px] text-primary">
                              https://{c.canisterId}.icp0.io
                            </p>
                            <p className="mt-1.5 leading-relaxed text-muted-foreground">
                              Controlled via <code className="font-mono">icp-cli</code> on the{" "}
                              {c.network} network. Supports start, stop, cycles top-up, and
                              reclamation.
                            </p>
                          </HoverCardContent>
                        </HoverCard>
                        <Badge variant="secondary">{c.network}</Badge>
                        {rt ? (
                          <Badge
                            variant={rt.status.toLowerCase() === "running" ? "default" : "outline"}
                          >
                            {rt.status}
                          </Badge>
                        ) : null}
                      </div>
                      {rt?.memorySize ? (
                        <p className="text-xs text-muted-foreground">Memory Size: {rt.memorySize}</p>
                      ) : null}
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void onAction(c.canisterId, "status")}
                    >
                      <RefreshCwGlassIcon className="size-3.5" />
                      Refresh Status
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Cycles Balance</span>
                      <span className="font-semibold text-success">
                        {formatCycles(c.cyclesBalance)}
                      </span>
                    </div>
                    <Progress value={progressPct} />
                  </div>

                  <Separator />

                  <div className="flex flex-wrap items-center gap-3">
                    {(() => {
                      const isStopped = rt?.status?.toLowerCase() === "stopped";
                      const isToggling =
                        activeAction === `canister:${c.canisterId}:stop` ||
                        activeAction === `canister:${c.canisterId}:start`;
                      return (
                        <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-1.5">
                          <Switch
                            checked={!isStopped}
                            disabled={busy}
                            aria-label={isStopped ? "Resume canister traffic" : "Pause canister traffic"}
                            onCheckedChange={(checked) => {
                              if (checked && !isStopped) return;
                              if (!checked && isStopped) return;
                              onConfirm({
                                title: checked
                                  ? `Resume Canister ${c.canisterId}?`
                                  : `Pause Canister ${c.canisterId}?`,
                                description: checked
                                  ? "Starts the ICP Asset Canister so it resumes serving live HTTPS traffic."
                                  : "Stopping the canister pauses live HTTP traffic until you resume it. Your stored assets and cycles remain intact.",
                                confirmLabel: checked ? "Resume Canister" : "Pause Canister",
                                destructive: false,
                                onConfirm: () =>
                                  onAction(c.canisterId, checked ? "start" : "stop"),
                              });
                            }}
                          />
                          <div className="flex items-center gap-1.5 text-xs">
                            {isToggling ? <Spinner className="size-3.5" /> : null}
                            <span className="font-medium">
                              {isStopped ? "Paused" : "Running"}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {isStopped ? "(Traffic stopped)" : "(Serving traffic)"}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="ml-auto flex items-center gap-2">
                      <Input
                        value={topupCycles}
                        onChange={(e) => setTopupCycles(e.target.value)}
                        className="h-8 w-40 font-mono text-xs"
                        placeholder="1000000000000"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          onConfirm({
                            title: "Top Up Canister Cycles?",
                            description: `Deposit ${topupCycles} cycles into canister ${c.canisterId} from your operator icp-cli cycles balance.`,
                            confirmLabel: "Confirm Top Up",
                            destructive: false,
                            onConfirm: () => onAction(c.canisterId, "topup"),
                          })
                        }
                      >
                        <PlusGlassIcon className="size-3.5" />
                        Top Up Cycles
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <p className="font-semibold text-destructive">
                          Reclaim Cycles (Gas Reverse) &amp; Delete Canister
                        </p>
                        <p className="text-muted-foreground">
                          Stops the canister, withdraws remaining cycles back to your controller
                          wallet, and deletes the canister permanently.
                        </p>
                      </div>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          onConfirm({
                            title: `Delete & Reclaim Canister ${c.canisterId}?`,
                            description:
                              "This permanently stops and deletes the ICP Asset Canister and returns remaining cycles to your controller wallet. Your live site URL will go offline.",
                            confirmLabel: "Reclaim Cycles & Delete",
                            destructive: true,
                            onConfirm: () => onAction(c.canisterId, "delete"),
                          })
                        }
                      >
                        <TrashGlassIcon className="size-3.5" />
                        Delete &amp; Reclaim Cycles
                      </Button>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold">Controllers &amp; Settings</p>
                        <p className="text-[11px] text-muted-foreground">
                          Manage controller principals via{" "}
                          <code className="font-mono">icp canister settings</code>.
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
                                  description: `Remove ${ctrl} from ${c.canisterId}. Ensure at least one controller remains or you could lose canister access.`,
                                  confirmLabel: "Remove Controller",
                                  destructive: true,
                                  onConfirm: () =>
                                    onAction(c.canisterId, "remove_controller", {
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
                        Click <strong>Refresh Status</strong> above to load active controller
                        principals.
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
                            description: `Grant controller access on ${c.canisterId} to ${controllerInput.trim()}.`,
                            confirmLabel: "Add Controller",
                            destructive: false,
                            onConfirm: () =>
                              onAction(c.canisterId, "add_controller", {
                                controllerPrincipal: controllerInput.trim(),
                              }),
                          })
                        }
                      >
                        {activeAction === `canister:${c.canisterId}:add_controller` ? (
                          <Spinner data-icon="inline-start" />
                        ) : (
                          <PlusGlassIcon className="size-3.5" />
                        )}
                        Add Controller
                      </Button>
                    </div>
                  </div>

                  <Separator />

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
