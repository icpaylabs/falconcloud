"use client";

import { useState } from "react";
import {
  ChevronDownGlassIcon,
  CpuGlassIcon,
  FolderGit2GlassIcon,
} from "@thesvg/ui-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface BackendSettingsCardProps {
  backendDir: string;
  setBackendDir: (v: string) => void;
  canisterName: string;
  setCanisterName: (v: string) => void;
  entryFile: string;
  setEntryFile: (v: string) => void;
  detected: boolean;
}

export function BackendSettingsCard({
  backendDir,
  setBackendDir,
  canisterName,
  setCanisterName,
  entryFile,
  setEntryFile,
  detected,
}: BackendSettingsCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-4 rounded-xl border border-border/70 bg-muted/15 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CpuGlassIcon className="size-4 text-primary" />
          <span className="text-sm font-medium">Backend (Motoko Canister)</span>
        </div>
        <Badge variant="secondary" className="font-mono text-[10px]">
          {detected ? "Auto-Detected" : "Manual Config"}
        </Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="backend-dir" className="text-xs text-muted-foreground">
            Backend Directory
          </Label>
          <div className="relative">
            <FolderGit2GlassIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
            <Input
              id="backend-dir"
              value={backendDir}
              onChange={(e) => setBackendDir(e.target.value)}
              placeholder="backend"
              className="pl-8 font-mono text-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Backend Runtime</Label>
          <div className="flex h-9 items-center justify-between rounded-lg border border-input bg-background/60 px-3">
            <span className="font-mono text-xs text-foreground">
              Motoko (icp / mops)
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {canisterName || "app"}
            </Badge>
          </div>
        </div>
      </div>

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
            <span>Backend Build Settings</span>
          </span>
          <span className="truncate font-mono text-[11px] font-normal text-muted-foreground">
            {canisterName || "app"} • {entryFile || `${backendDir || "backend"}/src/main.mo`}
          </span>
        </button>

        {open ? (
          <div className="grid gap-3 border-t border-border/60 p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="backend-canister-name" className="text-xs text-muted-foreground">
                Canister Name
              </Label>
              <Input
                id="backend-canister-name"
                value={canisterName}
                onChange={(e) => setCanisterName(e.target.value)}
                placeholder="app"
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="backend-entry-file" className="text-xs text-muted-foreground">
                Motoko Entry File
              </Label>
              <Input
                id="backend-entry-file"
                value={entryFile}
                onChange={(e) => setEntryFile(e.target.value)}
                placeholder="backend/src/main.mo"
                className="font-mono text-xs"
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
