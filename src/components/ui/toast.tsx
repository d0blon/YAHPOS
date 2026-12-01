"use client"

import { Toaster as SonnerToaster, toast } from "sonner"
import type { ToasterProps } from "sonner"

/**
 * Toast — the app's only notification surface (Sonner).
 *
 * Rules
 * - Import the `toast` helper from here (`@/components/ui`), not from "sonner",
 *   so a future provider swap is a one-file change.
 * - Use `toast.success` / `toast.error` / `toast.warning` / `toast.info` —
 *   never neutral toasts for failures. The intent colours below are AA-checked.
 * - Keep messages short; put extra detail in `description`.
 * - <AppToaster /> is mounted once in src/app/layout.tsx. Do not mount another.
 */
export { toast }

/**
 * Token-styled Sonner renderer. Mount once at the app root.
 */
export function AppToaster({ className, toastOptions, ...props }: ToasterProps) {
  return (
    <SonnerToaster
      position="bottom-right"
      closeButton
      className={className}
      toastOptions={{
        classNames: {
          toast:
            "rounded-surface border border-border bg-card text-card-foreground shadow-e3 font-sans",
          title: "text-sm font-semibold",
          description: "text-xs text-muted-foreground",
          actionButton: "bg-brand-primary text-white rounded-control",
          cancelButton: "bg-muted text-muted-foreground rounded-control",
          closeButton: "bg-card border-border text-muted-foreground",
          success: "border-l-4 border-l-success",
          error: "border-l-4 border-l-destructive",
          warning: "border-l-4 border-l-warning",
          info: "border-l-4 border-l-info",
          ...toastOptions?.classNames,
        },
        ...toastOptions,
      }}
      {...props}
    />
  )
}
