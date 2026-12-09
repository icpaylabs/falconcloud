"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { RocketGlassIcon } from "@thesvg/ui-react";
import { FrameworkBadge } from "@/components/framework-badge";
import { ProjectCanisterTab } from "@/components/projects/ProjectCanisterTab";
import {
  ProjectDeploymentsTab,
  type ConfirmModalConfig,
} from "@/components/projects/ProjectDeploymentsTab";
import { ProjectDomainsTab } from "@/components/projects/ProjectDomainsTab";
import { ProjectEnvTab } from "@/components/projects/ProjectEnvTab";
import { ProjectSettingsTab } from "@/components/projects/ProjectSettingsTab";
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
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useProjectDetail } from "@/hooks/projects/useProjectDetail";

const VALID_TABS = ["deployments", "env", "domains", "canister", "settings"] as const;
type ProjectTab = (typeof VALID_TABS)[number];

function isValidTab(val: string | null | undefined): val is ProjectTab {
  return VALID_TABS.includes(val as ProjectTab);
}

function ProjectDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const projectId = params.id;

  const [tab, setTab] = useState<ProjectTab>(() => {
    const qTab = searchParams.get("tab");
    return isValidTab(qTab) ? qTab : "deployments";
  });
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      const hashTab = window.location.hash.replace(/^#/, "");
      if (isValidTab(hashTab)) setTab(hashTab);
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

  const state = useProjectDetail(projectId);

  if (!state.project) {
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
            <h1 className="text-2xl font-bold tracking-tight">{state.project.name}</h1>
            <FrameworkBadge framework={state.project.framework} />
          </div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            {state.project.repoUrl} • branch: {state.project.branch} • output:{" "}
            {state.project.outputDir}
          </p>
        </div>

        <Button onClick={() => void state.handleRedeploy()} disabled={state.busy}>
          {state.busy ? (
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
          className="w-full justify-start rounded-none border-b border-border/60"
        >
          <TabsTrigger value="deployments">
            Deployments ({state.deployments.length})
          </TabsTrigger>
          <TabsTrigger value="env">.env Vault ({state.envVars.length})</TabsTrigger>
          <TabsTrigger value="domains">Domains ({state.domains.length})</TabsTrigger>
          <TabsTrigger value="canister">Canister</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="deployments">
          <ProjectDeploymentsTab
            deployments={state.deployments}
            busy={state.busy}
            activeAction={state.activeAction}
            onRollback={state.handleRollback}
            onConfirm={setConfirmModal}
          />
        </TabsContent>

        <TabsContent value="env">
          <ProjectEnvTab
            envVars={state.envVars}
            envFindings={state.envFindings}
            rawEnvInput={state.rawEnvInput}
            setRawEnvInput={state.setRawEnvInput}
            revealEnv={state.revealEnv}
            setRevealEnv={state.setRevealEnv}
            busy={state.busy}
            onSaveEnv={state.handleSaveEnv}
            onDeleteEnv={state.handleDeleteEnv}
            onConfirm={setConfirmModal}
          />
        </TabsContent>

        <TabsContent value="domains">
          <ProjectDomainsTab
            domains={state.domains}
            canisters={state.canisters}
            newDomain={state.newDomain}
            setNewDomain={state.setNewDomain}
            domainDiagnostics={state.domainDiagnostics}
            busy={state.busy}
            activeAction={state.activeAction}
            onAddDomain={state.handleAddDomain}
            onDomainAction={state.handleDomainAction}
            onDeleteDomain={state.handleDeleteDomain}
            onCopyDns={state.handleCopyDns}
            onExportDns={state.handleExportDns}
            onConfirm={setConfirmModal}
          />
        </TabsContent>

        <TabsContent value="canister">
          <ProjectCanisterTab
            canisters={state.canisters}
            canisterRuntime={state.canisterRuntime}
            topupCycles={state.topupCycles}
            setTopupCycles={state.setTopupCycles}
            controllerInput={state.controllerInput}
            setControllerInput={state.setControllerInput}
            busy={state.busy}
            activeAction={state.activeAction}
            onAction={state.handleCanisterAction}
            onConfirm={setConfirmModal}
          />
        </TabsContent>

        <TabsContent value="settings">
          <ProjectSettingsTab
            projectName={state.project.name}
            settingsForm={state.settingsForm}
            setSettingsForm={state.setSettingsForm}
            deleteWithCanister={state.deleteWithCanister}
            setDeleteWithCanister={state.setDeleteWithCanister}
            busy={state.busy}
            onUpdateProject={state.handleUpdateProject}
            onDeleteProject={state.handleDeleteProject}
            onConfirm={setConfirmModal}
          />
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={Boolean(confirmModal)}
        onOpenChange={(open) => {
          if (!open && !state.busy) setConfirmModal(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmModal?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmModal?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={state.busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmModal?.destructive ? "destructive" : "default"}
              disabled={state.busy}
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
