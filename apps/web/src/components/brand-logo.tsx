import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

export function BrandLogo({
  size = 32,
  showWordmark = true,
  subtitle = "100% On-Chain ICP Deployer",
  className,
}: BrandLogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 ring-1 ring-border/60"
        style={{ width: size, height: size }}
      >
        <Image
          src="/images/logo/icfalcon/icfalcon-64.webp"
          alt="FalconCloud logo"
          width={size}
          height={size}
          className="h-full w-full object-cover"
          priority
        />
      </div>
      {showWordmark ? (
        <div className="flex flex-col">
          <span className="text-sm font-bold leading-none tracking-tight text-foreground">
            FalconCloud
          </span>
          {subtitle ? (
            <span className="mt-0.5 text-[11px] font-medium leading-none text-muted-foreground">
              {subtitle}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
