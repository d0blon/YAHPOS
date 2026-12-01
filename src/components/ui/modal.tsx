"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./dialog"

/**
 * Modal — the standard product dialog.
 *
 * Rules
 * - Use this instead of hand-rolled `fixed inset-0` markup. The overlay, focus
 *   trap, Escape handling, scroll lock and AA-contrast surface come from here.
 * - `title` is required by a11y (Radix warns without it); `description` doubles
 *   as the aria-describedby target.
 * - Sizes: sm (400px), md (512px, default), lg (672px), xl (896px),
 *   full (near-viewport, for POS payment flows).
 * - `footer` receives the action buttons; on touch surfaces put the primary
 *   action last with size="touch".
 * - `onClose` is a convenience alias for onOpenChange(false) so POS call sites
 *   that pass `isOpen/onClose` need no extra state plumbing.
 */
export type ModalSize = "sm" | "md" | "lg" | "xl" | "full"

const sizeClasses: Record<ModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  full: "max-w-[min(96vw,1200px)]",
}

export interface ModalProps {
  open: boolean
  onOpenChange?: (open: boolean) => void
  /** Called when the dialog requests to close (overlay click, Escape, X). */
  onClose?: () => void
  title?: React.ReactNode
  description?: React.ReactNode
  footer?: React.ReactNode
  size?: ModalSize
  children?: React.ReactNode
  className?: string
  /** Body classes — use for max-height/scroll behaviour. */
  bodyClassName?: string
  hideCloseButton?: boolean
  /** Hide the header entirely for fully custom layouts. */
  hideHeader?: boolean
}

export function Modal({
  open,
  onOpenChange,
  onClose,
  title,
  description,
  footer,
  size = "md",
  children,
  className,
  bodyClassName,
  hideCloseButton = false,
  hideHeader = false,
}: ModalProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange?.(next)
        if (!next) onClose?.()
      }}
    >
      <DialogContent className={cn(sizeClasses[size], className)} hideCloseButton={hideCloseButton}>
        {!hideHeader && (title || description) && (
          <DialogHeader className="border-b border-border pr-14">
            {title && <DialogTitle>{title}</DialogTitle>}
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
        )}
        <div className={cn("overflow-y-auto p-6", bodyClassName)}>{children}</div>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  )
}
