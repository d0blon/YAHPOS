import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Input — single-line text control.
 *
 * Rules
 * - Always give it an accessible name: wrap it in <Field> (ui/field) or pair it
 *   with <Label htmlFor>.
 * - `error` renders the message AND sets aria-invalid + aria-describedby, so
 *   assistive tech announces the failure. Never fake a failure with red text
 *   passed through `className`.
 * - Use `size="touch"` (44px) on POS screens.
 * - `glass` is for the dark shop shell only; it inverts to white text.
 */
const inputBase = [
  "flex w-full rounded-control border bg-background text-foreground",
  "placeholder:text-muted-foreground",
  "transition-[color,background-color,border-color,box-shadow] duration-150 ease-out-quart",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "disabled:cursor-not-allowed disabled:opacity-50",
  "file:border-0 file:bg-transparent file:text-sm file:font-medium",
  "aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive",
].join(" ")

const inputSizes = {
  sm: "h-9 px-3 text-sm",
  default: "h-10 px-3 py-2 text-sm",
  touch: "h-touch px-4 text-base",
} as const

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  glass?: boolean
  /** Validation message rendered below the field; also drives aria-invalid. */
  error?: string
  size?: keyof typeof inputSizes
  /** Classes for the wrapper (width, grid span...), not for the <input>. */
  containerClassName?: string
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", glass = false, error, size = "default", containerClassName, id, ...props }, ref) => {
    const generatedId = React.useId()
    const inputId = id ?? generatedId
    const errorId = `${inputId}-error`

    return (
      <div className={cn("w-full", containerClassName)}>
        <input
          id={inputId}
          ref={ref}
          type={type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : props["aria-describedby"]}
          className={cn(
            inputBase,
            inputSizes[size],
            glass && "border-white/20 bg-white/5 text-white placeholder:text-white/50 focus-visible:ring-brand-primary/50",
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
Input.displayName = "Input"

export { Input, inputBase, inputSizes }
