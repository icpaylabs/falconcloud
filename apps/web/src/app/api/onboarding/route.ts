import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { eq, getDb, settings, sql } from "@falconcloud/db";
import { getOperatorSettings } from "@/lib/server";

const execFileAsync = promisify(execFile);

const ONBOARDING_COMPLETED_KEY = "onboarding_completed";

async function runCmd(
  cmd: string,
  args: string[],
  timeout = 10000
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      encoding: "utf8",
      timeout,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      stdout: (e.stdout ?? "").trim(),
      stderr: (e.stderr ?? e.message ?? "").trim(),
    };
  }
}

function upsertSetting(key: string, value: string, isSecret = false) {
  const { db } = getDb();
  const now = new Date();
  const existing = db.select().from(settings).where(eq(settings.key, key)).get();
  if (existing) {
    db.update(settings)
      .set({ value, updatedAt: now })
      .where(eq(settings.key, key))
      .run();
  } else {
    db.insert(settings)
      .values({ key, value, isSecret, updatedAt: now })
      .run();
  }
}

async function runChecks() {
  let sqliteOk = false;
  let sqliteError: string | null = null;
  let completed = false;

  try {
    const { db } = getDb();
    db.get(sql`SELECT 1 AS ok`);
    const row = db
      .select()
      .from(settings)
      .where(eq(settings.key, ONBOARDING_COMPLETED_KEY))
      .get();
    completed = row?.value === "true";
    sqliteOk = true;
  } catch (err) {
    sqliteError = err instanceof Error ? err.message : String(err);
  }

  const op = getOperatorSettings();

  const [gitRes, icpVerRes, icpIdRes, runnerOk] = await Promise.all([
    runCmd("git", ["--version"], 5000),
    runCmd("icp", ["--version"], 5000),
    runCmd("icp", ["identity", "list", "--json"], 8000),
    (async () => {
      try {
        const res = await fetch(`${op.runner_url.replace(/\/$/, "")}/health`, {
          signal: AbortSignal.timeout(2000),
        });
        return res.ok;
      } catch {
        return false;
      }
    })(),
  ]);

  let detectedPrincipal: string | null = null;
  if (icpIdRes.ok && icpIdRes.stdout) {
    try {
      const parsed = JSON.parse(icpIdRes.stdout) as {
        default_identity?: string;
        identities?: Array<{ name: string; principal: string }>;
      };
      const def = parsed.identities?.find((i) => i.name === parsed.default_identity);
      if (def?.principal && def.principal !== "2vxsx-fae") {
        detectedPrincipal = def.principal;
      }
    } catch {
      // ignore json parse error
    }
  }

  const packagesOk = Boolean(process.version) && gitRes.ok;

  return {
    ok: true,
    completed,
    checks: {
      sqlite: sqliteOk,
      packages: packagesOk,
      runner: runnerOk,
      icpCli: icpVerRes.ok,
    },
    details: {
      sqliteError,
      nodeVersion: process.version,
      gitVersion: gitRes.ok ? gitRes.stdout : null,
      icpVersion: icpVerRes.ok ? icpVerRes.stdout : null,
      runnerUrl: op.runner_url,
      operatorPrincipal:
        op.operator_principal !== "2vxsx-fae"
          ? op.operator_principal
          : detectedPrincipal ?? op.operator_principal,
    },
  };
}

export async function GET() {
  try {
    return NextResponse.json(await runChecks());
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "setup" | "install_icp_cli" | "complete";
    };

    if (body.action === "setup") {
      // Ensure SQLite DB is initialized and default settings exist
      const { db } = getDb();
      const op = getOperatorSettings();
      const defaults: Array<[string, string]> = [
        ["runner_url", op.runner_url],
        ["ic_host", op.ic_host],
        ["ledger_canister_id", op.ledger_canister_id],
        ["icp_per_tcycles_rate", op.icp_per_tcycles_rate],
        ["base_deploy_fee_e8s", op.base_deploy_fee_e8s],
      ];
      for (const [key, val] of defaults) {
        const exists = db.select().from(settings).where(eq(settings.key, key)).get();
        if (!exists) {
          upsertSetting(key, val);
        }
      }

      // Auto-sync operator_principal from icp-cli if currently anonymous
      if (!op.operator_principal || op.operator_principal === "2vxsx-fae") {
        const idRes = await runCmd("icp", ["identity", "list", "--json"], 8000);
        if (idRes.ok && idRes.stdout) {
          try {
            const parsed = JSON.parse(idRes.stdout) as {
              default_identity?: string;
              identities?: Array<{ name: string; principal: string }>;
            };
            const def = parsed.identities?.find((i) => i.name === parsed.default_identity);
            if (def?.principal && def.principal !== "2vxsx-fae") {
              upsertSetting("operator_principal", def.principal);
            }
          } catch {
            // ignore
          }
        }
      }

      return NextResponse.json(await runChecks());
    }

    if (body.action === "install_icp_cli") {
      const installRes = await runCmd(
        "npm",
        ["install", "-g", "@icp-sdk/icp-cli"],
        120000
      );
      const status = await runChecks();
      return NextResponse.json({
        ...status,
        installOutput: installRes.stdout || installRes.stderr,
        installSucceeded: installRes.ok && status.checks.icpCli,
      });
    }

    if (body.action === "complete") {
      upsertSetting(ONBOARDING_COMPLETED_KEY, "true");
      return NextResponse.json({ ok: true, completed: true });
    }

    return NextResponse.json(
      { ok: false, error: "Unsupported onboarding action" },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
