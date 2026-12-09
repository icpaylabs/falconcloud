"use client";

import Link from "next/link";
import { ExternalLinkGlassIcon, TerminalGlassIcon } from "@thesvg/ui-react";
import { FrameworkBadge } from "@/components/framework-badge";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Separator } from "@/components/ui/separator";
import type { RecentDeployment } from "@/hooks/overview/useOverviewData";
import { formatBytes, formatDuration } from "@/lib/utils";

export function RecentDeploymentsSection({ deployments }: { deployments: RecentDeployment[] }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Recent Deployments</h2>
          <p className="text-sm text-muted-foreground">
            Click any deployment to inspect live logs, ICP payment status, or open the live URL.
          </p>
        </div>
        <Button variant="outline" size="sm" render={<Link href="/projects" />}>
          View All Projects
        </Button>
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          {deployments.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <TerminalGlassIcon className="size-8 text-muted-foreground" />
              <div className="space-y-1">
                <p className="text-sm font-medium">No deployments yet</p>
                <p className="text-xs text-muted-foreground">
                  Paste a GitHub repository URL above to trigger your first on-chain deployment.
                </p>
              </div>
              <Button size="sm" render={<Link href="/deploy/new" />}>
                Start First Deployment
              </Button>
            </div>
          ) : (
            <div>
              {deployments.map((dep, idx) => (
                <div key={dep.id}>
                  {idx > 0 ? <Separator /> : null}
                  <div className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                          href={`/deployments/${dep.id}`}
                          className="font-semibold transition-colors hover:text-primary"
                        >
                          {dep.projectName}
                        </Link>
                        <StatusBadge status={dep.status} />
                        <HoverCard>
                          <HoverCardTrigger render={<span className="inline-flex cursor-help" />}>
                            <FrameworkBadge framework={dep.framework} />
                          </HoverCardTrigger>
                          <HoverCardContent className="w-64 text-xs">
                            <p className="font-semibold text-foreground">Build Artifact Summary</p>
                            <div className="mt-1.5 space-y-1 text-muted-foreground">
                              <p>
                                Framework:{" "}
                                <span className="font-mono text-foreground">{dep.framework}</span>
                              </p>
                              <p>
                                Branch:{" "}
                                <span className="font-mono text-foreground">{dep.branch}</span>
                              </p>
                              {dep.totalBytes > 0 ? (
                                <p>
                                  Bundle Size:{" "}
                                  <span className="font-mono text-foreground">
                                    {formatBytes(dep.totalBytes)}
                                  </span>
                                </p>
                              ) : null}
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="font-mono">{dep.id}</span>
                        <span>branch: {dep.branch}</span>
                        {dep.totalBytes > 0 ? <span>{formatBytes(dep.totalBytes)}</span> : null}
                        {dep.durationMs ? <span>{formatDuration(dep.durationMs)}</span> : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {dep.liveUrl ? (
                        <Button
                          variant="outline"
                          size="sm"
                          render={<a href={dep.liveUrl} target="_blank" rel="noreferrer" />}
                        >
                          Visit Live
                          <ExternalLinkGlassIcon className="size-3.5" />
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        render={<Link href={`/deployments/${dep.id}`} />}
                      >
                        Inspect
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
