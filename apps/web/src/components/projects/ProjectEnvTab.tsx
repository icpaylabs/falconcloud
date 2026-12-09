"use client";

import {
  EyeGlassIcon,
  EyeOffGlassIcon,
  KeyGlassIcon,
  PlusGlassIcon,
  ShieldAlertGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import type { EnvFinding, MaskedEnvRow } from "@/services/projects/projectDetailService";

interface ProjectEnvTabProps {
  envVars: MaskedEnvRow[];
  envFindings: EnvFinding[];
  rawEnvInput: string;
  setRawEnvInput: (v: string) => void;
  revealEnv: boolean;
  setRevealEnv: (fn: (v: boolean) => boolean) => void;
  busy: boolean;
  onSaveEnv: () => Promise<void>;
  onDeleteEnv: (envId: string) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectEnvTab({
  envVars,
  envFindings,
  rawEnvInput,
  setRawEnvInput,
  revealEnv,
  setRevealEnv,
  busy,
  onSaveEnv,
  onDeleteEnv,
  onConfirm,
}: ProjectEnvTabProps) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <KeyGlassIcon className="size-4 text-primary" />
                Add / Update Encrypted .env Variables
              </CardTitle>
              <CardDescription>
                Paste raw <code>KEY=VALUE</code> lines. Values are encrypted with AES-256-GCM before
                storage in SQLite.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setRevealEnv((v) => !v)}>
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
              onPaste={() => setRevealEnv(() => false)}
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
                  onClick={() => setRevealEnv(() => true)}
                  className="pointer-events-auto shadow-md"
                >
                  <EyeGlassIcon className="size-3.5" />
                  Secrets Blurred — Click to View
                </Button>
              </div>
            ) : null}
          </div>
          <Button size="sm" onClick={() => void onSaveEnv()} disabled={busy || !rawEnvInput.trim()}>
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
                      <span className="text-muted-foreground">{v.maskedValue}</span>
                      <Badge variant={v.isPublicPrefix ? "secondary" : "outline"}>
                        {v.isPublicPrefix ? "Public" : "Build-only"}
                      </Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        onConfirm({
                          title: `Delete ${v.key}?`,
                          description:
                            "This removes the encrypted environment variable from the project vault. Future deployments will no longer receive it.",
                          confirmLabel: "Delete Variable",
                          destructive: true,
                          onConfirm: () => onDeleteEnv(v.id),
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
    </div>
  );
}
