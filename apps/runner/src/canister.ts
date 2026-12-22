import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { PREVIEW_DIR, sendJson, WORK_DIR } from "./config.js";
import { runProcess } from "./process.js";

export type CanisterAction =
  | "status"
  | "stop"
  | "start"
  | "topup"
  | "delete"
  | "add_controller"
  | "remove_controller"
  | "logs"
  | "snapshot_list"
  | "snapshot_create"
  | "snapshot_restore"
  | "snapshot_delete";

function parseStatusOutput(raw: string) {
  try {
    const parsed = JSON.parse(raw) as {
      status?: string;
      cycles?: string | number;
      memory_size?: string | number;
      module_hash?: string;
      settings?: { controllers?: string[] };
      controllers?: string[];
    };
    return {
      status: parsed.status ?? "Unknown",
      cyclesBalance:
        parsed.cycles !== undefined ? String(parsed.cycles).replace(/[^0-9]/g, "") : null,
      memorySize: parsed.memory_size !== undefined ? `${parsed.memory_size} bytes` : null,
      moduleHash: parsed.module_hash ?? null,
      controllers: parsed.controllers ?? parsed.settings?.controllers ?? [],
    };
  } catch {
    const statusMatch = raw.match(/Status:\s*(\w+)/i);
    const balanceMatch = raw.match(/(?:Balance|Cycles):\s*([0-9_]+)/i);
    const memMatch = raw.match(/Memory Size:\s*([^\n\r]+)/i);
    const modMatch = raw.match(/Module hash:\s*([0-9a-fx]+)/i);
    const ctrlMatch = raw.match(/Controllers?:\s*([^\n\r]+)/i);
    return {
      status: statusMatch ? statusMatch[1] : "Unknown",
      cyclesBalance: balanceMatch ? balanceMatch[1].replace(/_/g, "") : null,
      memorySize: memMatch ? memMatch[1].trim() : null,
      moduleHash: modMatch ? modMatch[1].trim() : null,
      controllers: ctrlMatch
        ? ctrlMatch[1].trim().split(/[\s,]+/).filter((s) => s.includes("-"))
        : [],
    };
  }
}

async function runIcpOrThrow(args: string[], errorMsg: string) {
  const res = await runProcess("icp", args, { cwd: WORK_DIR });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || res.stdout.trim() || errorMsg);
  }
  return res;
}

