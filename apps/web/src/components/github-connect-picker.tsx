"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightGlassIcon,
  ChevronDownGlassIcon,
  ExternalLinkGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  KeyGlassIcon,
  LoaderCircleGlassIcon,
  LockGlassIcon,
  RefreshCwGlassIcon,
  SearchGlassIcon,
} from "@thesvg/ui-react";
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

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  htmlUrl: string;
  isPrivate: boolean;
  defaultBranch: string;
  language: string | null;
  updatedAt: string;
  description: string | null;
}

interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

interface GitHubConnectPickerProps {
  mode?: "navigate" | "select";
  selectedRepoUrl?: string;
  returnTo?: string;
  onSelectRepo?: (repo: GitHubRepoItem) => void;
  compact?: boolean;
  defaultCollapsed?: boolean;
}

export function GitHubConnectPicker({
  mode = "navigate",
  selectedRepoUrl,
  returnTo = "/deploy/new",
  onSelectRepo,
  compact = false,
  defaultCollapsed = false,
}: GitHubConnectPickerProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(!defaultCollapsed);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [source, setSource] = useState<string>("none");
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState<"all" | "public" | "private">("all");

  const [showTokenForm, setShowTokenForm] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [showTokenText, setShowTokenText] = useState(false);
  const [busy, setBusy] = useState(false);

  const GH_CACHE_KEY = "falconcloud-gh-repos-cache";

  const applyConnectionPayload = useCallback(
    (data: {
      connected?: boolean;
      source?: string;
      oauthConfigured?: boolean;
      user?: GitHubUser | null;
      repos?: GitHubRepoItem[];
    }) => {
      setConnected(Boolean(data.connected));
      setSource(data.source ?? "none");
      setOauthConfigured(Boolean(data.oauthConfigured));
      setUser(data.user ?? null);
      setRepos(data.repos ?? []);
    },
    []
  );

  const loadConnection = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) {
        try {
          const cachedRaw = window.localStorage.getItem(GH_CACHE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as {
              connected?: boolean;
              source?: string;
              oauthConfigured?: boolean;
              user?: GitHubUser | null;
              repos?: GitHubRepoItem[];
            };
            if (cached.connected && Array.isArray(cached.repos)) {
              applyConnectionPayload(cached);
              setLoading(false);
              return;
            }
          }
        } catch {
          // ignore invalid cache
        }
      }

      setLoading(true);
      try {
        const res = await fetch(
          forceRefresh ? "/api/github/connection?refresh=1" : "/api/github/connection"
        );
        const data = (await res.json()) as {
          ok: boolean;
          connected: boolean;
          source?: string;
          oauthConfigured?: boolean;
          user?: GitHubUser | null;
          repos?: GitHubRepoItem[];
        };
        applyConnectionPayload(data);
        try {
          if (data.connected) {
            window.localStorage.setItem(GH_CACHE_KEY, JSON.stringify(data));
          } else {
            window.localStorage.removeItem(GH_CACHE_KEY);
          }
        } catch {
          // ignore quota errors
        }
        if (forceRefresh && data.connected) {
          toast.success(`Refreshed ${(data.repos ?? []).length} repositories`);
        }
      } catch {
        setConnected(false);
      } finally {
        setLoading(false);
      }
    },
    [applyConnectionPayload]
  );

  useEffect(() => {
    void loadConnection(false);
  }, [loadConnection]);

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) {
      toast.error("Paste a GitHub Personal Access Token first");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/github/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_token", token: tokenInput.trim() }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        user?: GitHubUser | null;
        repos?: GitHubRepoItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to connect GitHub");
      }
      const nextPayload = {
        connected: true,
        source: "saved_token",
        oauthConfigured,
        user: data.user ?? null,
        repos: data.repos ?? [],
      };
      applyConnectionPayload(nextPayload);
      try {
        window.localStorage.setItem(GH_CACHE_KEY, JSON.stringify(nextPayload));
      } catch {
        // ignore
      }
      setTokenInput("");
      setShowTokenForm(false);
      toast.success(`Connected GitHub as @${data.user?.login ?? "user"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to connect GitHub");
    } finally {
      setBusy(false);
    }
  };

  const handleUseGhCli = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/github/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "use_gh_cli" }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        user?: GitHubUser | null;
        repos?: GitHubRepoItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "gh CLI is not signed in");
      }
      const nextPayload = {
        connected: true,
        source: "gh_cli",
        oauthConfigured,
        user: data.user ?? null,
        repos: data.repos ?? [],
      };
      applyConnectionPayload(nextPayload);
      try {
        window.localStorage.setItem(GH_CACHE_KEY, JSON.stringify(nextPayload));
      } catch {
        // ignore
      }
      toast.success(`Authorized via gh CLI (@${data.user?.login ?? "user"})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "gh CLI not available");
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await fetch("/api/github/connection", { method: "DELETE" });
      window.localStorage.removeItem(GH_CACHE_KEY);
      toast.success("Disconnected saved GitHub token");
      await loadConnection(true);
    } finally {
      setBusy(false);
    }
  };

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repos.filter((r) => {
      if (visibility === "public" && r.isPrivate) return false;
      if (visibility === "private" && !r.isPrivate) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q) ||
        (r.language ?? "").toLowerCase().includes(q)
      );
    });
  }, [repos, search, visibility]);

  const handlePick = (repo: GitHubRepoItem) => {
    if (mode === "select" && onSelectRepo) {
      onSelectRepo(repo);
      if (defaultCollapsed) setExpanded(false);
      return;
    }
    try {
      window.sessionStorage.setItem(
        "falconcloud-pending-deploy",
        JSON.stringify({ repo: repo.htmlUrl, autoDetect: true })
      );
    } catch {
      // ignore storage errors
    }
    router.push("/deploy/new");
  };

  return (
    <Card className={compact ? "border-border/80 bg-muted/20 py-0" : undefined}>
      <CardHeader className={compact ? "py-3.5" : "pb-3"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {user?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatarUrl}
                alt={user.login}
                className="size-7 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex size-7 items-center justify-center rounded-full border border-border bg-muted">
                <GitBranchGlassIcon className="size-3.5 text-primary" />
              </div>
            )}
            <div>
              <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                {connected && user ? `@${user.login}` : "GitHub Repositories"}
                {connected ? (
                  <Badge variant="secondary" className="text-[10px] text-success">
                    Connected · {repos.length} repos
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    Not Connected
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                {connected
                  ? "Select any public or private repository to auto-detect and deploy on-chain."
                  : "Authorize GitHub to browse and deploy your public & private repositories."}
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {connected ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setExpanded((v) => !v)}
                >
                  <span>{expanded ? "Hide Repos" : "Browse Repos"}</span>
                  <ChevronDownGlassIcon
                    className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                  />
                </Button>
                {expanded ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={loading || busy}
                      onClick={() => void loadConnection(true)}
                    >
                      <RefreshCwGlassIcon
                        className={`size-3.5 ${loading ? "animate-spin" : ""}`}
                      />
                      Refresh
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setShowTokenForm((v) => !v)}
                    >
                      <KeyGlassIcon className="size-3" />
                      {showTokenForm ? "Close" : "Switch Account"}
                    </Button>
                    {source === "saved_token" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                        disabled={busy}
                        onClick={() => void handleDisconnect()}
                      >
                        Disconnect
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : (
              <>
                {oauthConfigured ? (
                  <Button
                    size="sm"
                    render={
                      <a
                        href={`/api/github/oauth/start?returnTo=${encodeURIComponent(returnTo)}`}
                      />
                    }
                  >
                    Connect GitHub (OAuth)
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant={oauthConfigured ? "outline" : "default"}
                  size="sm"
                  disabled={busy}
                  onClick={() => setShowTokenForm((v) => !v)}
                >
                  <KeyGlassIcon className="size-3.5" />
                  Connect GitHub
                </Button>
              </>
            )}
          </div>
        </div>
      </CardHeader>

      {expanded ? (
        <CardContent className="space-y-3 pb-4">
        {showTokenForm || (!connected && !loading) ? (
          <div className="rounded-lg border border-border bg-background/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium">
                Authorize Private &amp; Public GitHub Access
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={busy}
                  onClick={() => void handleUseGhCli()}
                >
                  Use Local gh CLI
                </Button>
                <a
                  href="https://github.com/settings/tokens/new?scopes=repo,read:user&description=FalconCloud"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                >
                  Create GitHub Token
                  <ExternalLinkGlassIcon className="size-3" />
                </a>
              </div>
            </div>

            <form onSubmit={handleSaveToken} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Input
                  type={showTokenText ? "text" : "password"}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="ghp_... or github_pat_... (AES-256-GCM encrypted in SQLite)"
                  className="h-8 pr-8 font-mono text-xs"
                />
                <button
                  type="button"
                  aria-label={showTokenText ? "Hide token" : "Show token"}
                  onClick={() => setShowTokenText((v) => !v)}
                  className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
                >
                  {showTokenText ? (
                    <EyeOffGlassIcon className="size-3.5" />
                  ) : (
                    <EyeGlassIcon className="size-3.5" />
                  )}
                </button>
              </div>
              <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy}>
                {busy ? (
                  <LoaderCircleGlassIcon className="size-3.5 animate-spin" />
                ) : (
                  "Authorize & Save"
                )}
              </Button>
            </form>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
            <LoaderCircleGlassIcon className="mr-2 size-4 animate-spin" />
            Loading GitHub repositories...
          </div>
        ) : connected ? (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <SearchGlassIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search repositories..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="flex items-center gap-1">
                {(["all", "public", "private"] as const).map((tab) => (
                  <Button
                    key={tab}
                    type="button"
                    size="sm"
                    variant={visibility === tab ? "secondary" : "ghost"}
                    className="h-7 px-2.5 text-[11px] capitalize"
                    onClick={() => setVisibility(tab)}
                  >
                    {tab}
                  </Button>
                ))}
              </div>
            </div>

            {filteredRepos.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No repositories match your filter.
              </p>
            ) : (
              <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background/50">
                {filteredRepos.map((repo) => {
                  const isSelected =
                    selectedRepoUrl?.replace(/\/+$/, "").toLowerCase() ===
                    repo.htmlUrl.toLowerCase();
                  return (
                    <div
                      key={repo.id}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          {repo.isPrivate ? (
                            <LockGlassIcon className="size-3.5 shrink-0 text-warning" />
                          ) : (
                            <GlobeGlassIcon className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate font-mono text-xs font-semibold">
                            {repo.fullName}
                          </span>
                          {repo.isPrivate ? (
                            <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                              Private
                            </Badge>
                          ) : null}
                          {repo.language ? (
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                              {repo.language}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <GitBranchGlassIcon className="size-3" />
                            {repo.defaultBranch}
                          </span>
                          {repo.description ? (
                            <span className="truncate">{repo.description}</span>
                          ) : null}
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "default" : "secondary"}
                        className="h-7 shrink-0 px-2.5 text-xs"
                        onClick={() => handlePick(repo)}
                      >
                        {mode === "select" ? (isSelected ? "Selected" : "Select") : "Deploy"}
                        <ArrowRightGlassIcon className="size-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
