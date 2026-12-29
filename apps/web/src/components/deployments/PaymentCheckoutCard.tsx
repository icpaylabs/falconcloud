"use client";

import { useState } from "react";
import {
  ClockGlassIcon,
  CopyGlassIcon,
  GlobeGlassIcon,
  ShieldCheckGlassIcon,
  WalletBalanceGlassIcon,
  XGlassIcon,
} from "@thesvg/ui-react";
import { QrCode } from "@/components/qr-code";
import { AlertConfirmation } from "@/components/ui/alert-confirmation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Spinner } from "@/components/ui/spinner";
import { formatBytes, formatCycles } from "@/lib/utils";
import type {
  DeploymentDetail,
  PaymentIntentDetail,
} from "@/services/deployments/deploymentService";

interface PaymentCheckoutCardProps {
  deployment: DeploymentDetail;
  paymentIntent: PaymentIntentDetail;
  remainingSec: number;
  operatorCyclesTc: string | null;
  verifying: boolean;
  cancelling: boolean;
  onVerify: (opts?: { useOperatorCycles?: boolean }) => void;
  onCancelClick: () => void;
  onCopy: (text: string, label: string) => void;
}

export function PaymentCheckoutCard({
  deployment,
  paymentIntent,
  remainingSec,
  operatorCyclesTc,
  verifying,
  cancelling,
  onVerify,
  onCancelClick,
  onCopy,
}: PaymentCheckoutCardProps) {
  const [confirmOperatorOpen, setConfirmOperatorOpen] = useState(false);
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  return (
    <Card className="border-primary/40 shadow-sm">
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <WalletBalanceGlassIcon className="h-5 w-5 text-primary" />
              Fund On-Chain Deployment with ICP
            </CardTitle>
            <CardDescription>
              Send the exact ICP amount below to fund your ICP Asset Canister and cycles. Upload
              continues automatically once confirmed on the ICP Ledger.
            </CardDescription>
          </div>
          <Badge variant="outline" className="self-start sm:self-center">
            <ClockGlassIcon className="h-3.5 w-3.5" />
            Expires in {mm}:{ss}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-[230px_1fr] md:items-center">
        <QrCode value={paymentIntent.qrPayload} />

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Exact ICP Amount</p>
              <p className="text-2xl font-bold tracking-tight text-primary">
                {paymentIntent.expectedIcp} ICP
              </p>
              <p className="text-[11px] font-mono text-muted-foreground">
                {paymentIntent.expectedE8s} e8s
              </p>
            </div>
            <HoverCard>
              <HoverCardTrigger
                render={
                  <div className="cursor-help rounded-lg border border-border bg-muted/40 p-3 transition-colors hover:border-primary/40" />
                }
              >
                <p className="text-xs text-muted-foreground">Cycles Quoted</p>
                <p className="text-2xl font-bold tracking-tight">
                  {formatCycles(paymentIntent.cyclesQuoted)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {deployment.assetCount} files • {formatBytes(deployment.totalBytes)}
                  {paymentIntent.quoteBreakdown
                    ? ` • ${paymentIntent.quoteBreakdown}`
                    : ""}
                </p>
              </HoverCardTrigger>
              <HoverCardContent className="w-72 text-xs">
                <p className="font-semibold text-foreground">Live CMC Cycle Conversion</p>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">
                  Quoted dynamically from the Internet Computer Cycles Minting Canister (CMC) based
                  on your bundle size and initial canister creation reserve.
                </p>
              </HoverCardContent>
            </HoverCard>
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <span className="text-muted-foreground">Unique ICP Account ID (Recommended)</span>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 truncate rounded-md border border-border bg-muted px-2.5 py-1.5 font-mono">
                  {paymentIntent.accountIdHex}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onCopy(paymentIntent.accountIdHex, "Account ID")}
                >
                  <CopyGlassIcon className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <span className="text-muted-foreground">ICRC-1 Principal</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <code className="flex-1 truncate rounded-md border border-border bg-muted px-2 py-1 font-mono">
                    {paymentIntent.operatorPrincipal}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onCopy(paymentIntent.operatorPrincipal, "Principal")}
                  >
                    <CopyGlassIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Unique 32-Byte Subaccount</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <code className="flex-1 truncate rounded-md border border-border bg-muted px-2 py-1 font-mono">
                    {paymentIntent.subaccountHex}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onCopy(paymentIntent.subaccountHex, "Subaccount")}
                  >
                    <CopyGlassIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button onClick={() => onVerify()} disabled={verifying || cancelling}>
              {verifying ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Verifying...
                </>
              ) : (
                <>
                  <ShieldCheckGlassIcon className="h-4 w-4" />
                  Verify Payment
                </>
              )}
            </Button>

            <HoverCard>
              <HoverCardTrigger
                render={
                  <Button
                    variant="secondary"
                    onClick={() => setConfirmOperatorOpen(true)}
                    disabled={verifying || cancelling}
                  />
                }
              >
                <GlobeGlassIcon className="h-4 w-4 text-success" />
                <span>Operator Deploy</span>
                {operatorCyclesTc ? (
                  <Badge
                    variant="outline"
                    className="ml-0.5 h-5 px-1.5 font-mono text-[10px] text-success"
                  >
                    {operatorCyclesTc} TC
                  </Badge>
                ) : null}
              </HoverCardTrigger>
              <HoverCardContent className="w-72 text-xs">
                <p className="font-semibold text-foreground">Deploy Using Operator Cycles Balance</p>
                <p className="mt-1 leading-relaxed text-muted-foreground">
                  Skips waiting for external ICP transfer and deploys directly to{" "}
                  <code className="font-mono">.icp0.io</code> using your configured{" "}
                  <code className="font-mono">icp-cli</code> operator Cycles Ledger balance
                  {operatorCyclesTc ? ` (${operatorCyclesTc} TC available)` : ""}.
                </p>
              </HoverCardContent>
            </HoverCard>

            <Button
              variant="outline"
              className="text-destructive hover:text-destructive"
              disabled={cancelling}
              onClick={onCancelClick}
            >
              {cancelling ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Cancelling...
                </>
              ) : (
                <>
                  <XGlassIcon className="h-4 w-4" />
                  Cancel
                </>
              )}
            </Button>

            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Spinner className="size-3.5 text-primary" />
              Auto-polling ICP Ledger every 3s
            </span>
          </div>
        </div>
      </CardContent>

      <AlertConfirmation
        open={confirmOperatorOpen}
        onOpenChange={(open) => {
          if (!open && !verifying) setConfirmOperatorOpen(false);
        }}
        title="Deploy Using Operator Cycles?"
        description={`Skips waiting for external ICP payment and deploys directly to ICP Mainnet using your operator Cycles Ledger balance (${formatCycles(paymentIntent.cyclesQuoted)}${operatorCyclesTc ? `, ${operatorCyclesTc} TC available` : ""}).`}
        confirmLabel={verifying ? "Deploying..." : "Confirm Operator Deploy"}
        busy={verifying}
        onConfirm={() => {
          setConfirmOperatorOpen(false);
          onVerify({ useOperatorCycles: true });
        }}
      />
    </Card>
  );
}
