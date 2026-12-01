'use client'

import React from 'react'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui'

/**
 * Admin section shell.
 *
 * PILOT MIGRATION: this used to hand-roll `.flat-card` + text-gray-500. It now
 * consumes <Card> and the semantic text tokens, so admin surfaces inherit the
 * design-system radius/border/elevation and stay readable in dark mode.
 */
interface SectionCardProps {
  children: React.ReactNode
  className?: string
}

export function SectionCard({ children, className }: SectionCardProps) {
  return (
    <Card variant="flat" className={cn('overflow-hidden', className)}>
      {children}
    </Card>
  )
}

interface SectionHeaderProps {
  title: React.ReactNode
  subtitle?: string
  icon?: React.ElementType
  actions?: React.ReactNode
  description?: string
}

export function SectionHeader({ title, subtitle, description, icon: Icon, actions }: SectionHeaderProps) {
  const helper = subtitle ?? description

  return (
    <div className="mb-8 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
      <div>
        <h1 className="flex items-center gap-3 font-heading text-2xl font-bold tracking-tight md:text-3xl">
          {Icon && <Icon className="size-8 text-brand-primary" aria-hidden="true" />}
          {title}
        </h1>
        {helper && <p className="mt-1 text-sm font-medium text-muted-foreground">{helper}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  )
}
