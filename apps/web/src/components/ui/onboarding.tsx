"use client"

import * as React from "react"
import {
  ArrowLeftGlassIcon,
  ArrowRightGlassIcon,
  CheckGlassOutlineIcon,
} from "@thesvg/ui-react"

import { cn } from "@/lib/ui/utils"
import { Button } from "@/components/ui/button"

interface OnboardingContextValue {
  currentStep: number
  totalSteps: number
  stepValue: number
  maxStepValue: number
  setStepValue: React.Dispatch<React.SetStateAction<number>>
  canGoNext: (step: number) => boolean
  handleNext: () => void
  handleBack: () => void
  goToStep: (step: number) => void
  onComplete?: () => void
}

const OnboardingContext = React.createContext<OnboardingContextValue | null>(
  null
)

export function useOnboarding() {
  const ctx = React.useContext(OnboardingContext)
  if (!ctx) {
    throw new Error("useOnboarding must be used within <Onboarding />")
  }
  return ctx
}

interface OnboardingProps extends React.ComponentProps<"div"> {
  totalSteps: number
  initialStep?: number
  initialStepValue?: number
  maxStepValue?: number
  canGoNext?: (step: number) => boolean
  onComplete?: () => void
  onStepChange?: (step: number) => void
}

function OnboardingRoot({
  totalSteps,
  initialStep = 1,
  initialStepValue = 0,
  maxStepValue = 0,
  canGoNext = () => true,
  onComplete,
  onStepChange,
  className,
  children,
  ...props
}: OnboardingProps) {
  const [currentStep, setCurrentStep] = React.useState(initialStep)
  const [stepValue, setStepValue] = React.useState(initialStepValue)

  const goToStep = React.useCallback(
    (step: number) => {
      const clamped = Math.max(1, Math.min(totalSteps, step))
      setCurrentStep(clamped)
      onStepChange?.(clamped)
    },
    [totalSteps, onStepChange]
  )

  const handleNext = React.useCallback(() => {
    if (!canGoNext(currentStep)) return
    if (currentStep < totalSteps) {
      goToStep(currentStep + 1)
    } else {
      onComplete?.()
    }
  }, [canGoNext, currentStep, totalSteps, goToStep, onComplete])

  const handleBack = React.useCallback(() => {
    if (currentStep > 1) {
      goToStep(currentStep - 1)
    }
  }, [currentStep, goToStep])

  const value = React.useMemo<OnboardingContextValue>(
    () => ({
      currentStep,
      totalSteps,
      stepValue,
      maxStepValue,
      setStepValue,
      canGoNext,
      handleNext,
      handleBack,
      goToStep,
      onComplete,
    }),
    [
      currentStep,
      totalSteps,
      stepValue,
      maxStepValue,
      canGoNext,
      handleNext,
      handleBack,
      goToStep,
      onComplete,
    ]
  )

  return (
    <OnboardingContext.Provider value={value}>
      <div
        data-slot="onboarding"
        className={cn(
          "rounded-2xl border border-border/80 bg-card p-6 text-card-foreground shadow-sm sm:p-8",
          className
        )}
        {...props}
      >
        {children}
      </div>
    </OnboardingContext.Provider>
  )
}

function OnboardingStep({
  step,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & { step: number }) {
  const { currentStep } = useOnboarding()
  if (currentStep !== step) return null
  return (
    <div data-slot="onboarding-step" data-step={step} className={className} {...props}>
      {children}
    </div>
  )
}

function OnboardingStepIndicator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { currentStep, totalSteps } = useOnboarding()
  return (
    <div
      data-slot="onboarding-step-indicator"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={totalSteps}
      aria-valuenow={currentStep}
      className={cn("flex items-center justify-center gap-2", className)}
      {...props}
    >
      {Array.from({ length: totalSteps }).map((_, idx) => {
        const stepNumber = idx + 1
        const isActive = stepNumber === currentStep
        const isDone = stepNumber < currentStep
        return (
          <span
            key={stepNumber}
            className={cn(
              "h-1.5 rounded-full transition-all duration-300",
              isActive
                ? "w-8 bg-primary"
                : isDone
                  ? "w-4 bg-primary/50"
                  : "w-4 bg-muted-foreground/25"
            )}
          />
        )
      })}
    </div>
  )
}

