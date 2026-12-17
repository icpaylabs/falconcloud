"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/ui/sonner";
import { formatCycles, safeCopyToClipboard } from "@/lib/utils";
import {
  addProjectDomain,
  deleteDeploymentById,
  deleteProjectById,
  deleteProjectDomain,
  deleteProjectEnvVar,
  fetchProjectBundle,
  patchProjectDomain,
  patchProjectSettings,
  postCanisterAction,
  postDeploymentRollback,
  postProjectDeploy,
  saveProjectRawEnv,
  type CanisterManageAction,
  type CanisterRow,
  type CanisterRuntimeInfo,
  type DeploymentRow,
  type DomainDiagnostic,
  type DomainRow,
  type EnvFinding,
  type MaskedEnvRow,
  type ProjectRecord,
} from "@/services/projects/projectDetailService";

export function buildDnsZoneContent(hostname: string, canisterId: string) {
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
}

export function useProjectDetail(projectId: string) {
  const router = useRouter();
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
  const [canisterRuntime, setCanisterRuntime] = useState<Record<string, CanisterRuntimeInfo>>({});
  const [controllerInput, setControllerInput] = useState("");
  const [topupCycles, setTopupCycles] = useState("1000000000000");
  const [deleteWithCanister, setDeleteWithCanister] = useState(true);
  const [domainDiagnostics, setDomainDiagnostics] = useState<Record<string, DomainDiagnostic>>({});
  const [settingsForm, setSettingsForm] = useState({
    branch: "main",
    rootDir: ".",
    deployTarget: "frontend" as "fullstack" | "frontend" | "backend",
    installCmd: "npm install",
    buildCmd: "npm run build",
    outputDir: "dist",
    backendDir: "backend",
    backendCanisterName: "app",
  });

  const loadAll = useCallback(async () => {
    const { pData, eData } = await fetchProjectBundle(projectId);
    if (pData.ok && pData.project) {
      setProject(pData.project);
      setSettingsForm({
        branch: pData.project.branch,
        rootDir: pData.project.rootDir,
        deployTarget: pData.project.deployTarget ?? "frontend",
        installCmd: pData.project.installCmd,
        buildCmd: pData.project.buildCmd,
        outputDir: pData.project.outputDir,
        backendDir: pData.project.backendDir ?? "backend",
        backendCanisterName: pData.project.backendCanisterName ?? "app",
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
      const deploymentId = await postProjectDeploy(projectId);
      toast.success("Redeployment started!");
      router.push(`/deployments/${deploymentId}`);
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
      const nextId = await postDeploymentRollback(deploymentId);
      toast.success("1-click rollback started!");
      router.push(`/deployments/${nextId}`);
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
      await saveProjectRawEnv(projectId, rawEnvInput);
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
    await deleteProjectEnvVar(projectId, envId);
    toast.success("Variable deleted");
    await loadAll();
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    setBusy(true);
    try {
      await addProjectDomain(projectId, newDomain);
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
      const data = await patchProjectDomain(projectId, domainId, action);
      if (action === "check_dns" && data.checks) {
        setDomainDiagnostics((prev) => ({
          ...prev,
          [domainId]: { ...prev[domainId], checks: data.checks },
        }));
        toast[data.allReady ? "success" : "info"](
          data.allReady
            ? "All DNS records & .well-known/ic-domains verified!"
            : "DNS check complete — inspect pending records below."
        );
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
        toast[data.ok ? "success" : "error"](msg);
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
    await deleteProjectDomain(projectId, domainId);
    toast.success("Domain removed");
    await loadAll();
  };

  const handleCopyDns = async (hostname: string, canisterId: string) => {
    const ok = await safeCopyToClipboard(buildDnsZoneContent(hostname, canisterId));
    toast[ok ? "success" : "error"](
      ok ? `Copied DNS records for ${hostname}` : `Failed to copy DNS records for ${hostname}`
    );
  };

  const handleExportDns = (hostname: string, canisterId: string) => {
    const blob = new Blob([buildDnsZoneContent(hostname, canisterId)], {
      type: "text/plain;charset=utf-8",
    });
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
    action: CanisterManageAction,
    extra?: { controllerPrincipal?: string; snapshotId?: string }
  ) => {
    setBusy(true);
    setActiveAction(`canister:${canisterId}:${action}`);
    try {
      const data = await postCanisterAction(projectId, {
        action,
        canisterId,
        cyclesAmount: action === "topup" ? topupCycles : undefined,
        controllerPrincipal: extra?.controllerPrincipal,
        snapshotId: extra?.snapshotId,
      });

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
        const msgs: Record<string, string> = {
          status: `Canister status: ${data.status}`,
          stop: "Canister paused (stopped)",
          start: "Canister resumed (running)",
          add_controller: "Controller added",
          remove_controller: "Controller removed",
          topup: "Cycles topped up successfully",
        };
        toast.success(msgs[action] ?? "Canister updated");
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
      await patchProjectSettings(projectId, settingsForm);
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
      await deleteProjectById(projectId, deleteWithCanister);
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

  const handleDeleteDeployment = async (deploymentId: string) => {
    setBusy(true);
    setActiveAction(`delete-dep:${deploymentId}`);
    try {
      await deleteDeploymentById(deploymentId);
      toast.success("Deployment deleted");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete deployment");
    } finally {
      setBusy(false);
      setActiveAction(null);
    }
  };

  return {
    project,
    deployments,
    canisters,
    domains,
    envVars,
    envFindings,
    rawEnvInput,
    setRawEnvInput,
    revealEnv,
    setRevealEnv,
    newDomain,
    setNewDomain,
    busy,
    activeAction,
    canisterRuntime,
    controllerInput,
    setControllerInput,
    topupCycles,
    setTopupCycles,
    deleteWithCanister,
    setDeleteWithCanister,
    domainDiagnostics,
    settingsForm,
    setSettingsForm,
    handleRedeploy,
    handleRollback,
    handleDeleteDeployment,
    handleSaveEnv,
    handleDeleteEnv,
    handleAddDomain,
    handleDomainAction,
    handleDeleteDomain,
    handleCopyDns,
    handleExportDns,
    handleCanisterAction,
    handleUpdateProject,
    handleDeleteProject,
  };
}
