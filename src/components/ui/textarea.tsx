import * as React from "react"
import { cn } from "@/lib/utils"
import { inputBase, inputSizes } from "./input"

/**
 * Textarea — multi-line text control.
 *
 * Rules
 * - Same contract as Input: accessible label, `error` for validation,
 *   `size="touch"` on POS. Inherits Input's focus/invalid treatment so the two
 *   never diverge.
 * - No `resize-y` by default in fixed-height layouts; pass `className="resize-y"`.
 */
export interface TextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "size"> {
  error?: string
  size?: keyof typeof inputSizes
  containerClassName?: string
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, size = "default", containerClassName, id, ...props }, ref) => {
    const generatedId = React.useId()
    const textareaId = id ?? generatedId
    const errorId = `${textareaId}-error`

    return (
      <div className={cn("w-full", containerClassName)}>
        <textarea
          id={textareaId}
          ref={ref}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : props["aria-describedby"]}
          className={cn(
            inputBase,
            "min-h-24 py-2",
            size === "touch" ? "px-4 text-base" : "px-3 text-sm",
            "resize-y",
            className
          )}
          {...props}
        />
        {error && (
          <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-destructive-subtle-foreground">
            {error}
          </p>
        )}
      </div>
    )
  }
)
Textarea.displayName = "Textarea"

export { Textarea }
