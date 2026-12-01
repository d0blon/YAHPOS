import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { headers } from 'next/headers'
import Link from 'next/link'
import {
  Building2,
  Database,
  Target,
  Cookie,
  Share2,
  Globe,
  Clock,
  UserCheck,
  Baby,
  Lock,
  History,
  Mail,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { LegalTable } from '@/components/legal/LegalTable'
import { CookiePreferencesLink } from '@/components/consent/CookiePreferencesLink'

export const metadata: Metadata = {
  title: 'Política de Privacidad | YAHPOS!',
  description:
    'Qué datos personales tratamos, para qué, con qué base legal, por cuánto tiempo los conservamos, con quién los compartimos y cómo ejercer sus derechos.',
}

const linkClass = 'font-bold text-brand-primary underline-offset-4 hover:underline'

function Mono({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-gray-900/5 px-1.5 py-0.5 font-mono text-[0.85em] text-gray-800 dark:bg-white/10 dark:text-gray-200">
      {children}
    </code>
  )
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-bold text-gray-900 dark:text-gray-200">{children}</strong>
}

function PendingMarker() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
      <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      [COMPLETAR ANTES DE PUBLICAR]
    </span>
  )
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary/5">
          <Icon className="h-5 w-5 text-brand-primary" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-black uppercase italic tracking-tight">{title}</h2>
      </div>
      {children}
    </section>
  )
}

function SubHeading({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-sm font-black uppercase tracking-[0.18em] text-brand-primary">{children}</h3>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <blockquote className="border-l-2 border-brand-primary/40 pl-4 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
      {children}
    </blockquote>
  )
}

const documentDataBase: { label: string; value?: ReactNode }[] = [
  { label: 'Domicilio legal', value: <PendingMarker /> },
  {
    label: 'Correo de privacidad',
    value: (
      <a className={linkClass} href="mailto:privacidad@yahpos.com">
        privacidad@yahpos.com
      </a>
    ),
  },
  {
    label: 'Correo de contacto general',
    value: (
      <a className={linkClass} href="mailto:contacto@yahpos.com">
        contacto@yahpos.com
      </a>
    ),
  },
  { label: 'Encargado de la plataforma', value: <>YAHPOS! Tech</> },
]

const dataRows: ReactNode[][] = [
  [
    <Strong key="d-ident">Identificación</Strong>,
    'Nombre, apellido, RUT',
    'Usted los entrega al registrarse o al comprar',
  ],
  [
    <Strong key="d-contact">Contacto</Strong>,
    'Correo electrónico, teléfono, dirección de despacho y de facturación',
    'Usted los entrega al registrarse o al comprar',
  ],
  [
    <Strong key="d-account">Cuenta</Strong>,
    'Correo de acceso, contraseña (almacenada como hash por el proveedor de autenticación, nunca en texto plano), rol y tienda asociada',
    'Se generan al crear la cuenta',
  ],
  [
    <Strong key="d-transactions">Transacciones</Strong>,
    'Productos comprados, montos, descuentos, medio de pago, estado del pedido, número de seguimiento',
    'Se generan al comprar',
  ],
  [
    <Strong key="d-tax">Tributarios</Strong>,
    'RUT, razón social, giro y dirección del receptor cuando se emite documento tributario',
    'Usted los entrega o se derivan de la compra',
  ],
  [
    <Strong key="d-loyalty">Fidelización</Strong>,
    'Puntos acumulados y canjeados',
    'Se generan al comprar',
  ],
  [
    <Strong key="d-pos">Operación de punto de venta</Strong>,
    'Ventas, movimientos de caja, registro de auditoría de acciones del personal',
    'Se generan al operar el POS',
  ],
  [
    <Strong key="d-tech">Técnicos</Strong>,
    'Dirección IP, tipo de navegador, fecha y hora del request, registros de error',
    'Se generan automáticamente al usar el sitio',
  ],
]

