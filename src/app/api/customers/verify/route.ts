import { NextResponse } from 'next/server'
import { withAuth, internalError, IDENTITY_VERIFICATION_ROLES } from '@/lib/api-utils'
import { parseBody } from '@/lib/validations/http'
import { customerVerifySchema } from '@/lib/validations/api'

export async function POST(req: Request) {
  try {
    // A-07: verificar identidad lo hace personal de tienda (caja+), nunca un cliente.
    const auth = await withAuth({ roles: IDENTITY_VERIFICATION_ROLES })
    if ('error' in auth) return auth.error

    const parsed = await parseBody(req, customerVerifySchema)
    if ('error' in parsed) return parsed.error
    const { userId, rut } = parsed.data

    let query = auth.supabase
      .from('profiles')
      .update({ identity_verified: true })
      .eq('store_id', auth.storeId)

    if (userId) {
      query = query.eq('id', userId)
    } else if (rut) {
      const cleaned = rut.replace(/[^0-9kK]/g, '').toUpperCase()
      query = query.eq('rut', cleaned)
    }

    const { error } = await query

    if (error) return internalError('POST /api/customers/verify', error)

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    return internalError('POST /api/customers/verify (unhandled)', err)
  }
}
