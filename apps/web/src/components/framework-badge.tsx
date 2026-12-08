import {
  AstroIcon,
  CreateReactApp,
  Html5,
  NextjsIcon,
  Vite,
} from "@dev.icons/react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const FRAMEWORK_META: Record<
  string,
  {
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  nextjs: { label: "Next.js", Icon: NextjsIcon },
  vite: { label: "Vite", Icon: Vite },
  astro: { label: "Astro", Icon: AstroIcon },
  cra: { label: "React", Icon: CreateReactApp },
  "static-html": { label: "Static HTML", Icon: Html5 },
};

export function FrameworkBadge({
  framework,
  className,
}: {
  framework: string;
  className?: string;
}) {
  const key = framework.toLowerCase();
  const meta = FRAMEWORK_META[key];

  return (
    <Badge
      variant="secondary"
      className={cn("gap-1.5 font-medium", className)}
    >
      {meta ? (
        <>
          <meta.Icon className="size-3.5 shrink-0" />
          <span>{meta.label}</span>
        </>
      ) : (
        <span className="font-mono">{framework}</span>
      )}
    </Badge>
  );
}
