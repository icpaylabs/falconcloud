import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { eq, getDb, settings } from "@falconcloud/db";
import { getOperatorSettings } from "@/lib/server";

const execFileAsync = promisify(execFile);

type WalletActionBody =
  | { action: "switch_identity"; name: string }
  | { action: "create_identity"; name: string }
  | { action: "mint_cycles"; icpAmount: string }
  | { action: "transfer_icp"; receiver: string; amount: string }
  | { action: "transfer_cycles"; receiver: string; amount: string };

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as WalletActionBody;
    const op = getOperatorSettings();
    const netArgs = ["-n", op.ic_host || "https://icp-api.io", "-k", "mainnet"];

    if (body.action === "switch_identity") {
      const name = body.name?.trim();
      if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) {
        return NextResponse.json(
          { ok: false, error: "Invalid identity name" },
          { status: 400 }
        );
      }
      await execFileAsync("icp", ["identity", "default", name], {
        encoding: "utf8",
        timeout: 8000,
      });
      const { stdout: principalOut } = await execFileAsync(
        "icp",
        ["identity", "principal"],
        { encoding: "utf8", timeout: 5000 }
      );
      const principal = principalOut.trim();
      if (principal && principal !== "2vxsx-fae") {
        const { db } = getDb();
        db.update(settings)
          .set({ value: principal, updatedAt: new Date() })
          .where(eq(settings.key, "operator_principal"))
          .run();
      }
      return NextResponse.json({
        ok: true,
        message: `Switched active identity to "${name}" (${principal})`,
      });
    }

    if (body.action === "create_identity") {
      const name = body.name?.trim();
      if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) {
        return NextResponse.json(
          {
            ok: false,
            error: "Identity name must contain only letters, numbers, - or _",
          },
          { status: 400 }
        );
      }
      const { stdout } = await execFileAsync(
        "icp",
        ["identity", "new", name, "--storage", "plaintext"],
        { encoding: "utf8", timeout: 10000 }
      );
      return NextResponse.json({
        ok: true,
        message: stdout.trim() || `Created identity "${name}"`,
      });
    }

    if (body.action === "mint_cycles") {
      const amt = Number(body.icpAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json(
          { ok: false, error: "Enter a valid positive ICP amount" },
          { status: 400 }
        );
      }
      const { stdout, stderr } = await execFileAsync(
        "icp",
        ["cycles", "mint", "--icp", amt.toFixed(4), ...netArgs],
        { encoding: "utf8", timeout: 30000 }
      );
      return NextResponse.json({
        ok: true,
        message: (stdout || stderr).trim() || `Converted ${amt} ICP to Cycles`,
      });
    }

    if (body.action === "transfer_icp") {
      const receiver = body.receiver?.trim();
      const amt = Number(body.amount);
      if (!receiver || !/^[a-z0-9-]+$/i.test(receiver)) {
        return NextResponse.json(
          { ok: false, error: "Provide a valid Principal ID or 64-char Account ID" },
          { status: 400 }
        );
      }
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json(
          { ok: false, error: "Enter a valid positive ICP amount" },
          { status: 400 }
        );
      }
      const { stdout, stderr } = await execFileAsync(
        "icp",
        ["token", "transfer", amt.toFixed(8), receiver, ...netArgs],
        { encoding: "utf8", timeout: 30000 }
      );
      return NextResponse.json({
        ok: true,
        message: (stdout || stderr).trim() || `Transferred ${amt} ICP`,
      });
    }

    if (body.action === "transfer_cycles") {
      const receiver = body.receiver?.trim();
      const amount = body.amount?.trim();
      if (!receiver || !/^[a-z0-9-]+$/i.test(receiver)) {
        return NextResponse.json(
          { ok: false, error: "Provide a valid Canister ID or Principal ID" },
          { status: 400 }
        );
      }
      if (!amount || !/^[0-9]+(\.[0-9]+)?[kmbt]?$/i.test(amount)) {
        return NextResponse.json(
          {
            ok: false,
            error: "Enter a valid cycles amount (e.g. 0.5t, 500b, 100000000000)",
          },
          { status: 400 }
        );
      }
      const { stdout, stderr } = await execFileAsync(
        "icp",
        ["cycles", "transfer", amount, receiver, ...netArgs],
        { encoding: "utf8", timeout: 30000 }
      );
      return NextResponse.json({
        ok: true,
        message: (stdout || stderr).trim() || `Transferred ${amount} cycles`,
      });
    }

    return NextResponse.json(
      { ok: false, error: "Unsupported wallet action" },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
