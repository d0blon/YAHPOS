'use client'

import { useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'

const HIDDEN_PREFIXES = ['/pos', '/admin', '/developer', '/login', '/registro', '/api']
const STORAGE_KEY = 'yahpos-dev-banner-dismissed'

const subscribeToStorage = (onStoreChange: () => void) => {
  window.addEventListener('storage', onStoreChange)
  return () => window.removeEventListener('storage', onStoreChange)
}

const getDismissedSnapshot = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    // storage bloqueado: se mantiene visible
    return false
  }
}

const getServerDismissedSnapshot = () => false

export function DevelopmentBanner() {
  const pathname = usePathname()
  const [visible, setVisible] = useState(true)
  // Lee localStorage en el cliente sin setState dentro de un efecto y sin
  // romper la hidratación SSR (el servidor siempre asume "no descartado").
  const dismissed = useSyncExternalStore(
    subscribeToStorage,
    getDismissedSnapshot,
    getServerDismissedSnapshot
  )

  if (!visible || dismissed || HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return null
  }

  const dismiss = () => {
    setVisible(false)
    try {
      window.localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // storage bloqueado: solo se oculta en esta sesión
    }
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 right-4 z-[9999] max-w-[calc(100vw-2rem)] rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-amber-950 shadow-2xl backdrop-blur dark:border-amber-500/30 dark:bg-amber-950/90 dark:text-amber-50"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="text-lg leading-none">🚧</span>
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.18em]">En desarrollo</p>
          <p className="mt-1 text-xs leading-relaxed opacity-80">
            YAHPOS! está en beta. Algunas funciones pueden cambiar o no estar disponibles todavía.
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Cerrar aviso de desarrollo"
          className="ml-2 shrink-0 rounded-full px-2 py-0.5 text-sm font-bold opacity-60 transition-opacity hover:opacity-100"
        >
          ×
        </button>
      </div>
    </div>
  )
}
