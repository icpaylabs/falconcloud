"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  CircleCheckGlassIcon,
  CopyGlassIcon,
  CpuGlassIcon,
  DownloadGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  ExternalLinkGlassIcon,
  GlobeGlassIcon,
  KeyGlassIcon,
  PauseGlassIcon,
  PlayGlassIcon,
  PlusGlassIcon,
  RefreshCwGlassIcon,
  RocketGlassIcon,
  RotateCcwGlassIcon,
  SaveGlassIcon,
  ShieldAlertGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import { toast } from "@/components/ui/sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { FrameworkBadge } from "@/components/framework-badge";
import { StatusBadge } from "@/components/status-badge";
import { formatBytes, formatCycles, formatDuration, parseSafeBigInt, safeCopyToClipboard } from "@/lib/utils";

interface ProjectRecord {
  id: string;
  name: string;
  slug: string;
  repoUrl: string;
  branch: string;
  rootDir: string;
  framework: string;
  packageManager: string;
  installCmd: string;
  buildCmd: string;
  outputDir: string;
}

interface DeploymentRow {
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

interface CanisterRow {
  id: string;
  canisterId: string;
  canisterType: string;
  network: string;
  cyclesBalance: string;
}

interface DomainRow {
  id: string;
  hostname: string;
  verificationToken: string;
  sslStatus: string;
}

interface MaskedEnvRow {
  id: string;
  key: string;
  maskedValue: string;
  isPublicPrefix: boolean;
}

interface EnvFinding {
  key: string;
  severity: "critical" | "warning";
  reason: string;
}

const VALID_TABS = [
  "deployments",
  "env",
  "domains",
  "canister",
  "settings",
] as const;

type ProjectTab = (typeof VALID_TABS)[number];

function isValidTab(val: string | null | undefined): val is ProjectTab {
  return VALID_TABS.includes(val as ProjectTab);
}

function ProjectDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const projectId = params.id;

  const [tab, setTab] = useState<ProjectTab>(() => {
    const qTab = searchParams.get("tab");
    return isValidTab(qTab) ? qTab : "deployments";
  });

