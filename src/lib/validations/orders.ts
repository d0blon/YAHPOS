import { z } from 'zod';
import { validateRut } from '@/lib/utils';
import { pesos, pesosPositivos } from './dinero';

export const documentKindSchema = z.enum(['dte', 'voucher']);

export const siiSkipReasonSchema = z.enum([
  'voucher_method',
  'terminal_dte',
  'business_no_sii',
  'blocked_terminal',
  'sii',
]);

export const orderItemSchema = z.object({
  productId: z.string().min(1, 'ID de producto inválido'),
  quantity: z.number().int().positive('La cantidad debe ser al menos 1'),
  price: pesosPositivos.optional(),
  unitPrice: pesosPositivos.optional(),
}).strict();

export const orderSchema = z.object({
  userId: z.string().uuid('ID de usuario inválido').optional(),
  // Todo monto de la orden es CLP entero: el total cobrado y su descuento deben
  // poder reproducirse peso a peso en el DTE (sin centavos ni restos flotantes).
  total: pesos,
  subtotal: pesos.optional(),
  discount: pesos.optional(),
  shipping: pesos.optional(),
  serviceFee: pesos.optional(),
  shippingType: z.string().optional(),
  shippingAddress: z.union([
    z.string(),
    z.object({
      fullName: z.string().optional(),
      email: z.string().email().optional().or(z.literal('')),
      phone: z.string().optional(),
      street: z.string().optional(),
      number: z.string().optional(),
      apartment: z.string().optional(),
      commune: z.string().optional(),
      city: z.string().optional(),
    })
  ]).optional(),
  paymentMethod: z.string().min(1, 'El método de pago es obligatorio'),
  status: z.string().optional().default('pending'),
  customerRut: z.string().optional().refine((val) => !val || validateRut(val), {
    message: 'RUT inválido (Dígito verificador incorrecto)'
  }),
  pointsToEarn: z.number().nonnegative().optional(),
  pointsRedeemed: z.number().nonnegative().optional(),
  items: z.array(orderItemSchema).min(1, 'La orden debe tener al menos un producto'),
  branchId: z.string().uuid('ID de sucursal inválido').optional(),
  source: z.enum(['pos', 'ecommerce']).default('pos'),
  registerId: z.string().optional(),
  offlineId: z.string().optional(),
  /** Tipo de documento decidido en el POS. `voucher` ⇒ nunca se emite DTE. */
  documentKind: documentKindSchema.optional(),
  siiSkipReason: siiSkipReasonSchema.optional(),
}).strict();

export type OrderInput = z.infer<typeof orderSchema>;
