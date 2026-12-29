"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleCheckGlassIcon } from "@thesvg/ui-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Onboarding, useOnboarding } from "@/components/ui/onboarding";
import { toast } from "@/components/ui/sonner";
import { Spinner, SpinnerBadge } from "@/components/ui/spinner";

interface OnboardingChecksResponse {
  ok: boolean;
  completed?: boolean;
  checks?: {
    sqlite: boolean;
    packages: boolean;
    runner: boolean;
    icpCli: boolean;
  };
  details?: {
    sqliteError: string | null;
    nodeVersion: string;
    gitVersion: string | null;
    icpVersion: string | null;
    runnerUrl: string;
    operatorPrincipal: string;
  };
  installOutput?: string;
  installSucceeded?: boolean;
}

interface OnboardingWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFinished?: () => void;
}

const ICP_CLI_INSTALL_CMD = "npm install -g @icp-sdk/icp-cli";

export function OnboardingWizard({
  open,
  onOpenChange,
  onFinished,
}: OnboardingWizardProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="dark border-border bg-black p-0 text-foreground sm:max-w-lg"
      >
        <Onboarding
          totalSteps={2}
          initialStep={1}
          className="border-0 bg-black p-6 text-foreground shadow-none sm:p-8"
        >
          <OnboardingContent
            open={open}
            onOpenChange={onOpenChange}
            onFinished={onFinished}
          />
        </Onboarding>
      </DialogContent>
    </Dialog>
  );
}

