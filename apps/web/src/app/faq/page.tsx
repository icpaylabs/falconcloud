import type { Metadata } from "next";
import Link from "next/link";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Frequently asked questions about FalconCloud, ICP Asset Canisters, icp-cli, cycles, and static exports.",
};

const FAQ_ITEMS = [
  {
    q: "How does pay-per-deploy ICP QR checkout work?",
    a: "When your static bundle finishes building, FalconCloud quotes exact cycles from the live Cycles Minting Canister (CMC) and derives a unique 32-byte subaccount on the ICP Ledger. Scanning the QR code or sending ICP to that Account ID triggers automatic verification and on-chain asset upload.",
  },
  {
    q: "Why does FalconCloud use static export for Next.js?",
    a: "Internet Computer Asset Canisters serve certified static files directly from chain storage at https://<canister-id>.icp0.io without centralized Node servers, Vercel, or Cloudflare proxies. FalconCloud auto-adapts Next.js apps for static export inside the build sandbox.",
  },
  {
    q: "Which CLI does FalconCloud use to manage canisters?",
    a: "FalconCloud uses the official icp-cli tool (not legacy dfx) for canister status, stop, start, cycle top-ups, and deletion/reclamation.",
  },
  {
    q: "Are my .env secrets safe?",
    a: "Yes. Secrets are encrypted with AES-256-GCM in SQLite, injected only into the ephemeral build sandbox, and deleted immediately after build. Never put private database passwords inside NEXT_PUBLIC_* or VITE_* keys, because those are bundled into client JavaScript.",
  },
  {
    q: "Can I use a custom domain with my ICP canister?",
    a: "Yes. Open your project's Custom Domains tab, add your domain, configure your CNAME / TXT DNS records, and FalconCloud serves the required .well-known/ic-domains record for ICP boundary node SSL.",
  },
] as const;

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="outline">Help Center</Badge>
        <h1 className="text-3xl font-bold tracking-tight">
          Frequently Asked Questions
        </h1>
        <p className="text-sm text-muted-foreground">
          Quick answers on on-chain ICP hosting, cycles, security, and{" "}
          <code className="font-mono text-foreground">icp-cli</code>.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">General &amp; Architecture</CardTitle>
        </CardHeader>
        <CardContent>
          <Accordion className="w-full">
            {FAQ_ITEMS.map((item, idx) => (
              <AccordionItem key={item.q} value={`faq-${idx}`}>
                <AccordionTrigger className="text-left text-sm font-medium">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="text-xs leading-relaxed text-muted-foreground">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4">
        <p className="text-xs text-muted-foreground">
          Ready to ship your repository on-chain?
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" render={<Link href="/guide" />}>
            Read Guide
          </Button>
          <Button size="sm" render={<Link href="/deploy/new" />}>
            Deploy Repo
          </Button>
        </div>
      </div>
    </div>
  );
}
