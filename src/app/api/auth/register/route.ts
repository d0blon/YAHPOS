import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase'
import { cleanRut } from '@/lib/utils'
import { internalError } from '@/lib/api-utils'
import { parseBody } from '@/lib/validations/http'
import { registerSchema } from '@/lib/validations/api'

/**
 * A-06: registro público.
 *
 * Lo que NO se hace acá (y antes sí):
 *  - buscar un perfil existente por RUT (el RUT no es secreto: va en cada boleta);
 *  - borrar el perfil de otro `auth.uid` que tenga ese RUT;
 *  - transferir `loyalty_points` de ese perfil al usuario nuevo.
 *
 * Un cliente nacido en el POS conserva su perfil y sus puntos. La consolidación
 * de cuentas, si alguna vez se necesita, exige verificación de email/OTP.
 */
export async function POST(req: Request) {
  try {
    const supabase = await createClient()
    const parsed = await parseBody(req, registerSchema)
    if ('error' in parsed) return parsed.error
    const { email, password, firstName, lastName, phone, rut, acceptMarketing } = parsed.data

    const cleanedRut = cleanRut(rut)

    // Resolver la tienda desde el Host, igual que hace el middleware. NUNCA desde un
    // header del cliente: x-store-id es falsificable y acá se escribe con admin client.
    const host = (req.headers.get('host') || '').toLowerCase()
    const { data: store } = host
      ? await supabase.rpc('get_store_by_domain', { p_host: host }).maybeSingle()
      : { data: null }
    const storeId = (store as { id?: string } | null)?.id ?? null

    if (!storeId) {
      return NextResponse.json({ error: 'No se pudo resolver la tienda desde el dominio' }, { status: 400 })
    }

    // 1. Crear el usuario en Supabase Auth.
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
          phone,
          rut: cleanedRut
        }
      }
    })

    if (authError) {
      // No se reenvía el mensaje de GoTrue: permite enumerar emails/RUT.
      console.error('[Register] signUp error:', authError.message)
      return NextResponse.json({ error: 'No se pudo completar el registro' }, { status: 400 })
    }
    if (!authData.user) {
      return NextResponse.json({ error: 'No se pudo completar el registro' }, { status: 400 })
    }

    // 2. Completar el perfil que ya creó `handle_new_user`. Los puntos arrancan
    //    en 0: no se importan de un perfil ajeno sin prueba de propiedad.
    const adminSupabase = createAdminClient()
    const { data: profile, error: profileError } = await adminSupabase
      .from('profiles')
      .upsert({
        id: authData.user.id,
        email: email?.toLowerCase().trim(),
        first_name: firstName?.trim() || null,
        last_name: lastName?.trim() || null,
        phone: phone ?? null,
        rut: cleanedRut,
        role: 'customer',
        loyalty_points: 0,
        is_full_account: true,
        store_id: storeId,
        accepts_marketing: acceptMarketing ?? true,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' })
      .select('id, email, first_name, last_name, phone, rut, role, loyalty_points, is_full_account, created_at, updated_at')
      .single()

    if (profileError) {
      console.error('[Register] profile sync error:', profileError.message)
      return internalError('POST /api/auth/register (profile)', profileError, 'No se pudo completar el registro')
    }

    // 3. Asociar con la tienda resuelta desde el dominio.
    const { error: membershipError } = await supabase
      .from('user_stores')
      .upsert({
        user_id: authData.user.id,
        store_id: storeId,
        role: 'customer',
        is_active: true
      }, { onConflict: 'user_id,store_id' })

    if (membershipError) {
      console.error('[Register] membership error:', membershipError.message)
    }

    return NextResponse.json({
      success: true,
      user: {
        id: authData.user.id,
        email: authData.user.email,
        firstName: profile?.first_name || firstName,
        lastName: profile?.last_name || lastName,
        phone: profile?.phone || phone,
        rut: profile?.rut || cleanedRut,
        role: 'customer',
        loyaltyPoints: 0,
        isFullAccount: true,
        createdAt: profile?.created_at || new Date().toISOString(),
        updatedAt: profile?.updated_at || new Date().toISOString()
      }
    })
  } catch (err: unknown) {
    return internalError('POST /api/auth/register', err, 'No se pudo completar el registro')
  }
}