const purposeRows: ReactNode[][] = [
  [
    'Crear y administrar su cuenta, autenticarlo y mantener su sesión',
    'Identificación, contacto, cuenta',
    'Ejecución del contrato (términos de uso) y su consentimiento al registrarse',
  ],
  [
    'Procesar y despachar sus pedidos, incluido el seguimiento',
    'Identificación, contacto, transacciones',
    'Ejecución del contrato',
  ],
  [
    'Procesar el pago y prevenir fraude en la transacción',
    'Transacciones',
    'Ejecución del contrato e interés legítimo en prevenir fraude',
  ],
  [
    'Emitir documentos tributarios electrónicos y cumplir obligaciones ante el SII',
    'Tributarios, transacciones',
    'Obligación legal (Código Tributario y normativa del SII)',
  ],
  [
    'Administrar el programa de fidelización',
    'Identificación, fidelización',
    'Ejecución del contrato',
  ],
  [
    'Atender consultas, reclamos y solicitudes de derechos',
    'Identificación, contacto',
    'Obligación legal y su consentimiento',
  ],
  [
    'Operar el punto de venta (ventas presenciales, caja, auditoría)',
    'Operación de POS',
    'Ejecución del contrato y obligación legal de registro',
  ],
  [
    'Mantener la seguridad del servicio: rate limiting, detección de abuso, diagnóstico de errores',
    'Técnicos',
    'Interés legítimo en proteger el servicio y a los usuarios',
  ],
  [
    'Enviarle comunicaciones comerciales (solo si lo autoriza)',
    'Contacto',
    'Su consentimiento, revocable en cualquier momento',
  ],
]

const recipientRows: ReactNode[][] = [
  [
    <Strong key="r-supabase">Supabase</Strong>,
    'Encargado',
    'Cuenta, credenciales, datos de la tienda y transacciones',
    'Autenticación y base de datos',
  ],
  [
    <Strong key="r-vercel">Vercel</Strong>,
    'Encargado',
    'Logs técnicos del request',
    'Hosting y entrega del sitio',
  ],
  [
    <span key="r-gateways">
      <Strong>Pasarelas de pago</Strong>
      <span className="mt-1 block text-xs font-medium text-gray-500">
        MercadoPago · Transbank Webpay · Tuu
      </span>
    </span>,
    'Responsables independientes',
    'Datos de la transacción y del medio de pago',
    'Procesar el pago',
  ],
  [
    <Strong key="r-blumi">Blumi</Strong>,
    'Encargado',
    'Datos del emisor y del documento tributario',
    'Emisión de documentos electrónicos ante el SII',
  ],
  [
    <Strong key="r-sii">SII</Strong>,
    'Organismo público',
    'Documentos tributarios electrónicos',
    'Obligación legal',
  ],
  [
    <Strong key="r-upstash">Upstash</Strong>,
    'Encargado',
    'Dirección IP y contador de requests',
    'Limitar abuso del servicio (rate limiting)',
  ],
]

const retentionRows: ReactNode[][] = [
  [
    'Cuenta y perfil',
    'Mientras la cuenta esté activa',
    'Es lo que permite prestar el servicio',
  ],
  [
    'Órdenes, pagos y documentos tributarios',
    <span key="ret-tax">
      <Strong>6 años</Strong> desde el vencimiento del plazo para pagar los impuestos
      correspondientes
    </span>,
    'Obligación tributaria: artículos 17 y 200 del Código Tributario y artículo 58 del DL 825. Puede ser mayor si hay un período cuya revisión no esté prescrita',
  ],
  [
    'Puntos de fidelización',
    'Mientras la cuenta esté activa',
    'Se pierden al eliminar la cuenta',
  ],
  [
    'Registro de auditoría del POS',
    'Mientras la cuenta de la tienda esté activa',
    'Trazabilidad de operaciones',
  ],
  [
    'Datos técnicos y logs',
    'Durante el tiempo necesario para seguridad y diagnóstico',
    'Se conservan en el proveedor de hosting, no en la base de datos de la aplicación',
  ],
  [
    'Carrito y estado de sesión en el navegador',
    'Hasta cerrar sesión o borrar los datos del sitio',
    'Viven en su dispositivo, no en nuestros servidores',
  ],
]

