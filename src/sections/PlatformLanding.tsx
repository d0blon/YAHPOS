import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CalendarCheck,
  Check,
  FileCheck,
  Headphones,
  Info,
  Landmark,
  Layers,
  Mail,
  MapPin,
  Menu,
  MonitorCheck,
  Package,
  ScanLine,
  ShieldCheck,
  Store,
  UsersRound,
  WifiOff,
} from 'lucide-react'
import { getSupportEmail } from '@/components/layout/supportContact'

const theme = {
  '--lp-bg': '#0B0614',
  '--lp-bg-2': '#12081F',
  '--lp-surface': '#1A1026',
  '--lp-text': '#F8FAFC',
  '--lp-muted': '#B9AEC9',
  '--lp-dim': '#8D7FA3',
  '--lp-border': 'rgba(255,255,255,0.12)',
  '--lp-border-strong': 'rgba(255,255,255,0.20)',
  '--lp-primary': '#7C3AED',
  '--lp-primary-hover': '#8B5CF6',
  '--lp-primary-deep': '#5B21B6',
  '--lp-accent': '#3B82F6',
  '--lp-accent-soft': '#60A5FA',
  '--lp-success': '#34D399',
  '--lp-warning': '#FBBF24',
} as CSSProperties

const primaryButton =
  'inline-flex h-[52px] items-center justify-center gap-2 rounded-xl bg-[var(--lp-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--lp-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lp-accent-soft)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--lp-bg)]'

const secondaryButton =
  'inline-flex h-[52px] items-center justify-center gap-2 rounded-xl border border-[var(--lp-border-strong)] bg-white/[0.06] px-6 text-sm font-semibold text-[var(--lp-text)] transition-colors hover:bg-white/[0.10] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lp-accent-soft)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--lp-bg)]'

const navItems = [
  { label: 'Producto', href: '#producto' },
  { label: 'POS', href: '#pos' },
  { label: 'E-commerce', href: '#ecommerce' },
  { label: 'Facturación', href: '#facturacion' },
  { label: 'Precios', href: '#precios' },
  { label: 'Contacto', href: '#contacto' },
]

const features = [
  {
    id: 'pos',
    icon: ScanLine,
    title: 'POS',
    body: 'Cobra rápido, controla caja, turnos, medios de pago e inventario.',
  },
  {
    id: 'ecommerce',
    icon: Store,
    title: 'Tienda online',
    body: 'Catálogo propio, subdominio y carrito conectado al stock.',
  },
  {
    id: 'facturacion',
    icon: FileCheck,
    title: 'Facturación SII',
    body: 'Boletas, facturas, folios y trazabilidad en un solo flujo.',
  },
  {
    id: 'inventario',
    icon: Boxes,
    title: 'Inventario',
    body: 'Stock por sucursal, alertas de reposición y ajustes simples.',
  },
  {
    id: 'reportes',
    icon: BarChart3,
    title: 'Reportes',
    body: 'Ventas, márgenes, productos más vendidos y cierres de caja.',
  },
  {
    id: 'usuarios',
    icon: UsersRound,
    title: 'Usuarios y roles',
    body: 'Permisos por rol, auditoría y aislamiento por tienda.',
  },
]

const pains = [
  {
    number: '01',
    title: 'Un POS para cobrar',
    body: 'Caja, turnos y medios de pago en una pantalla que no te obliga a pensar.',
  },
  {
    number: '02',
    title: 'Una planilla para el inventario',
    body: 'Stock desactualizado, productos repetidos y reposición a ojo.',
  },
  {
    number: '03',
    title: 'Otra plataforma para la tienda online',
    body: 'Catálogo aparte, carrito aparte y stock que no calza.',
  },
  {
    number: '04',
    title: 'Trámites aparte para facturar',
    body: 'Boletas y facturas en otro sistema, con folios que no conversan.',
  },
]

const steps = [
  {
    number: 'PASO 01',
    title: 'Crea tu cuenta y configura tu tienda.',
    body: 'Defines nombre, sucursal, moneda y quién puede entrar.',
    icon: Store,
  },
  {
    number: 'PASO 02',
    title: 'Carga tu catálogo, precios e inventario.',
    body: 'Puedes partir con tus productos actuales, sin empezar de cero.',
    icon: Package,
  },
  {
    number: 'PASO 03',
    title: 'Vende en mostrador y online, y factura desde el mismo panel.',
    body: 'La boleta sale con el stock y la venta ya registrados.',
    icon: FileCheck,
  },
]

const whyItems = [
  {
    icon: Layers,
    title: 'Multi-tienda real',
    body: 'Cada negocio con su propio espacio, dominio y datos aislados.',
  },
  {
    icon: Landmark,
    title: 'Pensado para Chile',
    body: 'SII, CLP, boleta y factura desde el inicio.',
  },
  {
    icon: WifiOff,
    title: 'Funciona aunque falle la red',
    body: 'Modo offline y sincronización cuando vuelve la conexión.',
  },
  {
    icon: Headphones,
    title: 'Soporte humano',
    body: 'Personas reales, en español, que entienden el comercio local.',
  },
  {
    icon: MonitorCheck,
    title: 'Sin instalaciones raras',
    body: 'Se usa desde el navegador, en el equipo que ya tienes.',
  },
]

