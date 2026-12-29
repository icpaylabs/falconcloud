"use client";

import type { ComponentProps } from "react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = ComponentProps<typeof Sonner>;

function SuccessIcon() {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
      <svg viewBox="0 0 16 16" className="size-3.5 fill-none stroke-current" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 8.5 6.5 11.5 12.5 5" />
      </svg>
    </span>
  );
}

function ErrorIcon() {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
      <svg viewBox="0 0 16 16" className="size-3.5 fill-none stroke-current" strokeWidth="2.2" strokeLinecap="round">
        <path d="M5 5l6 6M11 5l-6 6" />
      </svg>
    </span>
  );
}

export function Toaster({ ...props }: ToasterProps) {
  const { theme = "dark" } = useTheme();
  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="bottom-center"
      closeButton
      icons={{
        success: <SuccessIcon />,
        error: <ErrorIcon />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-full !border !border-border/80 !bg-popover !text-popover-foreground !px-3.5 !py-2 !shadow-2xl !gap-3 !w-fit !min-w-0 !items-center",
          title: "!text-sm !font-medium !whitespace-nowrap",
          description: "!text-xs !text-muted-foreground",
          icon: "!m-0 !size-6 !shrink-0",
          closeButton:
            "!static !transform-none !order-last !ml-1 !border-0 !border-l !border-border/70 !rounded-none !pl-2.5 !bg-transparent !text-muted-foreground hover:!text-foreground !size-5",
        },
      }}
      {...props}
    />
  );
}

export { toast };