function OnboardingNavigation({
  backLabel = "Back",
  nextLabel = "Continue",
  completeLabel = "Get Started",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  backLabel?: string
  nextLabel?: string
  completeLabel?: string
}) {
  const { currentStep, totalSteps, canGoNext, handleBack, handleNext } =
    useOnboarding()
  const isFirst = currentStep === 1
  const isLast = currentStep === totalSteps
  const allowed = canGoNext(currentStep)

  return (
    <div
      data-slot="onboarding-navigation"
      className={cn(
        "flex items-center justify-between gap-3 border-t border-border/60 pt-5",
        className
      )}
      {...props}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={isFirst}
        onClick={handleBack}
        className={cn(isFirst && "invisible")}
      >
        <ArrowLeftGlassIcon data-icon="inline-start" />
        {backLabel}
      </Button>

      <Button type="button" size="sm" disabled={!allowed} onClick={handleNext}>
        <span>{isLast ? completeLabel : nextLabel}</span>
        {isLast ? (
          <CheckGlassOutlineIcon data-icon="inline-end" />
        ) : (
          <ArrowRightGlassIcon data-icon="inline-end" />
        )}
      </Button>
    </div>
  )
}

export const Onboarding = Object.assign(OnboardingRoot, {
  Step: OnboardingStep,
  StepIndicator: OnboardingStepIndicator,
  Navigation: OnboardingNavigation,
})

interface FeatureCarouselContextValue {
  value: number
  onValueChange: (index: number) => void
}

const FeatureCarouselContext =
  React.createContext<FeatureCarouselContextValue | null>(null)

function FeatureCarouselRoot({
  value,
  onValueChange,
  totalItems: _totalItems,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  value: number
  onValueChange: (index: number) => void
  totalItems?: number
}) {
  const ctx = React.useMemo(
    () => ({ value, onValueChange }),
    [value, onValueChange]
  )
  return (
    <FeatureCarouselContext.Provider value={ctx}>
      <div data-slot="feature-carousel" className={className} {...props}>
        {children}
      </div>
    </FeatureCarouselContext.Provider>
  )
}

function FeatureCarouselItem({
  index,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { index: number }) {
  const ctx = React.useContext(FeatureCarouselContext)
  const isActive = ctx?.value === index
  return (
    <button
      type="button"
      data-slot="feature-carousel-item"
      data-active={isActive ? "true" : "false"}
      onClick={() => ctx?.onValueChange(index)}
      className={cn("w-full text-left focus:outline-none", className)}
      {...props}
    >
      {children}
    </button>
  )
}

export const FeatureCarousel = Object.assign(FeatureCarouselRoot, {
  Item: FeatureCarouselItem,
})

interface ChoiceGroupContextValue {
  value: string | null
  onValueChange: (value: string) => void
}

const ChoiceGroupContext = React.createContext<ChoiceGroupContextValue | null>(
  null
)

function ChoiceGroupRoot({
  value,
  onValueChange,
  name,
  orientation = "grid",
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  value: string | null
  onValueChange: (value: string) => void
  name?: string
  orientation?: "grid" | "vertical" | "horizontal"
}) {
  const ctx = React.useMemo(
    () => ({ value, onValueChange }),
    [value, onValueChange]
  )
  return (
    <ChoiceGroupContext.Provider value={ctx}>
      <div
        role="radiogroup"
        aria-label={name}
        data-slot="choice-group"
        data-orientation={orientation}
        className={className}
        {...props}
      >
        {children}
      </div>
    </ChoiceGroupContext.Provider>
  )
}

function ChoiceGroupItem({
  value,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { value: string }) {
  const ctx = React.useContext(ChoiceGroupContext)
  const checked = ctx?.value === value
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      data-slot="choice-group-item"
      data-state={checked ? "checked" : "unchecked"}
      onClick={() => ctx?.onValueChange(value)}
      className={className}
      {...props}
    >
      {children}
    </button>
  )
}

export const ChoiceGroup = Object.assign(ChoiceGroupRoot, {
  Item: ChoiceGroupItem,
})

function TipsListRoot({
  title,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { title?: string }) {
  return (
    <div data-slot="tips-list" className={className} {...props}>
      {title ? <h4 data-slot="tips-list-title">{title}</h4> : null}
      <div data-slot="tips-list-items">{children}</div>
    </div>
  )
}

function TipsListItem({
  number,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { number: number }) {
  return (
    <div data-slot="tips-list-item" className={className} {...props}>
      <span data-slot="tips-list-item-number">{number}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export const TipsList = Object.assign(TipsListRoot, {
  Item: TipsListItem,
})
