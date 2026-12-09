import { spawn } from "node:child_process";
import { logBus, type LogEvent } from "./config.js";

export function runProcess(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    onLine?: (line: string, isError: boolean) => void;
    shell?: boolean;
  }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: options.shell ?? false,
    });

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
