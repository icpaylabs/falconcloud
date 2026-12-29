export interface DeploymentDetail {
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

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  repoUrl: string;
  framework: string;
  deployTarget?: "fullstack" | "frontend" | "backend";
}

export interface PaymentIntentDetail {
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
  deployTarget?: "fullstack" | "frontend" | "backend";
  quoteBreakdown?: string;
  qrPayload: string;
}

export interface CanisterDetail {
  canisterId: string;
  network: string;
  cyclesBalance: string;
}

export interface LogLine {
  id?: number;
  seq: number;
  phase: string;
  level: string;
  message: string;
  createdAt: string;
}

export interface DeploymentResponse {
  ok: boolean;
  deployment?: DeploymentDetail;
  project?: ProjectSummary;
  paymentIntent?: PaymentIntentDetail | null;
  canister?: CanisterDetail | null;
  operatorCyclesTc?: string | null;
}

export async function getDeploymentDetail(deploymentId: string): Promise<DeploymentResponse> {
  const res = await fetch(`/api/deployments/${deploymentId}`, { cache: "no-store" });
  return (await res.json()) as DeploymentResponse;
}

export async function verifyDeploymentPayment(
  deploymentId: string,
  useOperatorCycles: boolean
): Promise<{
  ok: boolean;
  verified?: boolean;
  status?: string;
  remainingE8s?: string;
  error?: string;
}> {
  const res = await fetch(`/api/deployments/${deploymentId}/verify-payment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ useOperatorCycles }),
  });
  return (await res.json()) as {
    ok: boolean;
    verified?: boolean;
    status?: string;
    remainingE8s?: string;
    error?: string;
  };
}

export async function triggerProjectRedeploy(
  projectId: string,
  branch: string
): Promise<{ ok: boolean; deploymentId?: string; error?: string }> {
  const res = await fetch(`/api/projects/${projectId}/deploy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ branch }),
  });
  const data = (await res.json()) as { ok: boolean; deploymentId?: string; error?: string };
  if (!res.ok || !data.ok || !data.deploymentId) {
    throw new Error(data.error ?? "Failed to trigger redeploy");
  }
  return data;
}

export async function cancelDeploymentById(deploymentId: string): Promise<void> {
  const res = await fetch(`/api/deployments/${deploymentId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "cancel" }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? "Failed to cancel deployment");
  }
}
