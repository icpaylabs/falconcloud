import * as React from "react"

import { cn } from "@/lib/ui/utils"

function Card({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & { size?: "default" | "sm" }) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        "group/card relative flex flex-col gap-(--card-spacing) overflow-hidden rounded-[20px] border border-black/10 bg-gradient-to-b from-white via-white to-stone-50/90 py-(--card-spacing) text-sm text-card-foreground ring-1 ring-inset ring-black/[0.03] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.8),0_2px_10px_-3px_rgba(0,0,0,0.06)] [--card-spacing:--spacing(6)] has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(4)] dark:border-white/[0.08] dark:from-neutral-900/95 dark:via-neutral-900/90 dark:to-stone-950/95 dark:ring-white/[0.05] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07),0_8px_24px_-6px_rgba(0,0,0,0.5)] *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-2 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("font-heading text-base font-semibold tracking-tight", className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center rounded-b-xl px-(--card-spacing) [.border-t]:pt-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

function TextureSeparator({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="texture-separator"
      className={cn(
        "w-full border-t border-black/[0.06] shadow-[0_1px_0_0_rgba(255,255,255,0.6)] dark:border-white/[0.06] dark:shadow-[0_1px_0_0_rgba(0,0,0,0.45)]",
        className
      )}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
  TextureSeparator,
  Card as TextureCardStyled,
  CardHeader as TextureCardHeader,
  CardTitle as TextureCardTitle,
  CardDescription as TextureCardDescription,
  CardContent as TextureCardContent,
  CardFooter as TextureCardFooter,
}
