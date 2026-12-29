"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  CircleAlertGlassIcon,
  RefreshCwGlassIcon,
  XGlassIcon,
} from "@thesvg/ui-react";
import { LiveLogsCard } from "@/components/deployments/LiveLogsCard";
import { LiveSuccessCard } from "@/components/deployments/LiveSuccessCard";
import { PaymentCheckoutCard } from "@/components/deployments/PaymentCheckoutCard";
import { PipelineSteps } from "@/components/deployments/PipelineSteps";
import { StatusBadge } from "@/components/status-badge";
import { AlertConfirmation } from "@/components/ui/alert-confirmation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useDeploymentDetail } from "@/hooks/deployments/useDeploymentDetail";

export default function DeploymentDetailPage() {
  const params = useParams<{ id: string }>();
  const deploymentId = params.id;
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [confirmRedeployOpen, setConfirmRedeployOpen] = useState(false);

  const {
    deployment,
    project,
    paymentIntent,
    canister,
    operatorCyclesTc,
    logs,
    verifying,
    redeploying,
    cancelling,
    copiedLogs,
    remainingSec,
    verifyPayment,
    copyText,
    handleRedeploy,
    handleCancelDeployment,
  } = useDeploymentDetail(deploymentId);

  const isBuildingCancellable = Boolean(
    deployment &&
      ["queued", "cloning", "installing", "building"].includes(deployment.status)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              {project?.name ?? "Deployment"}
            </h1>
            {deployment ? <StatusBadge status={deployment.status} /> : null}
          </div>
          <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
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
              <Button size="sm" onClick={() => setConfirmRedeployOpen(true)} disabled={redeploying}>
                {redeploying ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <RefreshCwGlassIcon data-icon="inline-start" />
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

      <PipelineSteps status={deployment?.status ?? "queued"} />

      {deployment?.status === "failed" ? (
        <Card className="border-destructive/40 bg-destructive/10">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-destructive">
                  <CircleAlertGlassIcon className="h-5 w-5" />
                  Deployment Failed
                </CardTitle>
                <CardDescription className="font-mono text-xs text-destructive/90">
                  {deployment.errorSummary ?? "Check the terminal logs below for details."}
                </CardDescription>
              </div>
              {project ? (
                <Button size="sm" onClick={() => setConfirmRedeployOpen(true)} disabled={redeploying}>
                  {redeploying ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <RefreshCwGlassIcon data-icon="inline-start" />
                  )}
                  Retry / Redeploy
                </Button>
              ) : null}
            </div>
          </CardHeader>
        </Card>
      ) : null}

      {(deployment?.status === "awaiting_payment" ||
        deployment?.status === "verifying_payment") &&
      paymentIntent ? (
        <PaymentCheckoutCard
          deployment={deployment}
          paymentIntent={paymentIntent}
          remainingSec={remainingSec}
          operatorCyclesTc={operatorCyclesTc}
          verifying={verifying}
          cancelling={cancelling}
          onVerify={(opts) => void verifyPayment(opts)}
          onCancelClick={() => setConfirmCancelOpen(true)}
          onCopy={(text, label) => void copyText(text, label)}
        />
      ) : null}

      {deployment?.status === "live" ? (
        <LiveSuccessCard
          deployment={deployment}
          project={project}
          canister={canister}
          paymentIntent={paymentIntent}
          onCopy={(text, label) => void copyText(text, label)}
        />
      ) : null}

      <LiveLogsCard
        logs={logs}
        copiedLogs={copiedLogs}
        onCopyLogs={(text) => void copyText(text, "Logs")}
      />

      <AlertConfirmation
        open={confirmCancelOpen}
        onOpenChange={(open) => {
          if (!open && !cancelling) setConfirmCancelOpen(false);
        }}
        title="Cancel this deployment?"
        description={`This cancels deployment ${deploymentId} and expires its pending ICP payment quote. You can redeploy anytime.`}
        confirmLabel={cancelling ? "Cancelling..." : "Confirm Cancel"}
        cancelLabel="Keep Running"
        destructive
        busy={cancelling}
        onConfirm={async () => {
          await handleCancelDeployment();
          setConfirmCancelOpen(false);
        }}
      />

      <AlertConfirmation
        open={confirmRedeployOpen}
        onOpenChange={(open) => {
          if (!open && !redeploying) setConfirmRedeployOpen(false);
        }}
        title={`Redeploy ${project?.name ?? "Project"}?`}
        description={`Starts a fresh build from branch "${deployment?.branch ?? "main"}" and prepares a new on-chain deployment.`}
        confirmLabel={redeploying ? "Starting..." : "Confirm Redeploy"}
        busy={redeploying}
        onConfirm={async () => {
          await handleRedeploy();
          setConfirmRedeployOpen(false);
        }}
      />
    </div>
  );
}
