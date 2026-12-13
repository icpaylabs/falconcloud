"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn, formatCycles, parseSafeBigInt } from "@/lib/utils";
import type {
  CanisterManageAction,
  CanisterRow,
  CanisterRuntimeInfo,
} from "@/services/projects/projectDetailService";

interface ProjectMonitorTabProps {
  canisters: CanisterRow[];
  canisterRuntime: Record<string, CanisterRuntimeInfo>;
  busy: boolean;
  onRefresh: (canisterId: string, action: CanisterManageAction) => Promise<void>;
}

const BASE_IDLE_BURN_PER_DAY = 50_000_000; // 0.05 B cycles/day baseline
const STORAGE_BURN_PER_GB_DAY = 10_972_800_000; // ~127k cycles/GB/s on 13-node subnet

function parseMemoryGb(memorySize?: string | null): number {
  if (!memorySize) return 0.02;
  const match = memorySize.match(/([\d.]+)\s*(GB|MB|KB|B|Bytes)/i);
  if (!match) return 0.02;
  const val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val)) return 0.02;
  const unit = match[2].toUpperCase();
  if (unit === "GB") return val;
  if (unit === "MB") return val / 1024;
  if (unit === "KB") return val / (1024 * 1024);
  return val / (1024 * 1024 * 1024);
}

export function ProjectMonitorTab({
  canisters,
  canisterRuntime,
  busy,
  onRefresh,
}: ProjectMonitorTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Canister Cycles Monitor</CardTitle>
        <CardDescription>
          Live cycles balance, estimated daily burn rate, and remaining runway across your canisters.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {canisters.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No canister provisioned yet. Complete a deployment to monitor cycles and runway.
          </p>
        ) : (
          <div className="space-y-4">
            {canisters.map((c) => {
              const rt = canisterRuntime[c.id] ?? canisterRuntime[c.canisterId];
              const cyclesBig = parseSafeBigInt(c.cyclesBalance);
              const cyclesNum = Number(cyclesBig);
              const memoryGb = parseMemoryGb(rt?.memorySize);
              const dailyBurn = Math.round(
                BASE_IDLE_BURN_PER_DAY + memoryGb * STORAGE_BURN_PER_GB_DAY
              );
              const daysReserved = dailyBurn > 0 ? Math.floor(cyclesNum / dailyBurn) : 0;
              const runwayPct = Math.min(100, Math.max(4, Math.round((daysReserved / 365) * 100)));

              return (
                <div key={c.id} className="space-y-4 rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{c.canisterId}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {c.canisterType === "backend" ? "Backend (Motoko)" : "Frontend (Asset)"}
                      </Badge>
                      <Badge variant="secondary">{c.network}</Badge>
                      {rt?.status ? (
                        <Badge
                          variant={rt.status.toLowerCase() === "running" ? "default" : "outline"}
                        >
                          {rt.status}
                        </Badge>
                      ) : null}
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void onRefresh(c.canisterId, "status")}
                    >
                      Refresh Metrics
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">Balance</p>
                      <p className="mt-1 font-mono text-base font-semibold text-success">
                        {formatCycles(c.cyclesBalance)}
                      </p>
                    </div>

                    <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">Daily Burn</p>
                      <p className="mt-1 font-mono text-base font-semibold text-foreground">
                        {formatCycles(String(dailyBurn))}
                      </p>
                    </div>

                    <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>Runway</span>
                        {daysReserved >= 365 ? (
                          <span className="whitespace-nowrap font-mono">
                            ~{(daysReserved / 365).toFixed(1)} yrs
                          </span>
                        ) : null}
                      </div>
                      <p
                        className={cn(
                          "mt-1 whitespace-nowrap font-mono text-base font-semibold",
                          daysReserved >= 90
                            ? "text-success"
                            : daysReserved >= 30
                              ? "text-amber-400"
                              : "text-destructive"
                        )}
                      >
                        {daysReserved.toLocaleString()} days
                      </p>
                    </div>

                    <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">Memory</p>
                      <p className="mt-1 font-mono text-base font-semibold text-foreground">
                        {rt?.memorySize ?? "—"}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>365-Day Reserve Health</span>
                      <span className="font-mono">{runwayPct}%</span>
                    </div>
                    <Progress value={runwayPct} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
