import { EventEmitter } from "node:events";
import fs from "node:fs";
import type http from "node:http";
import os from "node:os";
import path from "node:path";

export const PORT = Number(process.env.RUNNER_PORT ?? 4001);
export const HOST = process.env.RUNNER_HOST ?? "0.0.0.0";
export const WORK_DIR = path.resolve(
  process.env.RUNNER_WORK_DIR ?? path.join(os.tmpdir(), "falconcloud-runner")
);
export const ARTIFACTS_DIR = path.join(WORK_DIR, "artifacts");
export const PREVIEW_DIR = path.join(WORK_DIR, "previews");

fs.mkdirSync(WORK_DIR, { recursive: true });
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

export interface LogEvent {
  deploymentId: string;
  phase: string;
  level: "info" | "warn" | "error" | "success";
  message: string;
  timestamp: number;
}

export const logBus = new EventEmitter();
logBus.setMaxListeners(200);

export function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export function sendJson(
  res: http.ServerResponse,
  status: number,
  payload: Record<string, unknown>
): void {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(payload));
}
