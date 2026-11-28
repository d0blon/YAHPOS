'use server'

import { z } from 'zod'
import { createAdminClient, createClient } from '@/lib/supabase'
import { pesosPositivos } from '@/lib/validations/dinero'
import { revalidatePath } from 'next/cache'
import { verifyDeveloperRole } from './_shared'

/**
 * Actualiza el plan y estado de facturación de un negocio específico.
 */
export async function updateStoreBillingAction(storeId: string, data: { tier?: string, next_payment_date?: string | null, payment_status?: string }) {
  const authClient = await createClient()
  try {
    await verifyDeveloperRole(authClient)
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error de servidor' }
  }

  const supabase = createAdminClient()
  
  const { error } = await supabase
    .from('stores')
    .update(data)
    .eq('id', storeId)

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath('/developer')
  return { success: true }
}

/**
 * Obtiene estadísticas financieras detalladas del administrador.
 */
export async function getFinancialStatsAction() {
  try {
    const authClient = await createClient()
    await verifyDeveloperRole(authClient)

    const supabase = createAdminClient()
    const { data: transactions, error } = await supabase
      .from('admin_finances')
      .select('amount, type, created_at')
      .order('created_at', { ascending: true })

    if (error) throw error

    const income = (transactions || [])
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + Number(t.amount), 0)
    
    const expense = (transactions || [])
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + Number(t.amount), 0)

    // Agrupar por mes para gráficos futuros
    const monthlyData: Record<string, { income: number, expense: number }> = {}
    transactions?.forEach(t => {
      const month = new Date(t.created_at).toLocaleString('es-CL', { month: 'short' })
      if (!monthlyData[month]) monthlyData[month] = { income: 0, expense: 0 }
      if (t.type === 'income') monthlyData[month].income += Number(t.amount)
      else monthlyData[month].expense += Number(t.amount)
    })

    return {
      income,
      expense,
      profit: income - expense,
      monthlyData: Object.entries(monthlyData).map(([name, data]) => ({ name, ...data })),
      simulated: (transactions || []).length === 0
    }
  } catch (err) {
    console.error("Error in financial stats:", err)
    return { income: 0, expense: 0, profit: 0, monthlyData: [], error: true }
  }
}

/**
 * Contrato de `admin_finances.amount` (ADR-012): pesos chilenos, entero y
 * estrictamente positivo — el signo vive en `type`. Se valida antes de tocar la
 * DB: un insert con centavos, cero o negativo deja una fila que
 * `getFinancialStatsAction` suma como un CLP que no existe.
 */
const adminExpenseSchema = z.object({
  amount: pesosPositivos,
  description: z
    .string()
    .trim()
    .min(1, 'La descripción es obligatoria')
    .max(500, 'La descripción no puede superar 500 caracteres')
})

/**
 * Registra un gasto administrativo (ej. infraestructura, APIs).
 */
export async function recordAdminExpenseAction(data: { amount: number, description: string }) {
  try {
    const authClient = await createClient()
    await verifyDeveloperRole(authClient)

    // Validar antes de insertar: el cliente puede mandar centavos, negativos,
    // NaN o 1e30 aunque el tipo declare `number`; el error debe ser de
    // validación (400), no el 500 de un CHECK de la DB.
    const parsed = adminExpenseSchema.safeParse(data)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }
    }

    const supabase = createAdminClient()
    const { error } = await supabase.from('admin_finances').insert({
      amount: parsed.data.amount,
      type: 'expense',
      description: parsed.data.description
    })

    if (error) throw error
    
    revalidatePath('/developer')
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error de servidor' }
  }
}
