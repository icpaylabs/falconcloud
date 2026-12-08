import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getDerivedKey(overrideKey?: string): Buffer {
  const raw =
    overrideKey ??
    process.env.ENCRYPTION_KEY ??
    "falconcloud-dev-insecure-key-change-in-production";
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function isEncryptionKeyConfigured(): boolean {
  const raw = process.env.ENCRYPTION_KEY;
  return Boolean(raw && raw.trim().length >= 16);
}

export function encryptSecret(plaintext: string, overrideKey?: string): string {
  const key = getDerivedKey(overrideKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${authTag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string, overrideKey?: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret payload format");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getDerivedKey(overrideKey);
  const iv = Buffer.from(ivB64, "base64url");
  const authTag = Buffer.from(tagB64, "base64url");
  const encrypted = Buffer.from(dataB64, "base64url");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function maskSecret(value: string): string {
  if (value.length <= 4) {
    return "••••";
  }
  if (value.length <= 8) {
    return `${value.slice(0, 2)}••••`;
  }
  return `${value.slice(0, 4)}••••${value.slice(-2)}`;
}
