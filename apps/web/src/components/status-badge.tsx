import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  DEPLOYMENT_STATUS,
  DEPLOYMENT_STATUS_META,
  type DeploymentStatusKey,
} from "@/lib/constants";

export function StatusBadge({ status }: { status: string }) {
  const meta = DEPLOYMENT_STATUS_META[status as DeploymentStatusKey] ?? {
    label: status,
    variant: "outline" as const,
  };
  const isLive = status === DEPLOYMENT_STATUS.LIVE;
  return (
    <Badge
      variant={meta.variant}
      className={
        isLive ? "border-success/40 bg-success/10 text-success" : undefined
      }
    >
      {meta.pulse ? <Spinner data-icon="inline-start" className="size-3" /> : null}
      {meta.label}
    </Badge>
  );
}
