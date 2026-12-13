import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { guessContentType } from "@falconcloud/icp-deployer";
import { executeBuildJob, type BuildJobInput } from "./build-job.js";
import { executeBundleJob, type BundleJobInput } from "./bundle-job.js";
import { handleCanisterManage, type CanisterAction } from "./canister.js";
import {
  HOST,
  logBus,
  PORT,
  PREVIEW_DIR,
  readJsonBody,
  sendJson,
  WORK_DIR,
  type LogEvent,
} from "./config.js";
import { executeDeployJob, type DeployJobInput } from "./deploy-job.js";
import { handleDetect } from "./detect.js";
import { handleDomainsManage } from "./domains.js";
import { isGithubCliOrEnvConnected } from "./git.js";
import { handleGithubInspect, handleGithubRepos } from "./github.js";
import { cancelJob, runProcess } from "./process.js";

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const method = req.method ?? "GET";
  const pathname = url.pathname;

  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  try {
    if (method === "GET" && pathname === "/health") {
      sendJson(res, 200, {
        ok: true,
        service: "falconcloud-runner",
        workDir: WORK_DIR,
        uptimeSec: Math.round(process.uptime()),
        githubConnected: isGithubCliOrEnvConnected(),
      });
      return;
    }

    if (method === "GET" && pathname === "/cycles/balance") {
      const balRes = await runProcess(
        "icp",
        ["cycles", "balance", "-n", "https://icp-api.io", "-k", "mainnet"],
        { cwd: WORK_DIR }
      );
      const match = balRes.stdout.match(/Balance:\s*([0-9_]+)\s*cycles/i);
      const cycles = match ? match[1].replace(/_/g, "") : "0";
      const tc = Number(cycles) / 1_000_000_000_000;
      sendJson(res, 200, {
        ok: balRes.code === 0,
        cycles,
        tc: Number(tc.toFixed(4)),
        raw: balRes.stdout.trim() || balRes.stderr.trim(),
      });
      return;
    }

    if (method === "POST" && pathname === "/github/repos") {
      const body = await readJsonBody<{ githubToken?: string }>(req);
      sendJson(res, 200, await handleGithubRepos(body));
      return;
    }

    if (method === "POST" && pathname === "/github/inspect") {
      const body = await readJsonBody<{
        repoUrl?: string;
        branch?: string;
        githubToken?: string;
      }>(req);
      sendJson(res, 200, await handleGithubInspect(body));
      return;
    }

    if (method === "POST" && pathname === "/detect") {
      const body = await readJsonBody<{
        repoUrl?: string;
        branch?: string;
        rootDir?: string;
        githubToken?: string;
      }>(req);
      sendJson(res, 200, await handleDetect(body));
      return;
    }

    if (method === "POST" && pathname === "/build") {
      const body = await readJsonBody<BuildJobInput>(req);
      if (!body.deploymentId || !body.repoUrl || !body.callbackBaseUrl) {
        sendJson(res, 400, {
          ok: false,
          error: "deploymentId, repoUrl, and callbackBaseUrl are required",
        });
        return;
      }
      sendJson(res, 202, { ok: true, deploymentId: body.deploymentId });
      void executeBuildJob(body);
      return;
    }

    if (method === "POST" && pathname === "/build-bundle") {
      const body = await readJsonBody<BundleJobInput>(req);
      if (!body.deploymentId || !body.callbackBaseUrl || !Array.isArray(body.files)) {
        sendJson(res, 400, {
          ok: false,
          error: "deploymentId, callbackBaseUrl, and files are required",
        });
        return;
      }
      sendJson(res, 202, { ok: true, deploymentId: body.deploymentId });
      void executeBundleJob(body);
      return;
    }

    if (method === "POST" && pathname === "/deploy") {
      const body = await readJsonBody<DeployJobInput>(req);
      if (!body.deploymentId || !body.callbackBaseUrl) {
        sendJson(res, 400, {
          ok: false,
          error: "deploymentId and callbackBaseUrl are required",
        });
        return;
      }
      sendJson(res, 202, { ok: true, deploymentId: body.deploymentId });
      void executeDeployJob(body);
      return;
    }

    if (method === "POST" && pathname === "/cancel") {
      const body = await readJsonBody<{ deploymentId?: string }>(req);
      if (!body.deploymentId) {
        sendJson(res, 400, { ok: false, error: "deploymentId is required" });
        return;
      }
      cancelJob(body.deploymentId);
      sendJson(res, 200, { ok: true, deploymentId: body.deploymentId });
      return;
    }

    if (method === "POST" && pathname === "/domains/manage") {
      const body = await readJsonBody<{
        action: "sync_well_known" | "check_dns" | "validate" | "register" | "status";
        hostname: string;
        canisterId?: string;
        domains?: string[];
        network?: string;
      }>(req);
      await handleDomainsManage(res, body);
      return;
    }

    if (method === "POST" && pathname === "/canister/manage") {
      const body = await readJsonBody<{
        action: CanisterAction;
        canisterId: string;
        network?: string;
        cyclesAmount?: string;
        controllerPrincipal?: string;
        snapshotId?: string;
      }>(req);
      await handleCanisterManage(res, body);
      return;
    }

    if (method === "GET" && pathname.startsWith("/events/")) {
      const deploymentId = pathname.slice("/events/".length);
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "*",
      });

      const onLog = (evt: LogEvent) => {
        res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
      };
      logBus.on(`log:${deploymentId}`, onLog);
      const keepAlive = setInterval(() => res.write(": keepalive\n\n"), 15000);
      req.on("close", () => {
        clearInterval(keepAlive);
        logBus.off(`log:${deploymentId}`, onLog);
      });
      return;
    }

    if (method === "GET" && pathname.startsWith("/preview/")) {
      const rel = pathname.slice("/preview/".length);
      const parts = rel.split("/").filter(Boolean);
      const canisterId = parts[0];
      if (!canisterId) {
        sendJson(res, 404, { ok: false, error: "Canister preview not found" });
        return;
      }
      const subPath = parts.slice(1).join("/") || "index.html";
      const canisterRoot = path.join(PREVIEW_DIR, canisterId);
      let filePath = path.resolve(canisterRoot, subPath);
      if (!filePath.startsWith(canisterRoot) || !fs.existsSync(filePath)) {
        filePath = path.join(canisterRoot, "index.html");
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        const indexInDir = path.join(filePath, "index.html");
        filePath = fs.existsSync(indexInDir) ? indexInDir : path.join(canisterRoot, "index.html");
      }
      if (!fs.existsSync(filePath)) {
        sendJson(res, 404, { ok: false, error: "Preview asset not found" });
        return;
      }
      res.writeHead(200, { "Content-Type": guessContentType(filePath) });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, error: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[falconcloud-runner] listening on http://${HOST}:${PORT}`);
  console.log(`[falconcloud-runner] workspace directory: ${WORK_DIR}`);
});
