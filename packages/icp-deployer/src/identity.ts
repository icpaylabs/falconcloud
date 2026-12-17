import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import type { Identity } from "@icp-sdk/core/agent";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import { Secp256k1KeyIdentity } from "@icp-sdk/core/identity/secp256k1";
import { Principal } from "@icp-sdk/core/principal";

export interface GeneratedControllerIdentity {
  principal: string;
  pem: string;
}

export function generateProjectControllerPem(): GeneratedControllerIdentity {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const principal = Principal.selfAuthenticating(new Uint8Array(publicKey)).toText();
  return {
    principal,
    pem: privateKey,
  };
}

export function identityFromPem(pem: string): Identity {
  const keyObj = crypto.createPrivateKey(pem);
  if (keyObj.asymmetricKeyType === "ec") {
    const sec1Pem = keyObj.export({ type: "sec1", format: "pem" }).toString();
    return Secp256k1KeyIdentity.fromPem(sec1Pem);
  }
  const pkcs8Der = keyObj.export({ type: "pkcs8", format: "der" });
  const seed = new Uint8Array(pkcs8Der.subarray(pkcs8Der.length - 32));
  return Ed25519KeyIdentity.fromSecretKey(seed);
}

export function loadIcpCliIdentity(identityName?: string): Identity | null {
  try {
    const name =
      identityName?.trim() ||
      execFileSync("icp", ["identity", "default"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 3000,
      }).trim() ||
      "default";
    const pem = execFileSync("icp", ["identity", "export", name], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 3000,
    });
    return identityFromPem(pem);
  } catch {
    return null;
  }
}
