import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheckGlassIcon } from "@thesvg/ui-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Security & Encryption",
  description:
    "How FalconCloud protects environment secrets with AES-256-GCM, ephemeral build sandboxes, and icp-cli controller isolation.",
};

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="secondary" className="gap-1.5">
          <ShieldCheckGlassIcon className="size-3.5 text-primary" />
          Security Architecture
        </Badge>
        <h1 className="text-3xl font-bold tracking-tight">
          Security &amp; Encryption
        </h1>
        <p className="text-sm text-muted-foreground">
          Defense-in-depth protections for secrets, build sandboxes, and ICP
          Asset Canister controllers.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">AES-256-GCM Encrypted .env Vault</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            All environment variables are encrypted using authenticated
            AES-256-GCM with unique initialization vectors before persistence.
            In production, set a dedicated 32-byte key via{" "}
            <code className="font-mono text-foreground">FALCONCLOUD_ENCRYPTION_KEY</code>{" "}
            and verify key status on the{" "}
            <Link href="/settings" className="text-primary hover:underline">
              Settings
            </Link>{" "}
            page.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Public Secret Leak Scanner
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Because ICP Asset Canisters serve static client bundles, any{" "}
            <code className="font-mono text-foreground">NEXT_PUBLIC_*</code> or{" "}
            <code className="font-mono text-foreground">VITE_*</code> variable is
            inlined into browser JavaScript. FalconCloud scans pasted{" "}
            <code className="font-mono text-foreground">.env</code> files and
            flags high-risk secret patterns before build.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Ephemeral Build Isolation &amp; Asset Headers
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Each deployment runs inside a fresh temporary directory, strips
            sensitive host environment variables, wipes{" "}
            <code className="font-mono text-foreground">.env.local</code>{" "}
            immediately after bundling, and auto-injects{" "}
            <code className="font-mono text-foreground">.ic-assets.json5</code>{" "}
            security headers (HSTS, X-Frame-Options, nosniff).
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
