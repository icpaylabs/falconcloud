import crypto from "node:crypto";
import dns from "node:dns";
import type http from "node:http";
import { sendJson, WORK_DIR } from "./config.js";
import { runProcess } from "./process.js";

export async function handleDomainsManage(
  res: http.ServerResponse,
  body: {
    action: "sync_well_known" | "check_dns" | "validate" | "register" | "status";
    hostname: string;
    canisterId?: string;
    domains?: string[];
    network?: string;
  }
): Promise<void> {
  if (!body.action || !body.hostname) {
    sendJson(res, 400, { ok: false, error: "action and hostname are required" });
    return;
  }

  const hostname = body.hostname.trim().toLowerCase();
  const canisterId = body.canisterId?.trim() || "";
  const netArgs =
    body.network === "local"
      ? ["-n", "http://127.0.0.1:8000", "-k", "fetch"]
      : ["-n", "https://icp-api.io", "-k", "mainnet"];

  if (body.action === "sync_well_known") {
    if (!canisterId || canisterId.endsWith("-aaaab-cai")) {
      sendJson(res, 400, {
        ok: false,
        error: "Deploy to a real ICP Mainnet canister before syncing .well-known files.",
      });
      return;
    }
    const domainList = Array.from(
      new Set(
        (body.domains && body.domains.length > 0 ? body.domains : [hostname])
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean)
      )
    );
    const icDomainsText = `${domainList.join("\n")}\n`;
    const iiAltOriginsText = `${JSON.stringify(
      { alternativeOrigins: domainList.map((d) => `https://${d}`) },
      null,
      2
    )}\n`;

    const storeFile = async (key: string, contentType: string, content: string) => {
      const buf = Buffer.from(content, "utf8");
      const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
      const hexBytes = Array.from(buf)
        .map((b) => `\\${b.toString(16).padStart(2, "0")}`)
        .join("");
      const shaHexBytes = Array.from(Buffer.from(sha256, "hex"))
        .map((b) => `\\${b.toString(16).padStart(2, "0")}`)
        .join("");
      const candidArg = `(record { key = "${key}"; content_type = "${contentType}"; content_encoding = "identity"; content = blob "${hexBytes}"; sha256 = opt blob "${shaHexBytes}" })`;
      const resCmd = await runProcess(
        "icp",
        ["canister", "call", canisterId, "store", candidArg, ...netArgs],
        { cwd: WORK_DIR }
      );
      if (resCmd.code !== 0) {
        throw new Error(`icp canister call store failed for ${key}: ${resCmd.stderr || resCmd.stdout}`);
      }
    };

    await storeFile("/.well-known/ic-domains", "text/plain", icDomainsText);
    await storeFile("/.well-known/ii-alternative-origins", "application/json", iiAltOriginsText);

    sendJson(res, 200, {
      ok: true,
      canisterId,
      domains: domainList,
      icDomainsUrl: `https://${canisterId}.icp0.io/.well-known/ic-domains`,
      iiAltOriginsUrl: `https://${canisterId}.icp0.io/.well-known/ii-alternative-origins`,
    });
    return;
  }

  if (body.action === "check_dns") {
    const resolver = new dns.promises.Resolver();
    resolver.setServers(["8.8.8.8", "1.1.1.1"]);
    const [txtValues, acmeCnames, routeCnames, routeA] = await Promise.all([
      resolver.resolveTxt(`_canister-id.${hostname}`).then((r) => r.map((p) => p.join("")).filter(Boolean)).catch(() => [] as string[]),
      resolver.resolveCname(`_acme-challenge.${hostname}`).catch(() => [] as string[]),
      resolver.resolveCname(hostname).catch(() => [] as string[]),
      resolver.resolve4(hostname).catch(() => [] as string[]),
    ]);

    let wellKnownIcDomainsOk = false;
    let wellKnownBody = "";
    if (canisterId && !canisterId.endsWith("-aaaab-cai")) {
      try {
        const wkRes = await fetch(`https://${canisterId}.icp0.io/.well-known/ic-domains`, {
          signal: AbortSignal.timeout(5000),
        });
        if (wkRes.ok) {
          wellKnownBody = await wkRes.text();
          wellKnownIcDomainsOk = wellKnownBody
            .split(/\r?\n/)
            .map((l) => l.trim().toLowerCase())
            .includes(hostname);
        }
      } catch {
        wellKnownIcDomainsOk = false;
      }
    }

    const txtValid = canisterId
      ? txtValues.some((v) => v.trim() === canisterId)
      : txtValues.length > 0;
    const acmeExpected = `_acme-challenge.${hostname}.icp2.io`;
    const acmeValid = acmeCnames.some((c) => c.toLowerCase().replace(/\.$/, "") === acmeExpected);
    const cnameExpected = `${hostname}.icp1.io`;
    const routingValid =
      routeCnames.some((c) => c.toLowerCase().replace(/\.$/, "") === cnameExpected) ||
      routeA.some((ip) => ip === "208.115.197.139" || ip === "154.45.251.219");

    sendJson(res, 200, {
      ok: true,
      hostname,
      checks: {
        txtCanisterId: { ok: txtValid, found: txtValues, expected: canisterId || "<canister-id>" },
        cnameAcme: { ok: acmeValid, found: acmeCnames, expected: acmeExpected },
        routing: {
          ok: routingValid,
          cnames: routeCnames,
          aRecords: routeA,
          expected: `${cnameExpected} (or A 208.115.197.139 / 154.45.251.219)`,
        },
        wellKnownIcDomains: { ok: wellKnownIcDomainsOk, body: wellKnownBody },
      },
      allReady: txtValid && acmeValid && routingValid && wellKnownIcDomainsOk,
    });
    return;
  }

  if (body.action === "validate") {
    const apiRes = await fetch(
      `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}/validate`,
      { signal: AbortSignal.timeout(10000) }
    );
    const data = (await apiRes.json().catch(() => ({}))) as Record<string, unknown>;
    sendJson(res, apiRes.ok ? 200 : apiRes.status, {
      ok: apiRes.ok && data.status === "success",
      boundaryResponse: data,
    });
    return;
  }

  if (body.action === "register") {
    const apiRes = await fetch(
      `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}`,
      { method: "POST", signal: AbortSignal.timeout(10000) }
    );
    const data = (await apiRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (apiRes.status === 409) {
      const stRes = await fetch(
        `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      const stData = (await stRes.json().catch(() => ({}))) as {
        status?: string;
        data?: { registration_status?: string };
      };
      if (stRes.ok && stData.data?.registration_status === "registered") {
        sendJson(res, 200, {
          ok: true,
          alreadyRegistered: true,
          boundaryResponse: {
            status: "success",
            message: "SSL certificate already issued and active on IC Boundary Node.",
            data: stData.data,
          },
        });
        return;
      }
    }
    if (!apiRes.ok && typeof data.errors === "string" && data.errors) {
      data.message = `${String(data.message ?? "Registration failed")}: ${data.errors}`;
    }
    sendJson(res, apiRes.ok ? 200 : apiRes.status, {
      ok: apiRes.ok && data.status === "success",
      boundaryResponse: data,
    });
    return;
  }

  if (body.action === "status") {
    const apiRes = await fetch(
      `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    const data = (await apiRes.json().catch(() => ({}))) as Record<string, unknown>;
    sendJson(res, apiRes.ok ? 200 : apiRes.status, {
      ok: apiRes.ok && data.status === "success",
      boundaryResponse: data,
    });
  }
}
