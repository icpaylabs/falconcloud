"use client";

import { useEffect, useState } from "react";
import {
  CircleCheckGlassIcon,
  RefreshCwGlassIcon,
  SaveGlassIcon,
  ServerGlassIcon,
  ShieldGlassIcon,
} from "@thesvg/ui-react";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_OPERATOR_SETTINGS } from "@/lib/constants";

interface SettingsState {
  runner_url: string;
  ic_host: string;
  ledger_canister_id: string;
  operator_principal: string;
  icp_per_tcycles_rate: string;
  base_deploy_fee_e8s: string;
  encryption_key_status: string;
}

export default function SettingsPage() {
  const [form, setForm] = useState<SettingsState>({ ...DEFAULT_OPERATOR_SETTINGS });
  const [runnerHealthy, setRunnerHealthy] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [liveRate, setLiveRate] = useState<{
    tcyclesPerIcp: number;
    icpPerTcycles: number;
  } | null>(null);
  const [loadingRate, setLoadingRate] = useState(false);

  const fetchRate = async (force = false) => {
    setLoadingRate(true);
    try {
      const res = await fetch(force ? "/api/icp/cycles-rate?refresh=1" : "/api/icp/cycles-rate");
      const data = (await res.json()) as {
        ok: boolean;
        tcyclesPerIcp?: number;
        icpPerTcycles?: number;
      };
      if (data.ok && typeof data.tcyclesPerIcp === "number" && typeof data.icpPerTcycles === "number") {
        setLiveRate({ tcyclesPerIcp: data.tcyclesPerIcp, icpPerTcycles: data.icpPerTcycles });
      }
    } catch {
      // ignore offline CMC errors
    } finally {
      setLoadingRate(false);
    }
  };

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/settings");
      const data = (await res.json()) as {
        ok: boolean;
        settings?: SettingsState;
        runnerHealthy?: boolean;
      };
      if (data.ok && data.settings) {
        setForm(data.settings);
        setRunnerHealthy(Boolean(data.runnerHealthy));
      }
    })();
    void fetchRate(false);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to update settings");
      }
      toast.success("Operator settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <OnboardingWizard
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Configure build runner, ICP Ledger, and cycles pricing.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOnboardingOpen(true)}
        >
          Run Setup Wizard
        </Button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <ServerGlassIcon className="size-4 text-primary" />
                Build Runner &amp; ICP Network
              </CardTitle>
              {runnerHealthy !== null ? (
                <Badge variant={runnerHealthy ? "default" : "destructive"}>
                  {runnerHealthy ? (
                    <>
                      <CircleCheckGlassIcon className="size-3.5" />
                      Runner Online
                    </>
                  ) : (
                    "Runner Offline"
                  )}
                </Badge>
              ) : null}
            </div>
            <CardDescription>
              Direct on-chain verification via <code>@icp-sdk/core</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="runner_url">Build Runner URL</Label>
              <Input
                id="runner_url"
                value={form.runner_url}
                onChange={(e) =>
                  setForm({ ...form, runner_url: e.target.value })
                }
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ic_host">IC Host</Label>
              <Input
                id="ic_host"
                value={form.ic_host}
                onChange={(e) => setForm({ ...form, ic_host: e.target.value })}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ledger_canister_id">ICP Ledger Canister ID</Label>
              <Input
                id="ledger_canister_id"
                value={form.ledger_canister_id}
                onChange={(e) =>
                  setForm({ ...form, ledger_canister_id: e.target.value })
                }
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="operator_principal">
                Operator Deposit Principal
              </Label>
              <Input
                id="operator_principal"
                value={form.operator_principal}
                onChange={(e) =>
                  setForm({ ...form, operator_principal: e.target.value })
                }
                className="font-mono text-xs"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <ShieldGlassIcon className="size-4 text-primary" />
                Cycles Rate &amp; Vault
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingRate}
                onClick={() => void fetchRate(true)}
              >
                {loadingRate ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <RefreshCwGlassIcon data-icon="inline-start" />
                )}
                Refresh Rate
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
                <p className="text-muted-foreground">Live CMC Conversion (1 ICP)</p>
                <p className="mt-1 font-mono text-sm font-semibold text-success">
                  {liveRate
                    ? `${liveRate.tcyclesPerIcp.toFixed(4)} T Cycles`
                    : loadingRate
                      ? "Querying CMC..."
                      : "Unavailable"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
                <p className="text-muted-foreground">Live 1 T Cycles Cost</p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                  {liveRate
                    ? `${liveRate.icpPerTcycles.toFixed(4)} ICP`
                    : loadingRate
                      ? "Querying CMC..."
                      : "Unavailable"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <span>AES-256-GCM Encryption Key Status</span>
              <Badge
                variant={
                  form.encryption_key_status === "configured"
                    ? "default"
                    : "outline"
                }
              >
                {form.encryption_key_status === "configured"
                  ? "ENCRYPTION_KEY Configured"
                  : "Dev Fallback (Set ENCRYPTION_KEY in .env)"}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <SaveGlassIcon data-icon="inline-start" />
            )}
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
