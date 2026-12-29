"use client";

import { useEffect, useState } from "react";
import { RefreshCwGlassIcon } from "@thesvg/ui-react";
import { AlertConfirmation } from "@/components/ui/alert-confirmation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";

interface UpdatePayload {
  ok: boolean;
  repo: string;
  branch: string;
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  hasUpdate: boolean;
  releaseUrl: string;
}

declare global {
  interface Window {
    falconcloudDesktop?: {
      platform: string;
      arch: string;
      isDesktop: boolean;
      installUpdate?: () => Promise<{ ok: boolean; error?: string }>;
    };
  }
}

export function UpdateBadge() {
  const [data, setData] = useState<UpdatePayload | null>(null);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const checkUpdates = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/updates", { cache: "no-store" });
      const json = (await res.json()) as UpdatePayload;
      if (json.ok) setData(json);
    } catch {
      // ignore offline
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void checkUpdates();
  }, []);

  const handleUpdate = async () => {
    setUpdating(true);
    try {
      if (window.falconcloudDesktop?.isDesktop && window.falconcloudDesktop.installUpdate) {
        const res = await window.falconcloudDesktop.installUpdate();
        if (!res.ok) {
          toast.error(res.error || "Desktop update failed");
          return;
        }
        toast.success("Update downloaded — restarting FalconCloud...");
        return;
      }

      const res = await fetch("/api/updates", { method: "POST" });
      const json = (await res.json()) as {
        ok: boolean;
        updatedVersion?: string;
        message?: string;
        error?: string;
      };
      if (!json.ok) {
        toast.error(json.error || "Update failed");
        return;
      }
      toast.success(json.message || `Updated to v${json.updatedVersion}`);
      await checkUpdates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setUpdating(false);
      setConfirmOpen(false);
    }
  };

  if (!data || !data.hasUpdate) return null;

  return (
    <>
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant={data.hasUpdate ? "secondary" : "ghost"}
              size="sm"
              className="hidden h-8 gap-1.5 px-2.5 text-xs sm:inline-flex"
              title="App version & updates"
            />
          }
        >
          {updating ? (
            <Spinner className="size-3" />
          ) : (
            <span
              className={
                data.hasUpdate
                  ? "size-2 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-muted-foreground/60"
              }
              aria-hidden="true"
            />
          )}
          <span className="font-mono text-[11px]">
            {data.hasUpdate ? `Update ${data.tagName}` : `v${data.currentVersion}`}
          </span>
        </PopoverTrigger>

        <PopoverContent align="end" className="w-72 space-y-3 p-4">
          <PopoverHeader>
            <div className="flex items-center justify-between gap-2">
              <PopoverTitle className="text-sm font-semibold">
                {data.hasUpdate ? `Update Available (${data.tagName})` : "FalconCloud Up to Date"}
              </PopoverTitle>
              <Badge
                variant={data.hasUpdate ? "default" : "outline"}
                className="font-mono text-[10px]"
              >
                v{data.currentVersion}
              </Badge>
            </div>
            <PopoverDescription>
              {data.hasUpdate
                ? `A new version (${data.tagName}) is live on ${data.repo} (${data.branch}).`
                : `Synced with ${data.repo} (${data.branch}).`}
            </PopoverDescription>
          </PopoverHeader>

          {data.hasUpdate ? (
            <Button
              type="button"
              size="sm"
              className="w-full"
              disabled={updating}
              onClick={() => setConfirmOpen(true)}
            >
              {updating ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Updating...
                </>
              ) : (
                `Update to ${data.tagName}`
              )}
            </Button>
          ) : null}

          <div className="flex items-center justify-between border-t border-border/60 pt-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={checking || updating}
              onClick={() => void checkUpdates()}
            >
              {checking ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <RefreshCwGlassIcon className="size-3" />
              )}
              Check for Updates
            </Button>
            <a
              href={data.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              Changelog
            </a>
          </div>
        </PopoverContent>
      </Popover>

      <AlertConfirmation
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !updating) setConfirmOpen(false);
        }}
        title={`Update FalconCloud to ${data.tagName}?`}
        description="Downloads and applies the latest version from GitHub/Cloudflare CDN without touching your local SQLite database or projects."
        confirmLabel={updating ? "Updating..." : "Update Now"}
        busy={updating}
        onConfirm={handleUpdate}
      />
    </>
  );
}
