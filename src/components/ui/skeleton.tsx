import { cn } from "@/lib/utils"

/**
 * Skeleton — placeholder block for loading states.
 *
 * Rules
 * - Match the final element's size (h/w + radius) so the layout does not jump
 *   when data arrives.
 * - `lines={n}` gives a text-block placeholder; `circle` gives an avatar.
 * - Respects prefers-reduced-motion through the global media query.
 */
export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  lines?: number
  circle?: boolean
}

export function Skeleton({ className, lines, circle, ...props }: SkeletonProps) {
  if (lines && lines > 1) {
    return (
      <div className="flex w-full flex-col gap-2" aria-hidden="true">
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className={cn(
              "h-3 animate-pulse rounded-control bg-muted",
              i === lines - 1 && "w-3/4",
              className
            )}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse bg-muted", circle ? "rounded-pill" : "rounded-control", className)}
      {...props}
    />
  )
}
