"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronDownGlassIcon, LockGlassIcon } from "@thesvg/ui-react";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface ConnectedRepoOption {
  id: number;
  name: string;
  fullName: string;
  htmlUrl: string;
  isPrivate: boolean;
  defaultBranch: string;
}

export function RepoUrlCombobox({
  value,
  onChange,
  repos,
  onSelectRepo,
}: {
  value: string;
  onChange: (val: string) => void;
  repos: ConnectedRepoOption[];
  onSelectRepo: (repo: ConnectedRepoOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return repos.slice(0, 30);
    return repos
      .filter((r) => r.fullName.toLowerCase().includes(q))
      .slice(0, 30);
  }, [repos, query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div ref={containerRef} className="relative">
        <Input
          id="repo-url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://github.com/owner/repo"
          className={cn("font-mono text-xs", repos.length > 0 && "pr-9")}
        />
        {repos.length > 0 ? (
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label="Choose connected GitHub repository"
                title="Choose connected GitHub repository"
                className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
              />
            }
          >
            <ChevronDownGlassIcon
              className={cn("size-3.5 transition-transform", open && "rotate-180")}
            />
          </PopoverTrigger>
        ) : null}
      </div>

      {repos.length > 0 ? (
        <PopoverContent
          anchor={containerRef}
          align="start"
          sideOffset={6}
          className="w-(--anchor-width) overflow-hidden rounded-xl p-0 shadow-xl"
        >
          <div className="border-b border-border/60 p-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter your GitHub repositories..."
              className="h-8 text-xs"
              autoFocus
            />
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                No matching repositories found.
              </p>
            ) : (
              filtered.map((repo) => {
                const selected = value.trim().toLowerCase() === repo.htmlUrl.toLowerCase();
                return (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => {
                      onSelectRepo(repo);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted/70",
                      selected && "bg-primary/10 text-primary"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 font-mono">
                      {repo.isPrivate ? (
                        <LockGlassIcon className="size-3 shrink-0 text-warning" />
                      ) : null}
                      <span className="truncate">{repo.fullName}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {repo.defaultBranch}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

export function BranchCombobox({
  value,
  onChange,
  branches,
}: {
  value: string;
  onChange: (val: string) => void;
  branches: string[];
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div ref={containerRef} className="relative">
        <Input
          id="branch"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="main"
          className={cn("font-mono text-xs", branches.length > 1 && "pr-8")}
        />
        {branches.length > 1 ? (
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label="Choose branch"
                title="Choose branch"
                className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
              />
            }
          >
            <ChevronDownGlassIcon
              className={cn("size-3 transition-transform", open && "rotate-180")}
            />
          </PopoverTrigger>
        ) : null}
      </div>

      {branches.length > 1 ? (
        <PopoverContent
          anchor={containerRef}
          align="start"
          sideOffset={6}
          className="max-h-48 w-(--anchor-width) overflow-y-auto rounded-xl p-1 shadow-xl"
        >
          {branches.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => {
                onChange(b);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors hover:bg-muted/70",
                value.trim() === b && "bg-primary/10 text-primary"
              )}
            >
              {b}
            </button>
          ))}
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