  useEffect(() => {
    const syncFromHash = () => {
      const hashTab = window.location.hash.replace(/^#/, "");
      if (isValidTab(hashTab)) {
        setTab(hashTab);
      }
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const handleTabChange = (next: string) => {
    if (!isValidTab(next)) return;
    setTab(next);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}#${next}`
    );
  };
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [deployments, setDeployments] = useState<DeploymentRow[]>([]);
  const [canisters, setCanisters] = useState<CanisterRow[]>([]);
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [envVars, setEnvVars] = useState<MaskedEnvRow[]>([]);
  const [envFindings, setEnvFindings] = useState<EnvFinding[]>([]);

  const [rawEnvInput, setRawEnvInput] = useState("");
  const [revealEnv, setRevealEnv] = useState(false);
  const [newDomain, setNewDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [canisterRuntime, setCanisterRuntime] = useState<
    Record<
      string,
      {
        status: string;
        memorySize: string | null;
        moduleHash?: string | null;
        controllers?: string[];
        snapshots?: Array<{ id: string; raw: string }>;
        logs?: string | null;
      }
    >
  >({});
  const [controllerInput, setControllerInput] = useState("");
  const [topupCycles, setTopupCycles] = useState("1000000000000");
  const [deleteWithCanister, setDeleteWithCanister] = useState(true);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [domainDiagnostics, setDomainDiagnostics] = useState<
    Record<
      string,
      {
        checks?: {
          txtCanisterId?: { ok: boolean; expected: string };
          cnameAcme?: { ok: boolean; expected: string };
          routing?: { ok: boolean; expected: string };
          wellKnownIcDomains?: { ok: boolean };
        };
        boundaryMessage?: string;
      }
    >
  >({});
  const [settingsForm, setSettingsForm] = useState({
    branch: "main",
    rootDir: ".",
    installCmd: "npm install",
    buildCmd: "npm run build",
    outputDir: "dist",
  });

  const loadAll = useCallback(async () => {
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

    if (pData.ok && pData.project) {
      setProject(pData.project);
      setSettingsForm({
        branch: pData.project.branch,
        rootDir: pData.project.rootDir,
        installCmd: pData.project.installCmd,
        buildCmd: pData.project.buildCmd,
        outputDir: pData.project.outputDir,
      });
      setDeployments(pData.deployments ?? []);
      setCanisters(pData.canisters ?? []);
      setDomains(pData.domains ?? []);
    }
    if (eData.ok) {
      setEnvVars(eData.envVars ?? []);
      setEnvFindings(eData.findings ?? []);
    }
  }, [projectId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRedeploy = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/deploy`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        ok: boolean;
        deploymentId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.deploymentId) {
        throw new Error(data.error ?? "Failed to start redeploy");
      }
      toast.success("Redeployment started!");
      router.push(`/deployments/${data.deploymentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Redeploy failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (deploymentId: string) => {
    setBusy(true);
    setActiveAction(`rollback:${deploymentId}`);
    try {
      const res = await fetch(`/api/deployments/${deploymentId}/rollback`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        ok: boolean;
        deploymentId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.deploymentId) {
        throw new Error(data.error ?? "Rollback failed");
      }
      toast.success("1-click rollback started!");
      router.push(`/deployments/${data.deploymentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rollback failed");
    } finally {
      setBusy(false);
      setActiveAction(null);
    }
  };

  const handleSaveEnv = async () => {
    if (!rawEnvInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/env`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawEnv: rawEnvInput }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to save env vars");
      }
      setRawEnvInput("");
      toast.success("Encrypted .env variables saved");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEnv = async (envId: string) => {
    await fetch(`/api/projects/${projectId}/env?envId=${envId}`, {
      method: "DELETE",
    });
    toast.success("Variable deleted");
    await loadAll();
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostname: newDomain }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to add domain");
      }
      setNewDomain("");
      toast.success("Custom domain added! Configure DNS records below.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add domain");
    } finally {
      setBusy(false);
    }
  };

  const handleDomainAction = async (
    domainId: string,
    action: "sync_well_known" | "check_dns" | "validate" | "register" | "status"
  ) => {
    setBusy(true);
    setActiveAction(`domain:${domainId}:${action}`);
    try {
      const res = await fetch(`/api/projects/${projectId}/domains`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domainId, action }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        allReady?: boolean;
        checks?: {
          txtCanisterId?: { ok: boolean; expected: string };
          cnameAcme?: { ok: boolean; expected: string };
          routing?: { ok: boolean; expected: string };
          wellKnownIcDomains?: { ok: boolean };
        };
        boundaryResponse?: {
          status?: string;
          message?: string;
          data?: {
            validation_status?: string;
            registration_status?: string;
          };
        };
      };
      if (!res.ok && !data.boundaryResponse) {
        throw new Error(data.error ?? `Domain ${action} failed`);
      }

      if (action === "check_dns" && data.checks) {
        setDomainDiagnostics((prev) => ({
          ...prev,
          [domainId]: { ...prev[domainId], checks: data.checks },
        }));
        if (data.allReady) {
          toast.success("All DNS records & .well-known/ic-domains verified!");
        } else {
          toast.info("DNS check complete — inspect pending records below.");
        }
      } else if (action === "sync_well_known") {
        toast.success("Synced /.well-known/ic-domains & ii-alternative-origins to canister!");
      } else {
        const msg =
          data.boundaryResponse?.message ??
          (data.ok ? `Domain ${action} succeeded` : data.error ?? `Domain ${action} failed`);
        setDomainDiagnostics((prev) => ({
          ...prev,
          [domainId]: { ...prev[domainId], boundaryMessage: msg },
        }));
        if (data.ok) {
          toast.success(msg);
        } else {
          toast.error(msg);
        }
      }
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Domain ${action} failed`);
    } finally {
      setBusy(false);
      setActiveAction(null);
    }
  };

  const handleDeleteDomain = async (domainId: string) => {
    await fetch(`/api/projects/${projectId}/domains?domainId=${domainId}`, {
      method: "DELETE",
    });
    toast.success("Domain removed");
    await loadAll();
  };

  const buildDnsZoneContent = (hostname: string, canisterId: string) => {
    const isApex = hostname.split(".").length <= 2;
    const subLabel = isApex ? "@" : hostname.split(".")[0];
    const txtHost = `_canister-id${isApex ? "" : `.${subLabel}`}`;
    const acmeHost = `_acme-challenge${isApex ? "" : `.${subLabel}`}`;
    const routeLine = isApex
      ? `@\t300\tIN\tA\t208.115.197.139`
      : `${subLabel}\t300\tIN\tCNAME\t${hostname}.icp1.io.`;

    return [
      `; FalconCloud ICP Custom Domain DNS Zone (${hostname})`,
      `; Canister ID: ${canisterId}`,
      `; Cloudflare note: set Proxy Status to "DNS only" (gray cloud) during SSL issuance.`,
      ``,
      `${txtHost}\t300\tIN\tTXT\t"${canisterId}"`,
      `${acmeHost}\t300\tIN\tCNAME\t_acme-challenge.${hostname}.icp2.io.`,
      routeLine,
      ``,
    ].join("\n");
  };

  const handleCopyDns = async (hostname: string, canisterId: string) => {
    const ok = await safeCopyToClipboard(buildDnsZoneContent(hostname, canisterId));
    if (ok) {
      toast.success(`Copied DNS records for ${hostname}`);
    } else {
      toast.error(`Failed to copy DNS records for ${hostname}`);
    }
  };

  const handleExportDns = (hostname: string, canisterId: string) => {
    const content = buildDnsZoneContent(hostname, canisterId);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${hostname}-icp-dns.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${hostname}-icp-dns.txt`);
  };

  const handleCanisterAction = async (
    canisterId: string,
    action:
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
      | "snapshot_delete",
    extra?: { controllerPrincipal?: string; snapshotId?: string }
  ) => {
    setBusy(true);
    setActiveAction(`canister:${canisterId}:${action}`);
    try {
      const res = await fetch(`/api/projects/${projectId}/canister`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          canisterId,
          cyclesAmount: action === "topup" ? topupCycles : undefined,
          controllerPrincipal: extra?.controllerPrincipal,
          snapshotId: extra?.snapshotId,
        }),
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
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `Canister ${action} failed`);
      }

      if (action === "delete") {
        const reclaimedMsg = data.reclaimedCycles
          ? ` — reclaimed ${formatCycles(data.reclaimedCycles)} back to controller wallet`
          : "";
        toast.success(`Canister ${canisterId} deleted${reclaimedMsg}`);
      } else if (action === "logs") {
        setCanisterRuntime((prev) => ({
          ...prev,
          [canisterId]: {
            ...(prev[canisterId] ?? { status: "Running", memorySize: null }),
            logs: data.logs ?? "(no canister logs)",
          },
        }));
        toast.success("Fetched canister logs");
      } else if (
        action === "snapshot_list" ||
        action === "snapshot_create" ||
        action === "snapshot_restore" ||
        action === "snapshot_delete"
      ) {
        setCanisterRuntime((prev) => ({
          ...prev,
          [canisterId]: {
            ...(prev[canisterId] ?? { status: "Running", memorySize: null }),
            snapshots: data.snapshots ?? prev[canisterId]?.snapshots,
          },
        }));
        toast.success(
          action === "snapshot_list"
            ? `Found ${(data.snapshots ?? []).length} snapshot(s)`
            : action === "snapshot_create"
              ? "Canister snapshot created"
              : action === "snapshot_restore"
                ? "Canister restored from snapshot"
                : "Snapshot deleted"
        );
      } else {
        setCanisterRuntime((prev) => ({
          ...prev,
          [canisterId]: {
            ...(prev[canisterId] ?? {}),
            status: data.status ?? prev[canisterId]?.status ?? "Unknown",
            memorySize: data.memorySize ?? prev[canisterId]?.memorySize ?? null,
            moduleHash: data.moduleHash ?? prev[canisterId]?.moduleHash ?? null,
            controllers:
              data.controllers && data.controllers.length > 0
                ? data.controllers
                : prev[canisterId]?.controllers,
          },
        }));
        if (action === "add_controller") setControllerInput("");
        toast.success(
          action === "status"
            ? `Canister status: ${data.status}`
            : action === "stop"
              ? "Canister paused (stopped)"
              : action === "start"
                ? "Canister resumed (running)"
                : action === "add_controller"
                  ? "Controller added"
                  : action === "remove_controller"
                    ? "Controller removed"
                    : "Cycles topped up successfully"
        );
      }
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Canister action failed");
    } finally {
      setBusy(false);
      setActiveAction(null);
    }
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsForm),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to update project");
      }
      toast.success("Project build settings updated");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProject = async () => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}?deleteCanister=${deleteWithCanister ? "true" : "false"}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to delete project");
      }
      toast.success(
        deleteWithCanister
          ? "Project deleted and canister cycles reclaimed"
          : "Project removed from FalconCloud"
      );
      router.push("/projects");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
      setBusy(false);
    }
  };

  if (!project) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
            <FrameworkBadge framework={project.framework} />
          </div>
          <p className="text-xs font-mono text-muted-foreground mt-1">
            {project.repoUrl} • branch: {project.branch} • output:{" "}
            {project.outputDir}
          </p>
        </div>

        <Button onClick={() => void handleRedeploy()} disabled={busy}>
          {busy ? (
            <>
              <Spinner data-icon="inline-start" />
              Processing...
            </>
          ) : (
            <>
              <RocketGlassIcon className="size-4" />
              Trigger New Deploy
            </>
          )}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList
          variant="line"
          className="w-full justify-start border-b border-border/60 rounded-none"
        >
          <TabsTrigger value="deployments">
            Deployments ({deployments.length})
          </TabsTrigger>
          <TabsTrigger value="env">.env Vault ({envVars.length})</TabsTrigger>
          <TabsTrigger value="domains">
            Domains ({domains.length})
          </TabsTrigger>
          <TabsTrigger value="canister">Canister</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="deployments">
          <Card className="pb-0">
            <CardHeader>
              <CardTitle>Deployment History &amp; 1-Click Rollback</CardTitle>
              <CardDescription>
                Every successful build is content-addressed by SHA-256 manifest
                hash for instant rollback.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {deployments.map((dep, idx) => (
                <div key={dep.id}>
                  {idx > 0 ? <Separator /> : null}
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/deployments/${dep.id}`}
                          className="font-mono text-sm font-semibold hover:text-primary"
                        >
                          {dep.id}
                        </Link>
                        <StatusBadge status={dep.status} />
                        {dep.manifestHash ? (
                          <Badge variant="outline" className="font-mono text-[11px]">
                            sha256:{dep.manifestHash.slice(0, 10)}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>branch: {dep.branch}</span>
                        {dep.commitSha ? <span>commit {dep.commitSha}</span> : null}
                        <span>{dep.assetCount} files</span>
                        <span>{formatBytes(dep.totalBytes)}</span>
                        <span>{formatDuration(dep.durationMs)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {dep.liveUrl ? (
                        <Button variant="outline" size="sm" render={<a href={dep.liveUrl} target="_blank" rel="noreferrer" />}>
                            Visit
                            <ExternalLinkGlassIcon className="size-3.5" />
                          </Button>
                      ) : null}
                      {dep.manifestHash ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setConfirmModal({
                              title: "Rollback to this Deployment?",
                              description: `Redeploy manifest ${dep.manifestHash?.slice(0, 12) ?? dep.id} to your live ICP Asset Canister.`,
                              confirmLabel: "Confirm Rollback",
                              destructive: false,
                              onConfirm: () => handleRollback(dep.id),
                            })
                          }
                          disabled={busy}
                        >
                          {activeAction === `rollback:${dep.id}` ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <RotateCcwGlassIcon className="size-3.5" />
                          )}
                          Rollback
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

        </TabsContent>

        <TabsContent value="env" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <KeyGlassIcon className="size-4 text-primary" />
                    Add / Update Encrypted .env Variables
                  </CardTitle>
                  <CardDescription>
                    Paste raw <code>KEY=VALUE</code> lines. Values are encrypted
                    with AES-256-GCM before storage in SQLite.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRevealEnv((v) => !v)}
                >
                  {revealEnv ? (
                    <>
                      <EyeOffGlassIcon className="size-3.5" />
                      Hide
                    </>
                  ) : (
                    <>
                      <EyeGlassIcon className="size-3.5" />
                      Show
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Textarea
                  value={rawEnvInput}
                  onChange={(e) => setRawEnvInput(e.target.value)}
                  onPaste={() => setRevealEnv(false)}
                  placeholder="NEXT_PUBLIC_SITE_URL=https://example.com"
                  rows={4}
                  className={
                    !revealEnv && rawEnvInput.trim().length > 0
                      ? "font-mono text-xs blur-sm select-none transition-all"
                      : "font-mono text-xs transition-all"
                  }
                />
                {!revealEnv && rawEnvInput.trim().length > 0 ? (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setRevealEnv(true)}
                      className="pointer-events-auto shadow-md backdrop-blur-md"
                    >
                      <EyeGlassIcon className="size-3.5" />
                      Secrets Blurred — Click to View
                    </Button>
                  </div>
                ) : null}
              </div>
              <Button
                size="sm"
                onClick={() => void handleSaveEnv()}
                disabled={busy || !rawEnvInput.trim()}
              >
                <PlusGlassIcon className="size-4" />
                Encrypt &amp; Save
              </Button>
            </CardContent>
          </Card>

          {envFindings.length > 0 ? (
            <div className="space-y-2">
              {envFindings.map((f) => (
                <Alert key={f.key} variant="default">
                  <ShieldAlertGlassIcon className="size-4" />
                  <AlertTitle className="font-mono text-xs">{f.key}</AlertTitle>
                  <AlertDescription>{f.reason}</AlertDescription>
                </Alert>
              ))}
            </div>
          ) : null}

          <Card className="pb-0">
            <CardHeader>
              <CardTitle>Stored Variables ({envVars.length})</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {envVars.length === 0 ? (
                <p className="p-6 text-xs text-muted-foreground">
                  No environment variables configured for this project.
                </p>
              ) : (
                <div>
                  {envVars.map((v, idx) => (
                    <div key={v.id}>
                      {idx > 0 ? <Separator /> : null}
                      <div className="flex items-center justify-between px-6 py-3 text-xs">
                        <div className="flex items-center gap-3 font-mono">
                          <span className="font-semibold">{v.key}</span>
                          <span className="text-muted-foreground">
                            {v.maskedValue}
                          </span>
                          <Badge variant={v.isPublicPrefix ? "secondary" : "outline"}>
                            {v.isPublicPrefix ? "Public" : "Build-only"}
                          </Badge>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setConfirmModal({
                              title: `Delete ${v.key}?`,
                              description:
                                "This removes the encrypted environment variable from the project vault. Future deployments will no longer receive it.",
                              confirmLabel: "Delete Variable",
                              destructive: true,
                              onConfirm: () => handleDeleteEnv(v.id),
                            })
                          }
                        >
                          <TrashGlassIcon className="size-4 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

        </TabsContent>

        <TabsContent value="domains" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GlobeGlassIcon className="size-4 text-primary" />
                Add Custom Domain (ICP Boundary Node SSL)
              </CardTitle>
              <CardDescription>
                Bind your custom domain to your ICP Asset Canister with automatic
                ACME TLS certificates.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddDomain} className="flex gap-2">
                <Input
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="app.yourdomain.com"
                />
                <Button type="submit" disabled={busy}>
                  Add Domain
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="py-0">
            <CardContent className="p-0">
              {domains.length === 0 ? (
                <p className="p-6 text-xs text-muted-foreground">
                  No custom domains configured yet.
                </p>
              ) : (
                <div>
                  {domains.map((d, idx) => {
                    const canisterId = canisters[0]?.canisterId ?? "<canister-id>";
                    const isApex = d.hostname.split(".").length <= 2;
                    const subLabel = isApex ? "@" : d.hostname.split(".")[0];
                    const diag = domainDiagnostics[d.id];
                    return (
                      <div key={d.id}>
                        {idx > 0 ? <Separator /> : null}
                        <div className="p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <a
                                href={`https://${d.hostname}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold hover:text-primary"
                              >
                                {d.hostname}
                                <ExternalLinkGlassIcon className="size-3.5 text-muted-foreground" />
                              </a>
                              <Badge
                                variant={
                                  d.sslStatus === "active" ? "default" : "outline"
                                }
                              >
                                SSL: {d.sslStatus}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => void handleCopyDns(d.hostname, canisterId)}
                              >
                                <CopyGlassIcon className="size-3.5" />
                                Copy DNS
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => handleExportDns(d.hostname, canisterId)}
                              >
                                <DownloadGlassIcon className="size-3.5" />
                                Export Zone
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  setConfirmModal({
                                    title: `Remove ${d.hostname}?`,
                                    description:
                                      "This removes the custom domain record from FalconCloud. Your on-chain canister remains live at *.icp0.io.",
                                    confirmLabel: "Remove Domain",
                                    destructive: true,
                                    onConfirm: () => handleDeleteDomain(d.id),
                                  })
                                }
                              >
                                <TrashGlassIcon className="size-4 text-muted-foreground" />
                              </Button>
                            </div>
                          </div>

                          <div className="overflow-x-auto rounded-lg border border-border bg-muted/40">
                            <table className="w-full text-left font-mono text-[11px]">
                              <thead className="border-b border-border text-muted-foreground">
                                <tr>
                                  <th className="px-3 py-2">Type</th>
                                  <th className="px-3 py-2">Name / Host</th>
                                  <th className="px-3 py-2">Target / Value</th>
                                  <th className="px-3 py-2">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                <tr>
                                  <td className="px-3 py-2 font-semibold">TXT</td>
                                  <td className="px-3 py-2">
                                    _canister-id{isApex ? "" : `.${subLabel}`}
                                  </td>
                                  <td className="px-3 py-2 text-primary">{canisterId}</td>
                                  <td className="px-3 py-2">
                                    {diag?.checks?.txtCanisterId ? (
                                      <Badge
                                        variant={
                                          diag.checks.txtCanisterId.ok
                                            ? "default"
                                            : "outline"
                                        }
                                        className="h-4 text-[10px]"
                                      >
                                        {diag.checks.txtCanisterId.ok ? "OK" : "Pending"}
                                      </Badge>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="px-3 py-2 font-semibold">CNAME</td>
                                  <td className="px-3 py-2">
                                    _acme-challenge{isApex ? "" : `.${subLabel}`}
                                  </td>
                                  <td className="px-3 py-2">
                                    _acme-challenge.{d.hostname}.icp2.io
                                  </td>
                                  <td className="px-3 py-2">
                                    {diag?.checks?.cnameAcme ? (
                                      <Badge
                                        variant={
                                          diag.checks.cnameAcme.ok ? "default" : "outline"
                                        }
                                        className="h-4 text-[10px]"
                                      >
                                        {diag.checks.cnameAcme.ok ? "OK" : "Pending"}
                                      </Badge>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="px-3 py-2 font-semibold">
                                    {isApex ? "A" : "CNAME"}
                                  </td>
                                  <td className="px-3 py-2">{subLabel}</td>
                                  <td className="px-3 py-2">
                                    {isApex
                                      ? "208.115.197.139"
                                      : `${d.hostname}.icp1.io`}
                                  </td>
                                  <td className="px-3 py-2">
                                    {diag?.checks?.routing ? (
                                      <Badge
                                        variant={
                                          diag.checks.routing.ok ? "default" : "outline"
                                        }
                                        className="h-4 text-[10px]"
                                      >
                                        {diag.checks.routing.ok ? "OK" : "Pending"}
                                      </Badge>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="px-3 py-2 font-semibold">ON-CHAIN</td>
                                  <td className="px-3 py-2">/.well-known/ic-domains</td>
                                  <td className="px-3 py-2">{d.hostname}</td>
                                  <td className="px-3 py-2">
                                    {diag?.checks?.wellKnownIcDomains ? (
                                      <Badge
                                        variant={
                                          diag.checks.wellKnownIcDomains.ok
                                            ? "default"
                                            : "outline"
                                        }
                                        className="h-4 text-[10px]"
                                      >
                                        {diag.checks.wellKnownIcDomains.ok
                                          ? "Served"
                                          : "Missing"}
                                      </Badge>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {diag?.boundaryMessage ? (
                            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                              IC Boundary Node: {diag.boundaryMessage}
                            </p>
                          ) : null}

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void handleDomainAction(d.id, "sync_well_known")
                              }
                            >
                              {activeAction === `domain:${d.id}:sync_well_known` ? (
                                <Spinner data-icon="inline-start" />
                              ) : null}
                              1. Sync .well-known
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleDomainAction(d.id, "check_dns")}
                            >
                              {activeAction === `domain:${d.id}:check_dns` ? (
                                <Spinner data-icon="inline-start" />
                              ) : null}
                              2. Check DNS
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleDomainAction(d.id, "validate")}
                            >
                              {activeAction === `domain:${d.id}:validate` ? (
                                <Spinner data-icon="inline-start" />
                              ) : null}
                              3. Validate Gateway
                            </Button>
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                setConfirmModal({
                                  title: `Issue SSL for ${d.hostname}?`,
                                  description:
                                    "Submits an ACME TLS certificate request to the IC Boundary Node. Ensure DNS records and /.well-known/ic-domains are verified first.",
                                  confirmLabel: "Issue SSL",
                                  destructive: false,
                                  onConfirm: () =>
                                    handleDomainAction(d.id, "register"),
                                })
                              }
                            >
                              {activeAction === `domain:${d.id}:register` ? (
                                <Spinner data-icon="inline-start" />
                              ) : (
                                <CircleCheckGlassIcon className="size-3.5" />
                              )}
                              4. Issue SSL
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleDomainAction(d.id, "status")}
                            >
                              {activeAction === `domain:${d.id}:status` ? (
                                <Spinner data-icon="inline-start" />
                              ) : (
                                <RefreshCwGlassIcon className="size-3.5" />
                              )}
                              Refresh Status
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">
                Custom Domain Setup Guide (ICP Boundary Node)
              </CardTitle>
              <CardDescription className="text-xs">
                Cloudflare users: set Proxy Status to{" "}
                <strong className="text-foreground">DNS only (gray cloud)</strong>{" "}
                during ACME certificate issuance. For Internet Identity login on
                custom domains, keep{" "}
                <code className="font-mono">/.well-known/ii-alternative-origins</code>{" "}
                synced (Step 1 above updates both{" "}
                <code className="font-mono">ic-domains</code> and{" "}
                <code className="font-mono">ii-alternative-origins</code> automatically).
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Full runbook &amp; diagnostic commands available in{" "}
              <Link href="/guide#custom-domains" className="text-primary hover:underline">
                Deployment Guide → Custom Domains
              </Link>
              .
            </CardContent>
          </Card>

        </TabsContent>

        <TabsContent value="canister" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CpuGlassIcon className="size-4 text-primary" />
                ICP Asset Canisters, Cycles &amp; Lifecycle Control
              </CardTitle>
              <CardDescription>
                Inspect live canister status, pause/resume traffic, top up
                cycles, or delete the canister to reverse remaining cycles back
                to your controller wallet.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {canisters.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No canister provisioned yet. Complete a deployment to provision
                  an ICP Asset Canister.
                </p>
              ) : (
                <div className="space-y-4">
                  {canisters.map((c) => {
                    const rt = canisterRuntime[c.id] ?? canisterRuntime[c.canisterId];
                    const cyclesBig = parseSafeBigInt(c.cyclesBalance);
                    const progressPct = Math.min(
                      100,
                      Math.max(5, Number(cyclesBig / 20_000_000_000n))
                    );

                    return (
                      <div
                        key={c.id}
                        className="rounded-lg border border-border p-5 space-y-4"
                      >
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
                                    Canister Endpoint
                                  </p>
                                  <p className="mt-1 font-mono text-[11px] text-primary">
                                    https://{c.canisterId}.icp0.io
                                  </p>
                                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                                    Controlled via <code className="font-mono">icp-cli</code>{" "}
                                    on the {c.network} network. Supports start, stop,
                                    cycles top-up, and reclamation.
                                  </p>
                                </HoverCardContent>
                              </HoverCard>
                              <Badge variant="secondary">{c.network}</Badge>
                              {rt ? (
                                <Badge
                                  variant={
                                    rt.status.toLowerCase() === "running"
                                      ? "default"
                                      : "outline"
                                  }
                                >
                                  {rt.status}
                                </Badge>
                              ) : null}
                            </div>
                            {rt?.memorySize ? (
                              <p className="text-xs text-muted-foreground">
                                Memory Size: {rt.memorySize}
                              </p>
                            ) : null}
                          </div>

                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void handleCanisterAction(c.canisterId, "status")
                            }
                          >
                            <RefreshCwGlassIcon className="size-3.5" />
                            Refresh Status
                          </Button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">
                              Cycles Balance
                            </span>
                            <span className="font-semibold text-success">
                              {formatCycles(c.cyclesBalance)}
                            </span>
                          </div>
                          <Progress value={progressPct} />
                        </div>

                        <Separator />

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              setConfirmModal({
                                title: `Pause Canister ${c.canisterId}?`,
                                description:
                                  "Stopping the canister pauses live HTTP traffic until you resume it. Your stored assets and cycles remain intact.",
                                confirmLabel: "Pause Canister",
                                destructive: false,
                                onConfirm: () =>
                                  handleCanisterAction(c.canisterId, "stop"),
                              })
                            }
                          >
                            <PauseGlassIcon className="size-3.5" />
                            Pause Canister
                          </Button>
                          <Button
                            variant={
                              rt?.status.toLowerCase() === "stopped"
                                ? "default"
                                : "secondary"
                            }
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              setConfirmModal({
                                title: `Resume Canister ${c.canisterId}?`,
                                description:
                                  "Starts the ICP Asset Canister so it resumes serving live HTTPS traffic.",
                                confirmLabel: "Resume Canister",
                                destructive: false,
                                onConfirm: () =>
                                  handleCanisterAction(c.canisterId, "start"),
                              })
                            }
                          >
                            {activeAction === `canister:${c.canisterId}:start` ? (
                              <Spinner data-icon="inline-start" />
                            ) : (
                              <PlayGlassIcon className="size-3.5" />
                            )}
                            Resume Canister
                          </Button>

                          <div className="flex items-center gap-2 ml-auto">
                            <Input
                              value={topupCycles}
                              onChange={(e) => setTopupCycles(e.target.value)}
                              className="h-8 w-40 font-mono text-xs"
                              placeholder="1000000000000"
                            />
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                setConfirmModal({
                                  title: "Top Up Canister Cycles?",
                                  description: `Deposit ${topupCycles} cycles into canister ${c.canisterId} from your operator icp-cli cycles balance.`,
                                  confirmLabel: "Confirm Top Up",
                                  destructive: false,
                                  onConfirm: () =>
                                    handleCanisterAction(c.canisterId, "topup"),
                                })
                              }
                            >
                              <PlusGlassIcon className="size-3.5" />
                              Top Up Cycles
                            </Button>
                          </div>
                        </div>

                        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs">
                              <p className="font-semibold text-destructive">
                                Reclaim Cycles (Gas Reverse) &amp; Delete Canister
                              </p>
                              <p className="text-muted-foreground">
                                Stops the canister, withdraws remaining cycles
                                back to your controller wallet, and deletes the
                                canister permanently.
                              </p>
                            </div>
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                setConfirmModal({
                                  title: `Delete & Reclaim Canister ${c.canisterId}?`,
                                  description:
                                    "This permanently stops and deletes the ICP Asset Canister and returns remaining cycles to your controller wallet. Your live site URL will go offline.",
                                  confirmLabel: "Reclaim Cycles & Delete",
                                  destructive: true,
                                  onConfirm: () =>
                                    handleCanisterAction(c.canisterId, "delete"),
                                })
                              }
                            >
                              <TrashGlassIcon className="size-3.5" />
                              Delete &amp; Reclaim Cycles
                            </Button>
                          </div>
                        </div>

                        <Separator />

                        {/* Controllers & Module Metadata */}
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold">
                                Controllers &amp; Settings
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Manage controller principals via{" "}
                                <code className="font-mono">icp canister settings</code>.
                              </p>
                            </div>
                            {rt?.moduleHash ? (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                Module: {rt.moduleHash.slice(0, 12)}...
                              </Badge>
                            ) : null}
                          </div>

                          {rt?.controllers && rt.controllers.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {rt.controllers.map((ctrl) => (
                                <div
                                  key={ctrl}
                                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-[11px]"
                                >
                                  <span>{ctrl}</span>
                                  <button
                                    type="button"
                                    aria-label={`Remove controller ${ctrl}`}
                                    disabled={busy}
                                    onClick={() =>
                                      setConfirmModal({
                                        title: "Remove Controller Principal?",
                                        description: `Remove ${ctrl} from ${c.canisterId}. Ensure at least one controller remains or you could lose canister access.`,
                                        confirmLabel: "Remove Controller",
                                        destructive: true,
                                        onConfirm: () =>
                                          handleCanisterAction(
                                            c.canisterId,
                                            "remove_controller",
                                            { controllerPrincipal: ctrl }
                                          ),
                                      })
                                    }
                                    className="text-muted-foreground hover:text-destructive"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              Click <strong>Refresh Status</strong> above to load active controller principals.
                            </p>
                          )}

                          <div className="flex items-center gap-2">
                            <Input
                              value={controllerInput}
                              onChange={(e) => setControllerInput(e.target.value)}
                              placeholder="Add controller principal (e.g. xxxxx-xxxxx-...-cai)"
                              className="h-8 font-mono text-xs"
                            />
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy || !controllerInput.trim()}
                              onClick={() =>
                                setConfirmModal({
                                  title: "Add Controller Principal?",
                                  description: `Grant controller access on ${c.canisterId} to ${controllerInput.trim()}.`,
                                  confirmLabel: "Add Controller",
                                  destructive: false,
                                  onConfirm: () =>
                                    handleCanisterAction(
                                      c.canisterId,
                                      "add_controller",
                                      { controllerPrincipal: controllerInput.trim() }
                                    ),
                                })
                              }
                            >
                              {activeAction ===
                              `canister:${c.canisterId}:add_controller` ? (
                                <Spinner data-icon="inline-start" />
                              ) : (
                                <PlusGlassIcon className="size-3.5" />
                              )}
                              Add Controller
                            </Button>
                          </div>
                        </div>

                        <Separator />

                        {/* Snapshots & Canister Logs */}
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold">
                                Snapshots &amp; Canister Logs
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Backup/restore canister state or inspect runtime logs.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  setConfirmModal({
                                    title: `Create Snapshot of ${c.canisterId}?`,
                                    description:
                                      "Captures an on-chain snapshot of the canister state using icp canister snapshot create.",
                                    confirmLabel: "Create Snapshot",
                                    destructive: false,
                                    onConfirm: () =>
                                      handleCanisterAction(
                                        c.canisterId,
                                        "snapshot_create"
                                      ),
                                  })
                                }
                              >
                                {activeAction ===
                                `canister:${c.canisterId}:snapshot_create` ? (
                                  <Spinner data-icon="inline-start" />
                                ) : null}
                                Create Snapshot
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void handleCanisterAction(
                                    c.canisterId,
                                    "snapshot_list"
                                  )
                                }
                              >
                                {activeAction ===
                                `canister:${c.canisterId}:snapshot_list` ? (
                                  <Spinner data-icon="inline-start" />
                                ) : null}
                                List Snapshots
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void handleCanisterAction(c.canisterId, "logs")
                                }
                              >
                                {activeAction === `canister:${c.canisterId}:logs` ? (
                                  <Spinner data-icon="inline-start" />
                                ) : null}
                                Fetch Logs
                              </Button>
                            </div>
                          </div>

                          {rt?.snapshots && rt.snapshots.length > 0 ? (
                            <div className="divide-y divide-border rounded-lg border border-border bg-muted/30">
                              {rt.snapshots.map((snap) => (
                                <div
                                  key={snap.id}
                                  className="flex items-center justify-between gap-2 px-3 py-2 font-mono text-[11px]"
                                >
                                  <span className="truncate">{snap.raw}</span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-6 px-2 text-[11px]"
                                      disabled={busy}
                                      onClick={() =>
                                        setConfirmModal({
                                          title: "Restore Snapshot?",
                                          description: `Restore canister ${c.canisterId} to snapshot ${snap.id}.`,
                                          confirmLabel: "Restore",
                                          destructive: false,
                                          onConfirm: () =>
                                            handleCanisterAction(
                                              c.canisterId,
                                              "snapshot_restore",
                                              { snapshotId: snap.id }
                                            ),
                                        })
                                      }
                                    >
                                      Restore
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-6 px-2 text-[11px] text-destructive"
                                      disabled={busy}
                                      onClick={() =>
                                        setConfirmModal({
                                          title: "Delete Snapshot?",
                                          description: `Permanently delete snapshot ${snap.id}.`,
                                          confirmLabel: "Delete",
                                          destructive: true,
                                          onConfirm: () =>
                                            handleCanisterAction(
                                              c.canisterId,
                                              "snapshot_delete",
                                              { snapshotId: snap.id }
                                            ),
                                        })
                                      }
                                    >
                                      Delete
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null}

                          {rt?.logs ? (
                            <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                              {rt.logs}
                            </pre>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Build &amp; Repository Settings</CardTitle>
              <CardDescription>
                Update branch, build commands, or output directory for future
                deployments.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUpdateProject} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="set-branch">Git Branch</Label>
                    <Input
                      id="set-branch"
                      value={settingsForm.branch}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          branch: e.target.value,
                        })
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-root">Root Directory</Label>
                    <Input
                      id="set-root"
                      value={settingsForm.rootDir}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          rootDir: e.target.value,
                        })
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="set-install">Install Command</Label>
                    <Input
                      id="set-install"
                      value={settingsForm.installCmd}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          installCmd: e.target.value,
                        })
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-build">Build Command</Label>
                    <Input
                      id="set-build"
                      value={settingsForm.buildCmd}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          buildCmd: e.target.value,
                        })
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-out">Output Directory</Label>
                    <Input
                      id="set-out"
                      value={settingsForm.outputDir}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          outputDir: e.target.value,
                        })
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                </div>

                <Button type="submit" size="sm" disabled={busy}>
                  <SaveGlassIcon className="size-3.5" />
                  Save Build Settings
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="text-destructive">Danger Zone</CardTitle>
              <CardDescription>
                Permanently remove this project from FalconCloud. Optionally
                reclaim remaining ICP cycles and delete the on-chain canister.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium">
                    Also Reclaim Cycles &amp; Delete ICP Canister
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Stops each project canister and withdraws remaining cycles
                    before deleting.
                  </p>
                </div>
                <Switch
                  checked={deleteWithCanister}
                  onCheckedChange={setDeleteWithCanister}
                />
              </div>

              <Button
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={() =>
                  setConfirmModal({
                    title: `Permanently Delete "${project.name}"?`,
                    description: deleteWithCanister
                      ? "This deletes the project, deployment logs, .env vault, and also stops/deletes its ICP Asset Canister(s) while reclaiming remaining cycles."
                      : "This deletes the project, deployment logs, and .env vault from FalconCloud while leaving its on-chain canister(s) running.",
                    confirmLabel: "Confirm Permanent Delete",
                    destructive: true,
                    onConfirm: handleDeleteProject,
                  })
                }
              >
                <TrashGlassIcon className="size-3.5" />
                Delete Project
              </Button>
            </CardContent>
          </Card>

        </TabsContent>
      </Tabs>

      <AlertDialog
        open={Boolean(confirmModal)}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmModal(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmModal?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmModal?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmModal?.destructive ? "destructive" : "default"}
              disabled={busy}
              onClick={async () => {
                if (!confirmModal) return;
                const fn = confirmModal.onConfirm;
                setConfirmModal(null);
                await fn();
              }}
            >
              {confirmModal?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function ProjectDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      }
    >
      <ProjectDetailContent />
    </Suspense>
  );
}
