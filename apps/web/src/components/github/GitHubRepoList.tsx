"use client";

import {
  ArrowRightGlassIcon,
  GitBranchGlassIcon,
  GlobeGlassIcon,
  LockGlassIcon,
  SearchGlassIcon,
} from "@thesvg/ui-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { GitHubRepoItem } from "@/services/github/githubService";

interface GitHubRepoListProps {
  repos: GitHubRepoItem[];
  search: string;
  setSearch: (v: string) => void;
  visibility: "all" | "public" | "private";
  setVisibility: (v: "all" | "public" | "private") => void;
  selectedRepoUrl?: string;
  mode: "navigate" | "select";
  onPick: (repo: GitHubRepoItem) => void;
}

export function GitHubRepoList({
  repos,
  search,
  setSearch,
  visibility,
  setVisibility,
  selectedRepoUrl,
  mode,
  onPick,
}: GitHubRepoListProps) {
  return (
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

      {repos.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">
          No repositories match your filter.
        </p>
      ) : (
        <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background/50">
          {repos.map((repo) => {
            const isSelected =
              selectedRepoUrl?.replace(/\/+$/, "").toLowerCase() === repo.htmlUrl.toLowerCase();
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
                    {repo.description ? <span className="truncate">{repo.description}</span> : null}
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={isSelected ? "default" : "secondary"}
                  className="h-7 shrink-0 px-2.5 text-xs"
                  onClick={() => onPick(repo)}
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
  );
}
