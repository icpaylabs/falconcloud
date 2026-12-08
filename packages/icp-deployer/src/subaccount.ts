import crypto from "node:crypto";
import { Principal } from "@icp-sdk/core/principal";

const DOMAIN_SEPARATOR = Uint8Array.from([
  0x0a,
  ...Buffer.from("account-id", "ascii"),
]);

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function deriveSubaccount(paymentIntentId: string): Uint8Array {
  if (!paymentIntentId || paymentIntentId.trim().length === 0) {
    throw new Error("paymentIntentId is required to derive a subaccount");
  }
  const digest = crypto
    .createHash("sha256")
    .update(`falconcloud-payment-v1:${paymentIntentId.trim()}`, "utf8")
    .digest();
  return new Uint8Array(digest);
}

export function subaccountToHex(subaccount: Uint8Array): string {
  if (subaccount.length !== 32) {
    throw new Error(`Subaccount must be 32 bytes, received ${subaccount.length}`);
  }
  return Buffer.from(subaccount).toString("hex");
}

export function hexToSubaccount(hex: string): Uint8Array {
  const cleaned = hex.replace(/^0x/i, "").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(cleaned)) {
    throw new Error("Subaccount hex must be exactly 64 hex characters (32 bytes)");
  }
  return new Uint8Array(Buffer.from(cleaned, "hex"));
}

export function subaccountToAccountId(
  principalInput: Principal | string,
  subaccount: Uint8Array = new Uint8Array(32)
): string {
  if (subaccount.length !== 32) {
    throw new Error(`Subaccount must be 32 bytes, received ${subaccount.length}`);
  }
  const principal =
    typeof principalInput === "string"
      ? Principal.fromText(principalInput)
      : principalInput;

  const hash = crypto
    .createHash("sha224")
    .update(DOMAIN_SEPARATOR)
    .update(principal.toUint8Array())
    .update(subaccount)
    .digest();

  const checksum = crc32(hash);
  const out = Buffer.alloc(32);
  out.writeUInt32BE(checksum, 0);
  hash.copy(out, 4);
  return out.toString("hex");
}

export interface CostQuoteInput {
  totalBytes: number;
  assetCount: number;
  baseDeployFeeE8s?: bigint;
  icpPerTcyclesRate?: number;
  targetTcycles?: number;
}

export interface CostQuoteResult {
  expectedE8s: bigint;
  expectedIcp: string;
  cyclesQuoted: bigint;
  tcyclesFormatted: string;
}

export function formatE8sToIcp(e8s: bigint): string {
  const whole = e8s / 100_000_000n;
  const frac = (e8s % 100_000_000n).toString().padStart(8, "0");
  return `${whole.toString()}.${frac.slice(0, 4)}`;
}

export function quoteDeploymentCost(input: CostQuoteInput): CostQuoteResult {
  const rate = Math.max(0.01, input.icpPerTcyclesRate ?? 0.2);

  // If targetTcycles is explicitly requested (live CMC mode), compute exact ICP from live rate
  if (input.targetTcycles && input.targetTcycles > 0) {
    const megabytes = Math.max(1, Math.ceil(input.totalBytes / (1024 * 1024)));
    const extraTc = Math.max(0, Math.ceil((megabytes - 20) / 25)) * 0.05;
    const totalTc = input.targetTcycles + extraTc;
    // Add 0.0002 ICP ledger transfer/mint fee buffer
    const exactIcp = totalTc * rate + 0.0002;
    const expectedE8s = BigInt(Math.ceil(exactIcp * 1e8 / 10_000) * 10_000);
    const cyclesQuoted = BigInt(Math.round(totalTc * 1_000_000_000_000));

    return {
      expectedE8s,
      expectedIcp: formatE8sToIcp(expectedE8s),
      cyclesQuoted,
      tcyclesFormatted: `${totalTc.toFixed(2)} T`,
    };
  }

  const baseFee = input.baseDeployFeeE8s ?? 25_000_000n; // 0.2500 ICP default
  const megabytes = Math.max(1, Math.ceil(input.totalBytes / (1024 * 1024)));
  const extraStorageE8s = BigInt(Math.max(0, megabytes - 10)) * 500_000n;
  const expectedE8s = baseFee + extraStorageE8s;

  const icpValue = Number(expectedE8s) / 1e8;
  const tcycles = icpValue / rate;
  const cyclesQuoted = BigInt(Math.round(tcycles * 1_000_000_000_000));

  return {
    expectedE8s,
    expectedIcp: formatE8sToIcp(expectedE8s),
    cyclesQuoted,
    tcyclesFormatted: `${tcycles.toFixed(2)} T`,
  };
}
