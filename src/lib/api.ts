import { getRootOrigin } from '@/lib/config/root-origin';
import type { Branch, Product } from '@/types';

interface CreateOrderInput {
  userId?: string
  items: { productId: string; quantity: number; price: number }[]
  subtotal: number
  shipping: number
  serviceFee: number
  total: number
  paymentMethod: string
  shippingType: string
  shippingAddress: {
    fullName: string
    email: string
    phone: string
    street: string
    number: string
    apartment: string
    commune: string
    city: string
  }
}

interface WebpayTransactionInput {
  orderId: string
  amount: number
  returnUrl: string
}

// ─── API Base ─────────────────────────────────────────────────────────────────
const getBaseUrl = () => {
  if (typeof window !== 'undefined') return ''; // Browser utilizes relative URL
  try {
    return getRootOrigin();
  } catch {
    return '';
  }
};

export const API_BASE_URL = `${getBaseUrl()}/api`;

export async function apiFetch(path: string, init?: RequestInit, origin?: string) {
  // `origin` permite a un Server Component preservar el host de la tienda: sin él
  // las llamadas SSR usan NEXT_PUBLIC_ROOT_ORIGIN y /api/products responde
  // "Tienda no encontrada" porque el host raíz no resuelve tenant.
  const baseUrl = origin ? `${origin.replace(/\/+$/, '')}/api` : API_BASE_URL;
  const url = `${baseUrl}${path}`;
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...init?.headers,
      },
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Error API - Status ${res.status}`);
    }

    if (res.status === 204) return null;
    return await res.json();
  } catch (error) {
    const safePath = path.split('?')[0];
    console.error(`[apiFetch] Error en ${safePath}:`, error);
    throw error;
  }
}

// ─── Products ─────────────────────────────────────────────────────────────────
export async function getProducts(branchId?: string, category?: string, search?: string, origin?: string): Promise<Product[]> {
  try {
    const params = new URLSearchParams();
    if (branchId) params.set('branch_id', branchId);
    if (category) params.set('category', category);
    if (search) params.set('search', search);
    const qs = params.toString();
    const data = await apiFetch(`/products${qs ? `?${qs}` : ''}`, undefined, origin);
    return Array.isArray(data) ? data : (data?.products ?? []);
  } catch (err) {
    console.error('[getProducts] Error al obtener productos de Supabase:', err);
    throw err;
  }
}

export async function getProductsByGroup(
  group: string,
  subcategory?: string,
  origin?: string
): Promise<Product[]> {
  try {
    const params = new URLSearchParams({ group });
    if (subcategory) params.set('subcategory', subcategory);
    const data = await apiFetch(`/products?${params.toString()}`, undefined, origin);
    return Array.isArray(data) ? data : (data?.products ?? []);
  } catch (err) {
    console.error('[getProductsByGroup] Error al obtener productos del grupo:', err);
    throw err;
  }
}

export async function getProductBySlug(slug: string, origin?: string): Promise<Product | null> {
  try {
    return await apiFetch(`/products?slug=${encodeURIComponent(slug)}`, undefined, origin);
  } catch (err) {
    console.warn(`[getProductBySlug] Error al obtener producto con slug ${slug}:`, err);
    return null;
  }
}

export async function getBranches(): Promise<Branch[]> {
  try {
    return await apiFetch('/branches');
  } catch (err) {
    console.warn('[getBranches] Error buscando sucursales:', err);
    return [];
  }
}

// ─── Orders ───────────────────────────────────────────────────────────────────
export async function createOrder(orderData: CreateOrderInput) {
  return await apiFetch('/orders', {
    method: 'POST',
    body: JSON.stringify(orderData),
  });
}

// ─── Payments ─────────────────────────────────────────────────────────────────
export async function createWebpayTransaction(data: WebpayTransactionInput) {
  return await apiFetch('/payments/webpay/create', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ─── DTE / SII ────────────────────────────────────────────────────────────────
export async function generateElectronicBoleta(data: unknown) {
  return await apiFetch('/sii', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ─── Customers / CRM ──────────────────────────────────────────────────────────
export async function getCustomerByRut(rut: string) {
  try {
    const data = await apiFetch(`/customers?rut=${encodeURIComponent(rut)}`);
    return data;
  } catch (err) {
    console.warn('[getCustomerByRut] Error buscando cliente:', err);
    return null;
  }
}
