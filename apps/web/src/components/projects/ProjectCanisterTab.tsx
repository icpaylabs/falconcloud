"use client";

import { CpuGlassIcon, RefreshCwGlassIcon } from "@thesvg/ui-react";
import { CanisterControllersSection } from "@/components/projects/CanisterControllersSection";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { TopUpCyclesPopover } from "@/components/projects/TopUpCyclesPopover";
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
    <Card className="overflow-visible">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CpuGlassIcon className="size-4 text-primary" />
          ICP Asset Canisters, Cycles &amp; Lifecycle Control
        </CardTitle>
        <CardDescription>
          Inspect live canister status, pause/resume traffic, or top up cycles.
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
                            <p className="font-semibold text-foreground">
                              {c.canisterType === "backend"
                                ? "Motoko Backend Candid UI"
                                : "Canister Endpoint"}
                            </p>
                            <p className="mt-1 break-all font-mono text-[11px] text-primary">
                              {c.canisterType === "backend"
                                ? `https://a4gq6-oaaaa-aaaab-qaa4q-cai.raw.icp0.io/?id=${c.canisterId}`
                                : `https://${c.canisterId}.icp0.io`}
                            </p>
                            <p className="mt-1.5 leading-relaxed text-muted-foreground">
                              Controlled via <code className="font-mono">icp-cli</code> on the{" "}
                              {c.network} network. Supports start, stop, cycles top-up, and
                              reclamation.
                            </p>
                          </HoverCardContent>
                        </HoverCard>
                        <Badge variant="outline" className="text-[10px]">
                          {c.canisterType === "backend" ? "Backend (Motoko)" : "Frontend (Asset)"}
                        </Badge>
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

                    <TopUpCyclesPopover
                      canisterId={c.canisterId}
                      topupCycles={topupCycles}
                      setTopupCycles={setTopupCycles}
                      busy={busy}
                      onConfirmTopUp={() =>
                        onConfirm({
                          title: "Top Up Canister Cycles?",
                          description: `Deposit ${formatCycles(topupCycles)} into canister ${c.canisterId} from your operator icp-cli cycles balance.`,
                          confirmLabel: "Confirm Top Up",
                          destructive: false,
                          onConfirm: () => onAction(c.canisterId, "topup"),
                        })
                      }
                    />
                  </div>

                  <Separator />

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
