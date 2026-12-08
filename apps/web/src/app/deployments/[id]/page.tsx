"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CircleAlertGlassIcon,
  CircleCheckGlassIcon,
  ClockGlassIcon,
  CopyGlassIcon,
  ExternalLinkGlassIcon,
  GlobeGlassIcon,
  LoaderCircleGlassIcon,
  RefreshCwGlassIcon,
  RotateCcwGlassIcon,
  ShieldCheckGlassIcon,
  TerminalGlassIcon,
  WalletBalanceGlassIcon,
  XGlassIcon,
} from "@thesvg/ui-react";
import { toast } from "@/components/ui/sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyIconIndicator } from "@/components/ui/copy-button";
import { Spinner } from "@/components/ui/spinner";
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
import { QrCode } from "@/components/qr-code";
import { StatusBadge } from "@/components/status-badge";
import { DEPLOYMENT_PHASES as PHASES } from "@/lib/constants";
import { formatBytes, formatCycles, formatDuration, formatE8s, safeCopyToClipboard } from "@/lib/utils";

interface DeploymentDetail {
  id: string;
  projectId: string;
  commitSha: string | null;
  branch: string;
  status: string;
  assetCount: number;
  totalBytes: number;
  manifestHash: string | null;
  durationMs: number | null;
  liveUrl: string | null;
  errorSummary: string | null;
  createdAt: string;
  completedAt: string | null;
}

interface ProjectDetail {
  id: string;
  name: string;
  slug: string;
  repoUrl: string;
  framework: string;
}

interface PaymentIntentDetail {
  id: string;
  subaccountHex: string;
  accountIdHex: string;
  expectedE8s: string;
  expectedIcp: string;
  paidE8s: string;
  paidIcp: string;
  cyclesQuoted: string;
  status: string;
  expiresAt: string;
  paidAt: string | null;
  operatorPrincipal: string;
  ledgerCanisterId: string;
  qrPayload: string;
}

interface CanisterDetail {
  canisterId: string;
  network: string;
  cyclesBalance: string;
}

interface LogLine {
  id?: number;
  seq: number;
  phase: string;
  level: string;
  message: string;
  createdAt: string;
}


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

