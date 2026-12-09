"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/ui/sonner";
import { formatE8s, safeCopyToClipboard } from "@/lib/utils";
import {
  cancelDeploymentById,
  getDeploymentDetail,
  triggerProjectRedeploy,
  verifyDeploymentPayment,
  type CanisterDetail,
  type DeploymentDetail,
  type LogLine,
  type PaymentIntentDetail,
  type ProjectSummary,
} from "@/services/deployments/deploymentService";

export function useDeploymentDetail(deploymentId: string) {
  const router = useRouter();
  const [deployment, setDeployment] = useState<DeploymentDetail | null>(null);
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentDetail | null>(null);
  const [canister, setCanister] = useState<CanisterDetail | null>(null);
  const [operatorCyclesTc, setOperatorCyclesTc] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [verifying, setVerifying] = useState(false);
  const [redeploying, setRedeploying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(1800);

  const fetchDeployment = useCallback(async () => {
    try {
      const data = await getDeploymentDetail(deploymentId);
      if (data.ok && data.deployment) {
        setDeployment(data.deployment);
        if (data.project) setProject(data.project);
        setPaymentIntent(data.paymentIntent ?? null);
        setCanister(data.canister ?? null);
        if (data.operatorCyclesTc !== undefined) setOperatorCyclesTc(data.operatorCyclesTc);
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
    const interval = setInterval(() => void fetchDeployment(), 2000);
    return () => clearInterval(interval);
  }, [fetchDeployment, isTerminal]);

  useEffect(() => {
    const es = new EventSource(`/api/deployments/${deploymentId}/logs?stream=1`);
    es.addEventListener("log", (event) => {
      try {
        const line = JSON.parse((event as MessageEvent).data) as LogLine;
        setLogs((prev) => (prev.some((l) => l.seq === line.seq) ? prev : [...prev, line]));
      } catch {
        // ignore parse error
      }
    });
    es.addEventListener("status", () => void fetchDeployment());
    if (isTerminal) {
      const closeTimer = setTimeout(() => es.close(), 1500);
      return () => {
        clearTimeout(closeTimer);
        es.close();
      };
    }
    return () => es.close();
  }, [deploymentId, fetchDeployment, isTerminal]);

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
    async (opts?: { useOperatorCycles?: boolean; silent?: boolean }) => {
      setVerifying(true);
      try {
        const data = await verifyDeploymentPayment(
          deploymentId,
          Boolean(opts?.useOperatorCycles)
        );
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

  useEffect(() => {
    if (deployment?.status !== "awaiting_payment") return;
    const poll = setInterval(() => void verifyPayment({ silent: true }), 3000);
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
      const data = await triggerProjectRedeploy(project.id, deployment?.branch ?? "main");
      toast.success("Redeployment started! Streaming live logs...");
      router.push(`/deployments/${data.deploymentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Redeploy failed");
    } finally {
      setRedeploying(false);
    }
  };

  const handleCancelDeployment = async () => {
    setCancelling(true);
    try {
      await cancelDeploymentById(deploymentId);
      toast.success("Deployment cancelled");
      await fetchDeployment();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setCancelling(false);
    }
  };

  return {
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
  };
}
