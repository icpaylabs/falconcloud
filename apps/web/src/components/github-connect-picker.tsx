"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDownGlassIcon,
  ExternalLinkGlassIcon,
  EyeGlassIcon,
  EyeOffGlassIcon,
  GitBranchGlassIcon,
  KeyGlassIcon,
  LoaderCircleGlassIcon,
  RefreshCwGlassIcon,
} from "@thesvg/ui-react";
import { GitHubRepoList } from "@/components/github/GitHubRepoList";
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
import { toast } from "@/components/ui/sonner";
import { setPendingRepo } from "@/lib/pending-repo";
import {
  deleteGithubConnection,
  fetchGithubConnection,
  postGithubConnectionAction,
  type GitHubConnectionPayload,
  type GitHubRepoItem,
  type GitHubUser,
} from "@/services/github/githubService";

export type { GitHubRepoItem };

interface GitHubConnectPickerProps {
  mode?: "navigate" | "select";
  selectedRepoUrl?: string;
  returnTo?: string;
  onSelectRepo?: (repo: GitHubRepoItem) => void;
  compact?: boolean;
  defaultCollapsed?: boolean;
}

const GH_CACHE_KEY = "falconcloud-gh-repos-cache";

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
  const [source, setSource] = useState("none");
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState<"all" | "public" | "private">("all");
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [showTokenText, setShowTokenText] = useState(false);
  const [busy, setBusy] = useState(false);

  const applyPayload = useCallback((data: GitHubConnectionPayload) => {
    setConnected(Boolean(data.connected));
    setSource(data.source ?? "none");
    setOauthConfigured(Boolean(data.oauthConfigured));
    setUser(data.user ?? null);
    setRepos(data.repos ?? []);
  }, []);

  const loadConnection = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) {
        try {
          const cachedRaw = window.localStorage.getItem(GH_CACHE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as GitHubConnectionPayload;
            if (cached.connected && Array.isArray(cached.repos)) {
              applyPayload(cached);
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
        const data = await fetchGithubConnection(forceRefresh);
        applyPayload(data);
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
    [applyPayload]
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
      const data = await postGithubConnectionAction({
        action: "save_token",
        token: tokenInput.trim(),
      });
      setTokenInput("");
      setShowTokenForm(false);
      applyPayload(data);
      window.localStorage.setItem(GH_CACHE_KEY, JSON.stringify(data));
      toast.success(`Connected as @${data.user?.login ?? "github"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save token");
    } finally {
      setBusy(false);
    }
  };

  const handleUseGhCli = async () => {
    setBusy(true);
    try {
      const data = await postGithubConnectionAction({ action: "use_gh_cli" });
      setShowTokenForm(false);
      applyPayload(data);
      window.localStorage.setItem(GH_CACHE_KEY, JSON.stringify(data));
      toast.success(`Connected via gh CLI as @${data.user?.login ?? "github"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "gh CLI not connected");
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await deleteGithubConnection();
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
        (r.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [repos, search, visibility]);

  const handlePick = (repo: GitHubRepoItem) => {
    if (mode === "select" && onSelectRepo) {
      onSelectRepo(repo);
      if (defaultCollapsed) setExpanded(false);
      return;
    }
    setPendingRepo(repo.htmlUrl);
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
                <Badge
                  variant={connected ? "secondary" : "outline"}
                  className={connected ? "text-[10px] text-success" : "text-[10px]"}
                >
                  {connected ? `Connected · ${repos.length} repos` : "Not Connected"}
                </Badge>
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
                      <a href={`/api/github/oauth/start?returnTo=${encodeURIComponent(returnTo)}`} />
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
            <div className="space-y-2.5 rounded-lg border border-border bg-background/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium">Authorize Private &amp; Public GitHub Access</p>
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
            <GitHubRepoList
              repos={filteredRepos}
              search={search}
              setSearch={setSearch}
              visibility={visibility}
              setVisibility={setVisibility}
              selectedRepoUrl={selectedRepoUrl}
              mode={mode}
              onPick={handlePick}
            />
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
