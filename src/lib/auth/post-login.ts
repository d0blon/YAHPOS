/**
 * Ruteo posterior al login, compartido por los dos flujos de entrada:
 *
 *   1. Supabase hospeda el OAuth (`/api/auth/sso` → `supabase.auth.signInWithOAuth`).
 *   2. Google directo (`/api/auth/login` → `/api/auth/callback`, ver
 *      `src/lib/auth/google-oauth.ts`), que emite la misma sesión de Supabase vía
 *      `signInWithIdToken`.
 *
 * En ambos casos, después de tener sesión hay que decidir a dónde va el usuario:
 * completar perfil, su tienda (subdominio/dominio propio), el panel developer o
 * el origin confiable desde el que inició el login. Tenerlo en un solo lugar
 * evita que los flujos diverjan.
 */

import { NextResponse } from 'next/server'
import { DEVELOPER_EMAILS } from '@/lib/constants'
import {
  isRootRequestHost,
  sanitizeNextPath,
  type TrustedOrigin,
} from '@/lib/auth/sso-target'
import type { createClient } from '@/lib/supabase'

type SupabaseSessionClient = Awaited<ReturnType<typeof createClient>>

type StoreDomain = { subdomain: string | null; custom_domain: string | null }

export type PostLoginUser = {
  id: string
  email?: string | null
  user_metadata?: Record<string, unknown> | null
}

/** Redirige a session-sync en un origin ya confiable para setear cookies en el subdominio. */
export async function redirectViaSessionSync(
  supabase: SupabaseSessionClient,
  trusted: TrustedOrigin,
  safeNext: string
): Promise<NextResponse> {
  const { data: { session } } = await supabase.auth.getSession()
  const base = new URL(trusted.origin)
  const internalNext = sanitizeNextPath(safeNext, trusted.origin)

  if (session) {
    const syncUrl = new URL('/api/auth/session-sync', base)
    syncUrl.searchParams.set('access_token', session.access_token)
    syncUrl.searchParams.set('refresh_token', session.refresh_token)
    syncUrl.searchParams.set('next', internalNext)
    console.log(`[Auth Callback] Redirigiendo vía session-sync a: ${trusted.host}`)
    return NextResponse.redirect(syncUrl.toString())
  }

  return NextResponse.redirect(new URL(internalNext, base).toString())
}

export async function routeAfterLogin(params: {
  supabase: SupabaseSessionClient
  user: PostLoginUser
  rootOrigin: string
  requestOrigin: string
  host: string
  trusted: TrustedOrigin | null
  safeNext: string
}): Promise<NextResponse> {
  const { supabase, user, rootOrigin, requestOrigin, host, trusted, safeNext } = params

  const rootUrl = new URL(rootOrigin)
  const rootHost = rootUrl.host.toLowerCase()
  const targetOrigin = trusted?.origin ?? rootOrigin
  const isRootDomain = isRootRequestHost(host)

  // 1. Verificar si el usuario tiene perfil básico
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, first_name')
    .eq('id', user.id)
    .single()

  const fullName = user.user_metadata?.full_name
  const hasProfile = profile?.first_name || (typeof fullName === 'string' && fullName.length > 0)

  if (!hasProfile) {
    return NextResponse.redirect(new URL('/cuenta/completar-perfil?from=google', targetOrigin).toString())
  }

  // 2. Determinar redirección basada en el rol y pertenencia a tiendas
  const isDeveloper = user.email && DEVELOPER_EMAILS.includes(user.email.toLowerCase())
  const role = isDeveloper ? 'developer' : (profile?.role || 'customer')
  const isSuperUser = ['admin', 'developer', 'manager', 'owner', 'superadmin'].includes(role.toLowerCase())

  // 3. Lógica de Redirección Inteligente
  if (isRootDomain) {
    if (trusted) {
      // Staff: membresía por store_id cuando la RPC identificó la tienda.
      if (trusted.store) {
        const { data: membership } = await supabase
          .from('user_stores')
          .select('store_id')
          .eq('user_id', user.id)
          .eq('store_id', trusted.store.id)
          .eq('is_active', true)
          .maybeSingle()

        console.log(`[Auth Callback] store_id=${trusted.store.id} membership=${membership !== null}`)
      } else {
        // Dominio propio del root sin store resuelta: extraer subdominio del host raíz configurado.
        const fromHost = new URL(trusted.origin).host.toLowerCase()
        let subdomain: string | null = null
        if (fromHost.endsWith(`.${rootHost}`)) {
          const candidate = fromHost.slice(0, -(rootHost.length + 1))
          if (candidate.length > 0 && candidate !== 'www' && !candidate.includes('.')) {
            subdomain = candidate
          }
        }

        if (subdomain) {
          const { data: userStore } = await supabase
            .from('user_stores')
            .select('store_id, stores!inner(subdomain, custom_domain)')
            .eq('user_id', user.id)
            .eq('is_active', true)
            .eq('stores.subdomain', subdomain)
            .maybeSingle()

          console.log(`[Auth Callback] Staff redirigido a tienda: ${subdomain} (membership=${userStore !== null})`)
        }
      }

      // Clientes y staff sin membresía vuelven al origen confiable.
      return redirectViaSessionSync(supabase, trusted, safeNext)
    }

    // Sin fromOrigin: buscar primera tienda del usuario (staff/admin)
    const { data: userStores } = await supabase
      .from('user_stores')
      .select('store_id, stores(subdomain, custom_domain)')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .limit(1)

    let targetStore: StoreDomain | null = null

    if (userStores && userStores.length > 0) {
      targetStore = userStores[0].stores as unknown as StoreDomain
    } else if (profile?.role) {
      // Fallback: user_stores no está poblada para cuentas reales. profiles.store_id
      // no tiene FK declarada hacia stores (confirmado: PostgREST no arma el embed,
      // PGRST200) -- por eso son 2 queries separadas, no un embed.
      const { data: profileData } = await supabase
        .from('profiles')
        .select('store_id')
        .eq('id', user.id)
        .not('store_id', 'is', null)
        .single()

      if (profileData?.store_id) {
        const { data: storeData } = await supabase
          .from('stores')
          .select('subdomain, custom_domain')
          .eq('id', profileData.store_id)
          .single()
        targetStore = storeData || null
      }
    }

    if (targetStore) {
      const targetHost = targetStore.custom_domain ||
        (targetStore.subdomain ? `${targetStore.subdomain}.${rootHost}` : rootHost)
      const base = new URL(rootOrigin)
      base.host = targetHost

      console.log(`[Auth Callback] Redirigiendo de raíz a tienda: ${base.host}`)

      const { data: { session } } = await supabase.auth.getSession()

      if (session) {
        const syncUrl = new URL('/api/auth/session-sync', base)
        syncUrl.searchParams.set('access_token', session.access_token)
        syncUrl.searchParams.set('refresh_token', session.refresh_token)
        syncUrl.searchParams.set('next', safeNext)
        return NextResponse.redirect(syncUrl.toString())
      }

      return NextResponse.redirect(new URL(safeNext, base).toString())
    }

    // Developer sin tienda → queda en root
    if (isSuperUser) {
      return NextResponse.redirect(new URL('/developer', targetOrigin).toString())
    }

    return NextResponse.redirect(new URL(safeNext, targetOrigin).toString())
  }

  // Ya estamos en un subdominio: navegación interna sobre el host de la request.
  return NextResponse.redirect(new URL(safeNext, requestOrigin).toString())
}
