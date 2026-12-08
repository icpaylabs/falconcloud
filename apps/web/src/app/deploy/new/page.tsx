"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckGlassIcon,
  ChevronDownGlassIcon,
  CircleCheckGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  FolderGit2GlassIcon,
  GitBranchGlassIcon,
  InfoGlassIcon,
  KeyGlassIcon,
  LockGlassIcon,
  PlusGlassIcon,
  RocketGlassIcon,
  ScanGlassIcon,
  SearchGlassIcon,
  ShieldAlertGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import { toast } from "@/components/ui/sonner";
import {
  parseEnvText,
  scanEnvVariables,
} from "@falconcloud/stack-detector/env";
import type { StackDetectionResult } from "@falconcloud/stack-detector";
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
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner, SpinnerBadge } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { extractRepoName } from "@/lib/utils";

interface EnvRow {
  key: string;
  value: string;
}

interface DetectedRootCandidate {
  path: string;
  framework: string;
  frameworkLabel: string;
  packageManager: string;
}

function NewDeployForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [repoUrl, setRepoUrl] = useState(searchParams.get("repo") ?? "");
  const [branch, setBranch] = useState("main");
  const [rootDir, setRootDir] = useState(".");
  const [projectName, setProjectName] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [showPrivateAuth, setShowPrivateAuth] = useState(false);
  const [githubConnected, setGithubConnected] = useState(false);
  const [detectedRootDirs, setDetectedRootDirs] = useState<DetectedRootCandidate[]>([]);
  const [repoBranches, setRepoBranches] = useState<string[]>([]);
  const [repoDirectories, setRepoDirectories] = useState<string[]>([]);
  const [inspectingRepo, setInspectingRepo] = useState(false);
  const [repoIsPrivate, setRepoIsPrivate] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branchQuery, setBranchQuery] = useState("");
  const [rootDirMenuOpen, setRootDirMenuOpen] = useState(false);

  const [detecting, setDetecting] = useState(false);
  const [detection, setDetection] = useState<StackDetectionResult | null>(null);
  const [installCmd, setInstallCmd] = useState("npm install");
  const [buildCmd, setBuildCmd] = useState("npm run build");
  const [outputDir, setOutputDir] = useState("dist");

  const [envMode, setEnvMode] = useState<"raw" | "table">("raw");
  const [rawEnv, setRawEnv] = useState("");
  const [envRows, setEnvRows] = useState<EnvRow[]>([{ key: "", value: "" }]);
  const [revealEnv, setRevealEnv] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const lastInspectedKeyRef = useRef<string>("");
  const skipNextInspectRef = useRef<boolean>(false);

  const effectiveEnvEntries = useMemo(() => {
    if (envMode === "raw") {
      return parseEnvText(rawEnv);
    }
    return envRows.filter((r) => r.key.trim().length > 0);
  }, [envMode, rawEnv, envRows]);

  const envScan = useMemo(
    () => scanEnvVariables(effectiveEnvEntries),
    [effectiveEnvEntries]
  );

  const runDetect = useCallback(
    async (targetRepo?: string, targetRootDir?: string, targetBranch?: string) => {
      const url = (targetRepo ?? repoUrl).trim();
      if (!url) {
        toast.error("Please paste a GitHub repository URL first");
        return;
      }
      setDetecting(true);
      try {
        const effectiveBranch =
          targetBranch !== undefined
            ? targetBranch.trim()
            : targetRepo
              ? ""
              : branch.trim();
        const res = await fetch("/api/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            repoUrl: url,
            branch: effectiveBranch || undefined,
            rootDir: (targetRootDir ?? rootDir).trim() || ".",
            githubToken: githubToken.trim() || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          repoUrl?: string;
          branch?: string;
          rootDir?: string;
          autoSelectedRootDir?: boolean;
          detectedRootDirs?: DetectedRootCandidate[];
          allDirectories?: string[];
          branches?: string[];
          isPrivate?: boolean;
          detection?: StackDetectionResult;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.detection) {
          throw new Error(data.error ?? "Stack detection failed");
        }
        if (data.repoUrl) {
          skipNextInspectRef.current = true;
          lastInspectedKeyRef.current = `${data.repoUrl.trim()}|${githubToken.trim()}`;
          setRepoUrl(data.repoUrl);
        }
        if (data.branch) setBranch(data.branch);
        if (data.rootDir) setRootDir(data.rootDir);
        setDetectedRootDirs(data.detectedRootDirs ?? []);
        if (data.allDirectories && data.allDirectories.length > 0) {
          setRepoDirectories(data.allDirectories);
        }
        if (data.branches && data.branches.length > 0) {
          setRepoBranches(data.branches);
        }
        if (typeof data.isPrivate === "boolean") {
          setRepoIsPrivate(data.isPrivate);
        }
        setDetection(data.detection);
        setInstallCmd(data.detection.installCmd);
        setBuildCmd(data.detection.buildCmd);
        setOutputDir(data.detection.outputDir);
        if (!projectName) {
          setProjectName(extractRepoName(data.repoUrl ?? url));
        }
        toast.success(
          data.autoSelectedRootDir && data.rootDir
            ? `Auto-detected ${data.detection.frameworkLabel} in ${data.rootDir}/`
            : `Detected ${data.detection.frameworkLabel} (${data.detection.packageManager})`
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to detect stack");
      } finally {
        setDetecting(false);
      }
    },
    [branch, githubToken, projectName, repoUrl, rootDir]
  );

  const inspectGithubRepo = useCallback(
    async (targetUrl: string, targetBranch?: string, force = false) => {
      const cleaned = targetUrl.trim();
      if (!/^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+/i.test(cleaned)) {
        return;
      }
      const key = `${cleaned}|${targetBranch?.trim() ?? ""}|${githubToken.trim()}`;
      if (!force && lastInspectedKeyRef.current === key) {
        return;
      }
      lastInspectedKeyRef.current = key;
      setInspectingRepo(true);
      try {
        const res = await fetch("/api/github/inspect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({
            repoUrl: cleaned,
            branch: targetBranch?.trim() || undefined,
            githubToken: githubToken.trim() || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          repoUrl?: string;
          branch?: string;
          isPrivate?: boolean;
          branches?: string[];
          directories?: string[];
          suggestedRootDir?: string;
        };
        if (res.ok && data.ok) {
          if (data.branches) setRepoBranches(data.branches);
          if (data.directories) setRepoDirectories(data.directories);
          setRepoIsPrivate(Boolean(data.isPrivate));
          if (!targetBranch && data.branch) setBranch(data.branch);
          if (data.suggestedRootDir) setRootDir(data.suggestedRootDir);
          if (!projectName) {
            setProjectName(extractRepoName(data.repoUrl ?? cleaned));
          }
        }
      } catch {
        // silent background inspect
      } finally {
        setInspectingRepo(false);
      }
    },
    [githubToken, projectName]
  );

  useEffect(() => {
    const savedTok = window.sessionStorage.getItem("falconcloud-gh-token");
    if (savedTok) {
      setGithubToken(savedTok);
    }
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((d: { ok?: boolean; githubConnected?: boolean }) => {
        if (d.ok) setGithubConnected(Boolean(d.githubConnected));
      })
      .catch(() => undefined);

    let pendingRepo = searchParams.get("repo");
    let pendingAuto = searchParams.get("autoDetect") === "1";
    let pendingFromSession = false;
    if (!pendingRepo) {
      try {
        const rawPending = window.sessionStorage.getItem("falconcloud-pending-deploy");
        if (rawPending) {
          const parsed = JSON.parse(rawPending) as {
            repo?: string;
            autoDetect?: boolean;
          };
          if (parsed.repo) {
            pendingRepo = parsed.repo;
            pendingAuto = Boolean(parsed.autoDetect);
            pendingFromSession = true;
          }
        }
      } catch {
        // ignore invalid pending payload
      }
    }

    if (pendingRepo) {
      setRepoUrl(pendingRepo);
      if (pendingFromSession) {
        setTimeout(() => {
          window.sessionStorage.removeItem("falconcloud-pending-deploy");
        }, 0);
      }
      if (pendingAuto) {
        skipNextInspectRef.current = true;
        lastInspectedKeyRef.current = `${pendingRepo.trim()}||${(savedTok ?? "").trim()}`;
        void runDetect(pendingRepo);
      }
    } else {
      try {
        const rawDraft = window.localStorage.getItem("falconcloud-deploy-draft");
        if (rawDraft) {
          const d = JSON.parse(rawDraft) as {
            repoUrl?: string;
            branch?: string;
            rootDir?: string;
            projectName?: string;
            installCmd?: string;
            buildCmd?: string;
            outputDir?: string;
            envMode?: "raw" | "table";
            rawEnv?: string;
            envRows?: EnvRow[];
          };
          if (d.repoUrl) setRepoUrl(d.repoUrl);
          if (d.branch) setBranch(d.branch);
          if (d.rootDir) setRootDir(d.rootDir);
          if (d.projectName) setProjectName(d.projectName);
          if (d.installCmd) setInstallCmd(d.installCmd);
          if (d.buildCmd) setBuildCmd(d.buildCmd);
          if (d.outputDir) setOutputDir(d.outputDir);
          if (d.envMode) setEnvMode(d.envMode);
          if (typeof d.rawEnv === "string") setRawEnv(d.rawEnv);
          if (Array.isArray(d.envRows) && d.envRows.length > 0) setEnvRows(d.envRows);
        }
      } catch {
        // ignore invalid draft
      }
    }
    setDraftHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draftHydrated) return;
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(
          "falconcloud-deploy-draft",
          JSON.stringify({
            repoUrl,
            branch,
            rootDir,
            projectName,
            installCmd,
            buildCmd,
            outputDir,
            envMode,
            rawEnv,
            envRows,
          })
        );
      } catch {
        // ignore storage quota errors
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [
    draftHydrated,
    repoUrl,
    branch,
    rootDir,
    projectName,
    installCmd,
    buildCmd,
    outputDir,
    envMode,
    rawEnv,
    envRows,
  ]);

  const repoInspectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleInspect = useCallback(
    (nextUrl: string) => {
      if (repoInspectTimerRef.current) {
        clearTimeout(repoInspectTimerRef.current);
      }
      const trimmed = nextUrl.trim();
      if (!/^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+/i.test(trimmed)) {
        return;
      }
      repoInspectTimerRef.current = setTimeout(() => {
        void inspectGithubRepo(trimmed);
      }, 600);
    },
    [inspectGithubRepo]
  );

  const syncRawToTable = () => {
    const parsed = parseEnvText(rawEnv);
    setEnvRows(parsed.length > 0 ? parsed : [{ key: "", value: "" }]);
    setEnvMode("table");
  };

  const syncTableToRaw = () => {
    const text = envRows
      .filter((r) => r.key.trim())
      .map((r) => `${r.key.trim()}=${r.value}`)
      .join("\n");
    setRawEnv(text);
    setEnvMode("raw");
  };

  const handleDeploy = async () => {
    if (!repoUrl.trim()) {
      toast.error("Repository URL is required");
      return;
    }
    setDeploying(true);
    try {
      // 1. Create Project
      const projRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName.trim() || extractRepoName(repoUrl),
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || "main",
          rootDir: rootDir.trim() || ".",
          framework: detection?.framework ?? "unknown",
          packageManager: detection?.packageManager ?? "npm",
          installCmd,
          buildCmd,
          outputDir,
        }),
      });
      const projData = (await projRes.json()) as {
        ok: boolean;
        project?: { id: string };
        error?: string;
      };
      if (!projRes.ok || !projData.ok || !projData.project) {
        throw new Error(projData.error ?? "Failed to create project");
      }

      const projectId = projData.project.id;

      // 2. Save Encrypted .env vars if any
      if (effectiveEnvEntries.length > 0) {
        const envRes = await fetch(`/api/projects/${projectId}/env`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entries: effectiveEnvEntries,
            replaceAll: true,
          }),
        });
        if (!envRes.ok) {
          throw new Error("Failed to encrypt and save environment variables");
        }
      }

      // 3. Trigger Build & Deployment
      const depRes = await fetch(`/api/projects/${projectId}/deploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch: branch.trim() || "main",
          githubToken: githubToken.trim() || undefined,
        }),
      });
      const depData = (await depRes.json()) as {
        ok: boolean;
        deploymentId?: string;
        error?: string;
      };
      if (!depRes.ok || !depData.ok || !depData.deploymentId) {
        throw new Error(depData.error ?? "Failed to start deployment");
      }

      window.localStorage.removeItem("falconcloud-deploy-draft");
      toast.success("Build started! Streaming live logs...");
      router.push(`/deployments/${depData.deploymentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deployment failed to start");
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Deploy a GitHub Repository On-Chain
        </h1>
        <p className="text-sm text-muted-foreground">
          Paste any public GitHub repo, verify static compatibility, add optional
          encrypted{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">.env</code>{" "}
          variables, and launch.
        </p>
      </div>

      {/* Step 1: Repository & Stack Detection */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <GitBranchGlassIcon className="size-4 text-primary" />
                1. Repository &amp; Stack Detection
              </CardTitle>
              <CardDescription>
                Supports Next.js (static export), Vite, Astro, CRA, and Static HTML.
              </CardDescription>
            </div>
            {detection ? (
              <Badge variant="default">
                {detection.frameworkLabel} • Ready
              </Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="repo-url">GitHub Repository URL</Label>
            <div className="flex gap-2">
              <Input
                id="repo-url"
                value={repoUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setRepoUrl(val);
                  scheduleInspect(val);
                }}
                placeholder="https://github.com/owner/repo"
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => void runDetect()}
                disabled={detecting}
              >
                {detecting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Detecting...
                  </>
                ) : (
                  <>
                    <ScanGlassIcon className="h-4 w-4" />
                    Detect Stack
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="project-name">Project Name</Label>
              <Input
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="my-icp-app"
              />
            </div>
            <div className="relative space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="branch">Branch</Label>
                {inspectingRepo ? (
                  <SpinnerBadge variant="outline" className="h-4 px-1.5 text-[10px]">
                    Syncing
                  </SpinnerBadge>
                ) : repoBranches.length > 0 ? (
                  <span className="text-[10px] text-muted-foreground">
                    {repoBranches.length} branch{repoBranches.length === 1 ? "" : "es"}
                  </span>
                ) : null}
              </div>
              <div className="relative">
                <button
                  id="branch"
                  type="button"
                  onClick={() => {
                    const nextOpen = !branchMenuOpen;
                    setBranchMenuOpen(nextOpen);
                    setRootDirMenuOpen(false);
                    if (nextOpen && repoBranches.length === 0 && !inspectingRepo) {
                      void inspectGithubRepo(repoUrl, branch, true);
                    }
                  }}
                  onBlur={() => {
                    setTimeout(() => setBranchMenuOpen(false), 160);
                  }}
                  className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-xs transition-colors hover:border-primary/50 focus-visible:border-ring focus-visible:outline-none"
                >
                  <span className="flex items-center gap-2 truncate font-mono">
                    <GitBranchGlassIcon className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate">{branch || "main"}</span>
                  </span>
                  <ChevronDownGlassIcon className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
                {branchMenuOpen ? (
                  <div className="absolute left-0 right-0 top-10 z-30 rounded-lg border border-border bg-popover p-1.5 shadow-lg">
                    <div className="relative mb-1.5">
                      <SearchGlassIcon className="pointer-events-none absolute left-2.5 top-2 size-3 text-muted-foreground" />
                      <Input
                        value={branchQuery}
                        onChange={(e) => setBranchQuery(e.target.value)}
                        onMouseDown={(e) => e.stopPropagation()}
                        placeholder="Filter or enter branch..."
                        className="h-7 pl-7 font-mono text-xs"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto space-y-0.5">
                      {(repoBranches.length > 0 ? repoBranches : [branch || "main"])
                        .filter((b) =>
                          b.toLowerCase().includes(branchQuery.trim().toLowerCase())
                        )
                        .map((b) => (
                          <button
                            key={b}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setBranch(b);
                              setBranchMenuOpen(false);
                              setBranchQuery("");
                              void inspectGithubRepo(repoUrl, b);
                            }}
                            className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left font-mono text-xs hover:bg-accent"
                          >
                            <span className="truncate">{b}</span>
                            {branch === b ? (
                              <CheckGlassIcon className="size-3.5 text-primary" />
                            ) : null}
                          </button>
                        ))}
                      {branchQuery.trim() &&
                      !repoBranches.includes(branchQuery.trim()) ? (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            const custom = branchQuery.trim();
                            setBranch(custom);
                            setBranchMenuOpen(false);
                            setBranchQuery("");
                            void inspectGithubRepo(repoUrl, custom);
                          }}
                          className="flex w-full items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left font-mono text-xs text-primary hover:bg-accent"
                        >
                          Use &quot;{branchQuery.trim()}&quot;
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="relative space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label htmlFor="root-dir">Root Directory</Label>
                <span className="text-[10px] text-muted-foreground">Optional</span>
                <HoverCard>
                  <HoverCardTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Root Directory info"
                        className="inline-flex text-muted-foreground transition-colors hover:text-foreground"
                      />
                    }
                  >
                    <InfoGlassIcon className="size-3.5" />
                  </HoverCardTrigger>
                  <HoverCardContent className="w-72 text-xs">
                    <p className="font-semibold text-foreground">
                      Monorepo &amp; Subdirectory Support
                    </p>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      Leave <code className="font-mono text-foreground">.</code> to
                      auto-detect subdirectories like{" "}
                      <code className="font-mono text-foreground">frontend/</code> or{" "}
                      <code className="font-mono text-foreground">apps/web/</code>,
                      or pick any real folder from the repository below.
                    </p>
                  </HoverCardContent>
                </HoverCard>
              </div>
              <div className="relative">
                <SearchGlassIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  id="root-dir"
                  value={rootDir}
                  onFocus={() => {
                    setRootDirMenuOpen(true);
                    setBranchMenuOpen(false);
                  }}
                  onBlur={() => {
                    setTimeout(() => setRootDirMenuOpen(false), 160);
                  }}
                  onChange={(e) => {
                    setRootDir(e.target.value);
                    setRootDirMenuOpen(true);
                  }}
                  placeholder="e.g. frontend"
                  className="pl-8 font-mono text-xs"
                />
                {rootDirMenuOpen && repoDirectories.length > 0 ? (
                  <div className="absolute left-0 right-0 top-10 z-30 max-h-52 overflow-y-auto rounded-lg border border-border bg-popover p-1.5 shadow-lg">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setRootDir(".");
                        setRootDirMenuOpen(false);
                        void runDetect(undefined, ".");
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left font-mono text-xs hover:bg-accent"
                    >
                      <span>. (repository root)</span>
                      {rootDir === "." ? (
                        <CheckGlassIcon className="size-3.5 text-primary" />
                      ) : null}
                    </button>
                    {repoDirectories
                      .filter((dir) => {
                        const q = rootDir.trim().toLowerCase();
                        if (!q || q === ".") return true;
                        return dir.toLowerCase().includes(q);
                      })
                      .map((dir) => {
                        const cand = detectedRootDirs.find((c) => c.path === dir);
                        return (
                          <button
                            key={dir}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setRootDir(dir);
                              setRootDirMenuOpen(false);
                              void runDetect(undefined, dir);
                            }}
                            className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left font-mono text-xs hover:bg-accent"
                          >
                            <span className="truncate">{dir}/</span>
                            <span className="flex items-center gap-1.5">
                              {cand ? (
                                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                  {cand.framework}
                                </Badge>
                              ) : null}
                              {rootDir === dir ? (
                                <CheckGlassIcon className="size-3.5 text-primary" />
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {detectedRootDirs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <FolderGit2GlassIcon className="size-3.5 text-primary" />
                Detected paths:
              </span>
              {detectedRootDirs.map((cand) => {
                const active = rootDir === cand.path;
                return (
                  <Button
                    key={cand.path}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="h-6 px-2 font-mono text-[11px]"
                    disabled={detecting}
                    onClick={() => {
                      setRootDir(cand.path);
                      void runDetect(undefined, cand.path);
                    }}
                  >
                    {cand.path === "." ? ". (root)" : `${cand.path}/`} · {cand.framework}
                  </Button>
                );
              })}
            </div>
          ) : null}

          <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <LockGlassIcon className="size-3.5 text-primary" />
                <span className="font-medium">GitHub Access:</span>
                {repoIsPrivate ? (
                  <Badge variant="outline" className="h-5 text-[10px]">
                    Private Repo
                  </Badge>
                ) : null}
                {githubToken.trim() ? (
                  <Badge variant="default" className="h-5 text-[10px]">
                    Session Token Active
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
                    onChange={(e) => {
                      const val = e.target.value;
                      setGithubToken(val);
                      if (val.trim()) {
                        window.sessionStorage.setItem("falconcloud-gh-token", val);
                      } else {
                        window.sessionStorage.removeItem("falconcloud-gh-token");
                      }
                    }}
                    placeholder="ghp_... or github_pat_... (stored in session only)"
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
                    onClick={() => {
                      setGithubToken("");
                      window.sessionStorage.removeItem("falconcloud-gh-token");
                      toast.success("Session GitHub token cleared");
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {detection ? (
            <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary">{detection.frameworkLabel}</Badge>
                <Badge variant="secondary">
                  Package Manager: {detection.packageManager}
                </Badge>
                {detection.nodeVersion ? (
                  <Badge variant="outline">Node {detection.nodeVersion}</Badge>
                ) : null}
                <Badge variant="default">
                  <CircleCheckGlassIcon className="size-3.5" />
                  {detection.isStaticCompatible
                    ? "ICP Asset Canister Ready"
                    : "Auto-Adapted for ICP On-Chain Export"}
                </Badge>
              </div>

              {!detection.isStaticCompatible && detection.framework === "nextjs" ? (
                <Alert variant="default">
                  <CircleCheckGlassIcon className="size-4" />
                  <AlertTitle>Static Export Auto-Configured</AlertTitle>
                  <AlertDescription>
                    FalconCloud will automatically inject{" "}
                    <code className="font-mono">output: &quot;export&quot;</code>{" "}
                    and handle static export compatibility inside the build
                    sandbox.
                  </AlertDescription>
                </Alert>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-3 pt-1">
                <div className="space-y-1">
                  <Label>Install Command</Label>
                  <Input
                    value={installCmd}
                    onChange={(e) => setInstallCmd(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Build Command</Label>
                  <Input
                    value={buildCmd}
                    onChange={(e) => setBuildCmd(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Output Directory</Label>
                  <Input
                    value={outputDir}
                    onChange={(e) => setOutputDir(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Step 2: .env Vault & Secret-Leak Scanner */}
      <Card>
        <Tabs
          value={envMode}
          onValueChange={(val) => {
            if (val === "raw") {
              syncTableToRaw();
            } else {
              syncRawToTable();
            }
          }}
        >
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <KeyGlassIcon className="size-4 text-primary" />
                  2. Environment Variables (.env / .env.local)
                </CardTitle>
                <CardDescription>
                  Encrypted with AES-256-GCM at rest. Injected only inside the
                  ephemeral build sandbox and wiped immediately after build.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRevealEnv((v) => !v)}
                >
                  {revealEnv ? (
                    <>
                      <EyeOffGlassIcon className="size-3.5" />
                      Hide Secrets
                    </>
                  ) : (
                    <>
                      <EyeGlassIcon className="size-3.5" />
                      Show Secrets
                    </>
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
                  onPaste={() => setRevealEnv(false)}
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
                      onClick={() => setRevealEnv(true)}
                      className="pointer-events-auto shadow-md backdrop-blur-md"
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
                    onPaste={() => setRevealEnv(false)}
                    placeholder="value"
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      setEnvRows(envRows.filter((_, i) => i !== idx))
                    }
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

            {envScan.hasCriticalLeaks ? (
              <div className="space-y-2">
                {envScan.findings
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
            ) : effectiveEnvEntries.length > 0 ? (
              <Alert variant="default">
                <CircleCheckGlassIcon className="size-4" />
                <AlertTitle>
                  {effectiveEnvEntries.length} variable(s) ready
                </AlertTitle>
                <AlertDescription>
                  AES-256-GCM encrypted at rest, isolated to build sandbox &amp;
                  wiped after build.
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Tabs>
      </Card>

      {/* Step 3: Deploy Action */}
      <Card className="py-0">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            <p className="font-semibold">Ready to build &amp; quote ICP cycles?</p>
            <p className="text-xs text-muted-foreground">
              FalconCloud builds your repo first, then shows an exact ICP QR code
              before uploading on-chain.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(repoUrl.trim() || rawEnv.trim() || projectName.trim()) ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={deploying}
                onClick={() => {
                  setRepoUrl("");
                  setBranch("main");
                  setRootDir(".");
                  setProjectName("");
                  setInstallCmd("npm install");
                  setBuildCmd("npm run build");
                  setOutputDir("dist");
                  setRawEnv("");
                  setEnvRows([{ key: "", value: "" }]);
                  setDetection(null);
                  window.localStorage.removeItem("falconcloud-deploy-draft");
                  toast.success("Draft cleared");
                }}
              >
                Clear Draft
              </Button>
            ) : null}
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
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewDeployPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">
          Loading deploy wizard...
        </div>
      }
    >
      <NewDeployForm />
    </Suspense>
  );
}
