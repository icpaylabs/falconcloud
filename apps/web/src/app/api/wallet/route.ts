import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { desc, eq, getDb, projectCanisters, projects } from "@falconcloud/db";
import {
  deriveSubaccount,
  fetchLiveIcpCyclesRate,
  subaccountToAccountId,
  verifyIcpLedgerBalance,
} from "@falconcloud/icp-deployer";
import { getOperatorSettings } from "@/lib/server";

const execFileAsync = promisify(execFile);

interface IcpIdentityItem {
  name: string;
  principal: string;
  isDefault: boolean;
}

async function runIcpJson<T>(args: string[], timeout = 12000): Promise<T | null> {
  try {
    const { stdout } = await execFileAsync("icp", args, {
      encoding: "utf8",
      timeout,
    });
    return JSON.parse(stdout) as T;
  } catch {
    return null;
  }
}

async function runIcpText(args: string[], timeout = 8000): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("icp", args, {
      encoding: "utf8",
      timeout,
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const op = getOperatorSettings();
    const netArgs = ["-n", op.ic_host || "https://icp-api.io", "-k", "mainnet"];

    const [identityListRaw, accountIdRaw, tokenBalRaw, cyclesBalRaw, cmcRate] =
      await Promise.all([
        runIcpJson<{
          default_identity: string;
          identities: Array<{ name: string; principal: string }>;
        }>(["identity", "list", "--json"]),
        runIcpText(["identity", "account-id"]),
        runIcpJson<{ balance: string }>(["token", "balance", ...netArgs, "--json"]),
        runIcpJson<{ balance: string }>(["cycles", "balance", ...netArgs, "--json"]),
        fetchLiveIcpCyclesRate({ host: op.ic_host }).catch(() => null),
      ]);

    const defaultName = identityListRaw?.default_identity ?? "default";
    const identities: IcpIdentityItem[] = (identityListRaw?.identities ?? []).map(
      (item) => ({
        name: item.name,
        principal: item.principal,
        isDefault: item.name === defaultName,
      })
    );

    const activeIdentity =
      identities.find((i) => i.isDefault) ??
      (op.operator_principal
        ? {
            name: defaultName,
            principal: op.operator_principal,
            isDefault: true,
          }
        : null);

    const principal = activeIdentity?.principal ?? op.operator_principal ?? "2vxsx-fae";
    const accountId =
      accountIdRaw || subaccountToAccountId(principal, new Uint8Array(32));

    // Parse ICP balance
    let icpBalanceStr = "0.00000000";
    let icpBalanceE8s = "0";
    if (tokenBalRaw?.balance) {
      const cleaned = tokenBalRaw.balance.replace(/[^0-9.]/g, "");
      const num = Number(cleaned);
      if (Number.isFinite(num)) {
        icpBalanceStr = num.toFixed(8);
        icpBalanceE8s = Math.round(num * 1e8).toString();
      }
    } else if (principal && principal !== "2vxsx-fae") {
      try {
        const res = await verifyIcpLedgerBalance({
          host: op.ic_host,
          ledgerCanisterId: op.ledger_canister_id,
          ownerPrincipal: principal,
          subaccount: deriveSubaccount("__zero__").map(() => 0) as unknown as Uint8Array,
        });
        icpBalanceE8s = res.balanceE8s.toString();
        icpBalanceStr = (Number(res.balanceE8s) / 1e8).toFixed(8);
      } catch {
        // ignore fallback error
      }
    }

    // Parse Cycles balance
    let cyclesBalanceRaw = "0";
    if (cyclesBalRaw?.balance) {
      const digits = cyclesBalRaw.balance.replace(/[^0-9]/g, "");
      if (digits) cyclesBalanceRaw = digits;
    }

    const { db } = getDb();
    const canisters = db
      .select({
        id: projectCanisters.id,
        projectId: projectCanisters.projectId,
        projectName: projects.name,
        canisterId: projectCanisters.canisterId,
        canisterType: projectCanisters.canisterType,
        network: projectCanisters.network,
        cyclesBalance: projectCanisters.cyclesBalance,
        lastCheckedAt: projectCanisters.lastCheckedAt,
      })
      .from(projectCanisters)
      .innerJoin(projects, eq(projectCanisters.projectId, projects.id))
      .orderBy(desc(projectCanisters.lastCheckedAt))
      .all();

    return NextResponse.json({
      ok: true,
      cliAvailable: Boolean(identityListRaw),
      activeIdentity: {
        name: defaultName,
        principal,
        accountId,
      },
      identities,
      icpBalance: icpBalanceStr,
      icpBalanceE8s,
      cyclesBalance: cyclesBalanceRaw,
      cmcRate: cmcRate
        ? {
            tcyclesPerIcp: cmcRate.tcyclesPerIcp,
            icpPerTcycles: cmcRate.icpPerTcycles,
            source: cmcRate.source,
          }
        : null,
      network: op.ic_host || "https://icp-api.io",
      canisters,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
