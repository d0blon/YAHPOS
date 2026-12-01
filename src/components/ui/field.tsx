import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Field — accessible form field composition.
 *
 * Rules
 * - One label per control, always visible (no placeholder-only labels: they
 *   fail WCAG 1.4.1 and disappear once the user types).
 * - Wire ids explicitly: <FieldLabel htmlFor="email"> + <Input id="email" error>
 *   so the error is announced. `FieldError` uses role="alert".
 * - `Field` handles the vertical rhythm; do not add mb-* on each child.
 * - Use `orientation="inline"` for label-left layouts (dense admin forms).
 */
export function Field({
  className,
  orientation = "vertical",
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { orientation?: "vertical" | "inline" }) {
  return (
    <div
      className={cn(
        orientation === "vertical" ? "flex flex-col gap-1.5" : "flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3",
        className
      )}
      {...props}
    />
  )
}

export function FieldLabel({
  className,
  required,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }) {
  return (
    <label
      className={cn("text-sm font-semibold leading-none text-foreground", className)}
      {...props}
    >
      {children}
      {required && (
        <span className="ml-0.5 text-destructive-subtle-foreground" aria-hidden="true">
          *
        </span>
      )}
    </label>
  )
}

export function FieldHint({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-xs text-muted-foreground", className)} {...props} />
}

export function FieldError({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      role="alert"
      className={cn("text-xs font-medium text-destructive-subtle-foreground", className)}
      {...props}
    />
  )
}

export function FieldGroup({
  className,
  ...props
}: React.FieldsetHTMLAttributes<HTMLFieldSetElement>) {
  return <fieldset className={cn("flex flex-col gap-4", className)} {...props} />
}