export async function handleCanisterManage(
  res: http.ServerResponse,
  body: {
    action: CanisterAction;
    canisterId: string;
    network?: string;
    cyclesAmount?: string;
    controllerPrincipal?: string;
    snapshotId?: string;
  }
): Promise<void> {
  if (!body.action || !body.canisterId) {
    sendJson(res, 400, { ok: false, error: "action and canisterId are required" });
    return;
  }

  const netArgs =
    body.network === "local"
      ? ["-n", "http://127.0.0.1:8000", "-k", "fetch"]
      : ["-n", "https://icp0.io", "-k", "mainnet"];
  const canisterId = body.canisterId.trim();

  const fetchStatus = async () => {
    const st = await runIcpOrThrow(
      ["canister", "status", canisterId, ...netArgs, "--json"],
      "Failed to fetch canister status via icp-cli"
    );
    const combined = `${st.stdout}\n${st.stderr}`.trim();
    return { raw: combined, ...parseStatusOutput(st.stdout.trim() || combined) };
  };

  if (body.action === "status") {
    sendJson(res, 200, { ok: true, action: "status", canisterId, ...(await fetchStatus()) });
    return;
  }

  if (body.action === "stop" || body.action === "start") {
    await runIcpOrThrow(["canister", body.action, canisterId, ...netArgs], `Failed to ${body.action} canister`);
    sendJson(res, 200, { ok: true, action: body.action, canisterId, ...(await fetchStatus()) });
    return;
  }

  if (body.action === "topup") {
    const amount = (body.cyclesAmount || "1000000000000").replace(/_/g, "");
    if (!/^\d+$/.test(amount) || BigInt(amount) <= 0n) {
      sendJson(res, 400, { ok: false, error: "Invalid cyclesAmount" });
      return;
    }
    await runIcpOrThrow(
      ["canister", "top-up", "--amount", amount, canisterId, ...netArgs],
      "Failed to top up cycles via icp-cli"
    );
    sendJson(res, 200, { ok: true, action: "topup", canisterId, ...(await fetchStatus()) });
    return;
  }

  if (body.action === "delete") {
    const localPreview = path.join(PREVIEW_DIR, canisterId);
    if (fs.existsSync(localPreview)) fs.rmSync(localPreview, { recursive: true, force: true });

    if (body.network === "local-preview" || canisterId.endsWith("-aaaab-cai")) {
      sendJson(res, 200, {
        ok: true,
        action: "delete",
        canisterId,
        status: "Deleted",
        reclaimedCycles: "0",
        cyclesBalance: "0",
        raw: "Local preview canister removed.",
      });
      return;
    }

    let reclaimedCycles: string | null = null;
    try {
      reclaimedCycles = (await fetchStatus()).cyclesBalance;
    } catch {
      // ignore if unreachable
    }
    await runProcess("icp", ["canister", "stop", canisterId, ...netArgs], { cwd: WORK_DIR });
    const resDel = await runIcpOrThrow(
      ["canister", "delete", canisterId, ...netArgs],
      "Failed to delete canister via icp-cli"
    );
    sendJson(res, 200, {
      ok: true,
      action: "delete",
      canisterId,
      status: "Deleted",
      reclaimedCycles,
      cyclesBalance: "0",
      raw: `${resDel.stdout}\n${resDel.stderr}`.trim(),
    });
    return;
  }

  if (body.action === "add_controller" || body.action === "remove_controller") {
    const principal = body.controllerPrincipal?.trim();
    if (!principal) {
      sendJson(res, 400, { ok: false, error: "controllerPrincipal is required" });
      return;
    }
    const flag = body.action === "add_controller" ? "--add-controller" : "--remove-controller";
    await runIcpOrThrow(
      ["canister", "settings", "update", canisterId, flag, principal, "-f", ...netArgs],
      `Failed to ${body.action} via icp-cli`
    );
    sendJson(res, 200, { ok: true, action: body.action, canisterId, ...(await fetchStatus()) });
    return;
  }

  if (body.action === "logs") {
    const resLogs = await runIcpOrThrow(
      ["canister", "logs", canisterId, ...netArgs],
      "Failed to fetch canister logs"
    );
    sendJson(res, 200, {
      ok: true,
      action: "logs",
      canisterId,
      logs: resLogs.stdout.trim() || "(no canister logs)",
    });
    return;
  }

  if (body.action === "snapshot_list") {
    const resSnap = await runIcpOrThrow(
      ["canister", "snapshot", "list", canisterId, ...netArgs],
      "Failed to list snapshots"
    );
    const snapshots: Array<{ id: string; raw: string }> = [];
    for (const line of resSnap.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("─") || trimmed.toLowerCase().startsWith("id")) continue;
      const idMatch = trimmed.match(/([0-9a-fA-F-]{8,})/);
      if (idMatch) snapshots.push({ id: idMatch[1], raw: trimmed });
    }
    sendJson(res, 200, {
      ok: true,
      action: "snapshot_list",
      canisterId,
      snapshots,
      raw: resSnap.stdout.trim(),
    });
    return;
  }

  if (body.action === "snapshot_create") {
    const resSnap = await runIcpOrThrow(
      ["canister", "snapshot", "create", canisterId, ...netArgs],
      "Failed to create snapshot"
    );
    sendJson(res, 200, {
      ok: true,
      action: "snapshot_create",
      canisterId,
      raw: `${resSnap.stdout}\n${resSnap.stderr}`.trim(),
    });
    return;
  }

  if (body.action === "snapshot_restore" || body.action === "snapshot_delete") {
    const snapId = body.snapshotId?.trim();
    if (!snapId) {
      sendJson(res, 400, { ok: false, error: "snapshotId is required" });
      return;
    }
    const subCmd = body.action === "snapshot_restore" ? "restore" : "delete";
    const resSnap = await runIcpOrThrow(
      ["canister", "snapshot", subCmd, canisterId, snapId, ...netArgs],
      `Failed to ${subCmd} snapshot`
    );
    sendJson(res, 200, {
      ok: true,
      action: body.action,
      canisterId,
      raw: `${resSnap.stdout}\n${resSnap.stderr}`.trim(),
    });
    return;
  }

  sendJson(res, 400, { ok: false, error: `Unsupported action: ${body.action}` });
}
