import crypto from "node:crypto";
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