const securityRows: ReactNode[][] = [
  ['TLS/HTTPS en producción', 'Todo el tráfico entre su navegador y el servidor'],
  [
    <span key="s-cookies">
      Cookies <Mono>Secure</Mono> y <Mono>SameSite=Lax</Mono>
    </span>,
    'Evitan la interceptación y el envío cruzado de la sesión',
  ],
  [
    'Política de seguridad de contenido (CSP) con nonce por request',
    'Reduce el impacto de una inyección de scripts',
  ],
  [
    'Row Level Security en la base de datos',
    'Impide que una tienda o un usuario lea datos de otro',
  ],
  [
    'Contraseñas almacenadas como hash por el proveedor de autenticación',
    'Nunca se guardan en texto plano',
  ],
  [
    'Cifrado AES-256-GCM de las credenciales del SII',
    'Protege las llaves de firma de documentos tributarios',
  ],
  [
    <span key="s-pin">
      PIN de supervisor del POS almacenado como hash bcrypt y validado dentro de la base (
      <Mono>stores.supervisor_pin_hash</Mono>)
    </span>,
    'El PIN nunca viaja al navegador ni se guarda en texto plano',
  ],
  [
    'Cifrado AES-256-CBC con derivación scrypt del secreto maestro y validación TOTP (Authy)',
    'Protege el acceso a las operaciones privilegiadas de la plataforma',
  ],
  [
    'Limitación de tasa (rate limiting) en endpoints críticos',
    'Frena ataques de fuerza bruta y abuso',
  ],
  ['Registro de auditoría local en el POS', 'Trazabilidad de las operaciones del personal'],
]

const versionRows: ReactNode[][] = [
  [
    '1.0',
    '2026-12-01',
    'Versión inicial. Reemplaza el texto genérico anterior, que no informaba base legal, plazos de conservación, destinatarios ni procedimiento de derechos',
  ],
]

