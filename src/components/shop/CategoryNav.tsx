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

export default function CategoryNav() {
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setActiveDropdown(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <section
      ref={dropdownRef}
      className="bg-[#FBFAFD] dark:bg-[#1A1026] border-b border-gray-200 dark:border-white/10 sticky top-[69px] md:top-[77px] z-40 transition-colors"
    >
      <div className="mx-auto w-full max-w-[1440px] px-3 xl:px-4">
        {/* DESKTOP CATEGORY BAR — 9 categorías principales, centradas */}
        <div className="hidden lg:flex min-h-12 w-full flex-wrap items-stretch justify-center overflow-visible">
          {MAIN_CATEGORIES.map((category, index) => {
            const Icon = ICONS[category.iconName] || Package
            const isOpen = activeDropdown === category.slug
            const dropdownPosition =
              index >= 7
                ? 'right-0'
                : index <= 1
                  ? 'left-0'
                  : 'left-1/2 -translate-x-1/2'

            return (
              <div
                key={category.slug}
                className="relative flex h-12 shrink-0 items-center"
                onMouseEnter={() => setActiveDropdown(category.slug)}
                onMouseLeave={() => setActiveDropdown(null)}
              >
                <Link
                  href={`/categoria/${category.slug}`}
                  onClick={() => setActiveDropdown(null)}
                  className={`flex h-full items-center gap-1 whitespace-nowrap border-b-2 px-1.5 text-[9px] font-bold uppercase tracking-tight transition-colors 2xl:gap-1.5 2xl:px-2 2xl:text-[10px] ${
                    isOpen
                      ? 'border-brand-primary text-brand-primary dark:text-brand-accent'
                      : 'border-transparent text-gray-600 hover:text-brand-primary dark:text-gray-300 dark:hover:text-brand-accent'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0 2xl:h-3.5 2xl:w-3.5" />
                  <span>{category.name}</span>
                  <ChevronDown
                    className={`h-2.5 w-2.5 shrink-0 transition-transform duration-200 2xl:h-3 2xl:w-3 ${
                      isOpen ? 'rotate-180 text-brand-primary dark:text-brand-accent' : 'text-gray-400'
                    }`}
                  />
                </Link>

                {isOpen && (
                  <div
                    className={`absolute top-12 z-50 w-[min(390px,calc(100vw-2rem))] rounded-b-2xl border border-gray-200 bg-white px-5 py-4 shadow-xl animate-in fade-in slide-in-from-top-1 duration-200 dark:border-white/10 dark:bg-[#241834] ${dropdownPosition}`}
                  >
                    <div className="mb-3 flex items-center justify-between gap-3 border-b border-gray-100 pb-2 dark:border-gray-800">
                      <h4 className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500">
                        Subcategorías
                      </h4>
                      <Link
                        href={`/categoria/${category.slug}`}
                        onClick={() => setActiveDropdown(null)}
                        className="text-[10px] font-bold text-brand-primary hover:underline dark:text-brand-accent"
                      >
                        Ver todo
                      </Link>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                      {category.subcategories.map(subcategory => (
                        <Link
                          key={subcategory.slug}
                          href={`/categoria/${category.slug}?sub=${subcategory.slug}`}
                          onClick={() => setActiveDropdown(null)}
                          className="group flex items-center justify-between gap-2 text-[11px] font-semibold text-gray-600 transition-colors hover:text-brand-primary dark:text-gray-300 dark:hover:text-brand-accent"
                        >
                          <span>{subcategory.name}</span>
                          <span className="text-gray-300 transition-transform group-hover:translate-x-0.5 dark:text-gray-700">→</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* MOBILE HORIZONTAL PILL SCROLL */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-3 scroll-smooth lg:hidden">
          {MAIN_CATEGORIES.map(category => {
            const Icon = ICONS[category.iconName] || Package
            return (
              <Link
                key={category.slug}
                href={`/categoria/${category.slug}`}
                className="group flex min-w-[78px] shrink-0 flex-col items-center gap-1.5"
              >
                <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${category.bg} shadow-sm transition-transform group-hover:scale-105 active:scale-95`}>
                  <Icon className={`h-5 w-5 ${category.color}`} />
                </div>
                <span className="text-center text-[10px] font-black leading-tight tracking-tight text-gray-500 dark:text-gray-400">
                  {category.name}
                </span>
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  )
}
