"use client";

import {
  CpuGlassIcon,
  DownloadGlassIcon,
  FolderGit2GlassIcon,
  GlobeGlassIcon,
  KeyGlassIcon,
  RocketGlassIcon,
  SettingsGlassIcon,
  TerminalGlassIcon,
} from "@thesvg/ui-react";
import { cn } from "@/lib/utils";

export const PROJECT_SECTIONS = [
  "deployments",
  "env",
  "domains",
  "canister",
  "controllers",
  "assets",
  "monitor",
  "snapshots",
  "backup",
  "settings",
] as const;

export type ProjectSection = (typeof PROJECT_SECTIONS)[number];

interface ProjectSidebarNavProps {
  active: ProjectSection;
  onSelect: (section: ProjectSection) => void;
  counts: {
    deployments: number;
    env: number;
    domains: number;
    canisters: number;
  };
}

export function ProjectSidebarNav({
  active,
  onSelect,
  counts,
}: ProjectSidebarNavProps) {
  const items: Array<{
    id: ProjectSection;
    label: string;
    count?: number;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "deployments", label: "Deployments", count: counts.deployments, Icon: RocketGlassIcon },
    { id: "env", label: "Environment", count: counts.env, Icon: KeyGlassIcon },
    { id: "domains", label: "Domains", count: counts.domains, Icon: GlobeGlassIcon },
    { id: "canister", label: "Canisters", count: counts.canisters, Icon: CpuGlassIcon },
    { id: "controllers", label: "Controllers", Icon: KeyGlassIcon },
    { id: "assets", label: "Assets", Icon: FolderGit2GlassIcon },
    { id: "monitor", label: "Monitor", Icon: CpuGlassIcon },
    { id: "snapshots", label: "Snapshots & Logs", Icon: TerminalGlassIcon },
    { id: "backup", label: "Backup", Icon: DownloadGlassIcon },
    { id: "settings", label: "Settings", Icon: SettingsGlassIcon },
  ];

  return (
    <aside className="w-full shrink-0 md:sticky md:top-20 md:w-52">
      <nav
        aria-label="Project sections"
        className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-1 md:overflow-visible md:pb-0"
      >
        {items.map(({ id, label, count, Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={cn(
                "flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                isActive
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={cn("size-3.5", isActive ? "text-primary" : "text-muted-foreground")} />
                <span>{label}</span>
              </span>
              {typeof count === "number" ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                    isActive
                      ? "bg-background/80 text-foreground"
                      : "bg-muted/60 text-muted-foreground"
                  )}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
