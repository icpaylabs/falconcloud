"use client";

import Link from "next/link";
import {
  CircleCheckGlassIcon,
  CopyGlassIcon,
  DownloadGlassIcon,
  ExternalLinkGlassIcon,
  GlobeGlassIcon,
  RefreshCwGlassIcon,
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
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import type {
  CanisterRow,
  DomainDiagnostic,
  DomainRow,
} from "@/services/projects/projectDetailService";

interface ProjectDomainsTabProps {
  domains: DomainRow[];
  canisters: CanisterRow[];
  newDomain: string;
  setNewDomain: (v: string) => void;
  domainDiagnostics: Record<string, DomainDiagnostic>;
  busy: boolean;
  activeAction: string | null;
  onAddDomain: (e: React.FormEvent) => Promise<void>;
  onDomainAction: (
    domainId: string,
    action: "sync_well_known" | "check_dns" | "validate" | "register" | "status"
  ) => Promise<void>;
  onDeleteDomain: (domainId: string) => Promise<void>;
  onCopyDns: (hostname: string, canisterId: string) => Promise<void>;
  onExportDns: (hostname: string, canisterId: string) => void;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function ProjectDomainsTab({
  domains,
  canisters,
  newDomain,
  setNewDomain,
  domainDiagnostics,
  busy,
  activeAction,
  onAddDomain,
  onDomainAction,
  onDeleteDomain,
  onCopyDns,
  onExportDns,
  onConfirm,
}: ProjectDomainsTabProps) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GlobeGlassIcon className="size-4 text-primary" />
            Add Custom Domain (ICP Boundary Node SSL)
          </CardTitle>
          <CardDescription>
            Bind your custom domain to your ICP Asset Canister with automatic ACME TLS certificates.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void onAddDomain(e)} className="flex gap-2">
            <Input
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="app.yourdomain.com"
            />
            <Button type="submit" disabled={busy}>
              Add Domain
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="py-0">
        <CardContent className="p-0">
          {domains.length === 0 ? (
            <p className="p-6 text-xs text-muted-foreground">No custom domains configured yet.</p>
          ) : (
            <div>
              {domains.map((d, idx) => {
                const canisterId = canisters[0]?.canisterId ?? "<canister-id>";
                const isApex = d.hostname.split(".").length <= 2;
                const subLabel = isApex ? "@" : d.hostname.split(".")[0];
                const diag = domainDiagnostics[d.id];
                return (
                  <div key={d.id}>
                    {idx > 0 ? <Separator /> : null}
                    <div className="space-y-4 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <a
                            href={`https://${d.hostname}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold hover:text-primary"
                          >
                            {d.hostname}
                            <ExternalLinkGlassIcon className="size-3.5 text-muted-foreground" />
                          </a>
                          <Badge variant={d.sslStatus === "active" ? "default" : "outline"}>
                            SSL: {d.sslStatus}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => void onCopyDns(d.hostname, canisterId)}
                          >
                            <CopyGlassIcon className="size-3.5" />
                            Copy DNS
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => onExportDns(d.hostname, canisterId)}
                          >
                            <DownloadGlassIcon className="size-3.5" />
                            Export Zone
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              onConfirm({
                                title: `Remove ${d.hostname}?`,
                                description:
                                  "This removes the custom domain record from FalconCloud. Your on-chain canister remains live at *.icp0.io.",
                                confirmLabel: "Remove Domain",
                                destructive: true,
                                onConfirm: () => onDeleteDomain(d.id),
                              })
                            }
                          >
                            <TrashGlassIcon className="size-4 text-muted-foreground" />
                          </Button>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-lg border border-border bg-muted/40">
                        <table className="w-full text-left font-mono text-[11px]">
                          <thead className="border-b border-border text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2">Type</th>
                              <th className="px-3 py-2">Name / Host</th>
                              <th className="px-3 py-2">Target / Value</th>
                              <th className="px-3 py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            <tr>
                              <td className="px-3 py-2 font-semibold">TXT</td>
                              <td className="px-3 py-2">_canister-id{isApex ? "" : `.${subLabel}`}</td>
                              <td className="px-3 py-2 text-primary">{canisterId}</td>
                              <td className="px-3 py-2">
                                {diag?.checks?.txtCanisterId ? (
                                  <Badge
                                    variant={diag.checks.txtCanisterId.ok ? "default" : "outline"}
                                    className="h-4 text-[10px]"
                                  >
                                    {diag.checks.txtCanisterId.ok ? "OK" : "Pending"}
                                  </Badge>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td className="px-3 py-2 font-semibold">CNAME</td>
                              <td className="px-3 py-2">
                                _acme-challenge{isApex ? "" : `.${subLabel}`}
                              </td>
                              <td className="px-3 py-2">_acme-challenge.{d.hostname}.icp2.io</td>
                              <td className="px-3 py-2">
                                {diag?.checks?.cnameAcme ? (
                                  <Badge
                                    variant={diag.checks.cnameAcme.ok ? "default" : "outline"}
                                    className="h-4 text-[10px]"
                                  >
                                    {diag.checks.cnameAcme.ok ? "OK" : "Pending"}
                                  </Badge>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td className="px-3 py-2 font-semibold">{isApex ? "A" : "CNAME"}</td>
                              <td className="px-3 py-2">{subLabel}</td>
                              <td className="px-3 py-2">
                                {isApex ? "208.115.197.139" : `${d.hostname}.icp1.io`}
                              </td>
                              <td className="px-3 py-2">
                                {diag?.checks?.routing ? (
                                  <Badge
                                    variant={diag.checks.routing.ok ? "default" : "outline"}
                                    className="h-4 text-[10px]"
                                  >
                                    {diag.checks.routing.ok ? "OK" : "Pending"}
                                  </Badge>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td className="px-3 py-2 font-semibold">ON-CHAIN</td>
                              <td className="px-3 py-2">/.well-known/ic-domains</td>
                              <td className="px-3 py-2">{d.hostname}</td>
                              <td className="px-3 py-2">
                                {diag?.checks?.wellKnownIcDomains ? (
                                  <Badge
                                    variant={
                                      diag.checks.wellKnownIcDomains.ok ? "default" : "outline"
                                    }
                                    className="h-4 text-[10px]"
                                  >
                                    {diag.checks.wellKnownIcDomains.ok ? "Served" : "Missing"}
                                  </Badge>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {diag?.boundaryMessage ? (
                        <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                          IC Boundary Node: {diag.boundaryMessage}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void onDomainAction(d.id, "sync_well_known")}
                        >
                          {activeAction === `domain:${d.id}:sync_well_known` ? (
                            <Spinner data-icon="inline-start" />
                          ) : null}
                          1. Sync .well-known
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void onDomainAction(d.id, "check_dns")}
                        >
                          {activeAction === `domain:${d.id}:check_dns` ? (
                            <Spinner data-icon="inline-start" />
                          ) : null}
                          2. Check DNS
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void onDomainAction(d.id, "validate")}
                        >
                          {activeAction === `domain:${d.id}:validate` ? (
                            <Spinner data-icon="inline-start" />
                          ) : null}
                          3. Validate Gateway
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            onConfirm({
                              title: `Issue SSL for ${d.hostname}?`,
                              description:
                                "Submits an ACME TLS certificate request to the IC Boundary Node. Ensure DNS records and /.well-known/ic-domains are verified first.",
                              confirmLabel: "Issue SSL",
                              destructive: false,
                              onConfirm: () => onDomainAction(d.id, "register"),
                            })
                          }
                        >
                          {activeAction === `domain:${d.id}:register` ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <CircleCheckGlassIcon className="size-3.5" />
                          )}
                          4. Issue SSL
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => void onDomainAction(d.id, "status")}
                        >
                          {activeAction === `domain:${d.id}:status` ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <RefreshCwGlassIcon className="size-3.5" />
                          )}
                          Refresh Status
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Custom Domain Setup Guide (ICP Boundary Node)</CardTitle>
          <CardDescription className="text-xs">
            Cloudflare users: set Proxy Status to{" "}
            <strong className="text-foreground">DNS only (gray cloud)</strong> during ACME
            certificate issuance. For Internet Identity login on custom domains, keep{" "}
            <code className="font-mono">/.well-known/ii-alternative-origins</code> synced.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          Full runbook &amp; diagnostic commands available in{" "}
          <Link href="/guide#custom-domains" className="text-primary hover:underline">
            Deployment Guide → Custom Domains
          </Link>
          .
        </CardContent>
      </Card>
    </div>
  );
}
