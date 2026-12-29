"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CpuGlassIcon,
  FolderGit2GlassIcon,
  GitBranchGlassIcon,
} from "@thesvg/ui-react";
import { parseEnvText, scanEnvVariables } from "@falconcloud/stack-detector/env";
import { BackendSettingsCard } from "@/components/deploy/BackendSettingsCard";
import { BuildSettingsAccordion } from "@/components/deploy/BuildSettingsAccordion";
import { DeployEnvCard, type EnvRow } from "@/components/deploy/DeployEnvCard";
import {
  BranchCombobox,
  RepoUrlCombobox,
  type ConnectedRepoOption,
} from "@/components/deploy/RepoAndBranchInputs";
import {
  StaticBundleDropzone,
  type UploadedStaticFile,
} from "@/components/deploy/StaticBundleDropzone";
import { FrameworkBadge } from "@/components/framework-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { consumePendingRepo } from "@/lib/pending-repo";
import { extractRepoName } from "@/lib/utils";

const DRAFT_KEY = "falconcloud:deploy-new-draft";

function extractGithubSlug(url: string): string | null {
  const match = url.trim().match(/^https?:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i);
  return match ? match[1] : null;
}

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
  const [githubConnected, setGithubConnected] = useState(false);
  const [connectedRepos, setConnectedRepos] = useState<ConnectedRepoOption[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [detectedFramework, setDetectedFramework] = useState<string | null>(null);
  const [detectedBackend, setDetectedBackend] = useState<{
    backendDir: string;
    entryFile: string | null;
    canisterName: string | null;
  } | null>(null);
  const [deployFrontend, setDeployFrontend] = useState(true);
  const [deployBackend, setDeployBackend] = useState(false);
  const [backendDir, setBackendDir] = useState("backend");
  const [backendCanisterName, setBackendCanisterName] = useState("app");
  const [backendEntryFile, setBackendEntryFile] = useState("backend/src/main.mo");
  const [detectingStack, setDetectingStack] = useState(false);
  const draftHydratedRef = useRef(false);
  const userTouchedTargetRef = useRef(false);

  const [envMode, setEnvMode] = useState<"raw" | "table">("table");
  const [sourceMode, setSourceMode] = useState<"git" | "upload">("git");
  const [uploadedFiles, setUploadedFiles] = useState<UploadedStaticFile[]>([]);
  const [rawEnv, setRawEnv] = useState("");
  const [envRows, setEnvRows] = useState<EnvRow[]>([{ key: "", value: "" }]);
  const [revealEnv, setRevealEnv] = useState(false);
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryRepo = params.get("repo")?.trim();
    const queryBranch = params.get("branch")?.trim();
    const pending = queryRepo || consumePendingRepo();
    if (pending) {
      setRepoUrl(pending);
      setProjectName(extractRepoName(pending));
      if (queryBranch) setBranch(queryBranch);
    } else {
      try {
        const saved = localStorage.getItem(DRAFT_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<{
            repoUrl: string;
            branch: string;
            rootDir: string;
            projectName: string;
            installCmd: string;
            buildCmd: string;
            outputDir: string;
            detectedFramework: string | null;
            deployFrontend: boolean;
            deployBackend: boolean;
            backendDir: string;
            backendCanisterName: string;
            backendEntryFile: string;
            envMode: "raw" | "table";
            rawEnv: string;
            envRows: EnvRow[];
          }>;
          if (typeof parsed.repoUrl === "string") setRepoUrl(parsed.repoUrl);
          if (typeof parsed.branch === "string") setBranch(parsed.branch);
          if (typeof parsed.rootDir === "string") setRootDir(parsed.rootDir);
          if (typeof parsed.projectName === "string") setProjectName(parsed.projectName);
          if (typeof parsed.installCmd === "string") setInstallCmd(parsed.installCmd);
          if (typeof parsed.buildCmd === "string") setBuildCmd(parsed.buildCmd);
          if (typeof parsed.outputDir === "string") setOutputDir(parsed.outputDir);
          if (typeof parsed.detectedFramework === "string") setDetectedFramework(parsed.detectedFramework);
          if (typeof parsed.deployFrontend === "boolean") {
            setDeployFrontend(parsed.deployFrontend);
            userTouchedTargetRef.current = true;
          }
          if (typeof parsed.deployBackend === "boolean") {
            setDeployBackend(parsed.deployBackend);
            userTouchedTargetRef.current = true;
          }
          if (typeof parsed.backendDir === "string") setBackendDir(parsed.backendDir);
          if (typeof parsed.backendCanisterName === "string") setBackendCanisterName(parsed.backendCanisterName);
          if (typeof parsed.backendEntryFile === "string") setBackendEntryFile(parsed.backendEntryFile);
          if (parsed.envMode === "raw" || parsed.envMode === "table") setEnvMode(parsed.envMode);
          if (typeof parsed.rawEnv === "string") setRawEnv(parsed.rawEnv);
          if (Array.isArray(parsed.envRows) && parsed.envRows.length > 0) setEnvRows(parsed.envRows);
        }
      } catch {
        // ignore invalid draft storage
      }
    }
    draftHydratedRef.current = true;

    void fetch("/api/github/connection")
      .then((r) => r.json())
      .then((d: { ok?: boolean; connected?: boolean; repos?: ConnectedRepoOption[] }) => {
        if (d.ok) {
          setGithubConnected(Boolean(d.connected));
          if (Array.isArray(d.repos)) setConnectedRepos(d.repos);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          repoUrl,
          branch,
          rootDir,
          projectName,
          installCmd,
          buildCmd,
          outputDir,
          detectedFramework,
          deployFrontend,
          deployBackend,
          backendDir,
          backendCanisterName,
          backendEntryFile,
          envMode,
          rawEnv,
          envRows,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    repoUrl,
    branch,
    rootDir,
    projectName,
    installCmd,
    buildCmd,
    outputDir,
    detectedFramework,
    deployFrontend,
    deployBackend,
    backendDir,
    backendCanisterName,
    backendEntryFile,
    envMode,
    rawEnv,
    envRows,
  ]);

  useEffect(() => {
    const trimmed = repoUrl.trim();
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\.git)?\/?$/i.test(trimmed)) {
      setBranches([]);
      setDetectedFramework(null);
      setDetectedBackend(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setDetectingStack(true);
      void fetch("/api/github/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl: trimmed,
          branch: branch.trim() || undefined,
          rootDir: rootDir.trim() || ".",
          githubToken: githubToken.trim() || undefined,
        }),
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then(
          (d: {
            ok?: boolean;
            branches?: string[];
            suggestedRootDir?: string;
            detectedStack?: {
              framework?: string;
              installCmd?: string;
              buildCmd?: string;
              outputDir?: string;
            } | null;
            detectedBackend?: {
              detected: boolean;
              backendDir: string;
              entryFile: string | null;
              canisterName: string | null;
            } | null;
          }) => {
            if (d.ok && Array.isArray(d.branches)) {
              setBranches(d.branches);
            }
            if (d.ok && d.suggestedRootDir && rootDir.trim() === ".") {
              setRootDir(d.suggestedRootDir);
            }
            if (d.ok && d.detectedStack) {
              if (d.detectedStack.framework) setDetectedFramework(d.detectedStack.framework);
              if (typeof d.detectedStack.installCmd === "string") setInstallCmd(d.detectedStack.installCmd);
              if (typeof d.detectedStack.buildCmd === "string") setBuildCmd(d.detectedStack.buildCmd);
              if (typeof d.detectedStack.outputDir === "string") setOutputDir(d.detectedStack.outputDir);
            } else if (d.ok) {
              setDetectedFramework(null);
            }
            if (d.ok && d.detectedBackend?.detected) {
              setDetectedBackend({
                backendDir: d.detectedBackend.backendDir,
                entryFile: d.detectedBackend.entryFile,
                canisterName: d.detectedBackend.canisterName,
              });
              if (!userTouchedTargetRef.current) {
                setDeployBackend(true);
                setDeployFrontend(Boolean(d.detectedStack));
              }
              setBackendDir(d.detectedBackend.backendDir || "backend");
              setBackendCanisterName(d.detectedBackend.canisterName || "app");
              setBackendEntryFile(
                d.detectedBackend.entryFile ||
                  `${d.detectedBackend.backendDir || "backend"}/src/main.mo`
              );
            } else if (d.ok) {
              setDetectedBackend(null);
              if (!userTouchedTargetRef.current) {
                setDeployBackend(false);
                setDeployFrontend(true);
              }
            }
          }
        )
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) setDetectingStack(false);
        });
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
      setDetectingStack(false);
    };
  }, [repoUrl, branch, rootDir, githubToken]);

  const effectiveEnvEntries = useMemo(() => {
    if (envMode === "raw") return parseEnvText(rawEnv);
    return envRows.filter((r) => r.key.trim().length > 0);
  }, [envMode, rawEnv, envRows]);

  const envScan = useMemo(() => scanEnvVariables(effectiveEnvEntries), [effectiveEnvEntries]);
  const repoSlug = useMemo(() => extractGithubSlug(repoUrl), [repoUrl]);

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
    if (val.trim() !== repoUrl.trim()) {
      userTouchedTargetRef.current = false;
    }
    setRepoUrl(val);
    if (!projectName.trim() || projectName === prevAuto) {
      setProjectName(extractRepoName(val));
    }
  };

  const handleDeploy = async () => {
    if (sourceMode === "upload") {
      if (uploadedFiles.length === 0) {
        toast.error("Choose a static folder first");
        return;
      }
      setDeploying(true);
      try {
        const res = await fetch("/api/deploy/bundle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: projectName.trim() || "static-site",
            files: uploadedFiles.map((f) => ({
              path: f.path,
              contentBase64: f.contentBase64,
            })),
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          deploymentId?: string;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.deploymentId) {
          throw new Error(data.error ?? "Failed to upload static bundle");
        }
        toast.success("Static bundle ready! Preparing ICP checkout...");
        router.push(`/deployments/${data.deploymentId}`);
        return;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
        setDeploying(false);
        return;
      }
    }

    const cleanedUrl = repoUrl.trim();
    if (!cleanedUrl) {
      toast.error("Repository URL is required");
      return;
    }
    const deployTarget =
      deployFrontend && deployBackend
        ? "fullstack"
        : deployBackend
          ? "backend"
          : "frontend";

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
          deployTarget,
          installCmd: installCmd.trim() || "npm install",
          buildCmd: buildCmd.trim() || "npm run build",
          outputDir: outputDir.trim() || "dist",
          backendDir: backendDir.trim() || "backend",
          backendCanisterName: backendCanisterName.trim() || "app",
          backendEntryFile: backendEntryFile.trim() || undefined,
          githubToken: githubToken.trim() || undefined,
          envEntries: effectiveEnvEntries,
        }),
      });
      const rawText = await res.text();
      let data: { ok?: boolean; deploymentId?: string; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        throw new Error(rawText || `Server error (${res.status})`);
      }
      if (!res.ok || !data.ok || !data.deploymentId) {
        throw new Error(data.error ?? "Failed to start deployment");
      }

      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore storage errors
      }
      toast.success("Build started! Streaming live logs...");
      router.push(`/deployments/${data.deploymentId}`);
      return;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deployment failed to start");
      setDeploying(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader className="space-y-4 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-2xl font-bold tracking-tight">New Project</CardTitle>
            <div className="inline-flex rounded-lg border border-border bg-muted/30 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSourceMode("git")}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  sourceMode === "git"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Git Repository
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("upload")}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  sourceMode === "upload"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Upload Folder
              </button>
            </div>
          </div>

          {sourceMode === "git" && repoSlug ? (
            <div className="rounded-xl border border-border/70 bg-muted/25 px-4 py-3">
              <p className="text-xs text-muted-foreground">Importing from GitHub</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
                    <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
                  </svg>
                  <span className="font-mono text-xs sm:text-sm">{repoSlug}</span>
                </span>
                <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                  <GitBranchGlassIcon className="size-3.5" />
                  {branch || "main"}
                </span>
                <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                  <FolderGit2GlassIcon className="size-3.5" />
                  {rootDir || "."}
                </span>
              </div>
              {detectedBackend ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border/50 pt-2 text-xs">
                  <Badge variant="secondary" className="font-mono text-[10px] text-primary">
                    Motoko Backend Detected
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {detectedBackend.entryFile ?? `${detectedBackend.backendDir}/src/main.mo`} (
                    {deployFrontend && deployBackend ? "2 canisters" : "1 canister"})
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-5">
          {sourceMode === "upload" ? (
            <StaticBundleDropzone
              projectName={projectName}
              setProjectName={setProjectName}
              files={uploadedFiles}
              setFiles={setUploadedFiles}
            />
          ) : (
            <>
              <div className="space-y-1.5">
            <Label htmlFor="repo-url" className="text-xs text-muted-foreground">
              GitHub Repository URL
            </Label>
            <RepoUrlCombobox
              value={repoUrl}
              onChange={handleRepoUrlChange}
              repos={connectedRepos}
              onSelectRepo={(repo) => {
                setRepoUrl(repo.htmlUrl);
                setProjectName(repo.name);
                if (repo.defaultBranch) setBranch(repo.defaultBranch);
              }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-name" className="text-xs text-muted-foreground">
                Project Name
              </Label>
              <Input
                id="project-name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="my-icp-app"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch" className="text-xs text-muted-foreground">
                Branch
              </Label>
              <BranchCombobox value={branch} onChange={setBranch} branches={branches} />
            </div>
          </div>

          {/* Deploy Target Switches */}
          <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
              <span className="text-xs font-medium text-muted-foreground">
                Deployment Targets
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {deployFrontend && deployBackend
                  ? "Full-Stack (2 Canisters)"
                  : deployBackend
                    ? "Backend Only (1 Canister)"
                    : "Frontend Only (1 Canister)"}
              </Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-xs">
                <Label htmlFor="switch-frontend" className="cursor-pointer font-medium">
                  Frontend (Asset Canister)
                </Label>
                <Switch
                  id="switch-frontend"
                  checked={deployFrontend}
                  onCheckedChange={(checked) => {
                    userTouchedTargetRef.current = true;
                    if (!checked && !deployBackend) {
                      setDeployBackend(true);
                    }
                    setDeployFrontend(Boolean(checked));
                  }}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-xs">
                <Label
                  htmlFor="switch-backend"
                  className="flex cursor-pointer items-center gap-1.5 font-medium"
                >
                  <CpuGlassIcon className="size-3.5 text-primary" />
                  Backend (Motoko Canister)
                </Label>
                <Switch
                  id="switch-backend"
                  checked={deployBackend}
                  onCheckedChange={(checked) => {
                    userTouchedTargetRef.current = true;
                    if (!checked && !deployFrontend) {
                      setDeployFrontend(true);
                    }
                    setDeployBackend(Boolean(checked));
                  }}
                />
              </div>
            </div>
          </div>

          {deployFrontend ? (
            <div className="space-y-4 rounded-xl border border-border/70 bg-muted/15 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderGit2GlassIcon className="size-4 text-primary" />
                  <span className="text-sm font-medium">
                    Frontend (Asset Canister)
                  </span>
                </div>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {detectedFramework ? "Auto-Detected" : "Static / SPA"}
                </Badge>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="root-dir" className="text-xs text-muted-foreground">
                    Root Directory
                  </Label>
                  <div className="relative">
                    <FolderGit2GlassIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                    <Input
                      id="root-dir"
                      value={rootDir}
                      onChange={(e) => setRootDir(e.target.value)}
                      placeholder="./"
                      className="pl-8 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Framework Preset</Label>
                  <div className="flex h-9 items-center justify-between rounded-lg border border-input bg-background/60 px-3">
                    {detectingStack ? (
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Spinner className="size-3.5" />
                        Detecting...
                      </span>
                    ) : detectedFramework ? (
                      <FrameworkBadge
                        framework={detectedFramework === "static" ? "static-html" : detectedFramework}
                        className="bg-transparent px-0 text-xs"
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground">Auto-detect</span>
                    )}
                  </div>
                </div>
              </div>

              <BuildSettingsAccordion
                installCmd={installCmd}
                setInstallCmd={setInstallCmd}
                buildCmd={buildCmd}
                setBuildCmd={setBuildCmd}
                outputDir={outputDir}
                setOutputDir={setOutputDir}
                githubConnected={githubConnected}
                githubToken={githubToken}
                setGithubToken={setGithubToken}
              />
            </div>
          ) : null}

          {deployBackend ? (
            <BackendSettingsCard
              backendDir={backendDir}
              setBackendDir={setBackendDir}
              canisterName={backendCanisterName}
              setCanisterName={setBackendCanisterName}
              entryFile={backendEntryFile}
              setEntryFile={setBackendEntryFile}
              detected={Boolean(detectedBackend)}
            />
          ) : null}

          {!deployFrontend && !githubConnected ? (
            <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/15 p-4">
              <Label htmlFor="backend-gh-token" className="text-xs text-muted-foreground">
                GitHub Personal Access Token (Optional, for private repos)
              </Label>
              <Input
                id="backend-gh-token"
                type="password"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                placeholder="ghp_... (leave blank for public repos)"
                className="font-mono text-xs"
              />
            </div>
          ) : null}

          <div className="space-y-3 pt-1">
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
          </div>
            </>
          )}

          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => void handleDeploy()}
            disabled={
              deploying ||
              (sourceMode === "git" ? !repoUrl.trim() : uploadedFiles.length === 0)
            }
          >
            {deploying ? (
              <>
                <Spinner data-icon="inline-start" />
                Starting Build...
              </>
            ) : (
              "Deploy"
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
