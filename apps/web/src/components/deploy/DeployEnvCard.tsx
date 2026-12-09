"use client";

import {
  CircleCheckGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  KeyGlassIcon,
  PlusGlassIcon,
  ShieldAlertGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export interface EnvRow {
  key: string;
  value: string;
}

interface DeployEnvCardProps {
  envMode: "raw" | "table";
  rawEnv: string;
  setRawEnv: (v: string) => void;
  envRows: EnvRow[];
  setEnvRows: (rows: EnvRow[]) => void;
  revealEnv: boolean;
  setRevealEnv: (fn: (v: boolean) => boolean) => void;
  onSyncMode: (mode: "raw" | "table") => void;
  effectiveEnvCount: number;
  hasCriticalLeaks: boolean;
  findings: Array<{ key: string; severity: string; reason: string }>;
}

export function DeployEnvCard({
  envMode,
  rawEnv,
  setRawEnv,
  envRows,
  setEnvRows,
  revealEnv,
  setRevealEnv,
  onSyncMode,
  effectiveEnvCount,
  hasCriticalLeaks,
  findings,
}: DeployEnvCardProps) {
  return (
    <Card>
      <Tabs value={envMode} onValueChange={(val) => onSyncMode(val === "raw" ? "raw" : "table")}>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <KeyGlassIcon className="size-4 text-primary" />
                2. Environment Variables (.env / .env.local)
              </CardTitle>
              <CardDescription>
                Encrypted with AES-256-GCM at rest. Injected only inside the ephemeral build sandbox
                and wiped immediately after build.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8"
                aria-label={revealEnv ? "Hide secrets" : "Show secrets"}
                title={revealEnv ? "Hide secrets" : "Show secrets"}
                onClick={() => setRevealEnv((v) => !v)}
              >
                {revealEnv ? (
                  <EyeOffGlassIcon className="size-3.5" />
                ) : (
                  <EyeGlassIcon className="size-3.5" />
                )}
              </Button>
              <TabsList>
                <TabsTrigger value="raw">Raw .env</TabsTrigger>
                <TabsTrigger value="table">Key / Value</TabsTrigger>
              </TabsList>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <TabsContent value="raw" className="mt-0">
            <div className="relative">
              <Textarea
                value={rawEnv}
                onChange={(e) => setRawEnv(e.target.value)}
                onPaste={() => setRevealEnv(() => false)}
                placeholder={`NEXT_PUBLIC_APP_NAME="My ICP App"\nNEXT_PUBLIC_API_URL=https://api.example.com`}
                rows={5}
                className={
                  !revealEnv && rawEnv.trim().length > 0
                    ? "font-mono text-xs blur-sm select-none transition-all"
                    : "font-mono text-xs transition-all"
                }
              />
              {!revealEnv && rawEnv.trim().length > 0 ? (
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
          </TabsContent>
          <TabsContent value="table" className="mt-0 space-y-2">
            {envRows.map((row, idx) => (
              <div key={idx} className="flex gap-2">
                <Input
                  value={row.key}
                  onChange={(e) => {
                    const next = [...envRows];
                    next[idx] = { ...next[idx], key: e.target.value };
                    setEnvRows(next);
                  }}
                  placeholder="NEXT_PUBLIC_KEY"
                  className="font-mono text-xs"
                />
                <Input
                  type={revealEnv ? "text" : "password"}
                  value={row.value}
                  onChange={(e) => {
                    const next = [...envRows];
                    next[idx] = { ...next[idx], value: e.target.value };
                    setEnvRows(next);
                  }}
                  onPaste={() => setRevealEnv(() => false)}
                  placeholder="value"
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setEnvRows(envRows.filter((_, i) => i !== idx))}
                >
                  <TrashGlassIcon className="size-4 text-muted-foreground" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEnvRows([...envRows, { key: "", value: "" }])}
            >
              <PlusGlassIcon className="size-3.5" />
              Add Variable
            </Button>
          </TabsContent>

          {hasCriticalLeaks ? (
            <div className="space-y-2">
              {findings
                .filter((f) => f.severity === "critical")
                .map((finding) => (
                  <Alert key={finding.key} variant="destructive">
                    <ShieldAlertGlassIcon className="size-4" />
                    <AlertTitle className="font-mono text-xs">
                      CRITICAL PUBLIC LEAK: {finding.key}
                    </AlertTitle>
                    <AlertDescription>{finding.reason}</AlertDescription>
                  </Alert>
                ))}
            </div>
          ) : effectiveEnvCount > 0 ? (
            <Alert variant="default">
              <CircleCheckGlassIcon className="size-4" />
              <AlertTitle>{effectiveEnvCount} variable(s) ready</AlertTitle>
              <AlertDescription>
                AES-256-GCM encrypted at rest, isolated to build sandbox &amp; wiped after build.
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Tabs>
    </Card>
  );
}
