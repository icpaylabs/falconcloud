import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function extractRepoName(repoUrl: string): string {
  const cleaned = repoUrl.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const parts = cleaned.split("/");
  return parts[parts.length - 1] || "my-icp-site";
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "—";
  if (ms < 1000) return `${ms}ms`;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${min}m ${rem}s`;
}

export function parseSafeBigInt(val: string | bigint | null | undefined): bigint {
  if (typeof val === "bigint") return val;
  const cleaned = String(val ?? "0").replace(/[^0-9]/g, "");
  return BigInt(cleaned || "0");
}

export function formatE8s(e8sStr: string | bigint): string {
  const e8s = parseSafeBigInt(e8sStr);
  const whole = e8s / 100_000_000n;
  const frac = (e8s % 100_000_000n).toString().padStart(8, "0");
  return `${whole.toString()}.${frac.slice(0, 4)}`;
}

export function formatCycles(cyclesStr: string | bigint): string {
  const cycles = parseSafeBigInt(cyclesStr);
  const tcycles = Number(cycles) / 1_000_000_000_000;
  if (tcycles >= 1) return `${tcycles.toFixed(2)} T Cycles`;
  const bcycles = Number(cycles) / 1_000_000_000;
  return `${bcycles.toFixed(1)} B Cycles`;
}

export async function safeCopyToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined" || !text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}
