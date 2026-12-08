"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { GithubIcon } from "@dev.icons/react";
import {
  BookOpenGlassIcon,
  FolderGit2GlassIcon,
  MoonGlassIcon,
  PlusGlassIcon,
  SettingsGlassIcon,
  SunGlassIcon,
} from "@thesvg/ui-react";
import { BrandLogo } from "@/components/brand-logo";
import { StartTourButton } from "@/components/guided-tour";
import { Button } from "@/components/ui/button";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";
import { NAV_ITEMS } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function Navbar() {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme !== "light" : true;

  const toggleTheme = () => {
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <header className="app-drag sticky top-0 z-40 select-none border-b border-border/40 bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="app-no-drag flex items-center gap-6">
          <HoverCard>
            <HoverCardTrigger
              render={
                <Link
                  href="/"
                  data-tour="brand"
                  className="flex items-center rounded-lg focus:outline-none"
                />
              }
            >
              <BrandLogo size={32} />
            </HoverCardTrigger>
            <HoverCardContent align="start" className="w-72 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">FalconCloud</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  v1.0 On-Chain
                </Badge>
              </div>
              <p className="mt-1.5 leading-relaxed text-muted-foreground">
                GitHub-to-ICP Asset Canister deployer with deterministic static
                builds, AES-256-GCM .env vault, and pay-per-deploy ICP QR
                checkout.
              </p>
            </HoverCardContent>
          </HoverCard>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              const tourId =
                item.href === "/projects"
                  ? "nav-projects"
                  : item.href === "/guide"
                    ? "nav-guide"
                    : undefined;
              return (
                <Button
                  key={item.href}
                  variant={active ? "secondary" : "ghost"}
                  size="sm"
                  data-tour={tourId}
                  className={cn(!active && "text-muted-foreground")}
                  render={<Link href={item.href} />}
                >
                  {item.label}
                </Button>
              );
            })}
          </nav>
        </div>

        <div className="app-no-drag flex items-center gap-1 sm:gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Projects"
            render={<Link href="/projects" />}
          >
            <FolderGit2GlassIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Guide"
            render={<Link href="/guide" />}
          >
            <BookOpenGlassIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Settings"
            render={<Link href="/settings" />}
          >
            <SettingsGlassIcon className="size-4" />
          </Button>
          <StartTourButton
            variant="ghost"
            size="sm"
            className="hidden text-muted-foreground sm:inline-flex"
          />
          <Button
            variant="ghost"
            size="icon"
            data-tour="theme-toggle"
            onClick={toggleTheme}
            aria-label="Toggle theme"
          >
            {isDark ? (
              <SunGlassIcon className="size-4" />
            ) : (
              <MoonGlassIcon className="size-4" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="FalconCloud on GitHub"
            title="GitHub (icpaylabs/falconcloud)"
            render={
              <a
                href="https://github.com/icpaylabs/falconcloud"
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <GithubIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="ICPay on X"
            title="Follow @IcpayOfficial on X"
            render={
              <a
                href="https://x.com/IcpayOfficial"
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="size-3.5 fill-current"
            >
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
          </Button>
          <Button
            size="sm"
            data-tour="deploy-cta"
            render={<Link href="/deploy/new" />}
          >
            <PlusGlassIcon className="size-4" />
            Deploy Repo
          </Button>
        </div>
      </div>
    </header>
  );
}
