"use client";

import { CircleCheckGlassIcon } from "@thesvg/ui-react";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { DEPLOYMENT_PHASES as PHASES } from "@/lib/constants";

function getPhaseIndex(status: string): number {
  switch (status) {
    case "queued":
    case "cloning":
      return 0;
    case "installing":
      return 1;
    case "building":
      return 2;
    case "awaiting_payment":
    case "verifying_payment":
    case "expired":
      return 3;
    case "provisioning_canister":
    case "uploading_assets":
    case "committing":
      return 4;
    case "live":
      return 5;
    default:
      return 2;
  }
}

export function PipelineSteps({ status }: { status: string }) {
  const activePhaseIdx = getPhaseIndex(status);
  const isTerminalFail = status === "failed" || status === "cancelled";

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center lg:gap-1.5">
          {PHASES.map((phase, idx) => {
            const isDone = status === "live" || idx < activePhaseIdx;
            const isCurrent = status !== "live" && !isTerminalFail && idx === activePhaseIdx;

            return (
              <div key={phase.id} className="contents lg:flex lg:flex-1 lg:items-center lg:gap-1.5">
                <div
                  className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    isDone
                      ? "border-border bg-muted/40 text-foreground"
                      : isCurrent
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border/70 text-muted-foreground"
                  }`}
                >
                  {isDone ? (
                    <CircleCheckGlassIcon className="h-4 w-4 shrink-0 text-success" />
                  ) : isCurrent ? (
                    <Spinner className="h-4 w-4 shrink-0" />
                  ) : (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-current text-[10px]">
                      {idx + 1}
                    </span>
                  )}
                  <span className="truncate">{phase.label}</span>
                </div>
                {idx < PHASES.length - 1 ? (
                  <div
                    aria-hidden="true"
                    className={`hidden h-px w-3 shrink-0 lg:block ${
                      isDone ? "bg-success/50" : "bg-border"
                    }`}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
