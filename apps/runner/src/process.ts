import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ARTIFACTS_DIR, logBus, WORK_DIR, type LogEvent } from "./config.js";

const activeJobs = new Map<
  string,
  { controller: AbortController; child?: ChildProcess }
>();

export function registerJob(deploymentId: string): AbortSignal {
  const existing = activeJobs.get(deploymentId);
  if (existing) existing.controller.abort();
  const controller = new AbortController();
  activeJobs.set(deploymentId, { controller });
  return controller.signal;
}

export function clearJob(deploymentId: string): void {
  activeJobs.delete(deploymentId);
}

export function cancelJob(deploymentId: string): void {
  const job = activeJobs.get(deploymentId);
  if (job) {
    job.controller.abort();
    if (job.child && !job.child.killed) {
      try {
        job.child.kill("SIGKILL");
      } catch {
        // ignore already-exited child
      }
    }
    activeJobs.delete(deploymentId);
  }

  const batch = logBatchMap.get(deploymentId);
  if (batch?.timer) clearTimeout(batch.timer);
  logBatchMap.delete(deploymentId);

  fs.rmSync(path.join(WORK_DIR, deploymentId), { recursive: true, force: true });
  fs.rmSync(path.join(ARTIFACTS_DIR, deploymentId), { recursive: true, force: true });
}

export function runProcess(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    onLine?: (line: string, isError: boolean) => void;
    shell?: boolean;
    deploymentId?: string;
  }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: options.shell ?? false,
    });

    if (options.deploymentId) {
      const job = activeJobs.get(options.deploymentId);
      if (job) job.child = child;
    }

    let stdout = "";
    let stderr = "";
    let outBuf = "";
    let errBuf = "";

    child.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stdout += text;
      outBuf += text;
      const lines = outBuf.split(/\r?\n/);
      outBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim().length > 0) options.onLine?.(line, false);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      errBuf += text;
      const lines = errBuf.split(/\r?\n/);
      errBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim().length > 0) options.onLine?.(line, true);
      }
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (options.deploymentId) {
        const job = activeJobs.get(options.deploymentId);
        if (job && job.child === child) job.child = undefined;
      }
      if (outBuf.trim().length > 0) options.onLine?.(outBuf.trim(), false);
      if (errBuf.trim().length > 0) options.onLine?.(errBuf.trim(), true);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function emitCallback(
  callbackBaseUrl: string,
  endpointPath: string,
  body: Record<string, unknown>
): Promise<void> {
  try {
    const url = `${callbackBaseUrl.replace(/\/$/, "")}${endpointPath}`;
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(`[runner] callback failed (${endpointPath}):`, err);
  }
}

export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, "");
}

const logBatchMap = new Map<
  string,
  {
    callbackBaseUrl: string;
    events: Array<{ phase: string; level: string; message: string; status?: string }>;
    timer: ReturnType<typeof setTimeout> | null;
  }
>();

export async function flushLogBatch(deploymentId: string): Promise<void> {
  const entry = logBatchMap.get(deploymentId);
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  if (entry.events.length === 0) return;
  const events = entry.events.splice(0, entry.events.length);
  await emitCallback(
    entry.callbackBaseUrl,
    `/api/deployments/${deploymentId}/runner-events`,
    { events }
  );
}

export async function sendLog(
  callbackBaseUrl: string,
  deploymentId: string,
  phase: string,
  level: LogEvent["level"],
  message: string,
  status?: string
): Promise<void> {
  const cleanMessage = stripAnsi(message);
  const evt: LogEvent = {
    deploymentId,
    phase,
    level,
    message: cleanMessage,
    timestamp: Date.now(),
  };
  logBus.emit(`log:${deploymentId}`, evt);

  let entry = logBatchMap.get(deploymentId);
  if (!entry) {
    entry = { callbackBaseUrl, events: [], timer: null };
    logBatchMap.set(deploymentId, entry);
  }
  entry.callbackBaseUrl = callbackBaseUrl;
  entry.events.push({ phase, level, message: cleanMessage, status });

  if (status || entry.events.length >= 100) {
    await flushLogBatch(deploymentId);
    if (status === "failed" || status === "cancelled" || status === "live") {
      logBatchMap.delete(deploymentId);
    }
    return;
  }

  if (!entry.timer) {
    entry.timer = setTimeout(() => {
      void flushLogBatch(deploymentId);
    }, 1000);
  }
}
