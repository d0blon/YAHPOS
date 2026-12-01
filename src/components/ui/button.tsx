import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Button — the only button surface in YAHPOS.
 *
 * Rules
 * - Pick an intent, never raw colours: `default` (tenant brand), `primary`,
 *   `destructive`, `success`, `warning`, `info`, `soft`, `outline`, `secondary`,
 *   `ghost`, `link`, plus the `glass*` family for dark/imagery backgrounds.
 * - Touch surfaces (POS) use `size="touch"` (44px) or `"touch-lg"` (56px) so the
 *   target meets WCAG 2.5.5.
 * - Async work uses `isLoading`; the button disables itself and sets
 *   `aria-busy`, so callers must not hand-roll spinners or double-guard clicks.
 * - `asChild` renders styles onto the child (e.g. a <Link>) and ignores
 *   `isLoading`, because a slot cannot hold two children.
 */
const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap",
    "rounded-control font-semibold",
    "transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out-quart",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none",
    "active:not-disabled:scale-[0.98]",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        /** Tenant brand fill — the app-wide primary call to action. */
        default: "bg-brand-primary text-white shadow-e1 hover:bg-brand-700 hover:shadow-glow",
        /** Config-driven primary; use when the surface is not tenant-themed. */
        primary: "bg-primary text-primary-foreground shadow-e1 hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-e1 hover:bg-destructive/90",
        success: "bg-success text-success-foreground shadow-e1 hover:bg-success/90",
        warning: "bg-warning text-warning-foreground shadow-e1 hover:bg-warning/90",
        info: "bg-info text-info-foreground shadow-e1 hover:bg-info/90",
        /** Tinted, low-emphasis action (cancel, secondary destructive). */
        soft: "bg-brand-primary/10 text-brand-700 hover:bg-brand-primary/20 dark:text-brand-200",
        outline: "border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-brand-accent text-brand-700 shadow-e1 hover:bg-brand-accent-600",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
        link: "text-brand-primary underline-offset-4 hover:underline dark:text-brand-300",
        /* Glass family — dark/imagery backgrounds only. */
        glass: "border border-white/20 bg-white/10 text-white backdrop-blur-sm hover:border-white/40 hover:bg-white/20",
        "glass-primary": "border border-brand-primary/50 bg-brand-primary/80 text-white backdrop-blur-sm hover:bg-brand-primary hover:shadow-glow",
        "glass-accent": "bg-brand-accent/90 font-bold text-brand-700 backdrop-blur-sm hover:bg-brand-accent hover:shadow-glow-yellow",
      },
      size: {
        sm: "h-9 rounded-control px-3 text-xs",
        default: "h-10 px-4 text-sm",
        lg: "h-11 px-6 text-base",
        /** WCAG 2.5.5 minimum touch target (44px). POS default. */
        touch: "h-touch min-w-touch px-5 text-base",
        /** Oversized cash-register keypad / "COBRAR" action (56px). */
        "touch-lg": "h-touch-lg min-w-touch-lg px-6 text-lg",
        icon: "size-10",
        "icon-sm": "size-8",
        "icon-lg": "size-12",
      },
      fullWidth: {
        true: "w-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  isLoading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, fullWidth, asChild = false, isLoading = false, children, disabled, ...props },
    ref
  ) => {
    const Comp = asChild ? Slot : "button"
    const showSpinner = isLoading && !asChild

    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, fullWidth }), className)}
        // Applied after the spread so isLoading really blocks the click; the
        // previous version let a caller-supplied `disabled` win over it.
        disabled={asChild ? disabled : disabled || isLoading}
        aria-busy={isLoading || undefined}
        {...props}
      >
        {showSpinner ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {children}
          </>
        ) : (
          children
        )}
      </Comp>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
