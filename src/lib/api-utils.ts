import { createClient } from '@/lib/supabase'
import { NextResponse } from 'next/server'

export function apiError(message: string, status: number = 400) {
  return NextResponse.json({ error: message }, { status })
}

function newErrorId(): string {
  const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  const raw = cryptoRef?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  return `err_${raw.replace(/-/g, '').slice(0, 12)}`
}

/** Error interno opaco (M-06): detalle solo en logs, cliente recibe errorId. */
export function internalError(scope: string, error: unknown, message = 'Error interno del servidor') {
  const errorId = newErrorId()
  console.error(`[${scope}] ${errorId}:`, error)
  return NextResponse.json({ error: message, errorId }, { status: 500 })
}

export async function withAuth() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) {
    return { error: apiError('No autorizado', 401), supabase }
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('store_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.store_id) {
    return { error: apiError('Perfil sin tienda', 403), supabase }
  }

  return { user, profile, supabase, storeId: profile.store_id }
}

export function requireStoreAccess(
  profile: { store_id: string | null },
  targetStoreId: string
) {
  return profile.store_id === targetStoreId
}
