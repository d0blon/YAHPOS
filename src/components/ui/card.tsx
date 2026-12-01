import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Card — bordered content container.
 *
 * Rules
 * - `variant="flat"`  default surface, 1px border, no shadow (dense admin/POS).
 * - `variant="elevated"` adds shadow-e2 for the main object on a page.
 * - `variant="glass"` only over dark/imagery backgrounds (shop hero).
 * - Compose with CardHeader / CardTitle / CardDescription / CardContent /
 *   CardFooter instead of re-implementing padding. Body padding is p-5 (was
 *   p-6): keeps 4px rhythm with --spacing-touch based controls.
 * - `glass` prop is kept for backwards compatibility; prefer `variant`.
 */
export type CardVariant = "flat" | "elevated" | "glass" | "interactive"

const cardVariants: Record<CardVariant, string> = {
  flat: "border border-border bg-card text-card-foreground",
  elevated: "border border-border bg-card text-card-foreground shadow-e2",
  glass: "border border-white/20 bg-white/10 text-white shadow-e3 backdrop-blur-sm",
  interactive:
    "border border-border bg-card text-card-foreground shadow-e1 transition-[border-color,box-shadow,transform] duration-200 ease-out-quart hover:-translate-y-0.5 hover:border-brand-primary/40 hover:shadow-e2",
}

const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { glass?: boolean; variant?: CardVariant }
>(({ className, glass = false, variant, ...props }, ref) => {
  const resolved: CardVariant = glass ? "glass" : (variant ?? "flat")
  return (
    <div ref={ref} className={cn("rounded-surface", cardVariants[resolved], className)} {...props} />
  )
})
Card.displayName = "Card"

const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex flex-col gap-1.5 p-5", className)} {...props} />
  )
)
CardHeader.displayName = "CardHeader"

const CardTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h3 ref={ref} className={cn("font-heading text-base font-semibold leading-tight tracking-tight", className)} {...props} />
  )
)
CardTitle.displayName = "CardTitle"

const CardDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => (
    <p ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
  )
)
CardDescription.displayName = "CardDescription"

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn("p-5 pt-0", className)} {...props} />
)
CardContent.displayName = "CardContent"

const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex items-center gap-2 p-5 pt-0", className)} {...props} />
  )
)
CardFooter.displayName = "CardFooter"

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent, cardVariants }
