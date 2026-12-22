"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ExternalLinkGlassIcon,
  FolderGit2GlassIcon,
  RefreshCwGlassIcon,
  SearchGlassIcon,
  TrashGlassIcon,
} from "@thesvg/ui-react";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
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
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { formatBytes } from "@/lib/utils";
import type { CanisterRow } from "@/services/projects/projectDetailService";

interface OnChainAsset {
  key: string;
  contentType: string;
  size: number;
  sha256Hex: string | null;
}

interface ProjectAssetsTabProps {
  projectId: string;
  canisters: CanisterRow[];
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectAssetsTab({
  projectId,
  canisters,
  onConfirm,
}: ProjectAssetsTabProps) {
  const frontendCanister = useMemo(
    () => canisters.find((c) => c.canisterType !== "backend") ?? null,
    [canisters]
  );

  const [assets, setAssets] = useState<OnChainAsset[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const loadAssets = useCallback(async () => {
    if (!frontendCanister) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/assets?canisterId=${encodeURIComponent(
          frontendCanister.canisterId
        )}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        ok: boolean;
        assets?: OnChainAsset[];
        totalBytes?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to list canister assets");
      }
      setAssets(data.assets ?? []);
      setTotalBytes(data.totalBytes ?? 0);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load assets");
    } finally {
      setLoading(false);
    }
  }, [frontendCanister, projectId]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const handleDeleteAsset = async (key: string) => {
    if (!frontendCanister) return;
    setDeletingKey(key);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/assets?canisterId=${encodeURIComponent(
          frontendCanister.canisterId
        )}&key=${encodeURIComponent(key)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to delete asset");
      }
      toast.success(`Deleted ${key} from asset canister`);
      await loadAssets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingKey(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(
      (a) =>
        a.key.toLowerCase().includes(q) ||
        a.contentType.toLowerCase().includes(q)
    );
  }, [assets, query]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FolderGit2GlassIcon className="size-4 text-primary" />
              On-Chain Asset Canister Files
            </CardTitle>
            <CardDescription>
              Live files stored inside your ICP Asset Canister (
              {assets.length} files • {formatBytes(totalBytes)}).
            </CardDescription>
          </div>
          {frontendCanister ? (
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void loadAssets()}
            >
              {loading ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <RefreshCwGlassIcon data-icon="inline-start" />
              )}
              Refresh Assets
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!frontendCanister ? (
          <p className="text-xs text-muted-foreground">
            No Frontend Asset Canister provisioned yet for this project.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <SearchGlassIcon className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter by path or content-type..."
                  className="pl-8 font-mono text-xs"
                />
              </div>
              <Badge variant="outline" className="font-mono text-xs">
                {frontendCanister.canisterId}
              </Badge>
            </div>

            {loading && assets.length === 0 ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filtered.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No matching assets found.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {filtered.map((asset) => {
                  const liveAssetUrl = `https://${frontendCanister.canisterId}.icp0.io${asset.key}`;
                  return (
                    <div
                      key={asset.key}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate font-mono font-medium text-foreground">
                          {asset.key}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{asset.contentType}</span>
                          <span>•</span>
                          <span className="font-mono">
                            {formatBytes(asset.size)}
                          </span>
                          {asset.sha256Hex ? (
                            <>
                              <span>•</span>
                              <span className="font-mono">
                                sha256:{asset.sha256Hex.slice(0, 10)}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          title="Open asset on .icp0.io"
                          render={
                            <a
                              href={liveAssetUrl}
                              target="_blank"
                              rel="noreferrer"
                            />
                          }
                        >
                          <ExternalLinkGlassIcon className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          disabled={deletingKey === asset.key}
                          onClick={() =>
                            onConfirm({
                              title: `Delete ${asset.key}?`,
                              description: `Permanently remove "${asset.key}" from asset canister ${frontendCanister.canisterId}.`,
                              confirmLabel: "Delete Asset",
                              destructive: true,
                              onConfirm: () => handleDeleteAsset(asset.key),
                            })
                          }
                        >
                          <TrashGlassIcon className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
