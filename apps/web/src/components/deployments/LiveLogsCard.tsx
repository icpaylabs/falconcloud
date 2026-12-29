"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DownloadGlassIcon, TerminalGlassIcon } from "@thesvg/ui-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyIconIndicator } from "@/components/ui/copy-button";
import type { LogLine } from "@/services/deployments/deploymentService";

interface LiveLogsCardProps {
  logs: LogLine[];
  copiedLogs: boolean;
  onCopyLogs: (text: string) => void;
}

export function LiveLogsCard({ logs, copiedLogs, onCopyLogs }: LiveLogsCardProps) {
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [autoScroll, setAutoScroll] = useState(true);
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  const filteredLogs = useMemo(() => {
    if (phaseFilter === "all") return logs;
    return logs.filter((l) => l.phase === phaseFilter);
  }, [logs, phaseFilter]);

  useEffect(() => {
    const el = logContainerRef.current;
    if (autoScroll && el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs, autoScroll]);

  const handleDownloadLogs = () => {
    const content = filteredLogs
      .map((l) => `${l.seq}\t[${l.phase}]\t[${l.level}]\t${l.message}`)
      .join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `falconcloud-${phaseFilter}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-sm">
            <TerminalGlassIcon className="h-4 w-4 text-primary" />
            Live Build &amp; On-Chain Upload Logs ({filteredLogs.length})
          </CardTitle>

          <div className="flex flex-wrap items-center gap-1.5">
            {["all", "cloning", "installing", "building", "uploading_assets"].map((p) => (
              <Button
                key={p}
                type="button"
                size="sm"
                variant={phaseFilter === p ? "default" : "secondary"}
                onClick={() => setPhaseFilter(p)}
                className="h-7 px-2.5 text-xs"
              >
                {p === "all" ? "All" : p.replace("_", " ")}
              </Button>
            ))}
            <Button variant="ghost" size="sm" onClick={() => setAutoScroll((v) => !v)}>
              Auto-scroll: {autoScroll ? "On" : "Off"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onCopyLogs(logs.map((l) => `[${l.phase}] ${l.message}`).join("\n"))
              }
            >
              <CopyIconIndicator copied={copiedLogs} iconClassName="size-3.5" />
              {copiedLogs ? "Copied" : "Copy"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={filteredLogs.length === 0}
              onClick={handleDownloadLogs}
            >
              <DownloadGlassIcon className="size-3.5" />
              Download .log
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div
          ref={logContainerRef}
          className="h-80 overflow-y-auto rounded-lg border border-border bg-card p-4 font-mono text-xs leading-relaxed text-card-foreground"
        >
          {filteredLogs.length === 0 ? (
            <p className="text-muted-foreground">Waiting for build runner logs...</p>
          ) : (
            filteredLogs.map((log) => (
              <div key={log.seq} className="flex gap-3 py-0.5">
                <span className="w-8 shrink-0 text-right text-muted-foreground select-none">
                  {log.seq}
                </span>
                <span className="w-28 shrink-0 truncate text-primary">[{log.phase}]</span>
                <span
                  className={
                    log.level === "error"
                      ? "text-destructive"
                      : log.level === "warn"
                        ? "text-warning"
                        : log.level === "success"
                          ? "text-success"
                          : "text-foreground"
                  }
                >
                  {log.message}
                </span>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
