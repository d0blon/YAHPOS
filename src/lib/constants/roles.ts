/**
 * Roles unificados para YAHPOS!
 * Evita la duplicidad de nomenclatura (ej. 'cajero' vs 'cashier').
 *
 * Fuente única de verdad de roles: enum canónico, etiquetas visibles y
 * normalización. Los componentes deben importar ROLE_LABELS / roleLabel desde
 * aquí en vez de declarar sus propios mapas de roles.
 */
export enum AppRole {
  OWNER = 'owner',           // Dueño del negocio (Merchant)
  ADMIN = 'admin',           // Administrador de tienda
  MANAGER = 'manager',       // Encargado de turno
  CASHIER = 'cashier',       // Cajero/Operador
  WAREHOUSE = 'warehouse',   // Bodega/Preparación de pedidos
  DEVELOPER = 'developer',   // Acceso total sistema (SaaS Admin)
  CUSTOMER = 'customer'      // Cliente final
}

/**
 * Roles que puede asignar el panel de personal. Nunca incluir owner/developer/
 * superadmin: esos se otorgan solo desde el developer console.
 * Debe coincidir con la lista de roles del formulario de /admin/personal.
 */
export const ASSIGNABLE_STAFF_ROLES = ['admin', 'manager', 'cashier', 'warehouse'] as const

/** Roles con permiso para gestionar personal. */
export const STAFF_MANAGEMENT_ROLES = ['owner', 'admin', 'developer'] as const

/** Roles que pueden operar el motor DTE desde el POS (emitir, sincronizar, consultar folios). */
export const SII_OPERATION_ROLES = ['owner', 'admin', 'manager', 'cashier', 'developer'] as const

/** Roles que pueden cambiar configuración SII, certificados, CAF o modo de emisión. */
export const SII_MANAGEMENT_ROLES = ['owner', 'admin', 'developer'] as const

/** Chequeo de rol en servidor. Nunca confiar en `user_metadata.role`. */
export function roleIn(role: string | null | undefined, allowed: readonly string[]): boolean {
  if (!role) return false
  const normalized = role.toLowerCase()
  return allowed.some((candidate) => candidate.toLowerCase() === normalized)
}

/**
 * Etiquetas visibles por rol. El `Record<AppRole, string>` obliga en
 * compilación a cubrir todos los roles del enum, incluido `warehouse` (Bodega).
 *
 * Copy decidido: `cashier` se muestra como 'Cajero' en todo el producto
 * (la única pantalla que decía 'Colaborador' era el UserDropdown y quedó
 * unificada a esta fuente).
 */
export const ROLE_LABELS: Record<AppRole, string> = {
  [AppRole.OWNER]: 'Dueño',
  [AppRole.ADMIN]: 'Administrador',
  [AppRole.MANAGER]: 'Encargado',
  [AppRole.CASHIER]: 'Cajero',
  [AppRole.WAREHOUSE]: 'Bodega',
  [AppRole.DEVELOPER]: 'Desarrollador',
  [AppRole.CUSTOMER]: 'Cliente'
};

/**
 * Normaliza un rol de la base de datos (incluye alias legacy) al rol canónico.
 *
 * Devuelve `null` si el rol no se reconoce: no se asume CUSTOMER, porque eso
 * convertiría cualquier valor desconocido en "cliente" en vez de no coincidir
 * con ningún permiso (fail-closed). Para mostrar en UI usar `roleLabel()`.
 */
export function normalizeRole(role: string | null | undefined): AppRole | null {
  const r = role?.trim().toLowerCase();
  if (!r) return null;
  if (r === 'cajero' || r === 'cashier') return AppRole.CASHIER;
  if (r === 'owner' || r === 'merchant') return AppRole.OWNER;
  if (r === 'admin') return AppRole.ADMIN;
  if (r === 'manager' || r === 'encargado') return AppRole.MANAGER;
  if (r === 'warehouse' || r === 'bodega' || r === 'bodeguero') return AppRole.WAREHOUSE;
  if (r === 'developer' || r === 'dev') return AppRole.DEVELOPER;
  if (r === 'customer' || r === 'cliente') return AppRole.CUSTOMER;
  return null;
}

/**
 * Etiqueta visible para cualquier valor de rol, venga o no de la DB.
 *
 * - Rol conocido (o alias legacy) → etiqueta canónica de ROLE_LABELS.
 * - Rol desconocido (p. ej. valores legacy 'employee' o 'picker' que la DB
 *   todavía acepta) → el string original, nunca una etiqueta que mienta
 *   diciendo "Cliente".
 * - Sin rol → etiqueta de cliente.
 */
export function roleLabel(role: string | null | undefined): string {
  const normalized = normalizeRole(role);
  if (normalized) return ROLE_LABELS[normalized];
  return role?.trim() || ROLE_LABELS[AppRole.CUSTOMER];
}
