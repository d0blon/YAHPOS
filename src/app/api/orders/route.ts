import { NextResponse } from 'next/server'
import { withAuth, internalError, STAFF_ROLES } from '@/lib/api-utils'
import { roleIn } from '@/lib/constants/roles'
import { orderSchema } from '@/lib/validations/orders'
import { parseBody } from '@/lib/validations/http'
import { orderPatchSchema } from '@/lib/validations/api'
import { createAdminClient } from '@/lib/supabase'

// `subtotal` no existe en la tabla real (42703 verificado 2026-11-25); el resto
// de columnas sí. Se mantiene el orden explícito, nunca `select('*')`.
const ORDER_SELECT = 'id, store_id, user_id, branch_id, total, discount, shipping_cost, service_fee, status, payment_method, payment_status, shipping_type, shipping_address_json, address, fulfillment_status, metadata, sii_document_id, sii_status, folio, created_at'

/** Violación del índice parcial `orders_store_offline_id_unique` (migración 037). */
function isDuplicateOfflineIdError(error: { code?: string; message?: string } | null): boolean {
  return !!error && error.code === '23505' && /offline_id/i.test(error.message ?? '')
}

export async function GET() {
  try {
    const auth = await withAuth()
    if ('error' in auth) return auth.error

    const { supabase, storeId, user } = auth
    // A-03: el staff ve la tienda completa; un `customer` solo sus propios pedidos.
    // Nunca datos de envío (PII) de terceros.
    const isStaff = roleIn(auth.profile?.role, STAFF_ROLES)

    let query = supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (!isStaff) query = query.eq('user_id', user.id)

    const { data, error } = await query

    if (error) {
      return internalError('GET /api/orders', error)
    }

    return NextResponse.json(data ?? [])
  } catch (error) {
    return internalError('GET /api/orders (unhandled)', error)
  }
}