export default function DeploymentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const deploymentId = params.id;

  const [deployment, setDeployment] = useState<DeploymentDetail | null>(null);
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentDetail | null>(
    null
  );
  const [canister, setCanister] = useState<CanisterDetail | null>(null);
  const [operatorCyclesTc, setOperatorCyclesTc] = useState<string | null>(null);

  const [logs, setLogs] = useState<LogLine[]>([]);
  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [autoScroll, setAutoScroll] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [redeploying, setRedeploying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(1800);

  const logEndRef = useRef<HTMLDivElement | null>(null);

  const fetchDeployment = useCallback(async () => {
    try {
      const res = await fetch(`/api/deployments/${deploymentId}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok: boolean;
        deployment?: DeploymentDetail;
        project?: ProjectDetail;
        paymentIntent?: PaymentIntentDetail | null;
        canister?: CanisterDetail | null;
        operatorCyclesTc?: string | null;
        allowTestPayment?: boolean;
      };
      if (data.ok && data.deployment) {
        setDeployment(data.deployment);
        if (data.project) setProject(data.project);
        setPaymentIntent(data.paymentIntent ?? null);
        setCanister(data.canister ?? null);
        if (data.operatorCyclesTc !== undefined) {
          setOperatorCyclesTc(data.operatorCyclesTc);
        }
      }
    } catch {
      // ignore transient poll errors
    }
  }, [deploymentId]);

  const isTerminal =
    deployment?.status === "live" ||
    deployment?.status === "failed" ||
    deployment?.status === "cancelled";

  useEffect(() => {
    void fetchDeployment();
  }, [fetchDeployment]);

  useEffect(() => {
    if (isTerminal) return;
    const interval = setInterval(() => {
      void fetchDeployment();
    }, 2000);
    return () => clearInterval(interval);
  }, [fetchDeployment, isTerminal]);

  // SSE live log stream (stops once deployment reaches a terminal state)
  useEffect(() => {
    const es = new EventSource(`/api/deployments/${deploymentId}/logs?stream=1`);
    es.addEventListener("log", (event) => {
      try {
        const line = JSON.parse((event as MessageEvent).data) as LogLine;
        setLogs((prev) => {
          if (prev.some((l) => l.seq === line.seq)) return prev;
          return [...prev, line];
        });
      } catch {
        // ignore parse error
      }
    });
    es.addEventListener("status", () => {
      void fetchDeployment();
    });
    if (isTerminal) {
      const closeTimer = setTimeout(() => es.close(), 1500);
      return () => {
        clearTimeout(closeTimer);
        es.close();
      };
    }
    return () => {
      es.close();
    };
  }, [deploymentId, fetchDeployment, isTerminal]);

  useEffect(() => {
    if (autoScroll && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, autoScroll]);

  // Countdown timer for ICP payment
  useEffect(() => {
    if (!paymentIntent?.expiresAt) return;
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(paymentIntent.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSec(diff);
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [paymentIntent?.expiresAt]);

  const verifyPayment = useCallback(
    async (opts?: {
      useOperatorCycles?: boolean;
      silent?: boolean;
    }) => {
      setVerifying(true);
      try {
        const res = await fetch(
          `/api/deployments/${deploymentId}/verify-payment`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              useOperatorCycles: Boolean(opts?.useOperatorCycles),
            }),
          }
        );
        const data = (await res.json()) as {
          ok: boolean;
          verified?: boolean;
          status?: string;
          remainingE8s?: string;
          error?: string;
        };
        if (data.verified) {
          toast.success("ICP payment verified! Auto-continuing on-chain deploy...");
          await fetchDeployment();
        } else if (!opts?.silent) {
          if (data.error) {
            toast.error(data.error);
          } else {
            toast.info(
              `Payment not yet detected on ICP Ledger. Remaining: ${formatE8s(
                data.remainingE8s ?? "0"
              )} ICP`
            );
          }
        }
      } catch (err) {
        if (!opts?.silent) {
          toast.error(err instanceof Error ? err.message : "Verification failed");
        }
      } finally {
        setVerifying(false);
      }
    },
    [deploymentId, fetchDeployment]
  );

  // Automatic 3-second ledger polling while awaiting_payment
  useEffect(() => {
    if (deployment?.status !== "awaiting_payment") return;
    const poll = setInterval(() => {
      void verifyPayment({ silent: true });
    }, 3000);
    return () => clearInterval(poll);
  }, [deployment?.status, verifyPayment]);

  const copyText = async (text: string, label: string) => {
    const ok = await safeCopyToClipboard(text);
    if (ok) {
      toast.success(`Successfully copied ${label}`);
      if (label === "Logs") {
        setCopiedLogs(true);
        setTimeout(() => setCopiedLogs(false), 2000);
      }
    } else {
      toast.error(`Failed to copy ${label}`);
    }
  };

  const handleRedeploy = async () => {
    if (!project) return;
    setRedeploying(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/deploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch: deployment?.branch ?? "main" }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        deploymentId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.deploymentId) {
        throw new Error(data.error ?? "Failed to trigger redeploy");
      }
      toast.success("Redeployment started! Streaming live logs...");
      router.push(`/deployments/${data.deploymentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Redeploy failed");
    } finally {
      setRedeploying(false);
    }
  };

  const filteredLogs = useMemo(() => {
    if (phaseFilter === "all") return logs;
    return logs.filter((l) => l.phase === phaseFilter);
  }, [logs, phaseFilter]);

  const activePhaseIdx = getPhaseIndex(deployment?.status ?? "queued");
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  const isBuildingCancellable = Boolean(
    deployment &&
      ["queued", "cloning", "installing", "building"].includes(
        deployment.status
      )
  );

  const handleCancelDeployment = async () => {
    setCancelling(true);
    try {
      const res = await fetch(`/api/deployments/${deploymentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to cancel deployment");
      }
      toast.success("Deployment cancelled");
      await fetchDeployment();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setCancelling(false);
      setConfirmCancelOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight">
              {project?.name ?? "Deployment"}
            </h1>
            {deployment ? <StatusBadge status={deployment.status} /> : null}
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono">
            <span>{deploymentId}</span>
            {deployment?.commitSha ? <span>commit {deployment.commitSha}</span> : null}
            {deployment?.branch ? <span>branch {deployment.branch}</span> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isBuildingCancellable ? (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={cancelling}
              onClick={() => setConfirmCancelOpen(true)}
            >
              {cancelling ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Cancelling...
                </>
              ) : (
                <>
                  <XGlassIcon className="h-3.5 w-3.5" />
                  Cancel
                </>
              )}
            </Button>
          ) : null}
          {project ? (
            <>
              <Button
                
                size="sm"
                onClick={() => void handleRedeploy()}
                disabled={redeploying}
              >
                {redeploying ? (
                  <LoaderCircleGlassIcon className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCwGlassIcon className="h-3.5 w-3.5" />
                )}
                Redeploy
              </Button>
              <Link href={`/projects/${project.id}`}>
                <Button variant="outline" size="sm">
                  Project Settings
                </Button>
              </Link>
            </>
          ) : null}
          <Link href="/deploy/new">
            <Button variant="secondary" size="sm">
              New Deploy
            </Button>
          </Link>
        </div>
      </div>

      {/* 6-Phase Real-Time Stepper */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center lg:gap-1.5">
            {PHASES.map((phase, idx) => {
              const isDone =
                deployment?.status === "live" || idx < activePhaseIdx;
              const isCurrent =
                deployment?.status !== "live" &&
                deployment?.status !== "failed" &&
                deployment?.status !== "cancelled" &&
                idx === activePhaseIdx;

              return (
                <div
                  key={phase.id}
                  className="contents lg:flex lg:flex-1 lg:items-center lg:gap-1.5"
                >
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

      {/* Error Alert */}
      {deployment?.status === "failed" ? (
        <Card className="border-destructive/40 bg-destructive/10">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-destructive">
                  <CircleAlertGlassIcon className="h-5 w-5" />
                  Deployment Failed
                </CardTitle>
                <CardDescription className="text-destructive/90 font-mono text-xs">
                  {deployment.errorSummary ?? "Check the terminal logs below for details."}
                </CardDescription>
              </div>
              {project ? (
                <Button
                  
                  size="sm"
                  onClick={() => void handleRedeploy()}
                  disabled={redeploying}
                >
                  {redeploying ? (
                    <LoaderCircleGlassIcon className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCwGlassIcon className="h-3.5 w-3.5" />
                  )}
                  Retry / Redeploy
                </Button>
              ) : null}
            </div>
          </CardHeader>
        </Card>
      ) : null}

      {/* ICP QR Payment Gate */}
      {(deployment?.status === "awaiting_payment" ||
        deployment?.status === "verifying_payment") &&
      paymentIntent ? (
        <Card className="border-primary/40 shadow-sm">
          <CardHeader>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <WalletBalanceGlassIcon className="h-5 w-5 text-primary" />
                  Fund On-Chain Deployment with ICP
                </CardTitle>
                <CardDescription>
                  Send the exact ICP amount below to fund your ICP Asset Canister
                  and cycles. Upload continues automatically once confirmed on
                  the ICP Ledger.
                </CardDescription>
              </div>
              <Badge variant="outline" className="self-start sm:self-center">
                <ClockGlassIcon className="h-3.5 w-3.5" />
                Expires in {mm}:{ss}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-[230px_1fr] md:items-center">
            <QrCode value={paymentIntent.qrPayload} />

            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Exact ICP Amount</p>
                  <p className="text-2xl font-bold tracking-tight text-primary">
                    {paymentIntent.expectedIcp} ICP
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    {paymentIntent.expectedE8s} e8s
                  </p>
                </div>
                <HoverCard>
                  <HoverCardTrigger
                    render={
                      <div className="cursor-help rounded-lg border border-border bg-muted/40 p-3 transition-colors hover:border-primary/40" />
                    }
                  >
                    <p className="text-xs text-muted-foreground">Cycles Quoted</p>
                    <p className="text-2xl font-bold tracking-tight">
                      {formatCycles(paymentIntent.cyclesQuoted)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {deployment.assetCount} files •{" "}
                      {formatBytes(deployment.totalBytes)}
                    </p>
                  </HoverCardTrigger>
                  <HoverCardContent className="w-72 text-xs">
                    <p className="font-semibold text-foreground">
                      Live CMC Cycle Conversion
                    </p>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">
                      Quoted dynamically from the Internet Computer Cycles
                      Minting Canister (CMC) based on your bundle size and
                      initial canister creation reserve.
                    </p>
                  </HoverCardContent>
                </HoverCard>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <span className="text-muted-foreground">
                    Unique ICP Account ID (Recommended)
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="flex-1 truncate rounded-md border border-border bg-muted px-2.5 py-1.5 font-mono">
                      {paymentIntent.accountIdHex}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        copyText(paymentIntent.accountIdHex, "Account ID")
                      }
                    >
                      <CopyGlassIcon className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <span className="text-muted-foreground">ICRC-1 Principal</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <code className="flex-1 truncate rounded-md border border-border bg-muted px-2 py-1 font-mono">
                        {paymentIntent.operatorPrincipal}
                      </code>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          copyText(paymentIntent.operatorPrincipal, "Principal")
                        }
                      >
                        <CopyGlassIcon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">
                      Unique 32-Byte Subaccount
                    </span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <code className="flex-1 truncate rounded-md border border-border bg-muted px-2 py-1 font-mono">
                        {paymentIntent.subaccountHex}
                      </code>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          copyText(paymentIntent.subaccountHex, "Subaccount")
                        }
                      >
                        <CopyGlassIcon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  onClick={() => void verifyPayment()}
                  disabled={verifying || cancelling}
                >
                  {verifying ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <ShieldCheckGlassIcon className="h-4 w-4" />
                      Verify Payment
                    </>
                  )}
                </Button>

                <HoverCard>
                  <HoverCardTrigger
                    render={
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void verifyPayment({ useOperatorCycles: true })
                        }
                        disabled={verifying || cancelling}
                      />
                    }
                  >
                    <GlobeGlassIcon className="h-4 w-4 text-success" />
                    <span>Operator Deploy</span>
                    {operatorCyclesTc ? (
                      <Badge
                        variant="outline"
                        className="ml-0.5 h-5 px-1.5 font-mono text-[10px] text-success"
                      >
                        {operatorCyclesTc} TC
                      </Badge>
                    ) : null}
                  </HoverCardTrigger>
                  <HoverCardContent className="w-72 text-xs">
                    <p className="font-semibold text-foreground">
                      Deploy Using Operator Cycles Balance
                    </p>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      Skips waiting for external ICP transfer and deploys
                      directly to <code className="font-mono">.icp0.io</code>{" "}
                      using your configured <code className="font-mono">icp-cli</code>{" "}
                      operator Cycles Ledger balance
                      {operatorCyclesTc ? ` (${operatorCyclesTc} TC available)` : ""}.
                    </p>
                  </HoverCardContent>
                </HoverCard>

                <Button
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  disabled={cancelling}
                  onClick={() => setConfirmCancelOpen(true)}
                >
                  {cancelling ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Cancelling...
                    </>
                  ) : (
                    <>
                      <XGlassIcon className="h-4 w-4" />
                      Cancel
                    </>
                  )}
                </Button>

                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <RefreshCwGlassIcon className="h-3.5 w-3.5 animate-spin text-primary" />
                  Auto-polling ICP Ledger every 3s
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Success Celebration Card */}
      {deployment?.status === "live" ? (
        <Card className="border-success/40 bg-success/5">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-xl text-success">
                  <CircleCheckGlassIcon className="h-6 w-6" />
                  Deployed 100% On-Chain!
                </CardTitle>
                <CardDescription>
                  Your static bundle is committed to an ICP Asset Canister and
                  live globally.
                </CardDescription>
              </div>
              {deployment.liveUrl ? (
                <div className="flex items-center gap-2">
                  <a href={deployment.liveUrl} target="_blank" rel="noreferrer">
                    <Button >
                      Visit Live Site
                      <ExternalLinkGlassIcon className="h-4 w-4" />
                    </Button>
                  </a>
                  <Button
                    variant="outline"
                    onClick={() => copyText(deployment.liveUrl!, "Live URL")}
                  >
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
                <p className="mt-1 font-mono font-semibold truncate">
                  {canister?.canisterId ?? "—"}
                </p>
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
                  {deployment.assetCount} files
                </p>
              </div>
            </div>

            {project ? (
              <div className="flex flex-wrap gap-2 pt-1">
                <Link href={`/projects/${project.id}?tab=domains`}>
                  <Button variant="outline" size="sm">
                    <GlobeGlassIcon className="h-3.5 w-3.5" />
                    Add Custom Domain
                  </Button>
                </Link>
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
      ) : null}

      {/* Live Terminal Log Viewer */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2 text-sm">
              <TerminalGlassIcon className="h-4 w-4 text-primary" />
              Live Build &amp; On-Chain Upload Logs ({filteredLogs.length})
            </CardTitle>

            <div className="flex flex-wrap items-center gap-1.5">
              {["all", "cloning", "installing", "building", "uploading_assets"].map(
                (p) => (
                  <Button
                    key={p}
                    type="button"
                    size="sm"
                    variant={phaseFilter === p ? "default" : "secondary"}
                    onClick={() => setPhaseFilter(p)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {p === "all" ? "All" : p.replace("_", " ")}
                  </Button>
                )
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAutoScroll((v) => !v)}
              >
                Auto-scroll: {autoScroll ? "On" : "Off"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void copyText(
                    logs
                      .map((l) => `[${l.phase}] ${l.message}`)
                      .join("\n"),
                    "Logs"
                  )
                }
              >
                <CopyIconIndicator copied={copiedLogs} iconClassName="size-3.5" />
                {copiedLogs ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-80 overflow-y-auto rounded-lg border border-border bg-card p-4 font-mono text-xs leading-relaxed text-card-foreground">
            {filteredLogs.length === 0 ? (
              <p className="text-muted-foreground">Waiting for build runner logs...</p>
            ) : (
              filteredLogs.map((log) => (
                <div key={log.seq} className="flex gap-3 py-0.5">
                  <span className="w-8 shrink-0 text-right text-muted-foreground select-none">
                    {log.seq}
                  </span>
                  <span className="w-28 shrink-0 truncate text-primary">
                    [{log.phase}]
                  </span>
                  <span
                    className={
                      log.level === "error"
                        ? "text-destructive"
                        : log.level === "warn"
                          ? "text-warning"
                          : log.level === "success"
                            ? "text-success"
                            : "text-foreground"
                    }
                  >
                    {log.message}
                  </span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </CardContent>
      </Card>
      <AlertDialog
        open={confirmCancelOpen}
        onOpenChange={(open) => {
          if (!open && !cancelling) setConfirmCancelOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this deployment?</AlertDialogTitle>
            <AlertDialogDescription>
              This cancels deployment{" "}
              <span className="font-mono text-foreground">{deploymentId}</span>{" "}
              and expires its pending ICP payment quote. You can redeploy
              anytime.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>
              Keep Running
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={cancelling}
              onClick={() => void handleCancelDeployment()}
            >
              {cancelling ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Cancelling...
                </>
              ) : (
                "Confirm Cancel"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
