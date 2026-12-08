import crypto from "node:crypto";
import {
  decryptSecret,
  deploymentLogs,
  encryptSecret,
  eq,
  getDb,
  settings,
  sql,
} from "@falconcloud/db";

export interface OperatorSettings {
  runner_url: string;
  ic_host: string;
  ledger_canister_id: string;
  icp_per_tcycles_rate: string;
  base_deploy_fee_e8s: string;
  operator_principal: string;
  encryption_key_status: string;
}

export function getOperatorSettings(): OperatorSettings {
  const { db } = getDb();
  const rows = db.select().from(settings).all();
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(r.key, r.value);
  }
  return {
    runner_url:
      map.get("runner_url") ?? process.env.RUNNER_URL ?? "http://127.0.0.1:4001",
    ic_host: map.get("ic_host") ?? process.env.IC_HOST ?? "https://icp-api.io",
    ledger_canister_id:
      map.get("ledger_canister_id") ??
      process.env.ICP_LEDGER_CANISTER_ID ??
      "ryjl3-tyaaa-aaaaa-aaaba-cai",
    icp_per_tcycles_rate: map.get("icp_per_tcycles_rate") ?? "0.20",
    base_deploy_fee_e8s: map.get("base_deploy_fee_e8s") ?? "25000000",
    operator_principal:
      map.get("operator_principal") ??
      process.env.OPERATOR_PRINCIPAL ??
      "2vxsx-fae",
    encryption_key_status: map.get("encryption_key_status") ?? "dev_fallback",
  };
}

export function getCallbackBaseUrl(requestUrl?: string): string {
  if (process.env.WEB_INTERNAL_URL) {
    return process.env.WEB_INTERNAL_URL.replace(/\/$/, "");
  }
  if (requestUrl) {
    try {
      const parsed = new URL(requestUrl);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // fall through
    }
  }
  return `http://127.0.0.1:${process.env.PORT ?? 3000}`;
}

export function appendDeploymentLog(input: {
  deploymentId: string;
  phase: string;
  level?: string;
  message: string;
}): number {
  const { db } = getDb();
  const maxRow = db
    .select({ maxSeq: sql<number>`coalesce(max(${deploymentLogs.seq}), 0)` })
    .from(deploymentLogs)
    .where(eq(deploymentLogs.deploymentId, input.deploymentId))
    .get();
  const nextSeq = (maxRow?.maxSeq ?? 0) + 1;
  db.insert(deploymentLogs)
    .values({
      deploymentId: input.deploymentId,
      seq: nextSeq,
      phase: input.phase,
      level: input.level ?? "info",
      message: input.message,
      createdAt: new Date(),
    })
    .run();
  return nextSeq;
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

const GITHUB_TOKEN_SETTING_KEY = "github_access_token_enc";

export function getStoredGithubToken(): string | undefined {
  try {
    const { db } = getDb();
    const row = db
      .select()
      .from(settings)
      .where(eq(settings.key, GITHUB_TOKEN_SETTING_KEY))
      .get();
    if (!row?.value) return undefined;
    return decryptSecret(row.value);
  } catch {
    return undefined;
  }
}

export function saveStoredGithubToken(token: string): void {
  const { db } = getDb();
  const encrypted = encryptSecret(token.trim());
  const now = new Date();
  const existing = db
    .select()
    .from(settings)
    .where(eq(settings.key, GITHUB_TOKEN_SETTING_KEY))
    .get();
  if (existing) {
    db.update(settings)
      .set({ value: encrypted, updatedAt: now })
      .where(eq(settings.key, GITHUB_TOKEN_SETTING_KEY))
      .run();
  } else {
    db.insert(settings)
      .values({
        key: GITHUB_TOKEN_SETTING_KEY,
        value: encrypted,
        updatedAt: now,
      })
      .run();
  }
}

export function clearStoredGithubToken(): void {
  const { db } = getDb();
  db.delete(settings).where(eq(settings.key, GITHUB_TOKEN_SETTING_KEY)).run();
}