const plans = [
  {
    name: 'Austral',
    badge: 'PARA PARTIR',
    price: '$19.990',
    description: 'Para ordenar la caja y el inventario desde el primer día.',
    features: ['POS y caja', 'Inventario y alertas', 'Reportes de venta', '1 usuario'],
    highlighted: false,
  },
  {
    name: 'Archipiélago',
    badge: 'RECOMENDADO',
    price: '$34.990',
    description: 'Para vender en mostrador y online, y facturar desde el mismo panel.',
    features: ['Todo lo de Austral', 'Tienda online con subdominio', 'Facturación SII', '3 usuarios'],
    highlighted: true,
  },
  {
    name: 'Patagonia',
    badge: 'MULTI-SUCURSAL',
    price: '$59.990',
    description: 'Para operar varias sucursales con equipo y datos separados.',
    features: ['Todo lo de Archipiélago', 'Multi-sucursal', 'API y soporte prioritario', 'Usuarios ilimitados'],
    highlighted: false,
  },
]

const faqs = [
  {
    question: '¿Necesito instalar algo?',
    answer:
      'No. YAHPOS! funciona desde el navegador, en tu computador o tablet. No hay que instalar programas ni comprar servidores.',
  },
  {
    question: '¿Sirve para mi almacén o minimarket?',
    answer:
      'Sí. Está pensado para negocios con venta en mostrador, catálogo acotado, boleta diaria y control de stock simple.',
  },
  {
    question: '¿Puedo migrar mi inventario?',
    answer:
      'Sí. Te ayudamos a cargar tu catálogo, precios y stock desde una planilla. No tienes que empezar de cero.',
  },
  {
    question: '¿La boleta electrónica sirve para el SII?',
    answer:
      'El flujo de boleta y factura electrónica está integrado con el SII. La emisión depende de la habilitación de tu empresa y del estado del servicio.',
  },
  {
    question: '¿Qué pasa si se cae internet?',
    answer:
      'El POS puede seguir vendiendo en modo offline y sincroniza cuando vuelve la conexión. La tienda online necesita conexión.',
  },
  {
    question: '¿Puedo probarlo antes de pagar?',
    answer:
      'Sí. Agenda una demo guiada y revisamos tu operación antes de contratar. Sin compromiso.',
  },
]

