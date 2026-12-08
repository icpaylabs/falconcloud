"use client";

import { QRCode } from "@ttsalpha/qrcode";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/ui/utils";

type QrCodeProps = {
  value: string;
  logo?: string;
  className?: string;
  dotStyle?: "rounded" | "circle" | "square";
};

export function QrCode({
  value,
  logo = "/images/logo/icp/icp.webp",
  className,
  dotStyle = "circle",
}: QrCodeProps) {
  if (!value) {
    return (
      <Card
        className={cn(
          "mx-auto w-full max-w-[min(100%,18rem)] gap-0 py-0 shadow-sm sm:max-w-[min(100%,20rem)]",
          className
        )}
      >
        <div className="p-4 sm:p-5">
          <div className="aspect-square w-full rounded-xl bg-white p-3 sm:p-4">
            <Skeleton className="size-full rounded-lg" />
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        "mx-auto w-full max-w-[min(100%,18rem)] gap-0 py-0 shadow-sm sm:max-w-[min(100%,20rem)]",
        className
      )}
    >
      <div className="p-3 sm:p-4">
        <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-white p-3 ring-1 ring-black/5">
          <QRCode
            value={value}
            size={280}
            margin={1}
            dotStyle={dotStyle}
            dotColor="#000000"
            backgroundColor="#ffffff"
            corner={{
              square: { style: "extra-rounded", color: "#000000" },
              dot: {
                style: dotStyle === "circle" ? "circle" : "rounded",
                color: "#000000",
              },
            }}
            logo={{
              src: logo,
              size: 0.36,
              margin: 1,
              radius: 1,
              aspectRatio: 1,
            }}
            className="size-full object-contain"
            ariaLabel="ICP Payment QR Code"
          />
        </div>
      </div>
    </Card>
  );
}
