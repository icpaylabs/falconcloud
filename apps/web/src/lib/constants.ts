export type BadgeSemanticVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"


export const DEPLOYMENT_STATUS = {
  QUEUED: "queued",
  CLONING: "cloning",
  INSTALLING: "installing",
  BUILDING: "building",
  AWAITING_PAYMENT: "awaiting_payment",
  VERIFYING_PAYMENT: "verifying_payment",
  PROVISIONING_CANISTER: "provisioning_canister",
  UPLOADING_ASSETS: "uploading_assets",
  COMMITTING: "committing",
  LIVE: "live",
  FAILED: "failed",
  EXPIRED: "expired",
  CANCELLED: "cancelled",
} as const;

export type DeploymentStatusKey =
  (typeof DEPLOYMENT_STATUS)[keyof typeof DEPLOYMENT_STATUS];

export const DEPLOYMENT_STATUS_META: Record<
  DeploymentStatusKey,
  { label: string; variant: BadgeSemanticVariant; pulse?: boolean }
> = {
  [DEPLOYMENT_STATUS.QUEUED]: {
    label: "Queued",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.CLONING]: {
    label: "Cloning",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.INSTALLING]: {
    label: "Installing",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.BUILDING]: {
    label: "Building",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.AWAITING_PAYMENT]: {
    label: "Awaiting ICP Payment",
    variant: "outline",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.VERIFYING_PAYMENT]: {
    label: "Verifying ICP",
    variant: "outline",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.PROVISIONING_CANISTER]: {
    label: "Provisioning Canister",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.UPLOADING_ASSETS]: {
    label: "Uploading On-Chain",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.COMMITTING]: {
    label: "Committing Batch",
    variant: "secondary",
    pulse: true,
  },
  [DEPLOYMENT_STATUS.LIVE]: {
    label: "Live",
    variant: "outline",
  },
  [DEPLOYMENT_STATUS.FAILED]: {
    label: "Failed",
    variant: "destructive",
  },
  [DEPLOYMENT_STATUS.EXPIRED]: {
    label: "Expired",
    variant: "destructive",
  },
  [DEPLOYMENT_STATUS.CANCELLED]: {
    label: "Cancelled",
    variant: "outline",
  },
};

export const DEPLOYMENT_PHASES = [
  { id: "clone", label: "Cloning", statuses: [DEPLOYMENT_STATUS.QUEUED, DEPLOYMENT_STATUS.CLONING] },
  { id: "install", label: "Installing", statuses: [DEPLOYMENT_STATUS.INSTALLING] },
  { id: "build", label: "Building", statuses: [DEPLOYMENT_STATUS.BUILDING] },
  {
    id: "payment",
    label: "ICP Payment",
    statuses: [DEPLOYMENT_STATUS.AWAITING_PAYMENT, DEPLOYMENT_STATUS.VERIFYING_PAYMENT],
  },
  {
    id: "upload",
    label: "Uploading On-Chain",
    statuses: [
      DEPLOYMENT_STATUS.PROVISIONING_CANISTER,
      DEPLOYMENT_STATUS.UPLOADING_ASSETS,
      DEPLOYMENT_STATUS.COMMITTING,
    ],
  },
  { id: "live", label: "Live", statuses: [DEPLOYMENT_STATUS.LIVE] },
] as const;

export const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/projects", label: "Projects" },
  { href: "/wallet", label: "Wallet" },
  { href: "/guide", label: "Guide" },
  { href: "/settings", label: "Settings" },
] as const;

export const SUPPORTED_STACKS = [
  "Next.js (Static Export)",
  "Vite (React / Vue / Svelte)",
  "Astro",
  "Create React App",
  "Static HTML / CSS / JS",
] as const;

export const ENV_INPUT_MODES = {
  PASTE: "paste",
  ROWS: "rows",
} as const;

export const PROJECT_TABS = {
  OVERVIEW: "overview",
  ENV: "env",
  DOMAINS: "domains",
} as const;

export const DEFAULT_OPERATOR_SETTINGS = {
  runner_url: "http://127.0.0.1:4001",
  ic_host: "https://icp-api.io",
  ledger_canister_id: "ryjl3-tyaaa-aaaaa-aaaba-cai",
  operator_principal: "2vxsx-fae",
  icp_per_tcycles_rate: "0.20",
  base_deploy_fee_e8s: "25000000",
  encryption_key_status: "dev_fallback",
} as const;
