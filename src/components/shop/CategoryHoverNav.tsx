"use client"

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import {
  Package,
  Droplets,
  Croissant,
  Wine,
  Candy,
  Snowflake,
  Sparkles,
  Heart,
  Home,
  ChevronDown,
  Menu,
} from 'lucide-react'
import { MAIN_CATEGORIES } from '@/lib/catalog/category-groups'

type IconComponent = React.ComponentType<{ className?: string }>

const ICONS: Record<string, IconComponent> = {
  Package,
  Droplets,
  Croissant,
  Wine,
  Candy,
  Snowflake,
  Sparkles,
  Heart,
  Home,
}

export default function CategoryHoverNav() {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  return (
    <section className="sticky top-[60px] z-40 mt-[60px] flex h-8 justify-center md:top-[82px] md:mt-[47px]">
      <div
        ref={wrapperRef}
        className="relative"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
      >
        {/* Pestaña colgante del header */}
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="true"
          onClick={() => setOpen(value => !value)}
          className={`flex h-8 items-center gap-2 rounded-b-2xl border border-t-0 border-white/10 bg-[#1A1026] px-7 text-[10px] font-black uppercase tracking-widest text-white/80 shadow-lg transition-colors hover:text-white ${
            open ? 'text-white' : ''
          }`}
        >
          <Menu className="h-3.5 w-3.5" />
          Categorías
          <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>

        {/* Mega menú flotante: no empuja el contenido */}
        {open && (
          <div className="absolute left-1/2 top-full z-[60] mt-0 w-[min(1080px,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#1A1026] lg:p-6">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
              {MAIN_CATEGORIES.map(category => {
                const Icon = ICONS[category.iconName] || Package
                return (
                  <div key={category.slug} className="min-w-0">
                    <Link
                      href={`/categoria/${category.slug}`}
                      onClick={() => setOpen(false)}
                      className="group flex items-center gap-2 border-b border-gray-100 pb-2 dark:border-white/10"
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${category.bg}`}>
                        <Icon className={`h-4 w-4 ${category.color}`} />
                      </span>
                      <span className="text-[11px] font-black uppercase tracking-wide text-gray-800 transition-colors group-hover:text-brand-primary dark:text-gray-100 dark:group-hover:text-brand-accent">
                        {category.name}
                      </span>
                    </Link>

                    <div className="mt-2 grid gap-1.5 pl-9">
                      {category.subcategories.map(subcategory => (
                        <Link
                          key={subcategory.slug}
                          href={`/categoria/${category.slug}?sub=${subcategory.slug}`}
                          onClick={() => setOpen(false)}
                          className="group flex items-center justify-between gap-2 text-[11px] font-medium text-gray-500 transition-colors hover:text-brand-primary dark:text-gray-400 dark:hover:text-brand-accent"
                        >
                          <span>{subcategory.name}</span>
                          <span className="text-gray-300 transition-transform group-hover:translate-x-0.5 dark:text-gray-700">→</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
