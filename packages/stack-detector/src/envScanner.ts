export interface EnvEntry {
  key: string;
  value: string;
}

export interface SecretLeakFinding {
  key: string;
  severity: "critical" | "warning";
  reason: string;
  isPublicPrefix: boolean;
}

export interface EnvScanResult {
  entries: Array<EnvEntry & { isPublicPrefix: boolean }>;
  findings: SecretLeakFinding[];
  hasCriticalLeaks: boolean;
}

const PUBLIC_PREFIXES = [
  "NEXT_PUBLIC_",
  "VITE_",
  "PUBLIC_",
  "REACT_APP_",
  "ASTRO_PUBLIC_",
];

const SERVER_SECRET_KEY_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /SERVICE_ROLE/i, label: "Service role credential" },
  { pattern: /SECRET/i, label: "Secret key" },
  { pattern: /DATABASE_URL|POSTGRES_URL|MYSQL_URL|MONGODB_URI/i, label: "Database connection string" },
  { pattern: /PRIVATE_KEY|SIGNING_KEY|MASTER_KEY|ENCRYPTION_KEY/i, label: "Private or signing key" },
  { pattern: /STRIPE_.*KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|AWS_ACCESS_KEY/i, label: "Privileged third-party API key" },
  { pattern: /JWT_.*|SESSION_SECRET|AUTH_SECRET|NEXTAUTH_SECRET/i, label: "Authentication secret" },
  { pattern: /PASSWORD|PASSWD|DB_PASS/i, label: "Password credential" },
];

const SECRET_VALUE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /^sk_(live|test)_[A-Za-z0-9]{16,}/, label: "Stripe secret key value" },
  { pattern: /^sk-[A-Za-z0-9_-]{20,}/, label: "OpenAI/Anthropic API key value" },
  { pattern: /^ghp_[A-Za-z0-9]{20,}/, label: "GitHub personal access token" },
  { pattern: /^-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, label: "PEM private key" },
];

export function isPublicEnvKey(key: string): boolean {
  const upper = key.trim().toUpperCase();
  return PUBLIC_PREFIXES.some((prefix) => upper.startsWith(prefix));
}

export function parseEnvText(raw: string): EnvEntry[] {
  const map = new Map<string, string>();
  const lines = raw.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const cleaned = line.startsWith("export ") ? line.slice(7).trim() : line;
    const eqIndex = cleaned.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = cleaned.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = cleaned.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    map.set(key, value);
  }

  return Array.from(map.entries()).map(([key, value]) => ({ key, value }));
}

export function scanEnvVariables(entries: EnvEntry[]): EnvScanResult {
  const findings: SecretLeakFinding[] = [];
  const enriched = entries.map((entry) => {
    const isPublicPrefix = isPublicEnvKey(entry.key);

    let matchedKeyLabel: string | null = null;
    for (const rule of SERVER_SECRET_KEY_PATTERNS) {
      if (rule.pattern.test(entry.key)) {
        matchedKeyLabel = rule.label;
        break;
      }
    }

    let matchedValueLabel: string | null = null;
    for (const rule of SECRET_VALUE_PATTERNS) {
      if (rule.pattern.test(entry.value)) {
        matchedValueLabel = rule.label;
        break;
      }
    }

    if (isPublicPrefix && (matchedKeyLabel || matchedValueLabel)) {
      findings.push({
        key: entry.key,
        severity: "critical",
        isPublicPrefix: true,
        reason: `${matchedKeyLabel ?? matchedValueLabel} is prefixed with a public client-bundle prefix and will be publicly readable on-chain in the browser bundle.`,
      });
    } else if (matchedKeyLabel || matchedValueLabel) {
      findings.push({
        key: entry.key,
        severity: "warning",
        isPublicPrefix: false,
        reason: `${matchedKeyLabel ?? matchedValueLabel} looks like a server-only secret. Static ICP Asset Canisters have no Node.js runtime; ensure this is not inlined into client JS.`,
      });
    }

    return {
      ...entry,
      isPublicPrefix,
    };
  });

  return {
    entries: enriched,
    findings,
    hasCriticalLeaks: findings.some((f) => f.severity === "critical"),
  };
}
