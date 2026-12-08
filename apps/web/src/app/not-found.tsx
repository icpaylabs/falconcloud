import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { ArrowLeftGlassIcon, BookOpenGlassIcon } from "@thesvg/ui-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 py-16 text-center">
      <BrandLogo size={48} showWordmark={false} />
      <div className="space-y-2">
        <p className="font-mono text-xs uppercase tracking-widest text-primary">
          Error 404
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Page Not Found</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          The page, project, or deployment you requested does not exist or has been removed.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Button render={<Link href="/" />}>
          <ArrowLeftGlassIcon className="size-4" />
          Back to Overview
        </Button>
        <Button variant="outline" render={<Link href="/guide" />}>
          <BookOpenGlassIcon className="size-4" />
          Read Deployment Guide
        </Button>
      </div>
    </div>
  );
}
