"use client";

import { useState } from "react";
import { DownloadGlassIcon, KeyGlassIcon, ShieldAlertGlassIcon } from "@thesvg/ui-react";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/sonner";

interface ProjectBackupTabProps {
  projectId: string;
  projectSlug: string;
  counts: {
    canisters: number;
    envVars: number;
    domains: number;
    deployments: number;
  };
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectBackupTab({
  projectId,
  projectSlug,
  counts,
  onConfirm,
}: ProjectBackupTabProps) {
  const [exportingPem, setExportingPem] = useState(false);
  const [exportedIdentity, setExportedIdentity] = useState<{
    principal: string;
    canistersUpdated: string[];
  } | null>(null);

  const handleExportPem = async () => {
    setExportingPem(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/backup`, { method: "POST" });
      const data = (await res.json()) as {
        ok: boolean;
        principal?: string;
        pem?: string;
        canistersUpdated?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.pem || !data.principal) {
        throw new Error(data.error ?? "Failed to generate project .pem");
      }

      const blob = new Blob([data.pem], { type: "application/x-pem-file" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectSlug}-controller.pem`;
      a.click();
      URL.revokeObjectURL(url);

      setExportedIdentity({
        principal: data.principal,
        canistersUpdated: data.canistersUpdated ?? [],
      });
      toast.success("Project controller .pem downloaded & authorized");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export .pem");
    } finally {
      setExportingPem(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DownloadGlassIcon className="size-4 text-primary" />
            Project Backup Bundle (.json)
          </CardTitle>
          <CardDescription>
            Export your complete project configuration, canister IDs, custom domains, deployment
            manifest hashes, and decrypted environment variables.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
            <span>Canisters: {counts.canisters}</span>
            <span>Env Vars: {counts.envVars}</span>
            <span>Domains: {counts.domains}</span>
            <span>Deployments: {counts.deployments}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            render={<a href={`/api/projects/${projectId}/backup?download=1`} download />}
          >
            <DownloadGlassIcon className="size-3.5" />
            Export Project (.json)
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyGlassIcon className="size-4 text-primary" />
            Project Controller Identity (.pem)
          </CardTitle>
          <CardDescription>
            Generate a dedicated Ed25519 controller identity for this project, authorize its
            principal on your project canisters, and download the .pem file.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-4">
            <div className="space-y-1 text-xs">
              <p className="font-medium text-foreground">Zero-Lock-In Canister Ownership</p>
              <p className="text-muted-foreground">
                Keeps your operator key isolated while giving you full CLI control via{" "}
                <code className="font-mono">icp identity import</code>.
              </p>
            </div>
            <Button
              size="sm"
              disabled={exportingPem}
              onClick={() =>
                onConfirm({
                  title: "Generate & Export Project .pem?",
                  description: `Creates a dedicated Ed25519 controller .pem for ${projectSlug}, adds its principal as controller on ${counts.canisters} canister(s), and downloads the private key once.`,
                  confirmLabel: "Generate & Download .pem",
                  destructive: false,
                  onConfirm: handleExportPem,
                })
              }
            >
              {exportingPem ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <KeyGlassIcon className="size-3.5" />
              )}
              Export Project .pem
            </Button>
          </div>

          {exportedIdentity ? (
            <Alert>
              <ShieldAlertGlassIcon className="size-4" />
              <AlertTitle>Store {projectSlug}-controller.pem safely</AlertTitle>
              <AlertDescription className="mt-2 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-1.5 font-mono">
                  <span className="truncate">Principal: {exportedIdentity.principal}</span>
                  <CopyButton text={exportedIdentity.principal} />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-1.5 font-mono">
                  <span className="truncate">
                    icp identity import {projectSlug} ./{projectSlug}-controller.pem
                  </span>
                  <CopyButton
                    text={`icp identity import ${projectSlug} ./${projectSlug}-controller.pem`}
                  />
                </div>
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
