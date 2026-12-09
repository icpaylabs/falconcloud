"use client";

import { useState } from "react";
import {
  ChevronDownGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  LockGlassIcon,
} from "@thesvg/ui-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface BuildSettingsAccordionProps {
  installCmd: string;
  setInstallCmd: (v: string) => void;
  buildCmd: string;
  setBuildCmd: (v: string) => void;
  outputDir: string;
  setOutputDir: (v: string) => void;
  githubConnected: boolean;
  githubToken: string;
  setGithubToken: (v: string) => void;
}

export function BuildSettingsAccordion({
  installCmd,
  setInstallCmd,
  buildCmd,
  setBuildCmd,
  outputDir,
  setOutputDir,
  githubConnected,
  githubToken,
  setGithubToken,
}: BuildSettingsAccordionProps) {
  const [open, setOpen] = useState(false);
  const [showPrivateAuth, setShowPrivateAuth] = useState(false);
  const [showGithubToken, setShowGithubToken] = useState(false);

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
          <span>Build and Output Settings</span>
        </span>
        <span className="truncate font-mono text-[11px] font-normal text-muted-foreground">
          {buildCmd || "npm run build"} • {outputDir || "dist"}
        </span>
      </button>

      {open ? (
        <div className="space-y-4 border-t border-border/60 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="install-cmd" className="text-xs text-muted-foreground">
                Install Command
              </Label>
              <Input
                id="install-cmd"
                value={installCmd}
                onChange={(e) => setInstallCmd(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="build-cmd" className="text-xs text-muted-foreground">
                Build Command
              </Label>
              <Input
                id="build-cmd"
                value={buildCmd}
                onChange={(e) => setBuildCmd(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="output-dir" className="text-xs text-muted-foreground">
                Output Directory
              </Label>
              <Input
                id="output-dir"
                value={outputDir}
                onChange={(e) => setOutputDir(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <LockGlassIcon className="size-3.5 text-primary" />
                <span className="font-medium">GitHub Access:</span>
                {githubToken.trim() ? (
                  <Badge variant="default" className="h-5 text-[10px]">
                    Token Provided
                  </Badge>
                ) : githubConnected ? (
                  <Badge variant="secondary" className="h-5 text-[10px] text-success">
                    GitHub Connected
                  </Badge>
                ) : (
                  <Badge variant="outline" className="h-5 text-[10px]">
                    Public Repos
                  </Badge>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={() => setShowPrivateAuth((v) => !v)}
              >
                {showPrivateAuth
                  ? "Hide Token"
                  : githubToken.trim()
                    ? "Edit Token"
                    : "Use a token instead"}
              </Button>
            </div>

            {showPrivateAuth ? (
              <div className="flex items-center gap-2 pt-1">
                <div className="relative flex-1">
                  <Input
                    id="github-token"
                    type={showGithubToken ? "text" : "password"}
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    placeholder="ghp_... or github_pat_... (used for this deploy only)"
                    className="h-8 pr-8 font-mono text-xs"
                  />
                  <button
                    type="button"
                    aria-label={showGithubToken ? "Hide token" : "Show token"}
                    onClick={() => setShowGithubToken((v) => !v)}
                    className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
                  >
                    {showGithubToken ? (
                      <EyeOffGlassIcon className="size-3.5" />
                    ) : (
                      <EyeGlassIcon className="size-3.5" />
                    )}
                  </button>
                </div>
                {githubToken.trim() ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setGithubToken("")}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
