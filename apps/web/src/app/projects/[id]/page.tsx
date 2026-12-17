"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { RocketGlassIcon } from "@thesvg/ui-react";
import { FrameworkBadge } from "@/components/framework-badge";
import { ProjectAssetsTab } from "@/components/projects/ProjectAssetsTab";
import { ProjectBackupTab } from "@/components/projects/ProjectBackupTab";
import { ProjectCanisterTab } from "@/components/projects/ProjectCanisterTab";
import { ProjectControllersTab } from "@/components/projects/ProjectControllersTab";
import {
  ProjectDeploymentsTab,
  type ConfirmModalConfig,
} from "@/components/projects/ProjectDeploymentsTab";
import { ProjectDomainsTab } from "@/components/projects/ProjectDomainsTab";
import { ProjectEnvTab } from "@/components/projects/ProjectEnvTab";
import { ProjectMonitorTab } from "@/components/projects/ProjectMonitorTab";
import { ProjectSettingsTab } from "@/components/projects/ProjectSettingsTab";
import {
  PROJECT_SECTIONS,
  ProjectSidebarNav,
  type ProjectSection,
} from "@/components/projects/ProjectSidebarNav";
import { ProjectSnapshotsLogsTab } from "@/components/projects/ProjectSnapshotsLogsTab";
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
import { useProjectDetail } from "@/hooks/projects/useProjectDetail";

function isValidSection(val: string | null | undefined): val is ProjectSection {
  return PROJECT_SECTIONS.includes(val as ProjectSection);
}

function ProjectDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const projectId = params.id;

  const [section, setSection] = useState<ProjectSection>(() => {
    const qTab = searchParams.get("tab");
    return isValidSection(qTab) ? qTab : "deployments";
  });
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      const hashTab = window.location.hash.replace(/^#/, "");
      if (isValidSection(hashTab)) setSection(hashTab);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const handleSectionChange = (next: ProjectSection) => {
    setSection(next);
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

        <Button
          onClick={() =>
            setConfirmModal({
              title: `Redeploy ${state.project?.name}?`,
              description: `Starts a fresh build from branch "${state.project?.branch}" and prepares a new on-chain deployment.`,
              confirmLabel: "Confirm Redeploy",
              destructive: false,
              onConfirm: state.handleRedeploy,
            })
          }
          disabled={state.busy}
        >
          {state.busy ? (
            <>
              <Spinner data-icon="inline-start" />
              Processing...
            </>
          ) : (
            <>
              <RocketGlassIcon className="size-4" />
              Redeploy
            </>
          )}
        </Button>
      </div>

      <div className="flex flex-col gap-6 border-t border-border/50 pt-6 md:flex-row md:items-start">
        <ProjectSidebarNav
          active={section}
          onSelect={handleSectionChange}
          counts={{
            deployments: state.deployments.length,
            env: state.envVars.length,
            domains: state.domains.length,
            canisters: state.canisters.length,
          }}
        />

        <div className="min-w-0 flex-1">
          {section === "deployments" ? (
            <ProjectDeploymentsTab
              deployments={state.deployments}
              busy={state.busy}
              activeAction={state.activeAction}
              onRollback={state.handleRollback}
              onDelete={state.handleDeleteDeployment}
              onConfirm={setConfirmModal}
            />
          ) : null}

          {section === "env" ? (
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
          ) : null}

          {section === "domains" ? (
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
          ) : null}

          {section === "canister" ? (
            <ProjectCanisterTab
              canisters={state.canisters}
              canisterRuntime={state.canisterRuntime}
              topupCycles={state.topupCycles}
              setTopupCycles={state.setTopupCycles}
              busy={state.busy}
              activeAction={state.activeAction}
              onAction={state.handleCanisterAction}
              onConfirm={setConfirmModal}
            />
          ) : null}

          {section === "controllers" ? (
            <ProjectControllersTab
              canisters={state.canisters}
              canisterRuntime={state.canisterRuntime}
              controllerInput={state.controllerInput}
              setControllerInput={state.setControllerInput}
              busy={state.busy}
              activeAction={state.activeAction}
              onAction={state.handleCanisterAction}
              onConfirm={setConfirmModal}
            />
          ) : null}

          {section === "assets" ? (
            <ProjectAssetsTab
              projectId={state.project.id}
              canisters={state.canisters}
              onConfirm={setConfirmModal}
            />
          ) : null}

          {section === "monitor" ? (
            <ProjectMonitorTab
              canisters={state.canisters}
              canisterRuntime={state.canisterRuntime}
              busy={state.busy}
              onRefresh={state.handleCanisterAction}
            />
          ) : null}

          {section === "snapshots" ? (
            <ProjectSnapshotsLogsTab
              canisters={state.canisters}
              canisterRuntime={state.canisterRuntime}
              busy={state.busy}
              activeAction={state.activeAction}
              onAction={state.handleCanisterAction}
              onConfirm={setConfirmModal}
            />
          ) : null}

          {section === "backup" ? (
            <ProjectBackupTab
              projectId={state.project.id}
              projectSlug={state.project.slug}
              counts={{
                canisters: state.canisters.length,
                envVars: state.envVars.length,
                domains: state.domains.length,
                deployments: state.deployments.length,
              }}
              onConfirm={setConfirmModal}
            />
          ) : null}

          {section === "settings" ? (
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
          ) : null}
        </div>
      </div>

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
