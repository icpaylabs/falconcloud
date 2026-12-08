import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Cookie Policy",
  description:
    "FalconCloud uses zero advertising or tracking cookies — only local browser storage for essential UI preferences.",
};

export default function CookiePolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="outline">Legal &amp; Privacy</Badge>
        <h1 className="text-3xl font-bold tracking-tight">Cookie Policy</h1>
        <p className="text-xs text-muted-foreground">
          Last updated: December 2026 · Zero Tracking Cookies
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Zero Advertising or Analytics Cookies</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            FalconCloud does not set any third-party advertising, behavioral
            tracking, fingerprinting, or analytics cookies. All typography and UI
            assets are self-hosted so your browser makes no tracking requests to
            external font CDNs.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            2. Essential Local Browser Storage
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            To preserve your interface preferences across page reloads,
            FalconCloud stores minimal client-side state in{" "}
            <code className="font-mono text-foreground">localStorage</code>:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <code className="font-mono text-foreground">falconcloud-theme</code>{" "}
              — Remembers whether you selected Light or Dark mode.
            </li>
          </ul>
          <p>
            You can clear this storage at any time through your browser&apos;s
            site data settings without affecting your deployed ICP canisters.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">3. Related Policies</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Review our{" "}
          <Link href="/privacy" className="text-primary hover:underline">
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/terms" className="text-primary hover:underline">
            Terms of Service
          </Link>{" "}
          for full operational details.
        </CardContent>
      </Card>
    </div>
  );
}