export async function POST(req: Request) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    const parsed = await parseBody(req, orderSchema)
    if ('error' in parsed) return parsed.error

    const {
      total,
      discount,
      shipping, 
      serviceFee, 
      shippingType,
      shippingAddress,
      paymentMethod, 
      status,
      customerRut,
      pointsRedeemed = 0,
      items,
      branchId,
      source = 'pos',
      registerId,
      offlineId,
      documentKind,
      siiSkipReason
    } = parsed.data

    if (!total || !paymentMethod) {
      return NextResponse.json({ error: 'Faltan datos obligatorios (total, paymentMethod)' }, { status: 400 })
    }

    // A-02: crear una orden de POS (que nace `paid`/`delivered`) es una operación
    // de staff. Un `customer` solo puede crear pedidos online y siempre quedan
    // `pending`: no puede auto-marcarse el pago enviando `source: 'pos'`.
    const isStaff = roleIn(auth.profile?.role, STAFF_ROLES)
    if (!isStaff && source === 'pos') {
      return NextResponse.json(
        { error: 'Prohibido: solo el personal puede registrar ventas de POS' },
        { status: 403 }
      )
    }
    const orderSource = isStaff ? source : 'ecommerce'

    // Efectos de la venta (pago, ítems, stock, puntos): la orden la inserta el
    // usuario con RLS (user_id = auth.uid()), pero los efectos privilegiados se
    // escriben con service_role DESPUÉS de la autorización de esta ruta. Con la
    // migración 043 ningún cliente puede escribir products/inventory/payments/
    // order_items/profiles directamente.
    const adminSupabase = createAdminClient()

    // Validar que todos los productos existan ANTES de crear orden/pago -- evita dejar
    // una orden pagada huérfana si algún productId es inválido (ej. IDs del catálogo demo
    // que se filtraron al carrito por error, no numéricos, no existen en esta tienda).
    let realPriceById: Map<string, number> = new Map()

    if (items?.length) {
      const productIds = items.map((i) => i.productId).filter(Boolean)
      if (productIds.length > 0) {
        const { data: existingProducts } = await auth.supabase
          .from('products')
          .select('id, price')
          .eq('store_id', auth.storeId)
          .in('id', productIds)

        const existingIds = new Set((existingProducts || []).map((p) => String(p.id)))
        const missingIds = productIds.filter((id) => !existingIds.has(String(id)))

        if (missingIds.length > 0) {
          return NextResponse.json({ error: `Producto(s) inválido(s): ${missingIds.join(', ')}` }, { status: 400 })
        }

        realPriceById = new Map((existingProducts || []).map((p) => [String(p.id), Number(p.price)]))
      }

      if (orderSource === 'ecommerce') {
        const realSubtotal = items.reduce((sum: number, i) => {
          const price = realPriceById.get(String(i.productId)) ?? 0
          return sum + price * i.quantity
        }, 0)

        // El total no puede ser menor al valor real del carro (sí puede ser mayor por
        // envío/servicio, que hoy siguen calculándose aparte — fuera de alcance de este fix).
        if (total < realSubtotal) {
          console.error('[API /orders] Precio manipulado — total recibido menor al real', { total, realSubtotal })
          return NextResponse.json({ error: 'El total no coincide con el precio real de los productos' }, { status: 400 })
        }
      }
    }

    if (offlineId) {
      const { data: existingOrder } = await auth.supabase
        .from('orders')
        .select(ORDER_SELECT)
        .eq('metadata->>offline_id', offlineId)
        .eq('store_id', auth.storeId)
        .maybeSingle()
      
      if (existingOrder) {
        console.log('[API /orders] Orden duplicada detectada (offlineId=%s), retornando existente', offlineId)
        return NextResponse.json(existingOrder, { status: 200 })
      }
    }

    const { data: settingsData } = await auth.supabase
      .from('settings')
      .select('key, value')
      .eq('store_id', auth.storeId);
    
    const settings: Record<string, string> = {};
    settingsData?.forEach(s => { settings[s.key] = s.value; });

    const loyaltyEnabled = settings.loyalty_enabled === 'true';
    const accumulationRate = parseInt(settings.loyalty_accumulation_rate || '100');
    
    let finalPointsToEarn = 0;
    if (loyaltyEnabled && total > 0) {
      finalPointsToEarn = Math.floor(total / accumulationRate);
    }

    const isEcommerce = orderSource === 'ecommerce'
    
    const { data: order, error: orderError } = await auth.supabase
      .from('orders')
      .insert([{
        user_id: auth.user.id,
        store_id: auth.storeId,
        branch_id: branchId || null,
        total: total,
        discount: discount ?? 0,
        status: status ?? (isEcommerce ? 'pending' : 'completed'),
        address: isEcommerce 
          ? (typeof shippingAddress === 'object' ? shippingAddress?.street : shippingAddress) || 'Envío Online'
          : 'Venta Presencial POS',
        payment_method: paymentMethod,
        payment_status: isEcommerce ? 'pending' : 'paid',
        register_id: registerId ? parseInt(registerId) : null,
        shipping_type: shippingType || (isEcommerce ? 'delivery' : 'pickup'),
        shipping_cost: shipping || 0,
        shipping_address_json: shippingAddress || {},
        fulfillment_status: isEcommerce ? 'pending' : 'delivered',
        service_fee: serviceFee || 0,
        // `no_aplica` (nunca null) distingue al voucher de un DTE pendiente.
        ...(documentKind === 'voucher' ? { sii_status: 'no_aplica' } : {}),
        metadata: {
          offline_id: offlineId || null,
          document_kind: documentKind ?? null,
          sii_skip_reason: siiSkipReason ?? null,
          loyalty: {
            points_earned: finalPointsToEarn,
            points_redeemed: pointsRedeemed || 0,
            accumulation_rate: accumulationRate
          }
        }
      }])
      .select(ORDER_SELECT)
      .single()

    if (orderError) {
      // Carrera entre dos requests con el mismo offline_id: la constraint parcial
      // (migración 037) garantiza una sola fila. Devolvemos la existente, sin
      // re-registrar pago, ítems, stock ni puntos.
      if (offlineId && isDuplicateOfflineIdError(orderError)) {
        const { data: existingOrder } = await auth.supabase
          .from('orders')
          .select(ORDER_SELECT)
          .eq('metadata->>offline_id', offlineId)
          .eq('store_id', auth.storeId)
          .maybeSingle()

        if (existingOrder) {
          console.log('[API /orders] Inserto duplicado por carrera (offlineId=%s), retornando existente', offlineId)
          return NextResponse.json(existingOrder, { status: 200 })
        }
      }
      console.error('[API /orders] Error al crear orden:', orderError)
      return internalError('POST /api/orders (order insert)', orderError)
    }

    // La venta pudo emitir su DTE antes de que existiera esta fila (POS offline que
    // sincroniza después). Se enlaza por el `offline_id`; si la migración 028 todavía
    // no está aplicada el update falla y se registra, sin romper la creación de la orden.
    if (offlineId && documentKind !== 'voucher') {
      const { data: dte } = await auth.supabase
        .from('sii_documents')
        .select('id, folio')
        .eq('store_id', auth.storeId)
        .contains('metadata', { offline_id: offlineId })
        .maybeSingle()

      if (dte) {
        const { error: linkError } = await adminSupabase
          .from('orders')
          .update({ sii_document_id: dte.id, sii_status: 'firmado', folio: dte.folio })
          .eq('id', order.id)
          .eq('store_id', auth.storeId)

        if (linkError) {
          console.error('[API /orders] Orden creada pero sin enlace al DTE:', linkError.message)
        }
      }
    }

    const { error: paymentError } = await adminSupabase
      .from('payments')
      .insert([{
        store_id: auth.storeId,
        order_id: order.id,
        amount: total,
        method: paymentMethod,
        status: isEcommerce ? 'pending' : 'completed',
        paid_at: isEcommerce ? null : new Date().toISOString()
      }])

    if (paymentError) {
      console.error('[API /orders] Error al registrar pago:', paymentError)
    }

    if (items?.length) {
      const orderItems = items.map((item) => ({
        order_id: order.id,
        product_id: item.productId,
        quantity: item.quantity,
        store_id: auth.storeId,
        price: orderSource === 'ecommerce'
          ? (realPriceById.get(String(item.productId)) ?? 0)
          : (item.unitPrice ?? 0),
      }))

      const { error: itemsError } = await adminSupabase.from('order_items').insert(orderItems)
      if (itemsError) {
        return internalError('POST /api/orders (items insert)', itemsError)
      }

      for (const item of items) {
        if (item.productId) {
          if (branchId) {
            const { data: inv } = await adminSupabase
              .from('inventory')
              .select('stock')
              .eq('product_id', item.productId)
              .eq('branch_id', branchId)
              .eq('store_id', auth.storeId)
              .single();
            
            if (inv) {
              const newBranchStock = Math.max(0, (inv.stock || 0) - item.quantity);
              await adminSupabase
                .from('inventory')
                .update({ stock: newBranchStock })
                .eq('product_id', item.productId)
                .eq('branch_id', branchId)
                .eq('store_id', auth.storeId);
            }
          }

          const { data: p } = await auth.supabase.from('products').select('stock').eq('id', item.productId).eq('store_id', auth.storeId).single();
          if (p) {
            const newStock = Math.max(0, (p.stock || 0) - item.quantity);
            await adminSupabase.from('products').update({ stock: newStock }).eq('id', item.productId).eq('store_id', auth.storeId);
          }
        }
      }

      // A-06: los puntos de fidelidad solo los acredita/canjea una venta de POS
      // (el cashier capturó el RUT del cliente). Un pedido online no puede tocar
      // el saldo de un tercero: se acreditará al confirmarse el pago.
      if (isStaff && customerRut && (finalPointsToEarn > 0 || pointsRedeemed > 0)) {
        const cleanedRut = customerRut.replace(/[^0-9kK]/g, '').toUpperCase();
        
        const { data: customerProfile } = await auth.supabase
          .from('profiles')
          .select('id, loyalty_points')
          .eq('rut', cleanedRut)
          .eq('store_id', auth.storeId)
          .maybeSingle();

        if (customerProfile) {
          const currentPoints = customerProfile.loyalty_points || 0;
          const netPointsChange = (finalPointsToEarn || 0) - (pointsRedeemed || 0);
          const newPoints = Math.max(0, currentPoints + netPointsChange);

          await adminSupabase
            .from('profiles')
            .update({ loyalty_points: newPoints })
            .eq('id', customerProfile.id)
            .eq('store_id', auth.storeId);
        }
      }
    }

    return NextResponse.json(order, { status: 201 })
  } catch (err) {
    console.error('[POST /api/orders] Error:', err)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  try {
    // A-02: la transición de estado/pago de una orden es una operación de staff
    // (o del webhook del PSP con service_role). Un `customer` no puede marcar
    // su pedido como `paid` ni tocar pedidos ajenos.
    const auth = await withAuth({ roles: STAFF_ROLES })
    if ('error' in auth) return auth.error

    const parsed = await parseBody(req, orderPatchSchema)
    if ('error' in parsed) return parsed.error
    const { id, status, payment_status, fulfillment_status } = parsed.data

    const { data, error } = await auth.supabase
      .from('orders')
      .update({
        status,
        payment_status,
        fulfillment_status
        // `orders` no tiene updated_at en la base real (verificado 2026-11-25).
      })
      .eq('id', id)
      .eq('store_id', auth.storeId)
      .select(ORDER_SELECT)
      .single()

    if (error) return internalError('PATCH /api/orders', error)

    return NextResponse.json(data)
  } catch (error) {
    return internalError('PATCH /api/orders (unhandled)', error)
  }
}
