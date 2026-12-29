"use client";

import { useEffect, useState } from "react";
import { PlusGlassIcon } from "@thesvg/ui-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn, formatCycles } from "@/lib/utils";

const CYCLES_PRESETS = [
  { label: "10 B", cycles: "10000000000" },
  { label: "100 B", cycles: "100000000000" },
  { label: "500 B", cycles: "500000000000" },
  { label: "1 T", cycles: "1000000000000" },
  { label: "5 T", cycles: "5000000000000" },
] as const;

interface TopUpCyclesPopoverProps {
  canisterId: string;
  topupCycles: string;
  setTopupCycles: (v: string) => void;
  busy: boolean;
  onConfirmTopUp: () => void;
}

export function TopUpCyclesPopover({
  canisterId,
  topupCycles,
  setTopupCycles,
  busy,
  onConfirmTopUp,
}: TopUpCyclesPopoverProps) {
  const [open, setOpen] = useState(false);
  const [icpInput, setIcpInput] = useState("");
  const [tcyclesPerIcp, setTcyclesPerIcp] = useState<number | null>(null);

  useEffect(() => {
    if (!open || tcyclesPerIcp !== null) return;
    void fetch("/api/icp/cycles-rate")
      .then((r) => r.json())
      .then((d: { ok?: boolean; tcyclesPerIcp?: number }) => {
        if (d.ok && typeof d.tcyclesPerIcp === "number") {
          setTcyclesPerIcp(d.tcyclesPerIcp);
        }
      })
      .catch(() => undefined);
  }, [open, tcyclesPerIcp]);

  const handleIcpChange = (val: string) => {
    setIcpInput(val);
    const num = Number.parseFloat(val);
    if (Number.isFinite(num) && num > 0 && tcyclesPerIcp && tcyclesPerIcp > 0) {
      setTopupCycles(String(Math.round(num * tcyclesPerIcp * 1_000_000_000_000)));
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            className="ml-auto"
          />
        }
      >
        <PlusGlassIcon className="size-3.5" />
        Top Up Cycles
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={8} className="w-80 space-y-3 rounded-xl p-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-foreground">Quick Choose</p>
            <div className="grid grid-cols-5 gap-1.5">
              {CYCLES_PRESETS.map((preset) => {
                const active = topupCycles === preset.cycles && !icpInput;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setIcpInput("");
                      setTopupCycles(preset.cycles);
                    }}
                    className={cn(
                      "rounded-md border px-2 py-1 text-center font-mono text-[11px] transition-colors",
                      active
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor={`topup-icp-${canisterId}`} className="text-[11px] text-muted-foreground">
                Or enter ICP amount
              </Label>
              {tcyclesPerIcp ? (
                <span className="font-mono text-[10px] text-muted-foreground">
                  1 ICP ≈ {tcyclesPerIcp.toFixed(2)} T
                </span>
              ) : null}
            </div>
            <div className="relative">
              <Input
                id={`topup-icp-${canisterId}`}
                type="number"
                min="0.01"
                step="0.05"
                value={icpInput}
                disabled={!tcyclesPerIcp}
                onChange={(e) => handleIcpChange(e.target.value)}
                placeholder={tcyclesPerIcp ? "0.25" : "Loading CMC rate..."}
                className="h-8 pr-11 font-mono text-xs"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground">
                ICP
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs">
            <span className="text-muted-foreground">Receiving Cycles</span>
            <span className="font-mono font-semibold text-success">
              {formatCycles(topupCycles)}
            </span>
          </div>

          <Button
            type="button"
            size="sm"
            className="w-full"
            disabled={busy || !topupCycles || topupCycles === "0"}
            onClick={() => {
              setOpen(false);
              onConfirmTopUp();
            }}
          >
            Top Up {formatCycles(topupCycles)}
          </Button>
      </PopoverContent>
    </Popover>
  );
}
