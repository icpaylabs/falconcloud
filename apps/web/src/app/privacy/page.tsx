import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How FalconCloud handles project metadata, encrypted environment variables, build logs, and public ICP Ledger transactions.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="outline">Legal &amp; Privacy</Badge>
        <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-xs text-muted-foreground">
          Last updated: December 2026 · Self-Hostable Open-Source Software
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Self-Hosted Data Ownership</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            FalconCloud is designed as an open-source, self-hostable deployer.
            All project metadata, deployment history, custom domain records,
            and operator settings are stored locally in your instance&apos;s
            SQLite database (<code className="font-mono text-foreground">falconcloud.db</code>).
            FalconCloud sends zero telemetry, analytics, or advertising beacons
            to external third-party servers.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            2. Environment Variables &amp; Ephemeral Sandboxes
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Environment variables stored in the FalconCloud Vault are encrypted
            at rest using AES-256-GCM before being written to SQLite. During a
            deployment, decrypted values are written exclusively to an ephemeral
            build directory inside the runner sandbox and are wiped immediately
            after the build completes or fails.
          </p>
          <p>
            Secret values are never returned to the browser in plaintext once
            saved and are automatically redacted from build logs.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            3. Public Blockchain Transactions (ICP Ledger)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Payments for canister creation and cycle funding occur directly on
            the Internet Computer Ledger. On-chain ledger transfers,
            subaccount identifiers, and Asset Canister IDs are inherently public
            on the Internet Computer blockchain and cannot be erased once
            committed.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">4. Third-Party Services</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            When you supply a GitHub repository URL (or optional personal access
            token), the build runner connects directly to GitHub to clone your
            source code. No repository credentials are shared with external
            analytics or third-party build clouds.
          </p>
          <p>
            See also our{" "}
            <Link href="/cookies" className="text-primary hover:underline">
              Cookie Policy
            </Link>{" "}
            and{" "}
            <Link href="/security" className="text-primary hover:underline">
              Security &amp; Encryption Policy
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
