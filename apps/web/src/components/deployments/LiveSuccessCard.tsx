"use client";

import Link from "next/link";
import {
  CircleCheckGlassIcon,
  CopyGlassIcon,
  ExternalLinkGlassIcon,
  GlobeGlassIcon,
  RotateCcwGlassIcon,
} from "@thesvg/ui-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCycles, formatDuration } from "@/lib/utils";
import type {
  CanisterDetail,
  DeploymentDetail,
  PaymentIntentDetail,
  ProjectSummary,
} from "@/services/deployments/deploymentService";

interface LiveSuccessCardProps {
  deployment: DeploymentDetail;
  project: ProjectSummary | null;
  canister: CanisterDetail | null;
  paymentIntent: PaymentIntentDetail | null;
  onCopy: (text: string, label: string) => void;
}

export function LiveSuccessCard({
  deployment,
  project,
  canister,
  paymentIntent,
  onCopy,
}: LiveSuccessCardProps) {
  const isBackendOnly = project?.deployTarget === "backend";
  const isFullstack = project?.deployTarget === "fullstack";

  return (
    <Card className="border-success/40 bg-success/5">
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-xl text-success">
              <CircleCheckGlassIcon className="h-6 w-6" />
              Deployed 100% On-Chain!
            </CardTitle>
            <CardDescription>
              {isBackendOnly
                ? "Your Motoko canister WASM is installed and running on the Internet Computer."
                : isFullstack
                  ? "Your frontend Asset Canister and Motoko backend canister are live on the Internet Computer."
                  : "Your static bundle is committed to an ICP Asset Canister and live globally."}
            </CardDescription>
          </div>
          {deployment.liveUrl ? (
            <div className="flex items-center gap-2">
              <a href={deployment.liveUrl} target="_blank" rel="noreferrer">
                <Button>
                  Visit Live Site
                  <ExternalLinkGlassIcon className="h-4 w-4" />
                </Button>
              </a>
              <Button variant="outline" onClick={() => onCopy(deployment.liveUrl!, "Live URL")}>
                <CopyGlassIcon className="h-4 w-4" />
              </Button>
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {deployment.liveUrl ? (
          <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-background px-3.5 py-2.5 text-sm font-mono">
            <GlobeGlassIcon className="h-4 w-4 text-success shrink-0" />
            <a
              href={deployment.liveUrl}
              target="_blank"
              rel="noreferrer"
              className="truncate text-success hover:underline"
            >
              {deployment.liveUrl}
            </a>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-muted-foreground">Canister ID</p>
            <p className="mt-1 font-mono font-semibold truncate">{canister?.canisterId ?? "—"}</p>
          </div>
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-muted-foreground">Cycles Funded</p>
            <p className="mt-1 font-semibold">
              {canister?.cyclesBalance
                ? formatCycles(canister.cyclesBalance)
                : paymentIntent
                  ? formatCycles(paymentIntent.cyclesQuoted)
                  : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-muted-foreground">Payment Receipt</p>
            <p className="mt-1 font-semibold">
              {paymentIntent ? `${paymentIntent.paidIcp} ICP` : "Rollback / Pre-funded"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-muted-foreground">Build Duration</p>
            <p className="mt-1 font-semibold">
              {formatDuration(deployment.durationMs)} •{" "}
              {isBackendOnly ? "Motoko WASM" : `${deployment.assetCount} files`}
            </p>
          </div>
        </div>

        {project ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {!isBackendOnly ? (
              <Link href={`/projects/${project.id}?tab=domains`}>
                <Button variant="outline" size="sm">
                  <GlobeGlassIcon className="h-3.5 w-3.5" />
                  Add Custom Domain
                </Button>
              </Link>
            ) : null}
            <Link href={`/projects/${project.id}?tab=deployments`}>
              <Button variant="outline" size="sm">
                <RotateCcwGlassIcon className="h-3.5 w-3.5" />
                History &amp; Rollback
              </Button>
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
