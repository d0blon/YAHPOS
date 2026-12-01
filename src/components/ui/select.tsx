import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { inputBase, inputSizes } from "./input"

/**
 * Select — native <select> with design-system chrome.
 *
 * Rules
 * - Native on purpose: POS terminals and mobile cash drawers need the OS picker
 *   (and it keeps keyboard/screen-reader behaviour for free).
 * - Never re-style with a raw <select>: the chevron, focus ring and invalid
 *   state must match Input.
 * - Use `size="touch"` on POS.
 */
export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  error?: string
  size?: keyof typeof inputSizes
  containerClassName?: string
  /** Optional placeholder rendered as a disabled first option. */
  placeholder?: string
}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, error, size = "default", containerClassName, placeholder, children, id, ...props }, ref) => {
    const generatedId = React.useId()
    const selectId = id ?? generatedId
    const errorId = `${selectId}-error`

    return (
      <div className={cn("w-full", containerClassName)}>
        <div className="relative">
          <select
            id={selectId}
            ref={ref}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : props["aria-describedby"]}
            className={cn(
              inputBase,
              inputSizes[size],
              "cursor-pointer appearance-none pr-9",
              className
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {children}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
        </div>
        {error && (
          <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-destructive-subtle-foreground">
            {error}
          </p>
        )}
      </div>
    )
  }
)
Select.displayName = "Select"

export { Select }
