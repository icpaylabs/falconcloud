import { Actor, HttpAgent, type Identity } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";
import { Principal } from "@icp-sdk/core/principal";

export const DEFAULT_ICP_LEDGER_CANISTER_ID = "ryjl3-tyaaa-aaaaa-aaaba-cai";
export const DEFAULT_CMC_CANISTER_ID = "rkp4c-7iaaa-aaaaa-aaaca-cai";
export const DEFAULT_IC_HOST = "https://icp-api.io";

interface CmcActor {
  get_icp_xdr_conversion_rate: () => Promise<{
    certificate: Uint8Array;
    data: {
      timestamp_seconds: bigint;
      xdr_permyriad_per_icp: bigint;
    };
    hash_tree: Uint8Array;
  }>;
}

const cmcIdlFactory: IDL.InterfaceFactory = ({ IDL: idl }) => {
  const IcpXdrConversionRate = idl.Record({
    timestamp_seconds: idl.Nat64,
    xdr_permyriad_per_icp: idl.Nat64,
  });
  const IcpXdrConversionRateResponse = idl.Record({
    certificate: idl.Vec(idl.Nat8),
    data: IcpXdrConversionRate,
    hash_tree: idl.Vec(idl.Nat8),
  });
  return idl.Service({
    get_icp_xdr_conversion_rate: idl.Func(
      [],
      [IcpXdrConversionRateResponse],
      ["query"]
    ),
  });
};

export interface LiveCyclesRate {
  xdrPermyriadPerIcp: bigint;
  tcyclesPerIcp: number;
  icpPerTcycles: number;
  timestampSeconds: bigint;
  source: "cmc_live";
}

export async function fetchLiveIcpCyclesRate(opts?: {
  host?: string;
  cmcCanisterId?: string;
}): Promise<LiveCyclesRate> {
  const host = opts?.host ?? DEFAULT_IC_HOST;
  const cmcCanisterId = opts?.cmcCanisterId ?? DEFAULT_CMC_CANISTER_ID;
  const isLocal =
    host.includes("127.0.0.1") ||
    host.includes("localhost") ||
    host.includes("host.docker.internal");

  const agent = await HttpAgent.create({
    host,
    shouldFetchRootKey: isLocal,
  });

  const cmc = Actor.createActor<CmcActor>(cmcIdlFactory, {
    agent,
    canisterId: cmcCanisterId,
  });

  const res = await cmc.get_icp_xdr_conversion_rate();
  const xdrPermyriad = res.data.xdr_permyriad_per_icp;
  const tcyclesPerIcp = Number(xdrPermyriad) / 10_000;
  const icpPerTcycles = tcyclesPerIcp > 0 ? 1 / tcyclesPerIcp : 0.85;

  return {
    xdrPermyriadPerIcp: xdrPermyriad,
    tcyclesPerIcp,
    icpPerTcycles,
    timestampSeconds: res.data.timestamp_seconds,
    source: "cmc_live",
  };
}

interface Icrc1Account {
  owner: Principal;
  subaccount: [] | [Uint8Array];
}

interface Icrc1LedgerActor {
  icrc1_balance_of: (account: Icrc1Account) => Promise<bigint>;
}

const icrc1LedgerIdlFactory: IDL.InterfaceFactory = ({ IDL: idl }) => {
  const Account = idl.Record({
    owner: idl.Principal,
    subaccount: idl.Opt(idl.Vec(idl.Nat8)),
  });
  return idl.Service({
    icrc1_balance_of: idl.Func([Account], [idl.Nat], ["query"]),
  });
};

export interface VerifyIcpLedgerBalanceInput {
  host?: string;
  ledgerCanisterId?: string;
  ownerPrincipal: Principal | string;
  subaccount: Uint8Array;
  identity?: Identity;
  balanceReader?: (args: {
    owner: Principal;
    subaccount: Uint8Array;
  }) => Promise<bigint>;
}

export interface VerifyIcpLedgerBalanceResult {
  balanceE8s: bigint;
  host: string;
  ledgerCanisterId: string;
  checkedAt: number;
}

export async function verifyIcpLedgerBalance(
  input: VerifyIcpLedgerBalanceInput
): Promise<VerifyIcpLedgerBalanceResult> {
  const host = input.host ?? DEFAULT_IC_HOST;
  const ledgerCanisterId =
    input.ledgerCanisterId ?? DEFAULT_ICP_LEDGER_CANISTER_ID;
  const owner =
    typeof input.ownerPrincipal === "string"
      ? Principal.fromText(input.ownerPrincipal)
      : input.ownerPrincipal;

  if (input.subaccount.length !== 32) {
    throw new Error(
      `Subaccount must be 32 bytes, received ${input.subaccount.length}`
    );
  }

  if (input.balanceReader) {
    const balanceE8s = await input.balanceReader({
      owner,
      subaccount: input.subaccount,
    });
    return {
      balanceE8s,
      host,
      ledgerCanisterId,
      checkedAt: Date.now(),
    };
  }

  const isLocal =
    host.includes("127.0.0.1") ||
    host.includes("localhost") ||
    host.includes("host.docker.internal");

  const agent = await HttpAgent.create({
    host,
    identity: input.identity,
    shouldFetchRootKey: isLocal,
  });

  const actor = Actor.createActor<Icrc1LedgerActor>(icrc1LedgerIdlFactory, {
    agent,
    canisterId: ledgerCanisterId,
  });

  const balanceE8s = await actor.icrc1_balance_of({
    owner,
    subaccount: [input.subaccount],
  });

  return {
    balanceE8s,
    host,
    ledgerCanisterId,
    checkedAt: Date.now(),
  };
}

export type PaymentIntentState =
  | "awaiting_payment"
  | "verifying"
  | "paid"
  | "expired";

export type PaymentTransitionDecision =
  | { action: "already_paid"; shouldTriggerDeploy: false }
  | { action: "in_progress"; shouldTriggerDeploy: false }
  | { action: "expired"; shouldTriggerDeploy: false }
  | { action: "pending"; shouldTriggerDeploy: false; remainingE8s: bigint }
  | { action: "mark_paid"; shouldTriggerDeploy: true; paidE8s: bigint };

export function evaluatePaymentTransition(input: {
  currentStatus: PaymentIntentState;
  observedE8s: bigint;
  expectedE8s: bigint;
  expiresAtMs: number;
  nowMs?: number;
}): PaymentTransitionDecision {
  const now = input.nowMs ?? Date.now();

  if (input.currentStatus === "paid") {
    return { action: "already_paid", shouldTriggerDeploy: false };
  }
  if (input.currentStatus === "verifying") {
    return { action: "in_progress", shouldTriggerDeploy: false };
  }
  if (input.currentStatus === "expired" || now > input.expiresAtMs) {
    return { action: "expired", shouldTriggerDeploy: false };
  }
  if (input.observedE8s >= input.expectedE8s) {
    return {
      action: "mark_paid",
      shouldTriggerDeploy: true,
      paidE8s: input.observedE8s,
    };
  }
  return {
    action: "pending",
    shouldTriggerDeploy: false,
    remainingE8s: input.expectedE8s - input.observedE8s,
  };
}
