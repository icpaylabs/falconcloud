"use client";

import { CircleCheckGlassIcon, RefreshCwGlassIcon } from "@thesvg/ui-react";
import type { ConfirmModalConfig } from "@/components/projects/ProjectDeploymentsTab";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

interface DomainActionButtonsProps {
  domainId: string;
  hostname: string;
  busy: boolean;
  activeAction: string | null;
  onDomainAction: (
    domainId: string,
    action: "sync_well_known" | "check_dns" | "validate" | "register" | "status"
  ) => Promise<void>;
  onConfirm: (config: ConfirmModalConfig) => void;
}

export function DomainActionButtons({
  domainId,
  hostname,
  busy,
  activeAction,
  onDomainAction,
  onConfirm,
}: DomainActionButtonsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={() => void onDomainAction(domainId, "sync_well_known")}
      >
        {activeAction === `domain:${domainId}:sync_well_known` ? (
          <Spinner data-icon="inline-start" />
        ) : null}
        1. Sync .well-known
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void onDomainAction(domainId, "check_dns")}
      >
        {activeAction === `domain:${domainId}:check_dns` ? (
          <Spinner data-icon="inline-start" />
        ) : null}
        2. Check DNS
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void onDomainAction(domainId, "validate")}
      >
        {activeAction === `domain:${domainId}:validate` ? (
          <Spinner data-icon="inline-start" />
        ) : null}
        3. Validate Gateway
      </Button>
      <Button
        size="sm"
        disabled={busy}
        onClick={() =>
          onConfirm({
            title: `Issue SSL for ${hostname}?`,
            description:
              "Submits an ACME TLS certificate request to the IC Boundary Node. Ensure DNS records and /.well-known/ic-domains are verified first.",
            confirmLabel: "Issue SSL",
            destructive: false,
            onConfirm: () => onDomainAction(domainId, "register"),
          })
        }
      >
        {activeAction === `domain:${domainId}:register` ? (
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
        onClick={() => void onDomainAction(domainId, "status")}
      >
        {activeAction === `domain:${domainId}:status` ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <RefreshCwGlassIcon className="size-3.5" />
        )}
        Refresh Status
      </Button>
    </div>
  );
}
