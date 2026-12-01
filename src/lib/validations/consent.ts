import { z } from 'zod'

/**
 * Forma del body de `POST /api/consent`.
 *
 * - `strict()`: un campo extra (p. ej. `domain` o `ip`) es 400. El dominio sale
 *   del header `Host` y la IP de `x-forwarded-for`; nunca del body.
 * - Las cuatro categorías son obligatorias y booleanas explícitas: el opt-in no
 *   se asume por omisión (fail-closed de consentimiento).
 * - `necessary` debe ser `true`: las cookies necesarias no se pueden rechazar y
 *   el registro refleja esa realidad.
 */
export const consentCategoriesSchema = z
  .object({
    necessary: z.literal(true),
    preferences: z.boolean(),
    analytics: z.boolean(),
    marketing: z.boolean(),
  })
  .strict()

export const cookieConsentSchema = z
  .object({
    consentVersion: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(/^[A-Za-z0-9._-]+$/, 'solo letras, números, punto, guion y guion bajo'),
    categories: consentCategoriesSchema,
  })
  .strict()

export type CookieConsentInput = z.infer<typeof cookieConsentSchema>
export type ConsentCategories = z.infer<typeof consentCategoriesSchema>