function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1248px] px-5 md:px-10 ${className}`}>{children}</div>
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--lp-accent-soft)]">
      {children}
    </p>
  )
}

function LandingHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-[var(--lp-border)] bg-[#0B0614]/85 backdrop-blur-xl">
      <Container className="flex h-[78px] items-center justify-between gap-4">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] bg-[var(--lp-primary)]">
            <Store className="h-5 w-5 text-white" aria-hidden="true" />
          </span>
          <span className="font-heading text-[21px] font-bold tracking-[-0.03em] text-[var(--lp-text)]">
            YAHPOS<span className="text-[var(--lp-primary-hover)]">!</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Principal">
          {navItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="text-[13px] font-medium text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-text)]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 sm:flex">
          <Link href="/login" className={secondaryButton + ' h-11 px-4'}>
            Ingresar
          </Link>
          <Link href="/contacto" className={primaryButton + ' h-11 px-4'}>
            Solicitar demo
          </Link>
        </div>

        <details className="group relative sm:hidden">
          <summary
            className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-xl border border-[var(--lp-border)] bg-white/[0.06] text-[var(--lp-text)] [&::-webkit-details-marker]:hidden"
            aria-label="Abrir menú"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </summary>
          <div className="absolute right-0 top-14 w-[min(86vw,320px)] rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-bg-2)] p-4 shadow-2xl">
            <nav className="flex flex-col gap-1" aria-label="Menú móvil">
              {navItems.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--lp-muted)] hover:bg-white/[0.06] hover:text-[var(--lp-text)]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="mt-3 flex flex-col gap-2 border-t border-[var(--lp-border)] pt-3">
              <Link href="/login" className={secondaryButton + ' h-11 w-full'}>
                Ingresar
              </Link>
              <Link href="/contacto" className={primaryButton + ' h-11 w-full'}>
                Solicitar demo
              </Link>
            </div>
          </div>
        </details>
      </Container>
    </header>
  )
}

function DashboardMock({ compact = false }: { compact?: boolean }) {
  const sidebarItems = [
    { icon: BarChart3, label: 'Panel', active: true },
    { icon: ScanLine, label: 'POS' },
    { icon: Package, label: 'Productos' },
    { icon: Boxes, label: 'Inventario' },
    { icon: Store, label: 'Tienda online' },
    { icon: FileCheck, label: 'Facturación' },
    { icon: UsersRound, label: 'Reportes' },
  ]

  return (
    <div
      role="img"
      aria-label="Vista de ejemplo del panel de YAHPOS!"
      className="overflow-hidden rounded-2xl border border-[var(--lp-border-strong)] bg-[#130B1D] shadow-[0_28px_60px_rgba(0,0,0,0.45)]"
    >
      <div className="flex h-8 items-center justify-between gap-3 border-b border-[var(--lp-border)] bg-[#0E0718] px-3">
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#F87171]/60" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#FBBF24]/60" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]/60" />
        </div>
        <div className="hidden h-5 items-center gap-1.5 rounded-md border border-[var(--lp-border)] bg-white/[0.04] px-2 text-[8px] text-[var(--lp-dim)] sm:flex">
          <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
          app.yahpos.cl/panel
        </div>
        <span className="text-[7px] font-bold tracking-[0.12em] text-[var(--lp-dim)]">VISTA DE EJEMPLO</span>
      </div>

      <div className="flex min-h-[420px]">
        <aside className="hidden w-[150px] shrink-0 flex-col gap-1.5 border-r border-[var(--lp-border)] bg-[#100819] p-3 sm:flex">
          <div className="mb-1 flex items-center gap-1.5 px-1">
            <span className="flex h-5 w-5 items-center justify-center rounded bg-[var(--lp-primary)]">
              <Store className="h-3 w-3 text-white" aria-hidden="true" />
            </span>
            <span className="font-heading text-[10px] font-bold text-[var(--lp-text)]">YAHPOS!</span>
          </div>
          {sidebarItems.map((item) => (
            <div
              key={item.label}
              className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-[9px] ${
                item.active ? 'bg-[var(--lp-primary)]/20 text-[var(--lp-text)]' : 'text-[var(--lp-dim)]'
              }`}
            >
              <item.icon
                className={`h-3 w-3 ${item.active ? 'text-[var(--lp-primary-hover)]' : ''}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </div>
          ))}
          <div className="mt-auto flex items-center gap-1.5 border-t border-[var(--lp-border)] pt-2">
            <span className="h-5 w-5 rounded-full border border-[#60A5FA]/40 bg-[#3B82F6]/20" />
            <div className="leading-tight">
              <p className="text-[8px] font-semibold text-[var(--lp-text)]">Camila R.</p>
              <p className="text-[6px] text-[var(--lp-dim)]">Administradora</p>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="leading-tight">
              <p className="font-heading text-[13px] font-semibold text-[var(--lp-text)]">Hola, Camila</p>
              <p className="text-[8px] text-[var(--lp-dim)]">Almacén Los Aromos · Sucursal Centro</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#34D399]/30 bg-[#34D399]/10 px-2 py-1 text-[8px] font-semibold text-[var(--lp-success)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--lp-success)]" />
              Caja abierta
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Ventas de hoy', value: '$248.900', note: '12,4% vs ayer', tone: 'text-[var(--lp-success)]' },
              { label: 'Boletas emitidas', value: '32', note: 'Última: 12:48', tone: 'text-[var(--lp-success)]' },
              { label: 'Stock bajo', value: '4', note: 'Reponer hoy', tone: 'text-[var(--lp-warning)]' },
            ].map((metric) => (
              <div
                key={metric.label}
                className="flex min-w-0 flex-col gap-0.5 rounded-lg border border-[var(--lp-border)] bg-[var(--lp-surface)] p-2.5"
              >
                <p className="truncate text-[7px] text-[var(--lp-dim)]">{metric.label}</p>
                <p className="font-heading text-[16px] font-bold tracking-[-0.03em] text-[var(--lp-text)]">
                  {metric.value}
                </p>
                <p className={`truncate text-[7px] ${metric.tone}`}>{metric.note}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-1 flex-col gap-2 rounded-lg border border-[var(--lp-border)] bg-[var(--lp-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] font-semibold text-[var(--lp-text)]">Ventas de la semana</p>
              <p className="text-[9px] font-semibold text-[var(--lp-success)]">$1.284.500</p>
            </div>
            <div className="flex h-[86px] items-end gap-1.5">
              {[22, 38, 31, 56, 48, 64, 42].map((height, index) => (
                <div key={index} className="flex h-full flex-1 flex-col justify-end gap-1">
                  <div
                    className={`w-full rounded-sm ${
                      index === 5
                        ? 'bg-[var(--lp-accent)]'
                        : 'bg-gradient-to-t from-[var(--lp-primary-deep)] to-[var(--lp-primary-hover)]'
                    }`}
                    style={{ height: `${height}%` }}
                  />
                  <span className="text-center text-[6px] text-[var(--lp-dim)]">
                    {['L', 'M', 'M', 'J', 'V', 'S', 'D'][index]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_150px]">
            <div className="rounded-lg border border-[var(--lp-border)] bg-[var(--lp-surface)] p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[8px] font-semibold text-[var(--lp-text)]">Últimas ventas</p>
                <p className="text-[7px] text-[var(--lp-accent-soft)]">Ver todas</p>
              </div>
              {[
                ['#00124', 'Débito', '$12.480'],
                ['#00123', 'Efectivo', '$8.990'],
                ['#00122', 'Crédito', '$21.350'],
              ].map(([id, method, total]) => (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 border-b border-white/[0.05] py-1 last:border-0"
                >
                  <span className="text-[7px] text-[var(--lp-muted)]">{id}</span>
                  <span className="text-[6px] text-[var(--lp-dim)]">{method}</span>
                  <span className="text-[7px] font-semibold text-[var(--lp-text)]">{total}</span>
                </div>
              ))}
            </div>

            {!compact && (
              <div className="hidden flex-col gap-2 sm:flex">
                <div className="rounded-lg border border-[var(--lp-border)] bg-[var(--lp-surface)] p-2.5">
                  <p className="text-[6px] font-bold tracking-[0.12em] text-[var(--lp-dim)]">ÚLTIMA BOLETA</p>
                  <p className="font-heading text-[15px] font-bold text-[var(--lp-text)]">#00124</p>
                  <p className="text-[6px] text-[var(--lp-dim)]">3 productos · 12:48</p>
                  <p className="mt-1 text-[12px] font-semibold text-[var(--lp-success)]">$12.480</p>
                </div>
                <div className="rounded-lg border border-[#3B82F6]/25 bg-[#3B82F6]/10 p-2.5">
                  <p className="text-[6px] font-bold tracking-[0.12em] text-[var(--lp-accent-soft)]">TIENDA ONLINE</p>
                  <p className="mt-0.5 truncate text-[7px] font-semibold text-[var(--lp-text)]">
                    almacenlosaromos.yahpos.cl
                  </p>
                  <p className="text-[6px] text-[var(--lp-muted)]">Activa · 84 productos</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function PosMock() {
  const products = [
    { name: 'Café', price: '$1.890', icon: Package },
    { name: 'Pan', price: '$990', icon: Boxes },
    { name: 'Leche', price: '$1.250', icon: Store },
    { name: 'Galleta', price: '$650', icon: Package },
  ]

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-heading text-[19px] font-semibold text-[var(--lp-text)]">Cobra en segundos</h3>
          <p className="mt-0.5 text-[11px] text-[var(--lp-muted)]">POS táctil para tablet o computador.</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#34D399]/30 bg-[#34D399]/10 px-2 py-1 text-[7px] font-bold tracking-[0.08em] text-[var(--lp-success)]">
          <span className="h-1 w-1 rounded-full bg-[var(--lp-success)]" />
          CAJA ABIERTA
        </span>
      </div>

      <div className="mt-3 flex-1 rounded-2xl border border-white/20 bg-[#050309] p-2 shadow-xl">
        <div className="flex h-full gap-2 rounded-xl bg-[var(--lp-bg)] p-2.5">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between">
              <p className="font-heading text-[10px] font-semibold text-[var(--lp-text)]">Venta rápida</p>
              <p className="text-[7px] text-[var(--lp-dim)]">Turno tarde</p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {products.map((product) => (
                <div
                  key={product.name}
                  className="flex flex-col gap-1 rounded-lg border border-[var(--lp-border)] bg-[var(--lp-surface)] p-2"
                >
                  <product.icon className="h-3 w-3 text-[var(--lp-primary-hover)]" aria-hidden="true" />
                  <p className="text-[8px] font-semibold text-[var(--lp-text)]">{product.name}</p>
                  <p className="text-[7px] text-[var(--lp-muted)]">{product.price}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="hidden w-[120px] shrink-0 flex-col gap-1.5 border-l border-[var(--lp-border)] pl-2 sm:flex">
            <div className="flex items-center justify-between">
              <p className="text-[8px] font-semibold text-[var(--lp-text)]">Carrito · 3</p>
              <span className="text-[7px] text-[var(--lp-dim)]">×</span>
            </div>
            {[
              ['Café x2', '$3.780'],
              ['Pan x1', '$990'],
              ['Leche x1', '$1.250'],
            ].map(([item, price]) => (
              <div key={item} className="flex justify-between border-b border-white/[0.05] pb-1 text-[7px]">
                <span className="text-[var(--lp-muted)]">{item}</span>
                <span className="text-[var(--lp-text)]">{price}</span>
              </div>
            ))}
            <div className="mt-auto flex items-center justify-between">
              <span className="text-[7px] text-[var(--lp-dim)]">Total</span>
              <span className="font-heading text-[12px] font-bold text-[var(--lp-text)]">$6.020</span>
            </div>
            <div className="flex h-7 items-center justify-center rounded-md bg-[var(--lp-primary)] text-[7px] font-semibold text-white">
              Cobrar $6.020
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function StorefrontMock() {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-surface)] p-5">
      <h3 className="font-heading text-[19px] font-semibold text-[var(--lp-text)]">Tu tienda, tu dominio</h3>
      <p className="mt-0.5 text-[11px] text-[var(--lp-muted)]">Catálogo, carrito y stock conectado al POS.</p>

      <div className="mt-3 flex flex-1 items-center gap-4">
        <div className="mx-auto w-[176px] max-w-full rounded-[22px] border border-white/20 bg-[#050309] p-1.5 shadow-xl">
          <div className="overflow-hidden rounded-[16px] bg-[var(--lp-bg-2)]">
            <div className="flex h-3 items-center justify-center bg-[var(--lp-bg)]">
              <span className="h-1 w-8 rounded-full bg-white/20" />
            </div>
            <div className="flex h-[62px] flex-col justify-end gap-0.5 bg-gradient-to-br from-[var(--lp-primary)] to-[var(--lp-accent)] p-2.5">
              <p className="text-[6px] font-bold tracking-[0.12em] text-white/70">ALMACÉN LOS AROMOS</p>
              <p className="font-heading text-[12px] font-bold leading-[1.05] text-white">
                Lo que necesitas,
                <br />a tu puerta.
              </p>
              <p className="text-[5px] text-white/70">almacenlosaromos.yahpos.cl</p>
            </div>
            <div className="grid grid-cols-3 gap-1.5 p-2">
              {[
                ['Café', '$1.890', 'bg-[#7C3AED]/30'],
                ['Pan', '$990', 'bg-[#F59E0B]/30'],
                ['Leche', '$1.250', 'bg-[#3B82F6]/30'],
              ].map(([name, price, bg]) => (
                <div key={name} className="flex flex-col gap-1">
                  <div className={`h-10 rounded-md border border-white/10 ${bg}`} />
                  <span className="text-[6px] font-semibold text-[var(--lp-text)]">{name}</span>
                  <span className="text-[6px] text-[var(--lp-muted)]">{price}</span>
                </div>
              ))}
            </div>
            <div className="flex h-7 items-center justify-between bg-[var(--lp-primary)] px-2">
              <span className="text-[7px] font-semibold text-white">Ver carrito</span>
              <span className="text-[7px] font-bold text-white">$4.130</span>
            </div>
          </div>
        </div>

        <div className="hidden min-w-0 flex-1 flex-col gap-2.5 sm:flex">
          <p className="font-heading text-[24px] font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--lp-text)]">
            Un catálogo propio, sin depender de otro sistema.
          </p>
          <p className="text-[11px] leading-relaxed text-[var(--lp-muted)]">
            Tu tienda con subdominio, carrito y stock conectado al POS.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-[#3B82F6]/25 bg-[#3B82F6]/10 px-2.5 py-2">
            <Store className="h-3 w-3 text-[var(--lp-accent-soft)]" aria-hidden="true" />
            <span className="truncate text-[8px] text-[var(--lp-text)]">almacenlosaromos.yahpos.cl</span>
          </div>
          <div className="flex items-center gap-1.5 text-[9px] text-[var(--lp-text)]">
            <Check className="h-3 w-3 text-[var(--lp-success)]" aria-hidden="true" />
            Stock sincronizado con el POS
          </div>
        </div>
      </div>
    </div>
  )
}

function FeatureCard({ feature }: { feature: (typeof features)[number] }) {
  return (
    <article
      id={feature.id}
      className="group flex min-h-[240px] scroll-mt-28 flex-col rounded-2xl border border-[var(--lp-border)] bg-[var(--lp-surface)] p-7 transition-colors hover:border-[#A78BFA]/50"
    >
      <span className="flex h-[46px] w-[46px] items-center justify-center rounded-xl border border-[#A78BFA]/20 bg-[var(--lp-primary)]/15">
        <feature.icon className="h-[22px] w-[22px] text-[var(--lp-primary-hover)]" aria-hidden="true" />
      </span>
      <h3 className="mt-4 font-heading text-[20px] font-semibold text-[var(--lp-text)]">{feature.title}</h3>
      <p className="mt-2 flex-1 text-[14px] leading-relaxed text-[var(--lp-muted)]">{feature.body}</p>
      <Link
        href="/contacto"
        className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--lp-primary-hover)] hover:text-[var(--lp-accent-soft)]"
      >
        Ver más
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </article>
  )
}

function PricingCard({ plan }: { plan: (typeof plans)[number] }) {
  return (
    <article
      className={`flex min-h-[432px] flex-col rounded-2xl p-[30px] ${
        plan.highlighted
          ? 'border border-[var(--lp-primary)] bg-[linear-gradient(180deg,#2A1640_0%,#170D24_100%)]'
          : 'border border-[var(--lp-border)] bg-[var(--lp-surface)]'
      }`}
    >
      <span
        className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[10px] font-bold tracking-[0.14em] ${
          plan.highlighted ? 'bg-[var(--lp-primary)] text-white' : 'bg-white/[0.06] text-[var(--lp-muted)]'
        }`}
      >
        {plan.badge}
      </span>

      <h3 className="mt-4 font-heading text-[24px] font-semibold text-[var(--lp-text)]">{plan.name}</h3>
      <div className="mt-2 flex items-end gap-1">
        <span className="font-heading text-[38px] font-bold leading-none tracking-[-0.04em] text-[var(--lp-text)]">
          {plan.price}
        </span>
        <span className="pb-1 text-[12px] text-[var(--lp-dim)]">/mes</span>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-[var(--lp-muted)]">{plan.description}</p>

      <div className="mt-6 flex flex-1 flex-col gap-2.5">
        {plan.features.map((feature) => (
          <div key={feature} className="flex items-center gap-2.5">
            <Check
              className={`h-3.5 w-3.5 shrink-0 ${
                plan.highlighted ? 'text-[var(--lp-primary-hover)]' : 'text-[var(--lp-accent-soft)]'
              }`}
              aria-hidden="true"
            />
            <span className="text-[13px] text-[var(--lp-text)]">{feature}</span>
          </div>
        ))}
      </div>

      <Link
        href="/registro"
        className={`mt-7 inline-flex h-12 items-center justify-center rounded-xl text-sm font-semibold transition-colors ${
          plan.highlighted
            ? 'bg-[var(--lp-primary)] text-white hover:bg-[var(--lp-primary-hover)]'
            : 'border border-[var(--lp-border-strong)] bg-white/[0.06] text-[var(--lp-text)] hover:bg-white/[0.10]'
        }`}
      >
        Elegir plan
      </Link>
    </article>
  )
}