export default async function PrivacidadPage() {
  const headersList = await headers()
  const storeId = headersList.get('x-store-id')
  const storeName = headersList.get('x-store-name')
  const isStore = Boolean(storeId)

  const documentData = [
    {
      label: 'Responsable del tratamiento',
      value: isStore ? (
        <>
          <Strong>{storeName || 'el comercio'}</Strong> — RUT <PendingMarker />
        </>
      ) : (
        <>
          <Strong>YAHPOS!</Strong> — Rodrigo Alejandro Nuñez Chaura, RUT 21.012.281-8
        </>
      ),
    },
    ...documentDataBase,
  ]

  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-20 dark:bg-gray-950">
      <div className="mx-auto max-w-4xl px-6">
        <div className="mb-16 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-primary/10 px-4 py-2 text-xs font-black uppercase tracking-widest text-brand-primary">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Legal &amp; Transparencia
          </div>
          <h1 className="mb-4 text-5xl font-black uppercase italic tracking-tighter">
            Política de <span className="text-brand-primary">Privacidad</span>
          </h1>
          <p className="mx-auto max-w-2xl font-medium text-gray-500">
            Versión 1.0 — 1 de diciembre de 2026. Qué datos tratamos, con qué base legal, por cuánto
            tiempo, con quién los compartimos y cómo ejercer sus derechos.
          </p>
        </div>

        <div className="glass-card space-y-12 p-10">
          <dl className="grid gap-4 rounded-2xl border border-gray-200 p-6 text-sm dark:border-gray-800 sm:grid-cols-2">
            {documentData.map(({ label, value }) => (
              <div key={label} className="space-y-1">
                <dt className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                  {label}
                </dt>
                <dd className="leading-relaxed text-gray-700 dark:text-gray-300">{value}</dd>
              </div>
            ))}
          </dl>

          <p className="border-l-2 border-brand-primary/40 pl-4 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            <Strong>Estado de este documento:</Strong> texto listo para publicación, salvo el
            domicilio legal marcado <Mono>[COMPLETAR]</Mono>. Los datos técnicos (qué se guarda, dónde
            y por cuánto tiempo) están verificados contra el código; el respaldo consta en el anexo
            interno de inventario de cookies y almacenamiento.
          </p>

          <Section icon={Building2} title="1. Quién es el responsable">
            {isStore ? (
              <>
                <p className="leading-relaxed text-gray-600 dark:text-gray-400">
                  El responsable del tratamiento de sus datos personales es{' '}
                  <Strong>{storeName || 'el comercio'}</Strong>, RUT <PendingMarker />, que opera esta
                  tienda.
                </p>
                <p className="leading-relaxed text-gray-600 dark:text-gray-400">
                  La plataforma tecnológica es provista por <Strong>YAHPOS! Tech</Strong>, que actúa
                  como <Strong>encargado del tratamiento</Strong>: trata los datos por cuenta y orden
                  del responsable, solo para operar el servicio y bajo obligación de confidencialidad.
                </p>
              </>
            ) : (
              <>
                <p className="leading-relaxed text-gray-600 dark:text-gray-400">
                  El responsable del tratamiento de sus datos personales es <Strong>YAHPOS!</Strong>{' '}
                  (Rodrigo Alejandro Nuñez Chaura, RUT 21.012.281-8), que opera la plataforma.
                </p>
                <p className="leading-relaxed text-gray-600 dark:text-gray-400">
                  Las tiendas que usan YAHPOS! son responsables de los datos de sus propios clientes.
                  YAHPOS! actúa como <Strong>encargado del tratamiento</Strong>: trata esos datos por
                  cuenta y orden de cada tienda, solo para operar el servicio y bajo obligación de
                  confidencialidad.
                </p>
                <Note>
                  <Strong>Si usted está comprando en una tienda de la plataforma</Strong>, el
                  responsable es el comercio dueño de esa tienda. Cada tienda tiene su propio RUT y su
                  propia política de privacidad en su subdominio.
                </Note>
              </>
            )}
          </Section>

          <Section icon={Database} title="2. Qué datos tratamos">
            <LegalTable
              label="Categorías de datos, datos concretos y su origen"
              head={['Categoría', 'Datos concretos', 'De dónde salen']}
              rows={dataRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>No tratamos datos sensibles</Strong> en el sentido del artículo 2 de la Ley
              19.628 (salud, origen racial, opiniones políticas, creencias religiosas, vida sexual).
              Tampoco tratamos datos de menores de edad de forma consciente (ver sección 9).
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>No almacenamos datos de tarjetas.</Strong> El pago se procesa en el sitio de la
              pasarela correspondiente; nosotros recibimos únicamente el resultado de la transacción
              (aprobada, rechazada, monto y número de operación).
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Vales de comida (JUNAEB, Pluxe, Edenred):</Strong> se registran solo como{' '}
              <Strong>medio de pago</Strong> en la venta. No se captura ni almacena la identidad del
              beneficiario, el número del vale ni ningún dato del programa social. Una venta con
              vale, además, no genera documento tributario electrónico.
            </p>
          </Section>

          <Section icon={Target} title="3. Para qué usamos sus datos y con qué fundamento">
            <LegalTable
              label="Finalidades del tratamiento, datos que usan y fundamento legal"
              head={['Finalidad', 'Datos que usa', 'Fundamento legal']}
              rows={purposeRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>
                No usamos sus datos para perfilamiento publicitario ni los cedemos a terceros con
                fines de marketing.
              </Strong>{' '}
              No hay cesión de datos a anunciantes porque el sitio no tiene publicidad de terceros.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Puede oponerse en cualquier momento al uso de sus datos con fines de publicidad,
              investigación de mercado o encuestas, conforme al artículo 3 de la Ley 19.628.
            </p>
          </Section>

          <Section icon={Cookie} title="4. Cookies y almacenamiento en el navegador">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Usamos solo cookies y almacenamiento estrictamente necesarios para sostener la sesión y
              la operación de la tienda.{' '}
              <Strong>No hay analítica, publicidad ni rastreadores de terceros.</Strong>
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              El inventario completo —nombre de cada cookie, finalidad, duración y tercero— está en
              la{' '}
              <Link className={linkClass} href="/politica-de-cookies">
                Política de Cookies
              </Link>
              . No lo repetimos acá para que exista una sola fuente de verdad que se actualice en un
              solo lugar.
            </p>
            <CookiePreferencesLink
              label="Preferencias de cookies"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-150 px-4 py-2 text-xs font-black uppercase tracking-widest text-foreground transition-colors hover:bg-surface-200"
            />
          </Section>

          <Section icon={Share2} title="5. Con quién compartimos los datos">
            <LegalTable
              label="Destinatarios de datos, su rol, qué reciben y para qué"
              head={['Destinatario', 'Rol', 'Qué recibe', 'Para qué']}
              rows={recipientRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>No vendemos, arrendamos ni cedemos datos personales a terceros.</Strong> Solo
              compartimos lo necesario para cada finalidad, con proveedores que tienen obligaciones
              contractuales de confidencialidad y seguridad.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Cuando usted paga, la pasarela trata sus datos como responsable independiente, bajo su
              propia política de privacidad. Le recomendamos leerla.
            </p>
          </Section>

          <Section icon={Globe} title="6. Transferencias internacionales">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Los proveedores de infraestructura (Supabase, Vercel, Upstash) pueden almacenar y
              procesar datos fuera de Chile. La transferencia es necesaria para prestar el servicio y
              usted la consiente al usar el sitio.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              La Ley 21.719, cuando entre en vigencia el <Strong>15 de octubre de 2027</Strong>,
              exigirá formalizar estas transferencias con garantías contractuales adecuadas y, en
              ciertos casos, autorización del titular. Antes de esa fecha esta sección deberá
              actualizarse con el detalle de cada proveedor, el país de destino y el instrumento
              contractual aplicable.
            </p>
          </Section>

          <Section icon={Clock} title="7. Por cuánto tiempo conservamos los datos">
            <LegalTable
              label="Plazos de conservación de cada categoría de dato"
              head={['Dato', 'Plazo', 'Por qué']}
              rows={retentionRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Al eliminar su cuenta suprimimos o anonimizamos sus datos personales, salvo aquellos que
              debamos conservar por obligación legal (los tributarios, por el plazo de la tabla). Los
              datos que deban conservarse quedan <Strong>bloqueados</Strong>: no se usan para ninguna
              otra finalidad.
            </p>
          </Section>

          <Section icon={UserCheck} title="8. Sus derechos">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Usted puede ejercer en cualquier momento:
            </p>
            <ul className="list-disc space-y-2 pl-6 text-sm text-gray-600 marker:text-brand-primary/60 dark:text-gray-400">
              <li>
                <Strong>Acceso</Strong>: saber qué datos suyos tratamos, para qué y a quién se los
                hemos comunicado.
              </li>
              <li>
                <Strong>Rectificación</Strong>: corregir datos inexactos, incompletos o
                desactualizados.
              </li>
              <li>
                <Strong>Cancelación o supresión</Strong>: pedir la eliminación de sus datos cuando no
                exista fundamento legal para conservarlos o hayan caducado.
              </li>
              <li>
                <Strong>Oposición</Strong>: pedir que no usemos sus datos para determinadas
                finalidades, en particular publicidad, investigación de mercado o encuestas.
              </li>
              <li>
                <Strong>Bloqueo</Strong>: pedir la suspensión temporal del tratamiento cuando la
                exactitud de los datos sea dudosa y no corresponda cancelarlos.
              </li>
            </ul>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Estos derechos están reconocidos hoy por la Ley 19.628. Desde el{' '}
              <Strong>15 de octubre de 2027</Strong>, la Ley 21.719 agregará el derecho a la{' '}
              <Strong>portabilidad</Strong> y a la{' '}
              <Strong>oposición a decisiones basadas únicamente en tratamiento automatizado</Strong>,
              además de crear la Agencia de Protección de Datos Personales ante la cual podrá
              reclamar.
            </p>

            <SubHeading>Cómo ejercerlos</SubHeading>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Escríbanos a{' '}
              <a className={linkClass} href="mailto:privacidad@yahpos.com">
                privacidad@yahpos.com
              </a>{' '}
              indicando:
            </p>
            <ol className="list-decimal space-y-2 pl-6 text-sm text-gray-600 marker:font-bold marker:text-brand-primary/60 dark:text-gray-400">
              <li>Nombre completo y RUT.</li>
              <li>El derecho que desea ejercer.</li>
              <li>Los datos o el tratamiento al que se refiere.</li>
              <li>Un medio para responderle.</li>
            </ol>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Podemos pedirle que acredite su identidad para evitar que un tercero acceda a sus
              datos. Nuestro plazo objetivo de respuesta es de <Strong>15 días hábiles</Strong> desde
              que recibimos la solicitud completa.
            </p>

            <SubHeading>Dónde reclamar</SubHeading>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Mientras la Ley 21.719 no esté vigente, no existe una agencia administrativa ante la
              cual reclamar: las controversias se resuelven ante los tribunales de justicia. Desde el{' '}
              <Strong>15 de octubre de 2027</Strong> podrá presentar su reclamo ante la{' '}
              <Strong>Agencia de Protección de Datos Personales</Strong>.
            </p>
          </Section>

          <Section icon={Baby} title="9. Menores de edad">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              El sitio no está dirigido a menores de 14 años y no recopilamos conscientemente sus
              datos. Si detectamos que se creó una cuenta con datos de un menor sin autorización de su
              representante legal, la eliminaremos. Si usted detecta ese caso, escríbanos a{' '}
              <a className={linkClass} href="mailto:privacidad@yahpos.com">
                privacidad@yahpos.com
              </a>
              .
            </p>
          </Section>

          <Section icon={Lock} title="10. Seguridad">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Aplicamos medidas técnicas y organizativas proporcionales al riesgo:
            </p>
            <LegalTable
              label="Medidas de seguridad y qué protege cada una"
              head={['Medida', 'Qué protege']}
              rows={securityRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Ningún sistema es invulnerable. Si ocurre una brecha que afecte sus datos personales, se
              lo comunicaremos y adoptaremos las medidas de contención. La Ley 21.719, desde el
              15-10-2027, fijará plazos y formalidades específicas para esa notificación.
            </p>
          </Section>

          <Section icon={History} title="11. Cambios a esta política">
            <LegalTable
              label="Historial de versiones de esta política"
              head={['Versión', 'Fecha', 'Cambio']}
              rows={versionRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Cada cambio de contenido sube la versión y queda registrado en esta tabla. Si el cambio
              afecta finalidades o fundamentos legales, se comunicará por correo a los usuarios
              registrados antes de que entre en vigencia.
            </p>
          </Section>

          <Section icon={Mail} title="12. Contacto">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <a className={linkClass} href="mailto:privacidad@yahpos.com">
                privacidad@yahpos.com
              </a>{' '}
              — derechos, consultas y reclamos sobre datos personales.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <a className={linkClass} href="mailto:contacto@yahpos.com">
                contacto@yahpos.com
              </a>{' '}
              — consultas generales y comerciales.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Ver también la{' '}
              <Link className={linkClass} href="/politica-de-cookies">
                Política de Cookies
              </Link>{' '}
              y los{' '}
              <Link className={linkClass} href="/terminos">
                Términos y Condiciones
              </Link>
              .
            </p>
          </Section>

          <div className="flex flex-col items-center justify-between gap-6 border-t border-gray-100 pt-8 dark:border-gray-800 md:flex-row">
            <div className="flex items-center gap-2 text-sm font-bold text-gray-400">
              <Mail className="h-4 w-4" aria-hidden="true" />
              <a className="hover:text-brand-primary" href="mailto:privacidad@yahpos.com">
                privacidad@yahpos.com
              </a>
            </div>
            <nav
              aria-label="Documentos legales"
              className="flex flex-wrap items-center justify-center gap-4 text-[10px] font-black uppercase tracking-widest"
            >
              <Link className="text-gray-400 transition-colors hover:text-brand-primary" href="/terminos">
                Términos
              </Link>
              <Link className="text-brand-primary" href="/privacidad" aria-current="page">
                Privacidad
              </Link>
              <Link
                className="text-gray-400 transition-colors hover:text-brand-primary"
                href="/politica-de-cookies"
              >
                Cookies
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </div>
  )
}
