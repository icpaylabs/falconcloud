export interface ProjectRecord {
  id: string;
  name: string;
  slug: string;
  repoUrl: string;
  branch: string;
  rootDir: string;
  deployTarget?: "fullstack" | "frontend" | "backend";
  framework: string;
  packageManager: string;
  installCmd: string;
  buildCmd: string;
  outputDir: string;
  backendDir?: string;
  backendCanisterName?: string;
}

export interface DeploymentRow {
  id: string;
  commitSha: string | null;
  branch: string;
  status: string;
  assetCount: number;
  totalBytes: number;
  manifestHash: string | null;
  durationMs: number | null;
  liveUrl: string | null;
  createdAt: string;
}

export interface CanisterRow {
  id: string;
  canisterId: string;
  canisterType: string;
  network: string;
  cyclesBalance: string;
}

export interface DomainRow {
  id: string;
  hostname: string;
  verificationToken: string;
  sslStatus: string;
}

export interface MaskedEnvRow {
  id: string;
  key: string;
  maskedValue: string;
  isPublicPrefix: boolean;
}

export interface EnvFinding {
  key: string;
  severity: "critical" | "warning";
  reason: string;
}

export interface CanisterRuntimeInfo {
  status: string;
  memorySize: string | null;
  moduleHash?: string | null;
  controllers?: string[];
  snapshots?: Array<{ id: string; raw: string }>;
  logs?: string | null;
}

export interface DomainDiagnostic {
  checks?: {
    txtCanisterId?: { ok: boolean; expected: string };
    cnameAcme?: { ok: boolean; expected: string };
    routing?: { ok: boolean; expected: string };
    wellKnownIcDomains?: { ok: boolean };
  };
  boundaryMessage?: string;
}

export type CanisterManageAction =
  | "status"
  | "stop"
  | "start"
  | "topup"
  | "delete"
  | "add_controller"
  | "remove_controller"
  | "logs"
  | "snapshot_list"
  | "snapshot_create"
  | "snapshot_restore"
  | "snapshot_delete";

export async function fetchProjectBundle(projectId: string) {
  const [pRes, eRes] = await Promise.all([
    fetch(`/api/projects/${projectId}`),
    fetch(`/api/projects/${projectId}/env`),
  ]);
  const pData = (await pRes.json()) as {
    ok: boolean;
    project?: ProjectRecord;
    deployments?: DeploymentRow[];
    canisters?: CanisterRow[];
    domains?: DomainRow[];
  };
  const eData = (await eRes.json()) as {
    ok: boolean;
    envVars?: MaskedEnvRow[];
    findings?: EnvFinding[];
  };
  return { pData, eData };
}

export async function postProjectDeploy(projectId: string): Promise<string> {
  const res = await fetch(`/api/projects/${projectId}/deploy`, { method: "POST" });
  const data = (await res.json()) as { ok: boolean; deploymentId?: string; error?: string };
  if (!res.ok || !data.ok || !data.deploymentId) {
    throw new Error(data.error ?? "Failed to start redeploy");
  }
  return data.deploymentId;
}

export async function postDeploymentRollback(deploymentId: string): Promise<string> {
  const res = await fetch(`/api/deployments/${deploymentId}/rollback`, { method: "POST" });
  const data = (await res.json()) as { ok: boolean; deploymentId?: string; error?: string };
  if (!res.ok || !data.ok || !data.deploymentId) {
    throw new Error(data.error ?? "Rollback failed");
  }
  return data.deploymentId;
}

export async function saveProjectRawEnv(projectId: string, rawEnv: string) {
  const res = await fetch(`/api/projects/${projectId}/env`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rawEnv }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to save env vars");
}

export async function deleteProjectEnvVar(projectId: string, envId: string) {
  await fetch(`/api/projects/${projectId}/env?envId=${envId}`, { method: "DELETE" });
}

export async function addProjectDomain(projectId: string, hostname: string) {
  const res = await fetch(`/api/projects/${projectId}/domains`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hostname }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to add domain");
}

export async function patchProjectDomain(
  projectId: string,
  domainId: string,
  action: "sync_well_known" | "check_dns" | "validate" | "register" | "status"
) {
  const res = await fetch(`/api/projects/${projectId}/domains`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ domainId, action }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    allReady?: boolean;
    checks?: DomainDiagnostic["checks"];
    boundaryResponse?: {
      status?: string;
      message?: string;
      data?: { validation_status?: string; registration_status?: string };
    };
  };
  if (!res.ok && !data.boundaryResponse) {
    throw new Error(data.error ?? `Domain ${action} failed`);
  }
  return data;
}

export async function deleteProjectDomain(projectId: string, domainId: string) {
  await fetch(`/api/projects/${projectId}/domains?domainId=${domainId}`, { method: "DELETE" });
}

export async function postCanisterAction(
  projectId: string,
  payload: {
    action: CanisterManageAction;
    canisterId: string;
    cyclesAmount?: string;
    controllerPrincipal?: string;
    snapshotId?: string;
  }
) {
  const res = await fetch(`/api/projects/${projectId}/canister`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    status?: string;
    cyclesBalance?: string | null;
    reclaimedCycles?: string | null;
    memorySize?: string | null;
    moduleHash?: string | null;
    controllers?: string[];
    snapshots?: Array<{ id: string; raw: string }>;
    logs?: string | null;
  };
  if (!res.ok || !data.ok) throw new Error(data.error ?? `Canister ${payload.action} failed`);
  return data;
}

export async function patchProjectSettings(
  projectId: string,
  settings: {
    branch: string;
    rootDir: string;
    deployTarget?: "fullstack" | "frontend" | "backend";
    installCmd: string;
    buildCmd: string;
    outputDir: string;
    backendDir?: string;
    backendCanisterName?: string;
  }
) {
  const res = await fetch(`/api/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to update project");
}

export async function deleteProjectById(projectId: string, deleteCanister: boolean) {
  const res = await fetch(
    `/api/projects/${projectId}?deleteCanister=${deleteCanister ? "true" : "false"}`,
    { method: "DELETE" }
  );
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to delete project");
}

export async function deleteDeploymentById(deploymentId: string) {
  const res = await fetch(`/api/deployments/${deploymentId}`, {
    method: "DELETE",
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to delete deployment");
}
