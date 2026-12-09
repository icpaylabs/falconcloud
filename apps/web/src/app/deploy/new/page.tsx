"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  EyeGlassIcon,
  EyeOffGlassIcon,
  FolderGit2GlassIcon,
  GitBranchGlassIcon,
  LockGlassIcon,
  RocketGlassIcon,
} from "@thesvg/ui-react";
import { parseEnvText, scanEnvVariables } from "@falconcloud/stack-detector/env";
import { DeployEnvCard, type EnvRow } from "@/components/deploy/DeployEnvCard";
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
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { consumePendingRepo } from "@/lib/pending-repo";
import { extractRepoName } from "@/lib/utils";

export default function NewDeployPage() {
  const router = useRouter();

  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [rootDir, setRootDir] = useState(".");
  const [projectName, setProjectName] = useState("");
  const [installCmd, setInstallCmd] = useState("npm install");
  const [buildCmd, setBuildCmd] = useState("npm run build");
  const [outputDir, setOutputDir] = useState("dist");

  const [githubToken, setGithubToken] = useState("");
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [showPrivateAuth, setShowPrivateAuth] = useState(false);
  const [githubConnected, setGithubConnected] = useState(false);

  const [envMode, setEnvMode] = useState<"raw" | "table">("raw");
  const [rawEnv, setRawEnv] = useState("");
  const [envRows, setEnvRows] = useState<EnvRow[]>([{ key: "", value: "" }]);
  const [revealEnv, setRevealEnv] = useState(false);
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    const pending = consumePendingRepo();
    if (pending) {
      setRepoUrl(pending);
      setProjectName(extractRepoName(pending));
    }
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((d: { ok?: boolean; githubConnected?: boolean }) => {
        if (d.ok) setGithubConnected(Boolean(d.githubConnected));
      })
      .catch(() => undefined);
  }, []);

  const effectiveEnvEntries = useMemo(() => {
    if (envMode === "raw") return parseEnvText(rawEnv);
    return envRows.filter((r) => r.key.trim().length > 0);
  }, [envMode, rawEnv, envRows]);

  const envScan = useMemo(() => scanEnvVariables(effectiveEnvEntries), [effectiveEnvEntries]);

  const handleSyncMode = (nextMode: "raw" | "table") => {
    if (nextMode === "raw") {
      setRawEnv(
        envRows
          .filter((r) => r.key.trim())
          .map((r) => `${r.key.trim()}=${r.value}`)
          .join("\n")
      );
    } else {
      const parsed = parseEnvText(rawEnv);
      setEnvRows(parsed.length > 0 ? parsed : [{ key: "", value: "" }]);
    }
    setEnvMode(nextMode);
  };

  const handleRepoUrlChange = (val: string) => {
    const prevAuto = extractRepoName(repoUrl);
    setRepoUrl(val);
    if (!projectName.trim() || projectName === prevAuto) {
      setProjectName(extractRepoName(val));
    }
  };

  const handleDeploy = async () => {
    const cleanedUrl = repoUrl.trim();
    if (!cleanedUrl) {
      toast.error("Repository URL is required");
      return;
    }
    setDeploying(true);
    try {
      const res = await fetch("/api/deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName.trim() || extractRepoName(cleanedUrl),
          repoUrl: cleanedUrl,
          branch: branch.trim() || "main",
          rootDir: rootDir.trim() || ".",
          installCmd: installCmd.trim() || "npm install",
          buildCmd: buildCmd.trim() || "npm run build",
          outputDir: outputDir.trim() || "dist",
          githubToken: githubToken.trim() || undefined,
          envEntries: effectiveEnvEntries,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        deploymentId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.deploymentId) {
        throw new Error(data.error ?? "Failed to start deployment");
      }

      toast.success("Build started! Streaming live logs...");
      router.push(`/deployments/${data.deploymentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deployment failed to start");
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Deploy a GitHub Repository On-Chain</h1>
        <p className="text-sm text-muted-foreground">
          Paste any public or private GitHub repo, add optional encrypted{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">.env</code> variables, and launch.
          Stack &amp; static export are handled automatically during build.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitBranchGlassIcon className="size-4 text-primary" />
            1. Repository &amp; Build Settings
          </CardTitle>
          <CardDescription>
            Supports Next.js (static export), Vite, Astro, CRA, and Static HTML.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="repo-url">GitHub Repository URL</Label>
            <Input
              id="repo-url"
              value={repoUrl}
              onChange={(e) => handleRepoUrlChange(e.target.value)}
              placeholder="https://github.com/owner/repo"
              className="font-mono text-xs"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="project-name">Project Name</Label>
              <Input
                id="project-name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="my-icp-app"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="branch">Branch</Label>
              <Input
                id="branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="root-dir">Root Directory</Label>
              <div className="relative">
                <FolderGit2GlassIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  id="root-dir"
                  value={rootDir}
                  onChange={(e) => setRootDir(e.target.value)}
                  placeholder="."
                  className="pl-8 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="install-cmd">Install Command</Label>
              <Input
                id="install-cmd"
                value={installCmd}
                onChange={(e) => setInstallCmd(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="build-cmd">Build Command</Label>
              <Input
                id="build-cmd"
                value={buildCmd}
                onChange={(e) => setBuildCmd(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="output-dir">Output Directory</Label>
              <Input
                id="output-dir"
                value={outputDir}
                onChange={(e) => setOutputDir(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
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
                    gh CLI Connected (Private Repos Ready)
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
                    : "Private Repo? Connect Token"}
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
        </CardContent>
      </Card>

      <DeployEnvCard
        envMode={envMode}
        rawEnv={rawEnv}
        setRawEnv={setRawEnv}
        envRows={envRows}
        setEnvRows={setEnvRows}
        revealEnv={revealEnv}
        setRevealEnv={setRevealEnv}
        onSyncMode={handleSyncMode}
        effectiveEnvCount={effectiveEnvEntries.length}
        hasCriticalLeaks={envScan.hasCriticalLeaks}
        findings={envScan.findings}
      />

      <Card className="py-0">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            <p className="font-semibold">Ready to build &amp; quote ICP cycles?</p>
            <p className="text-xs text-muted-foreground">
              FalconCloud builds your repo first, then shows an exact ICP QR code before uploading
              on-chain.
            </p>
          </div>
          <Button
            type="button"
            size="lg"
            onClick={() => void handleDeploy()}
            disabled={deploying || !repoUrl.trim()}
          >
            {deploying ? (
              <>
                <Spinner data-icon="inline-start" />
                Starting Build...
              </>
            ) : (
              <>
                <RocketGlassIcon className="size-4" />
                Deploy On-Chain
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
