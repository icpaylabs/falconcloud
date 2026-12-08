import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms governing the use of FalconCloud open-source software, ICP Ledger payments, and on-chain Asset Canister deployments.",
};

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="outline">Legal &amp; Governance</Badge>
        <h1 className="text-3xl font-bold tracking-tight">Terms of Service</h1>
        <p className="text-xs text-muted-foreground">
          Last updated: December 2026 · MIT Open-Source Software
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Open-Source Software License</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            FalconCloud is provided under the MIT License on an &quot;AS IS&quot;
            basis, without warranties of any kind. When self-hosting FalconCloud,
            you act as your own infrastructure and canister operator.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            2. Non-Custodial ICP Payments &amp; Finality
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Deployment quotes are calculated dynamically using the Internet
            Computer Cycles Minting Canister (CMC) exchange rate plus configured
            operator deployment fees. Transfers on the ICP Ledger are
            irreversible once finalized on-chain.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            3. Deployed Content &amp; Environment Secrets
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            You are solely responsible for the source code, static assets,
            custom domains, and environment variables deployed through
            FalconCloud. Never place private backend credentials inside
            client-exposed <code className="font-mono text-foreground">NEXT_PUBLIC_*</code> or{" "}
            <code className="font-mono text-foreground">VITE_*</code> variables,
            as static bundles hosted on ICP canisters are publicly readable.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">4. Canister Cycle Solvency</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Internet Computer Asset Canisters consume cycles for storage and
            HTTP asset certification. Operators must monitor cycle balances via
            the <Link href="/projects" className="text-primary hover:underline">Projects</Link>{" "}
            dashboard or <code className="font-mono text-foreground">icp-cli</code>{" "}
            to prevent canister freezing.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
