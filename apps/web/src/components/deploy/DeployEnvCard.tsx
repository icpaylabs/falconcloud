"use client";

import { useRef, useState } from "react";
import {
  ChevronDownGlassIcon,
  CircleCheckGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  PlusGlassIcon,
  ShieldAlertGlassIcon,
  TrashGlassIcon,
  UploadGlassIcon,
} from "@thesvg/ui-react";
import { parseEnvText } from "@falconcloud/stack-detector/env";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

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
  const [open, setOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const parsed = parseEnvText(text);
      if (parsed.length > 0) {
        setEnvRows(parsed);
        setRawEnv(text);
        onSyncMode("table");
        setOpen(true);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleMultiLinePaste = (e: React.ClipboardEvent<HTMLInputElement>, idx: number) => {
    const text = e.clipboardData.getData("text");
    if (!text.includes("\n") && !text.includes("=")) return;
    const parsed = parseEnvText(text);
    if (parsed.length === 0) return;
    e.preventDefault();
    const next = [...envRows];
    next.splice(idx, 1, ...parsed);
    setEnvRows(next);
  };

  return (
    <div className="rounded-xl border border-border/70 bg-background/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/30"
      >
        <span className="flex items-center gap-2">
          <ChevronDownGlassIcon
            className={cn(
              "size-4 text-muted-foreground transition-transform",
              !open && "-rotate-90"
            )}
          />
          <span>Environment Variables</span>
        </span>
        {effectiveEnvCount > 0 ? (
          <Badge variant="secondary" className="h-5 font-mono text-[10px]">
            {effectiveEnvCount} var{effectiveEnvCount === 1 ? "" : "s"}
          </Badge>
        ) : (
          <span className="text-xs font-normal text-muted-foreground">Optional</span>
        )}
      </button>

      {open ? (
        <div className="space-y-4 border-t border-border/60 p-4">
          {envMode === "raw" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Paste .env contents</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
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
              </div>
              <Textarea
                value={rawEnv}
                onChange={(e) => setRawEnv(e.target.value)}
                onPaste={() => setRevealEnv(() => false)}
                placeholder={`NEXT_PUBLIC_APP_NAME="My ICP App"\nNEXT_PUBLIC_API_URL=https://api.example.com`}
                rows={4}
                className={cn(
                  "font-mono text-xs transition-all",
                  !revealEnv && rawEnv.trim().length > 0 && "blur-sm select-none"
                )}
              />
            </div>
          ) : (
            <div className="space-y-3">
              {envRows.map((row, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-border/50 bg-muted/10 p-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Key</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={row.key}
                        onChange={(e) => {
                          const next = [...envRows];
                          next[idx] = { ...next[idx], key: e.target.value };
                          setEnvRows(next);
                        }}
                        onPaste={(e) => handleMultiLinePaste(e, idx)}
                        placeholder="EXAMPLE_NAME"
                        className="font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label="Remove variable"
                        onClick={() => {
                          const next = envRows.filter((_, i) => i !== idx);
                          setEnvRows(next.length > 0 ? next : [{ key: "", value: "" }]);
                        }}
                      >
                        <TrashGlassIcon className="size-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Value</Label>
                    <div className="relative">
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
                        className="pr-9 font-mono text-xs"
                      />
                      <button
                        type="button"
                        aria-label={revealEnv ? "Hide secrets" : "Show secrets"}
                        title={revealEnv ? "Hide secrets" : "Show secrets"}
                        onClick={() => setRevealEnv((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {revealEnv ? (
                          <EyeOffGlassIcon className="size-3.5" />
                        ) : (
                          <EyeGlassIcon className="size-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <input
                ref={fileInputRef}
                type="file"
                accept=".env,.env.*,text/plain"
                className="hidden"
                onChange={handleFileImport}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadGlassIcon className="size-3.5" />
                Import .env
              </Button>
              <button
                type="button"
                onClick={() => onSyncMode(envMode === "raw" ? "table" : "raw")}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {envMode === "raw" ? "or edit key / value rows" : "or paste the .env contents"}
              </button>
            </div>

            {envMode === "table" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={() => setEnvRows([...envRows, { key: "", value: "" }])}
              >
                <PlusGlassIcon className="size-3.5" />
                Add More
              </Button>
            ) : null}
          </div>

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
        </div>
      ) : null}
    </div>
  );
}
