import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/**
 * Badge — short status/label chip.
 *
 * Rules
 * - Solid variants carry a validated foreground pair (AA >= 4.5). Do not
 *   override their text colour ad hoc.
 * - Use `*-subtle` variants for status inside dense surfaces (tables, POS
 *   tickets): they are tinted and stay readable in both themes.
 * - Unknown states (e.g. "sin stock", "pendiente") must map to one of these
 *   intents instead of a new hardcoded colour.
 */
const badgeVariants = cva(
  [
    "inline-flex items-center gap-1 rounded-pill border font-semibold",
    "transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "border-transparent bg-brand-primary text-white",
        secondary: "border-transparent bg-brand-accent text-brand-700",
        outline: "border-border bg-transparent text-foreground",
        muted: "border-transparent bg-muted text-muted-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
        success: "border-transparent bg-success text-success-foreground",
        warning: "border-transparent bg-warning text-warning-foreground",
        info: "border-transparent bg-info text-info-foreground",
        "destructive-subtle": "border-transparent bg-destructive-subtle text-destructive-subtle-foreground",
        "success-subtle": "border-transparent bg-success-subtle text-success-subtle-foreground",
        "warning-subtle": "border-transparent bg-warning-subtle text-warning-subtle-foreground",
        "info-subtle": "border-transparent bg-info-subtle text-info-subtle-foreground",
        glass: "border-white/20 bg-white/10 text-white backdrop-blur-sm",
      },
      size: {
        sm: "px-2 py-0 text-[10px] uppercase tracking-wide",
        default: "px-2.5 py-0.5 text-xs",
        lg: "px-3 py-1 text-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />
}

export { Badge, badgeVariants }
