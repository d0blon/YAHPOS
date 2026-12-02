'use client'

import React, { useState, useEffect, useSyncExternalStore } from 'react'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { Eye, EyeOff, Lock, Mail, ArrowRight } from 'lucide-react'
import { useTheme } from '@/providers/ThemeProvider'
import { useAuthStore } from '@/stores'
import { supabase } from '@/lib/supabase'
import { getRootOrigin } from '@/lib/config/root-origin'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import Link from 'next/link'

const ADMIN_ROLES = ['admin', 'developer', 'manager', 'owner', 'superadmin']

export const loginNavigation = {
  go: (href: string) => {
    window.location.href = href
  },
}

const subscribeToClient = () => () => {}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

function normalizeNextPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}

function toInternalHref(path: string, origin: string): string {
  const fallback = new URL('/', origin)
  const candidate = new URL(path, origin)
  return candidate.origin === origin ? candidate.toString() : fallback.toString()
}

function resolveTargetPath(requestedPath: string, role: string): string {
  const safePath = normalizeNextPath(requestedPath)
  if (safePath !== '/') return safePath
  return ADMIN_ROLES.includes(role.toLowerCase()) ? '/admin' : safePath
}

export default function LoginPage() {
  const searchParams = useSearchParams()
  const nextPath = normalizeNextPath(searchParams.get('redirect') || searchParams.get('next') || '/')

  const { login, isLoading } = useAuthStore()
  const { theme } = useTheme()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const hasHydrated = useSyncExternalStore(subscribeToClient, getClientSnapshot, getServerSnapshot)
  const authError = searchParams.get('error')

  useEffect(() => {
    if (authError === 'rate_limited') {
      toast.error('Demasiados intentos seguidos. Espera un minuto y vuelve a intentar.')
    }
  }, [authError])

  useEffect(() => {
    // Auto-redirección si ya está logueado
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return

      // Smart Redirection también en auto-redirección
      const { data: { user: supaUser } } = await supabase.auth.getUser()
      let role = 'customer'
      if (supaUser) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', supaUser.id)
          .single()
        role = profile?.role || 'customer'
      }

      const targetPath = resolveTargetPath(nextPath, role)

      console.log('[Auth] Usuario ya autenticado, redirigiendo a:', targetPath)
      loginNavigation.go(toInternalHref(targetPath, window.location.origin))
    }
    checkSession()
  }, [nextPath])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) {
      toast.error('Por favor completa todos los campos')
      return
    }
    try {
      await login(email, password)
      toast.success('¡Bienvenido de vuelta!')
      
      // Smart Redirection: admin va a /admin, customer se queda en /
      const role = useAuthStore.getState().user?.role ?? ''
      const targetPath = resolveTargetPath(nextPath, role)

      // Navegación completa (no router.push) para forzar envío de cookies de auth al middleware
      loginNavigation.go(toInternalHref(targetPath, window.location.origin))
    } catch {
      toast.error('Credenciales inválidas. Intenta nuevamente.')
    }
  }


  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true)
    try {
      const rootOrigin = getRootOrigin()

      // En lugar de iniciar el login aquí (en el subdominio), redirigimos al dominio raíz
      // para que el flujo de PKCE ocurra íntegramente en el dominio del callback.
      const ssoUrl = new URL('/api/auth/sso', rootOrigin)
      ssoUrl.searchParams.set('from_origin', window.location.origin)
      if (nextPath !== '/') {
        ssoUrl.searchParams.set('next', nextPath)
      }

      console.log(`[Auth] Redirigiendo a SSO Bridge: ${ssoUrl.toString()}`)
      loginNavigation.go(ssoUrl.toString())
    } catch {
      toast.error('Error al conectar con Google. Intenta nuevamente.')
      setIsGoogleLoading(false)
    }
  }

  return (
    <main className="flex-1 flex items-center justify-center py-16 w-full">
        <div className="container mx-auto px-4">
          <div className="max-w-md mx-auto">

            {/* Card */}
            <div className="bg-white/80 dark:bg-gray-900/80 backdrop-blur-xl rounded-3xl shadow-2xl shadow-brand-accent-100/50 dark:shadow-black/40 border border-white/20 dark:border-gray-800/50 overflow-hidden">

              {/* Top accent bar */}
              <div className="h-1.5 bg-gradient-to-r from-brand-primary via-brand-accent-400 to-brand-accent" />

              <div className="p-8">
                {/* Header */}
                <div className="text-center mb-8">
                  <div className="mb-6">
                    {hasHydrated ? (
                      <Image
                        src={theme === 'dark' ? '/logos/yahpos_logo_master_dark_512.png' : '/logos/yahpos_logo_master_512.png'}
                        alt="Logo"
                        width={96}
                        height={96}
                        className={cn(
                          "h-24 w-auto mx-auto object-contain",
                          theme === 'dark' ? "mix-blend-screen" : "mix-blend-multiply"
                        )}
                      />
                    ) : (
                      <div className="h-24 w-full bg-gray-100 dark:bg-gray-800 animate-pulse rounded-xl" />
                    )}
                  </div>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-4">
                    Tu supermercado online de confianza
                  </p>
                </div>

                {/* Google Button */}
                <button
                  onClick={handleGoogleLogin}
                  disabled={isGoogleLoading}
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-2xl border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-all font-semibold text-sm text-gray-700 dark:text-gray-300 mb-6 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isGoogleLoading ? (
                    <svg className="w-5 h-5 animate-spin text-gray-400" viewBox="0 0 24 24" fill="none">
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" viewBox="0 0 48 48">
                      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.6 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 7.9 3l5.7-5.7C34.1 7.1 29.3 5 24 5 13.5 5 5 13.5 5 24s8.5 19 19 19c9.7 0 18-7.3 18.9-16.9.1-.7.1-1.3.1-2z"/>
                      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 13 24 13c3.1 0 5.8 1.1 7.9 3l5.7-5.7C34.1 7.1 29.3 5 24 5 16.4 5 9.8 9 6.3 14.7z"/>
                      <path fill="#4CAF50" d="M24 43c5.2 0 9.9-1.9 13.5-5.1l-6.2-5.3C29.5 34.4 26.9 35 24 35c-5.2 0-9.5-3.3-11.2-7.9l-6.5 5C9.5 39.6 16.2 43 24 43z"/>
                      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.4 4.3-4.4 5.7l6.2 5.3C42.4 35.7 45 30.2 45 24c0-1.3-.2-2.6-.4-3.9z"/>
                    </svg>
                  )}
                  {isGoogleLoading ? 'Conectando...' : 'Continuar con Google'}
                </button>

                {/* Divider */}
                <div className="relative mb-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-200 dark:border-gray-700" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-white dark:bg-gray-900 px-4 text-xs text-gray-400 font-medium uppercase tracking-widest">
                      O con tu email
                    </span>
                  </div>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                      Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        id="login-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu@email.com"
                        className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:border-brand-primary transition-all text-sm"
                        autoComplete="email"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300">
                        Contraseña
                      </label>
                      <Link href="/recuperar-contrasena" className="text-xs text-brand-primary hover:underline font-medium">
                        ¿Olvidaste tu contraseña?
                      </Link>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-11 pr-12 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:border-brand-primary transition-all text-sm"
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      id="remember-me"
                      type="checkbox"
                      className="rounded border-gray-300 text-brand-primary focus:ring-brand-primary"
                    />
                    <label htmlFor="remember-me" className="text-sm text-gray-600 dark:text-gray-400 cursor-pointer">
                      Recordarme en este dispositivo
                    </label>
                  </div>

                  <button
                    id="login-submit"
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex items-center justify-center gap-2 py-3.5 px-6 bg-brand-primary hover:bg-brand-accent-700 active:bg-brand-accent-800 text-white font-bold rounded-2xl transition-all shadow-lg shadow-brand-accent-500/25 hover:shadow-brand-accent-500/40 hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:translate-y-0"
                  >
                    {isLoading ? (
                      <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                        <path d="M21 12a9 9 0 1 1-6.219-8.56" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                      </svg>
                    ) : (
                      <>Ingresar <ArrowRight className="w-4 h-4" /></>
                    )}
                  </button>
                </form>

                {/* Register link */}
                <div className="mt-6 text-center">
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    ¿No tienes cuenta?{' '}
                    <Link href="/registro" className="text-brand-primary font-bold hover:underline">
                      Crear cuenta gratis
                    </Link>
                  </p>
                </div>

              </div>
            </div>
          </div>
        </div>
    </main>
  )
}
