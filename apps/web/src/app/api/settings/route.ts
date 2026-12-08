import { NextResponse } from "next/server";
import { eq, getDb, settings } from "@falconcloud/db";
import { getOperatorSettings } from "@/lib/server";

const ALLOWED_KEYS = new Set([
  "ledger_canister_id",
  "ic_host",
  "icp_per_tcycles_rate",
  "base_deploy_fee_e8s",
  "runner_url",
  "operator_principal",
]);

export async function GET() {
  try {
    const op = getOperatorSettings();
    let runnerHealthy = false;
    let githubConnected = false;
    try {
      const res = await fetch(`${op.runner_url.replace(/\/$/, "")}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      runnerHealthy = res.ok;
      if (res.ok) {
        const healthData = (await res.json()) as { githubConnected?: boolean };
        githubConnected = Boolean(healthData.githubConnected);
      }
    } catch {
      runnerHealthy = false;
    }

    return NextResponse.json({
      ok: true,
      settings: op,
      runnerHealthy,
      githubConnected,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as Record<string, string>;
    const { db } = getDb();
    const now = new Date();

    for (const [key, value] of Object.entries(body)) {
      if (!ALLOWED_KEYS.has(key)) continue;
      if (typeof value !== "string") continue;

      const existing = db
        .select()
        .from(settings)
        .where(eq(settings.key, key))
        .get();

      if (existing) {
        db.update(settings)
          .set({ value: value.trim(), updatedAt: now })
          .where(eq(settings.key, key))
          .run();
      } else {
        db.insert(settings)
          .values({
            key,
            value: value.trim(),
            isSecret: false,
            updatedAt: now,
          })
          .run();
      }
    }

    return NextResponse.json({ ok: true, settings: getOperatorSettings() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
