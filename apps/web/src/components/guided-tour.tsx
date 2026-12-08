"use client";

import * as React from "react";
import { CompassGlassIcon } from "@thesvg/ui-react";
import {
  Tour,
  TourContent,
  TourTrigger,
  type TourStepType,
} from "@/components/ui/tour";
import { Button } from "@/components/ui/button";

const FALCONCLOUD_TOUR_STEPS: TourStepType[] = [
  {
    id: "welcome",
    type: "dialog",
    title: "Welcome to FalconCloud",
    description:
      "Deploy any GitHub repository directly to an Internet Computer Asset Canister — with automatic stack detection, encrypted .env vault, and pay-per-deploy ICP QR checkout.",
  },
  {
    id: "nav-projects",
    target: '[data-tour="nav-projects"]',
    placement: "bottom",
    title: "Projects & Canisters",
    description:
      "Manage deployed canisters, inspect build logs, rotate encrypted .env variables, configure custom domains, and run icp-cli lifecycle controls (start, stop, topup, delete).",
  },
  {
    id: "nav-guide",
    target: '[data-tour="nav-guide"]',
    placement: "bottom",
    title: "Interactive Deployment Guide",
    description:
      "Step-by-step documentation covering Next.js static exports, Vite/Astro builds, ICP QR payments, cycles top-ups, and custom domains.",
  },
  {
    id: "deploy-cta",
    target: '[data-tour="deploy-cta"]',
    placement: "bottom-end",
    title: "Deploy a GitHub Repo",
    description:
      "Paste any public or token-authenticated GitHub URL. FalconCloud auto-detects the framework, builds in an ephemeral sandbox, quotes exact cycles in ICP, and ships on-chain.",
  },
  {
    id: "theme-toggle",
    target: '[data-tour="theme-toggle"]',
    placement: "bottom-end",
    title: "Light & Dark Theme",
    description:
      "Switch between FalconCloud's obsidian dark mode and crisp daylight theme anytime.",
  },
];

export function GuidedTourProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Tour
      steps={FALCONCLOUD_TOUR_STEPS}
      scope="viewport"
      spotlight
      closeOnOverlayClick
      className="flex min-h-screen w-full flex-col"
    >
      {children}
      <TourContent />
    </Tour>
  );
}

export function StartTourButton({
  variant = "ghost",
  size = "sm",
  label = "Tour",
  className,
}: {
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  label?: string;
  className?: string;
}) {
  return (
    <TourTrigger variant={variant} size={size} className={className}>
      <CompassGlassIcon className="size-3.5" />
      <span>{label}</span>
    </TourTrigger>
  );
}
