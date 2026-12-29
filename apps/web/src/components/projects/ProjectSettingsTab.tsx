"use client";

import { SaveGlassIcon, TrashGlassIcon } from "@thesvg/ui-react";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";

interface SettingsFormState {
  branch: string;
  rootDir: string;
  deployTarget: "fullstack" | "frontend" | "backend";
  installCmd: string;
  buildCmd: string;
  outputDir: string;
  backendDir: string;
  backendCanisterName: string;
}

interface ProjectSettingsTabProps {
  projectName: string;
  settingsForm: SettingsFormState;
  setSettingsForm: (next: SettingsFormState) => void;
  deleteWithCanister: boolean;
  setDeleteWithCanister: (v: boolean) => void;
  busy: boolean;
  onUpdateProject: (e: React.FormEvent) => Promise<void>;
  onDeleteProject: () => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectSettingsTab({
  projectName,
  settingsForm,
  setSettingsForm,
  deleteWithCanister,
  setDeleteWithCanister,
  busy,
  onUpdateProject,
  onDeleteProject,
  onConfirm,
}: ProjectSettingsTabProps) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Build &amp; Repository Settings</CardTitle>
          <CardDescription>
            Update branch, build commands, or output directory for future deployments.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void onUpdateProject(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Deployment Target</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: "frontend", label: "Frontend Only" },
                    { value: "backend", label: "Backend Only" },
                    { value: "fullstack", label: "Full-Stack" },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.value}
                    type="button"
                    size="sm"
                    variant={
                      settingsForm.deployTarget === opt.value
                        ? "secondary"
                        : "outline"
                    }
                    onClick={() =>
                      setSettingsForm({
                        ...settingsForm,
                        deployTarget: opt.value,
                      })
                    }
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="set-branch">Git Branch</Label>
                <Input
                  id="set-branch"
                  value={settingsForm.branch}
                  onChange={(e) => setSettingsForm({ ...settingsForm, branch: e.target.value })}
                  className="font-mono text-xs"
                />
              </div>
              {settingsForm.deployTarget !== "backend" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="set-root">Root Directory</Label>
                  <Input
                    id="set-root"
                    value={settingsForm.rootDir}
                    onChange={(e) => setSettingsForm({ ...settingsForm, rootDir: e.target.value })}
                    className="font-mono text-xs"
                  />
                </div>
              ) : null}
            </div>

            {settingsForm.deployTarget !== "backend" ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="set-install">Install Command</Label>
                  <Input
                    id="set-install"
                    value={settingsForm.installCmd}
                    onChange={(e) => setSettingsForm({ ...settingsForm, installCmd: e.target.value })}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-build">Build Command</Label>
                  <Input
                    id="set-build"
                    value={settingsForm.buildCmd}
                    onChange={(e) => setSettingsForm({ ...settingsForm, buildCmd: e.target.value })}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-out">Output Directory</Label>
                  <Input
                    id="set-out"
                    value={settingsForm.outputDir}
                    onChange={(e) => setSettingsForm({ ...settingsForm, outputDir: e.target.value })}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            ) : null}

            {settingsForm.deployTarget !== "frontend" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-backend-dir">Backend Directory</Label>
                  <Input
                    id="set-backend-dir"
                    value={settingsForm.backendDir}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, backendDir: e.target.value })
                    }
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-backend-canister">Backend Canister Name</Label>
                  <Input
                    id="set-backend-canister"
                    value={settingsForm.backendCanisterName}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        backendCanisterName: e.target.value,
                      })
                    }
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            ) : null}

            <Button type="submit" size="sm" disabled={busy}>
              {busy ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <SaveGlassIcon className="size-3.5" />
              )}
              {busy ? "Saving..." : "Save Build Settings"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>GitHub Push Webhook (Auto-Deploy)</CardTitle>
          <CardDescription>
            Automatically queue a new build whenever you push to branch{" "}
            <code className="font-mono">{settingsForm.branch || "main"}</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/25 px-3 py-2 font-mono">
            <span className="truncate">
              {typeof window !== "undefined"
                ? `${window.location.origin}/api/webhooks/github`
                : "/api/webhooks/github"}
            </span>
            <CopyButton
              text={
                typeof window !== "undefined"
                  ? `${window.location.origin}/api/webhooks/github`
                  : "/api/webhooks/github"
              }
            />
          </div>
          <p className="text-muted-foreground">
            In GitHub Repo → Settings → Webhooks: set Content type to{" "}
            <code className="font-mono">application/json</code>, trigger on{" "}
            <code className="font-mono">push</code>, and optionally set{" "}
            <code className="font-mono">GITHUB_WEBHOOK_SECRET</code> in your server{" "}
            <code className="font-mono">.env</code>.
          </p>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Danger Zone</CardTitle>
          <CardDescription>
            Permanently remove this project from FalconCloud. Optionally reclaim remaining ICP
            cycles and delete the on-chain canister.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-border p-3">
            <div className="space-y-0.5">
              <p className="text-xs font-medium">Also Reclaim Cycles &amp; Delete ICP Canister</p>
              <p className="text-[11px] text-muted-foreground">
                Stops each project canister and withdraws remaining cycles before deleting.
              </p>
            </div>
            <Switch checked={deleteWithCanister} onCheckedChange={setDeleteWithCanister} />
          </div>

          <Button
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={() =>
              onConfirm({
                title: `Permanently Delete "${projectName}"?`,
                description: deleteWithCanister
                  ? "This deletes the project, deployment logs, .env vault, and also stops/deletes its ICP Asset Canister(s) while reclaiming remaining cycles."
                  : "This deletes the project, deployment logs, and .env vault from FalconCloud while leaving its on-chain canister(s) running.",
                confirmLabel: "Confirm Permanent Delete",
                destructive: true,
                onConfirm: onDeleteProject,
              })
            }
          >
            {busy ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <TrashGlassIcon className="size-3.5" />
            )}
            {busy ? "Deleting..." : "Delete Project"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
