"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownUpGlassIcon,
  CircleCheckGlassIcon,
  CoinsGlassIcon,
  CopyGlassIcon,
  CpuGlassIcon,
  ExternalLinkGlassIcon,
  FlameGlassIcon,
  KeyGlassIcon,
  PlusGlassIcon,
  RefreshCwGlassIcon,
  SendGlassIcon,
  TerminalGlassIcon,
} from "@thesvg/ui-react";
import { toast } from "@/components/ui/sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCycles } from "@/lib/utils";

interface WalletIdentity {
  name: string;
  principal: string;
  isDefault: boolean;
}

interface WalletCanister {
  id: string;
  projectId: string;
  projectName: string;
  canisterId: string;
  canisterType: string;
  network: string;
  cyclesBalance: string;
}

interface WalletResponse {
  ok: boolean;
  cliAvailable: boolean;
  activeIdentity: {
    name: string;
    principal: string;
    accountId: string;
  };
  identities: WalletIdentity[];
  icpBalance: string;
  icpBalanceE8s: string;
  cyclesBalance: string;
  cmcRate: {
    tcyclesPerIcp: number;
    icpPerTcycles: number;
    source: string;
  } | null;
  network: string;
  canisters: WalletCanister[];
}

export default function WalletPage() {
  const [data, setData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Forms
  const [newIdentityName, setNewIdentityName] = useState("");
  const [mintIcpAmount, setMintIcpAmount] = useState("0.25");
  const [transferReceiver, setTransferReceiver] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [cyclesReceiver, setCyclesReceiver] = useState("");
  const [cyclesAmount, setCyclesAmount] = useState("0.5t");
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadWallet = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await fetch("/api/wallet", { cache: "no-store" });
      const json = (await res.json()) as WalletResponse;
      if (json.ok) {
        setData(json);
      }
    } catch {
      toast.error("Failed to fetch ICP wallet state");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const copyValue = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    toast.success(`Copied ${label}`);
  };

  const runAction = async (
    actionKey: string,
    payload: Record<string, string>,
    successFallback: string
  ) => {
    setBusyAction(actionKey);
    try {
      const res = await fetch("/api/wallet/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Command failed");
      }
      toast.success(json.message || successFallback);
      await loadWallet(true);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Operation failed");
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const icpNum = Number(data?.icpBalance ?? "0");
  const estimatedMintTc =
    data?.cmcRate && Number.isFinite(Number(mintIcpAmount))
      ? (Number(mintIcpAmount) * data.cmcRate.tcyclesPerIcp).toFixed(4)
      : null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight">
              ICP Wallet &amp; CLI Console
            </h1>
            <Badge variant="outline" className="font-mono text-xs">
              <TerminalGlassIcon className="mr-1 size-3" />
              {data?.cliAvailable ? "icp-cli connected" : "SDK fallback"}
            </Badge>
            {data?.activeIdentity ? (
              <Badge variant="secondary" className="font-mono text-xs">
                <CircleCheckGlassIcon className="mr-1 size-3" />
                {data.activeIdentity.name}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            Manage mainnet ICP balances, Cycles Ledger, identities, token
            transfers, and canister top-ups in one structured console.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadWallet(true)}
            disabled={refreshing}
          >
            {refreshing ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCwGlassIcon data-icon="inline-start" />
            )}
            Refresh Balances
          </Button>
          <Button
            variant="secondary"
            size="sm"
            render={<Link href="/settings" />}
          >
            Network Settings
          </Button>
        </div>
      </div>

      {/* Top 4-Column Summary Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Mainnet ICP Balance</span>
              <CoinsGlassIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            {loading ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <CardTitle className="font-mono text-2xl font-bold tabular-nums">
                {icpNum.toFixed(4)} ICP
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="text-xs font-mono text-muted-foreground">
            {data ? `${data.icpBalance} ICP (${data.icpBalanceE8s} e8s)` : "—"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Cycles Ledger Balance</span>
              <FlameGlassIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            {loading ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <CardTitle className="font-mono text-2xl font-bold tabular-nums">
                {formatCycles(data?.cyclesBalance ?? "0")}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="text-xs font-mono text-muted-foreground">
            {data
              ? `${Number(data.cyclesBalance || "0").toLocaleString()} cycles`
              : "—"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Live CMC Rate</span>
              <ArrowDownUpGlassIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            {loading ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <CardTitle className="font-mono text-2xl font-bold tabular-nums">
                {data?.cmcRate
                  ? `${data.cmcRate.tcyclesPerIcp.toFixed(4)} TC`
                  : "—"}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data?.cmcRate
              ? `per 1 ICP (${data.cmcRate.icpPerTcycles.toFixed(4)} ICP / 1T)`
              : "Live rate unavailable"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Active Principal</span>
              <KeyGlassIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            {loading ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <CardTitle className="font-mono text-sm font-semibold truncate">
                {data?.activeIdentity.principal ?? "—"}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-mono">
              {data?.network ?? "https://icp-api.io"}
            </span>
            {data?.activeIdentity.principal ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() =>
                  copyValue(data.activeIdentity.principal, "Principal ID")
                }
              >
                <CopyGlassIcon className="size-3" />
                Copy
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Main 12-Column Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column (5 cols): Deposit QR + Identities */}
        <div className="space-y-6 lg:col-span-5">
          {/* Deposit / Receive ICP Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CoinsGlassIcon className="size-4 text-primary" />
                Deposit / Receive ICP
              </CardTitle>
              <CardDescription>
                Scan Account ID from NNS, Plug, OISY, or any exchange to fund
                your operator wallet.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {loading || !data ? (
                <Skeleton className="mx-auto h-48 w-48 rounded-xl" />
              ) : (
                <>
                  <QrCode value={data.activeIdentity.accountId} />

                  <div className="space-y-3 text-xs">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">
                        Account ID (64-char hex — Recommended for Exchanges)
                      </Label>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 truncate rounded-md border border-border bg-muted/50 px-2.5 py-1.5 font-mono">
                          {data.activeIdentity.accountId}
                        </code>
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-8 shrink-0"
                          onClick={() =>
                            copyValue(
                              data.activeIdentity.accountId,
                              "Account ID"
                            )
                          }
                        >
                          <CopyGlassIcon className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">
                        ICRC-1 Principal ID
                      </Label>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 truncate rounded-md border border-border bg-muted/50 px-2.5 py-1.5 font-mono">
                          {data.activeIdentity.principal}
                        </code>
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-8 shrink-0"
                          onClick={() =>
                            copyValue(
                              data.activeIdentity.principal,
                              "Principal ID"
                            )
                          }
                        >
                          <CopyGlassIcon className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Identity Manager Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyGlassIcon className="size-4 text-primary" />
                Identities (icp identity)
              </CardTitle>
              <CardDescription>
                Switch active operator identity or create a new local key.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="divide-y divide-border rounded-lg border border-border">
                {data?.identities.length ? (
                  data.identities.map((id) => (
                    <div
                      key={id.name}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">
                            {id.name}
                          </span>
                          {id.isDefault ? (
                            <Badge variant="outline" className="text-[10px]">
                              <CircleCheckGlassIcon className="mr-1 size-2.5 text-success" />
                              Active
                            </Badge>
                          ) : null}
                        </div>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {id.principal}
                        </p>
                      </div>
                      {!id.isDefault ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs shrink-0"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setConfirmAction({
                              title: `Switch Active Identity to "${id.name}"?`,
                              description: `Active icp-cli principal will change to ${id.principal}. Future deployments and wallet commands will use this identity.`,
                              confirmLabel: "Switch Identity",
                              onConfirm: async () => {
                                await runAction(
                                  "switch_identity",
                                  { action: "switch_identity", name: id.name },
                                  `Switched to ${id.name}`
                                );
                              },
                            })
                          }
                        >
                          {busyAction === "switch_identity" ? (
                            <Spinner data-icon="inline-start" />
                          ) : null}
                          Set Active
                        </Button>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="p-3 text-xs text-muted-foreground">
                    No icp-cli identities found.
                  </p>
                )}
              </div>

              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    "create_identity",
                    { action: "create_identity", name: newIdentityName },
                    "Identity created"
                  ).then((ok) => {
                    if (ok) setNewIdentityName("");
                  });
                }}
              >
                <Input
                  value={newIdentityName}
                  onChange={(e) => setNewIdentityName(e.target.value)}
                  placeholder="new-identity-name"
                  className="h-9 font-mono text-xs"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={busyAction !== null || !newIdentityName.trim()}
                >
                  {busyAction === "create_identity" ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <PlusGlassIcon data-icon="inline-start" />
                  )}
                  Create
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right Column (7 cols): ICP-CLI Actions Tabs */}
        <div className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TerminalGlassIcon className="size-4 text-primary" />
                ICP-CLI Operations
              </CardTitle>
              <CardDescription>
                Execute mainnet cycles minting, ICP transfers, and canister
                cycles top-ups directly from the dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="mint" className="space-y-4">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="mint">Convert to Cycles</TabsTrigger>
                  <TabsTrigger value="send-icp">Send ICP</TabsTrigger>
                  <TabsTrigger value="send-cycles">Top-Up Cycles</TabsTrigger>
                </TabsList>

                {/* Tab 1: icp cycles mint */}
                <TabsContent value="mint" className="space-y-4 pt-2">
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono text-muted-foreground">
                    $ icp cycles mint --icp {mintIcpAmount || "0.25"} -n
                    https://icp-api.io -k mainnet
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="mint-icp">ICP Amount to Convert</Label>
                    <div className="flex flex-wrap gap-2">
                      {["0.10", "0.25", "0.50", "1.00"].map((preset) => (
                        <Button
                          key={preset}
                          type="button"
                          variant={
                            mintIcpAmount === preset ? "secondary" : "outline"
                          }
                          size="sm"
                          className="font-mono text-xs"
                          onClick={() => setMintIcpAmount(preset)}
                        >
                          {preset} ICP
                        </Button>
                      ))}
                    </div>
                    <Input
                      id="mint-icp"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={mintIcpAmount}
                      onChange={(e) => setMintIcpAmount(e.target.value)}
                      className="font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-xs">
                    <div>
                      <p className="text-muted-foreground">Estimated Cycles</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold">
                        {estimatedMintTc ? `~${estimatedMintTc} TC` : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Ledger Fee</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold">
                        0.0001 ICP
                      </p>
                    </div>
                  </div>

                  <Button
                    className="w-full"
                    disabled={
                      busyAction !== null ||
                      !Number.isFinite(Number(mintIcpAmount)) ||
                      Number(mintIcpAmount) <= 0
                    }
                    onClick={() =>
                      setConfirmAction({
                        title: `Mint Cycles from ${mintIcpAmount} ICP?`,
                        description: `Converts ${mintIcpAmount} ICP from your mainnet wallet into Cycles Ledger balance${estimatedMintTc ? ` (~${estimatedMintTc} TC)` : ""}. This on-chain transaction cannot be reversed.`,
                        confirmLabel: "Confirm Mint Cycles",
                        onConfirm: async () => {
                          await runAction(
                            "mint_cycles",
                            { action: "mint_cycles", icpAmount: mintIcpAmount },
                            "Converted ICP to Cycles"
                          );
                        },
                      })
                    }
                  >
                    {busyAction === "mint_cycles" ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <FlameGlassIcon data-icon="inline-start" />
                    )}
                    {busyAction === "mint_cycles"
                      ? "Minting Cycles on Mainnet..."
                      : `Mint Cycles (${mintIcpAmount || "0"} ICP)`}
                  </Button>
                </TabsContent>

                {/* Tab 2: icp token transfer */}
                <TabsContent value="send-icp" className="space-y-4 pt-2">
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono text-muted-foreground">
                    $ icp token transfer {transferAmount || "<amount>"}{" "}
                    {transferReceiver || "<principal|account-id>"} -n
                    https://icp-api.io -k mainnet
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="icp-receiver">
                        Recipient (Principal ID or 64-char Account ID)
                      </Label>
                      <Input
                        id="icp-receiver"
                        value={transferReceiver}
                        onChange={(e) => setTransferReceiver(e.target.value)}
                        placeholder="aaaaa-aa... or 64-hex account id"
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="icp-amount">Amount (ICP)</Label>
                      <Input
                        id="icp-amount"
                        type="number"
                        step="0.0001"
                        min="0.0001"
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        placeholder="0.1000"
                        className="font-mono"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Standard ICP Ledger fee: 0.0001 ICP
                      </p>
                    </div>
                  </div>

                  <Button
                    className="w-full"
                    disabled={
                      busyAction !== null ||
                      !transferReceiver.trim() ||
                      !transferAmount.trim()
                    }
                    onClick={() =>
                      setConfirmAction({
                        title: `Send ${transferAmount} ICP?`,
                        description: `Transfers ${transferAmount} ICP (+ 0.0001 ICP ledger fee) to ${transferReceiver.trim()}. Mainnet ledger transfers are irreversible.`,
                        confirmLabel: "Confirm Send ICP",
                        destructive: true,
                        onConfirm: async () => {
                          const ok = await runAction(
                            "transfer_icp",
                            {
                              action: "transfer_icp",
                              receiver: transferReceiver,
                              amount: transferAmount,
                            },
                            "ICP Transfer Sent"
                          );
                          if (ok) {
                            setTransferAmount("");
                            setTransferReceiver("");
                          }
                        },
                      })
                    }
                  >
                    {busyAction === "transfer_icp" ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <SendGlassIcon data-icon="inline-start" />
                    )}
                    {busyAction === "transfer_icp"
                      ? "Sending ICP..."
                      : "Send ICP"}
                  </Button>
                </TabsContent>

                {/* Tab 3: icp cycles transfer */}
                <TabsContent value="send-cycles" className="space-y-4 pt-2">
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono text-muted-foreground">
                    $ icp cycles transfer {cyclesAmount || "0.5t"}{" "}
                    {cyclesReceiver || "<canister-id>"} -n https://icp-api.io -k
                    mainnet
                  </div>

                  <div className="space-y-3">
                    {data?.canisters.length ? (
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Quick Select Project Canister
                        </Label>
                        <div className="flex flex-wrap gap-1.5">
                          {data.canisters.map((c) => (
                            <Button
                              key={c.id}
                              type="button"
                              variant={
                                cyclesReceiver === c.canisterId
                                  ? "secondary"
                                  : "outline"
                              }
                              size="sm"
                              className="h-7 font-mono text-[11px]"
                              onClick={() => setCyclesReceiver(c.canisterId)}
                            >
                              {c.projectName} ({c.canisterId.slice(0, 5)}…)
                            </Button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <Label htmlFor="cycles-receiver">
                        Target Canister / Principal ID
                      </Label>
                      <Input
                        id="cycles-receiver"
                        value={cyclesReceiver}
                        onChange={(e) => setCyclesReceiver(e.target.value)}
                        placeholder="iau5w-maaaa-aaaak-qzpea-cai"
                        className="font-mono text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="cycles-amount">
                        Cycles Amount (supports k, m, b, t)
                      </Label>
                      <div className="flex gap-2">
                        {["100b", "500b", "1t", "2t"].map((preset) => (
                          <Button
                            key={preset}
                            type="button"
                            variant={
                              cyclesAmount === preset ? "secondary" : "outline"
                            }
                            size="sm"
                            className="font-mono text-xs"
                            onClick={() => setCyclesAmount(preset)}
                          >
                            {preset}
                          </Button>
                        ))}
                      </div>
                      <Input
                        id="cycles-amount"
                        value={cyclesAmount}
                        onChange={(e) => setCyclesAmount(e.target.value)}
                        placeholder="0.5t"
                        className="font-mono"
                      />
                    </div>
                  </div>

                  <Button
                    className="w-full"
                    disabled={
                      busyAction !== null ||
                      !cyclesReceiver.trim() ||
                      !cyclesAmount.trim()
                    }
                    onClick={() =>
                      setConfirmAction({
                        title: `Transfer ${cyclesAmount} Cycles?`,
                        description: `Sends ${cyclesAmount} cycles from your Cycles Ledger to ${cyclesReceiver.trim()}.`,
                        confirmLabel: "Confirm Top-Up",
                        onConfirm: async () => {
                          await runAction(
                            "transfer_cycles",
                            {
                              action: "transfer_cycles",
                              receiver: cyclesReceiver,
                              amount: cyclesAmount,
                            },
                            "Cycles Transferred"
                          );
                        },
                      })
                    }
                  >
                    {busyAction === "transfer_cycles" ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <CpuGlassIcon data-icon="inline-start" />
                    )}
                    {busyAction === "transfer_cycles"
                      ? "Transferring Cycles..."
                      : `Top-Up ${cyclesAmount || "0"} Cycles`}
                  </Button>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>

      <Separator />

      {/* Bottom Full-Width Grid: Tracked Project Canisters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CpuGlassIcon className="size-4 text-primary" />
            Deployed Canisters ({data?.canisters.length ?? 0})
          </CardTitle>
          <CardDescription>
            All mainnet Frontend Asset and Backend Motoko canisters tracked by
            FalconCloud.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!data?.canisters.length ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No canisters deployed yet. Deploy a repository to provision your
              first canister.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {data.canisters.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/projects/${c.projectId}?tab=canister`}
                        className="font-semibold text-sm hover:underline truncate"
                      >
                        {c.projectName}
                      </Link>
                      <Badge variant="outline" className="text-[10px]">
                        {c.canisterType === "backend"
                          ? "Backend (Motoko)"
                          : "Frontend (Asset)"}
                      </Badge>
                    </div>
                    <p className="font-mono text-xs text-muted-foreground truncate">
                      {c.canisterId}
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                    <span className="font-mono font-medium">
                      {formatCycles(c.cyclesBalance)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px]">
                        {c.network}
                      </Badge>
                      {c.canisterType !== "backend" ? (
                        <a
                          href={`https://${c.canisterId}.icp0.io`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground hover:text-foreground"
                          title="Open .icp0.io"
                        >
                          <ExternalLinkGlassIcon className="size-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertConfirmation
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open && busyAction === null) setConfirmAction(null);
        }}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.description ?? ""}
        confirmLabel={confirmAction?.confirmLabel ?? "Confirm"}
        destructive={confirmAction?.destructive}
        busy={busyAction !== null}
        onConfirm={async () => {
          if (!confirmAction) return;
          const fn = confirmAction.onConfirm;
          try {
            await fn();
          } finally {
            setConfirmAction(null);
          }
        }}
      />
    </div>
  );
}