function OnboardingContent({
  open,
  onOpenChange,
  onFinished,
}: OnboardingWizardProps) {
  const { goToStep } = useOnboarding();
  const [runningSetup, setRunningSetup] = useState(false);
  const [installingCli, setInstallingCli] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [status, setStatus] = useState<OnboardingChecksResponse | null>(null);
  const [installLog, setInstallLog] = useState<string | null>(null);

  const runSetup = useCallback(async () => {
    setRunningSetup(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setup" }),
      });
      const data = (await res.json()) as OnboardingChecksResponse;
      if (data.ok) {
        setStatus(data);
      }
    } catch {
      toast.error("Failed to run environment checks");
    } finally {
      setRunningSetup(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      goToStep(1);
      setInstallLog(null);
      void runSetup();
    }
  }, [open, goToStep, runSetup]);

  const handleInstallIcpCli = async () => {
    setInstallingCli(true);
    setInstallLog(null);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "install_icp_cli" }),
      });
      const data = (await res.json()) as OnboardingChecksResponse;
      setStatus(data);
      if (data.installOutput) {
        setInstallLog(data.installOutput);
      }
      if (data.installSucceeded) {
        toast.success("icp-cli installed and verified");
      } else {
        toast.error("Automatic install did not complete — use the CLI command below");
      }
    } catch {
      toast.error("Failed to install icp-cli");
    } finally {
      setInstallingCli(false);
    }
  };

  const handleGoToDashboard = async () => {
    setCompleting(true);
    try {
      await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete" }),
      });
      onOpenChange(false);
      onFinished?.();
    } finally {
      setCompleting(false);
    }
  };

  const checks = status?.checks;
  const details = status?.details;
  const coreReady = Boolean(checks?.sqlite && checks?.packages);
  const allReady = Boolean(checks?.sqlite && checks?.packages && checks?.icpCli);

  return (
    <div className="space-y-5">
      <Onboarding.StepIndicator />

      <Onboarding.Step step={1} className="space-y-5">
        <DialogHeader className="space-y-1.5 text-left">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-lg font-semibold text-foreground">
              System Setup
            </DialogTitle>
            {runningSetup || installingCli ? (
              <SpinnerBadge variant="outline">
                {installingCli ? "Installing icp-cli" : "Checking"}
              </SpinnerBadge>
            ) : allReady ? (
              <Badge className="bg-success text-success-foreground">Ready</Badge>
            ) : (
              <Badge variant="outline">Setup</Badge>
            )}
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Verifying SQLite database, workspace packages, runner, and icp-cli toolchain.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          <SetupRow
            label="SQLite Database & Schema"
            detail={
              checks?.sqlite
                ? "Initialized and connected"
                : details?.sqliteError ?? "Checking database..."
            }
            loading={runningSetup && !status}
            ok={Boolean(checks?.sqlite)}
          />
          <SetupRow
            label="Runtime & Packages"
            detail={
              details
                ? `${details.nodeVersion}${details.gitVersion ? ` • ${details.gitVersion}` : ""}`
                : "Checking Node.js and git..."
            }
            loading={runningSetup && !status}
            ok={Boolean(checks?.packages)}
          />
          <SetupRow
            label="Build Runner Service"
            detail={
              checks?.runner
                ? `Online (${details?.runnerUrl ?? "127.0.0.1:4001"})`
                : `Offline (${details?.runnerUrl ?? "127.0.0.1:4001"}) — start with npm run dev`
            }
            loading={runningSetup}
            ok={Boolean(checks?.runner)}
            optional
          />
          <SetupRow
            label="icp-cli Toolchain"
            detail={
              checks?.icpCli
                ? `${details?.icpVersion ?? "Installed"}${
                    details?.operatorPrincipal &&
                    details.operatorPrincipal !== "2vxsx-fae"
                      ? ` • ${details.operatorPrincipal.slice(0, 11)}...`
                      : ""
                  }`
                : "Not detected on PATH"
            }
            loading={runningSetup || installingCli}
            ok={Boolean(checks?.icpCli)}
          />
        </div>

        {status && !checks?.icpCli ? (
          <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-xs">
            <div className="space-y-1">
              <p className="font-medium text-foreground">icp-cli is required for mainnet deploys</p>
              <p className="text-muted-foreground">
                Install it automatically or run the command below in your terminal, then re-check.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-black px-3 py-2 font-mono text-[11px] text-foreground">
              <span className="truncate">{ICP_CLI_INSTALL_CMD}</span>
              <CopyButton text={ICP_CLI_INSTALL_CMD} />
            </div>

            {installLog ? (
              <pre className="max-h-24 overflow-y-auto rounded-lg border border-border bg-black p-2.5 font-mono text-[10px] text-muted-foreground">
                {installLog}
              </pre>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={installingCli || runningSetup}
                onClick={() => void handleInstallIcpCli()}
              >
                {installingCli ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Installing icp-cli...
                  </>
                ) : (
                  "Install icp-cli"
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={runningSetup || installingCli}
                onClick={() => void runSetup()}
              >
                {runningSetup ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Re-checking...
                  </>
                ) : (
                  "Re-check"
                )}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={runningSetup || installingCli}
            onClick={() => void runSetup()}
          >
            {runningSetup ? (
              <>
                <Spinner data-icon="inline-start" />
                Running checks...
              </>
            ) : (
              "Re-run Setup"
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={!coreReady || runningSetup || installingCli}
            onClick={() => goToStep(2)}
          >
            {allReady ? "Continue" : "Continue Anyway"}
          </Button>
        </div>
      </Onboarding.Step>

      <Onboarding.Step
        step={2}
        className="flex flex-col items-center justify-center space-y-5 py-6 text-center"
      >
        <div className="flex size-16 items-center justify-center rounded-full border border-success/30 bg-success/10 text-success">
          <CircleCheckGlassIcon className="size-9" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-xl font-semibold text-foreground">Setup Complete</h3>
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
            SQLite database, packages, and environment checks are ready. You can now deploy GitHub
            repositories directly to ICP canisters.
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          className="w-full max-w-xs"
          disabled={completing}
          onClick={() => void handleGoToDashboard()}
        >
          {completing ? (
            <>
              <Spinner data-icon="inline-start" />
              Opening Dashboard...
            </>
          ) : (
            "Next — Go to Dashboard"
          )}
        </Button>
      </Onboarding.Step>
    </div>
  );
}

function SetupRow({
  label,
  detail,
  loading,
  ok,
  optional = false,
}: {
  label: string;
  detail: string;
  loading: boolean;
  ok: boolean;
  optional?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
      <div className="min-w-0">
        <p className="font-medium text-foreground">{label}</p>
        <p className="mt-0.5 break-words font-mono text-[11px] text-muted-foreground">{detail}</p>
      </div>
      <div className="shrink-0">
        {loading ? (
          <Spinner className="size-4 text-muted-foreground" />
        ) : ok ? (
          <CircleCheckGlassIcon className="size-4 text-success" />
        ) : (
          <Badge variant="outline" className="text-[10px] text-muted-foreground">
            {optional ? "Optional" : "Action needed"}
          </Badge>
        )}
      </div>
    </div>
  );
}