export default function PlatformLanding() {
  const supportEmail = getSupportEmail()

  return (
    <div
      style={theme}
      className="landing-dark min-h-screen bg-[var(--lp-bg)] font-sans text-[var(--lp-text)] selection:bg-[var(--lp-primary)] selection:text-white"
    >
      <LandingHeader />

      <main>
        {/* Hero */}
        <section
          className="relative overflow-hidden"
          style={{
            background:
              'radial-gradient(ellipse at 88% 6%, #2B1148 0%, #12081F 58%, #0B0614 100%)',
          }}
        >
          <Container className="grid gap-14 py-16 lg:grid-cols-[minmax(0,514px)_minmax(0,1fr)] lg:items-center lg:py-20">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--lp-primary-hover)]" />
                <Eyebrow>POS · E-commerce · Facturación SII</Eyebrow>
              </div>

              <h1 className="mt-5 max-w-[514px] font-heading text-[44px] font-bold leading-[0.98] tracking-[-0.05em] text-[var(--lp-text)] sm:text-[56px] lg:text-[68px]">
                Todo tu comercio,
                <br />
                en un solo sistema.
              </h1>

              <p className="mt-6 max-w-[492px] text-[17px] leading-[1.55] text-[var(--lp-muted)]">
                Punto de venta, tienda online y facturación electrónica para negocios chilenos que quieren
                vender más y operar sin fricción.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/contacto" className={primaryButton}>
                  Solicitar una demo
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href="#precios" className={secondaryButton}>
                  Ver planes
                </Link>
              </div>

              <div className="mt-5 flex items-center gap-2">
                <MonitorCheck className="h-4 w-4 text-[var(--lp-success)]" aria-hidden="true" />
                <span className="text-[12px] text-[var(--lp-dim)]">
                  Se usa desde el navegador. Sin instalaciones.
                </span>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-[678px] lg:mx-0">
              <DashboardMock />
              <div className="absolute -bottom-6 -left-3 hidden w-[260px] rounded-[13px] border border-[#34D399]/35 bg-[#1A1026]/95 p-3.5 shadow-2xl backdrop-blur sm:block">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#34D399]/30 bg-[#34D399]/10">
                    <Check className="h-3 w-3 text-[var(--lp-success)]" aria-hidden="true" />
                  </span>
                  <p className="text-[11px] font-semibold text-[var(--lp-text)]">Boleta electrónica emitida</p>
                </div>
                <p className="mt-1.5 text-[10px] text-[var(--lp-muted)]">Folio #00124 · enviada al SII</p>
                <p className="mt-1 font-heading text-[18px] font-bold text-[var(--lp-text)]">$12.480</p>
              </div>
            </div>
          </Container>
        </section>

        {/* Trust bar */}
        <section className="border-y border-[var(--lp-border)] bg-[#0E0718]">
          <Container className="grid grid-cols-2 gap-4 py-5 md:grid-cols-4">
            {[
              { icon: MapPin, label: 'Hecho en Chile' },
              { icon: ShieldCheck, label: 'Datos aislados por tienda' },
              { icon: Headphones, label: 'Soporte local' },
              { icon: FileCheck, label: 'Facturación SII' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-center gap-2">
                <item.icon className="h-4 w-4 text-[var(--lp-accent-soft)]" aria-hidden="true" />
                <span className="text-center text-[12px] font-medium text-[var(--lp-muted)]">{item.label}</span>
              </div>
            ))}
          </Container>
        </section>

        {/* Problem */}
        <section
          id="problema"
          className="scroll-mt-24 border-b border-[var(--lp-border)] bg-[var(--lp-bg-2)] py-20 lg:py-24"
        >
          <Container className="grid gap-12 lg:grid-cols-[470px_1fr]">
            <div>
              <Eyebrow>El problema</Eyebrow>
              <h2 className="mt-4 max-w-[470px] font-heading text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[52px]">
                ¿Cuántos sistemas usas para vender?
              </h2>
              <p className="mt-5 max-w-[430px] text-[15px] leading-[1.6] text-[var(--lp-muted)]">
                El problema no es vender. Es tener que saltar entre cuatro lugares para saber cuánto
                vendiste, qué falta en stock y qué boletas emitiste.
              </p>
              <div className="mt-6 h-0.5 w-16 bg-[var(--lp-primary)]" />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              {pains.map((pain) => (
                <article
                  key={pain.number}
                  className="flex min-h-[150px] flex-col rounded-[14px] border border-[var(--lp-border)] bg-[var(--lp-surface)] p-[22px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold tracking-[0.12em] text-[var(--lp-primary-hover)]">
                      {pain.number}
                    </span>
                    <span className="h-px w-3.5 bg-[var(--lp-dim)]" />
                  </div>
                  <h3 className="mt-3 font-heading text-[19px] font-semibold leading-[1.15] text-[var(--lp-text)]">
                    {pain.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-[1.5] text-[var(--lp-muted)]">{pain.body}</p>
                </article>
              ))}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[#7C3AED]/25 bg-[#7C3AED]/10 px-[22px] py-[18px] sm:col-span-2">
                <p className="font-heading text-[19px] font-semibold text-[var(--lp-text)]">
                  YAHPOS! une todo en un solo lugar.
                </p>
                <ArrowRight className="h-5 w-5 shrink-0 text-[var(--lp-primary-hover)]" aria-hidden="true" />
              </div>
            </div>
          </Container>
        </section>

        {/* Product */}
        <section id="producto" className="scroll-mt-24 py-20 lg:py-24">
          <Container>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Eyebrow>Producto</Eyebrow>
                <h2 className="mt-4 max-w-[690px] font-heading text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[52px]">
                  Seis herramientas. Una sola operación.
                </h2>
              </div>
              <p className="max-w-[340px] text-[15px] leading-[1.6] text-[var(--lp-muted)]">
                Todo comparte la misma base: vendes en mostrador, actualizas el stock y emites la boleta
                sin volver a escribir los datos.
              </p>
            </div>

            <div className="mt-11 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {features.map((feature) => (
                <FeatureCard key={feature.title} feature={feature} />
              ))}
            </div>
          </Container>
        </section>

        {/* How it works */}
        <section
          id="como-funciona"
          className="scroll-mt-24 border-y border-[var(--lp-border)] bg-[var(--lp-bg-2)] py-20 lg:py-24"
        >
          <Container>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Eyebrow>Cómo funciona</Eyebrow>
                <h2 className="mt-4 max-w-[680px] font-heading text-[40px] font-bold leading-[1.03] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[50px]">
                  De la caja al SII, sin saltar de sistema.
                </h2>
              </div>
              <p className="max-w-[300px] text-[15px] leading-[1.6] text-[var(--lp-muted)]">
                Tres pasos para partir. Sin migraciones eternas ni capacitación de una semana.
              </p>
            </div>

            <div className="mt-11 grid gap-7 md:grid-cols-3">
              {steps.map((step) => (
                <div key={step.number} className="border-t border-[var(--lp-border-strong)] pt-6">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold tracking-[0.16em] text-[var(--lp-primary-hover)]">
                      {step.number}
                    </span>
                    <step.icon className="h-[18px] w-[18px] text-[var(--lp-dim)]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-heading text-[24px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--lp-text)]">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-[14px] leading-[1.55] text-[var(--lp-muted)]">{step.body}</p>
                </div>
              ))}
            </div>
          </Container>
        </section>

        {/* Why */}
        <section id="por-que" className="scroll-mt-24 py-20 lg:py-24">
          <Container className="grid gap-12 lg:grid-cols-[420px_1fr]">
            <div>
              <Eyebrow>Por qué YAHPOS!</Eyebrow>
              <h2 className="mt-4 max-w-[420px] font-heading text-[38px] font-bold leading-[1.04] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[48px]">
                Hecho para operar en Chile, no para verse bonito en un pitch.
              </h2>
              <p className="mt-5 max-w-[400px] text-[15px] leading-[1.6] text-[var(--lp-muted)]">
                Un sistema de comercio tiene que aguantar el día real: fila en la caja, cambio de turno,
                boleta que no imprime y internet que se cae.
              </p>
              <div className="mt-6 flex items-center gap-2.5 rounded-xl border border-[#3B82F6]/20 bg-[#3B82F6]/10 px-[18px] py-4">
                <Info className="h-3.5 w-3.5 shrink-0 text-[var(--lp-accent-soft)]" aria-hidden="true" />
                <p className="text-[12px] leading-[1.45] text-[var(--lp-text)]">
                  La demo se hace con tus propios productos, no con un catálogo de mentira.
                </p>
              </div>
            </div>

            <div className="flex flex-col">
              {whyItems.map((item) => (
                <div
                  key={item.title}
                  className="flex gap-4 border-b border-[var(--lp-border)] py-[22px] first:pt-0 last:border-0"
                >
                  <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-[#A78BFA]/20 bg-[#7C3AED]/10">
                    <item.icon className="h-[18px] w-[18px] text-[var(--lp-primary-hover)]" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-heading text-[19px] font-semibold text-[var(--lp-text)]">{item.title}</h3>
                    <p className="mt-1 text-[13px] leading-[1.5] text-[var(--lp-muted)]">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </Container>
        </section>

        {/* Showcase */}
        <section
          id="asi-se-ve"
          className="scroll-mt-24 border-y border-[var(--lp-border)] py-20 lg:py-24"
          style={{ background: 'linear-gradient(180deg, #0B0614 0%, #170C26 55%, #0B0614 100%)' }}
        >
          <Container>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Eyebrow>Así se ve</Eyebrow>
                <h2 className="mt-4 max-w-[680px] font-heading text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[52px]">
                  Todo el negocio a la vista.
                </h2>
              </div>
              <p className="max-w-[340px] text-[15px] leading-[1.6] text-[var(--lp-muted)]">
                El panel, la caja y la tienda comparten la misma información. Sin exportar planillas ni
                cuadrar dos veces.
              </p>
            </div>

            <div className="mt-11 grid gap-5 lg:grid-cols-[1.65fr_1fr]">
              <div>
                <div className="mb-4">
                  <h3 className="font-heading text-[22px] font-semibold text-[var(--lp-text)]">
                    Todo el negocio a la vista
                  </h3>
                  <p className="mt-1 text-[13px] text-[var(--lp-muted)]">
                    Ventas del día, stock bajo y última boleta en el mismo panel.
                  </p>
                </div>
                <DashboardMock compact />
              </div>

              <div className="grid gap-5">
                <PosMock />
                <StorefrontMock />
              </div>
            </div>
          </Container>
        </section>

        {/* Pricing */}
        <section
          id="precios"
          className="scroll-mt-24 border-b border-[var(--lp-border)] bg-[var(--lp-bg-2)] py-20 lg:py-24"
        >
          <Container>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Eyebrow>Planes</Eyebrow>
                <h2 className="mt-4 font-heading text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[52px]">
                  Planes claros, sin letra chica.
                </h2>
              </div>
              <div className="max-w-[310px]">
                <p className="text-[13px] font-semibold text-[var(--lp-text)]">Precios mensuales en CLP.</p>
                <p className="mt-1 text-[12px] leading-[1.5] text-[var(--lp-dim)]">
                  Tres niveles según el tamaño y la operación de tu comercio.
                </p>
              </div>
            </div>

            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              {plans.map((plan) => (
                <PricingCard key={plan.name} plan={plan} />
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-3 rounded-xl border border-[var(--lp-border)] bg-white/[0.03] px-[22px] py-[18px] sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] text-[var(--lp-muted)]">
                ¿No sabes cuál elegir? Revisamos tu operación y te recomendamos uno.
              </p>
              <a href={`mailto:${supportEmail}`} className="text-[13px] font-semibold text-[var(--lp-accent-soft)]">
                {supportEmail}
              </a>
            </div>
          </Container>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-24 py-20 lg:py-24">
          <Container className="grid gap-12 lg:grid-cols-[390px_1fr]">
            <div>
              <Eyebrow>Preguntas frecuentes</Eyebrow>
              <h2 className="mt-4 max-w-[390px] font-heading text-[36px] font-bold leading-[1.04] tracking-[-0.04em] text-[var(--lp-text)] sm:text-[46px]">
                Lo que conviene saber antes de cambiar.
              </h2>
              <p className="mt-5 max-w-[350px] text-[14px] leading-[1.6] text-[var(--lp-muted)]">
                Si tu pregunta no está acá, escríbenos. Respondemos personas, no bots.
              </p>
              <a
                href={`mailto:${supportEmail}`}
                className="mt-5 inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--lp-text)]"
              >
                <Mail className="h-4 w-4 text-[var(--lp-primary-hover)]" aria-hidden="true" />
                {supportEmail}
              </a>
            </div>

            <div>
              {faqs.map((faq, index) => (
                <details
                  key={faq.question}
                  open={index === 0}
                  className="group border-b border-[var(--lp-border)] py-[18px] first:pt-0"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[15px] font-semibold text-[var(--lp-text)] [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <span className="text-[18px] leading-none text-[var(--lp-dim)] transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-2.5 max-w-[760px] text-[14px] leading-[1.6] text-[var(--lp-muted)]">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </Container>
        </section>

        {/* Final CTA */}
        <section
          id="contacto"
          className="scroll-mt-24 border-t border-[var(--lp-border)] py-20 lg:py-24"
          style={{ background: 'linear-gradient(120deg, #2A1250 0%, #12081F 52%, #0B0614 100%)' }}
        >
          <Container className="flex flex-col gap-10 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-[720px]">
              <Eyebrow>Da el siguiente paso</Eyebrow>
              <h2 className="mt-4 font-heading text-[44px] font-bold leading-[0.99] tracking-[-0.05em] text-[var(--lp-text)] sm:text-[56px] lg:text-[66px]">
                El futuro de tu comercio empieza hoy.
              </h2>
              <p className="mt-5 max-w-[570px] text-[16px] leading-[1.55] text-[var(--lp-muted)]">
                Solicita una demo y te mostramos cómo se vería tu tienda, tu caja y tu facturación.
              </p>
            </div>

            <div className="w-full max-w-[382px]">
              <p className="text-[14px] leading-[1.55] text-[var(--lp-muted)]">
                Una conversación de 20 minutos, en español. Sin compromiso y con tus propios productos.
              </p>
              <div className="mt-5 flex flex-col gap-3">
                <Link href="/contacto" className={primaryButton}>
                  Solicitar demo
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a href={`mailto:${supportEmail}`} className={secondaryButton}>
                  Hablar con nosotros
                  <Mail className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-[var(--lp-success)]" aria-hidden="true" />
                <span className="text-[12px] text-[var(--lp-dim)]">
                  Te respondemos con una persona del equipo.
                </span>
              </div>
            </div>
          </Container>
        </section>
      </main>

      <footer className="border-t border-[var(--lp-border)] bg-[#08040F]">
        <Container className="py-14">
          <div className="flex flex-col gap-10 lg:flex-row lg:justify-between">
            <div className="max-w-[380px]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-[34px] w-[34px] items-center justify-center rounded-[9px] bg-[var(--lp-primary)]">
                  <Store className="h-[18px] w-[18px] text-white" aria-hidden="true" />
                </span>
                <span className="font-heading text-[19px] font-bold tracking-[-0.03em] text-[var(--lp-text)]">
                  YAHPOS<span className="text-[var(--lp-primary-hover)]">!</span>
                </span>
              </div>
              <p className="mt-4 max-w-[340px] text-[13px] leading-[1.55] text-[var(--lp-muted)]">
                Comercio inteligente desde el sur. POS, tienda online y facturación SII para negocios
                chilenos.
              </p>
            </div>

            <nav className="flex flex-wrap items-center gap-x-7 gap-y-3" aria-label="Pie de página">
              {['Producto', 'Precios', 'Contacto', 'Privacidad', 'Términos', 'Ayuda'].map((label) => (
                <Link
                  key={label}
                  href={
                    label === 'Producto'
                      ? '#producto'
                      : label === 'Precios'
                        ? '#precios'
                        : label === 'Contacto'
                          ? '#contacto'
                          : label === 'Privacidad'
                            ? '/privacidad'
                            : label === 'Términos'
                              ? '/terminos'
                              : '/contacto'
                  }
                  className="text-[12px] font-medium text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-text)]"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="mt-10 flex flex-col gap-4 border-t border-[var(--lp-border)] pt-7 text-[11px] text-[var(--lp-dim)] md:flex-row md:items-center md:justify-between">
            <p>© {new Date().getFullYear()} YAHPOS! Todos los derechos reservados.</p>
            <div className="flex flex-wrap items-center gap-5">
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex items-center gap-1.5 hover:text-[var(--lp-muted)]"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {supportEmail}
              </a>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Hecho en Chile
              </span>
            </div>
          </div>
        </Container>
      </footer>
    </div>
  )
}
