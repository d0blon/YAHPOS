import { NextResponse } from 'next/server'
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils'
import { parseBody } from '@/lib/validations/http'
import { terminalUpdateSchema } from '@/lib/validations/api'

type Params = Promise<{ id: string }>

const TERMINAL_SELECT = 'id, store_id, name, description, is_active, status, current_user_id, last_ip, created_at'

export async function PATCH(req: Request, { params }: { params: Params }) {
  try {
    // A-07: alta/edición/baja de terminales es gestión de la tienda.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const { id } = await params
    const parsed = await parseBody(req, terminalUpdateSchema)
    if ('error' in parsed) return parsed.error
    const body = parsed.data

    const { data, error } = await auth.supabase
      .from('terminals')
      .update({ name: body.name, description: body.description, is_active: body.is_active })
      .eq('id', id)
      .eq('store_id', auth.storeId)
      .select(TERMINAL_SELECT)
      .single()

    if (error) return internalError('PATCH /api/terminals/[id]', error)
    return NextResponse.json(data)
  } catch (error) {
    return internalError('PATCH /api/terminals/[id] (unhandled)', error)
  }
}

export async function DELETE(req: Request, { params }: { params: Params }) {
  try {
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const { id } = await params

    const { error } = await auth.supabase
      .from('terminals')
      .update({ is_active: false })
      .eq('id', id)
      .eq('store_id', auth.storeId)

    if (error) return internalError('DELETE /api/terminals/[id]', error)
    return NextResponse.json({ success: true })
  } catch (error) {
    return internalError('DELETE /api/terminals/[id] (unhandled)', error)
  }
}
