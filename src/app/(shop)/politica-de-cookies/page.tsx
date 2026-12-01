import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import {
  Cookie,
  Scale,
  ListChecks,
  Layers,
  Database,
  HardDrive,
  RefreshCw,
  Globe,
  Trash2,
  ToggleRight,
  History,
  Mail,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { LegalTable } from '@/components/legal/LegalTable'
import { CookiePreferencesLink } from '@/components/consent/CookiePreferencesLink'

export const metadata: Metadata = {
  title: 'Política de Cookies y Tecnologías Similares | YAHPOS!',
  description:
    'Inventario completo de las cookies y del almacenamiento local que usa el sitio: finalidad, duración, emisor y atributos. Sin analítica, publicidad ni rastreadores de terceros.',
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

const documentData: { label: string; value: ReactNode }[] = [
  { label: 'Responsable del sitio', value: <>Austral Market SpA — RUT 21012281-8</> },
  { label: 'Domicilio legal', value: <PendingMarker /> },
  {
    label: 'Correo de privacidad',
    value: (
      <a className={linkClass} href="mailto:privacidad@yahpos.cl">
        privacidad@yahpos.cl
      </a>
    ),
  },
  {
    label: 'Correo de contacto general',
    value: (
      <a className={linkClass} href="mailto:contacto@yahpos.cl">
        contacto@yahpos.cl
      </a>
    ),
  },
  {
    label: 'Plataforma tecnológica',
    value: <>YAHPOS! Tech (proveedor, actúa como encargado del tratamiento)</>,
  },
]

const legalFrameworkRows: ReactNode[][] = [
  [
    <Strong key="ley19628">Ley 19.628</Strong>,
    <span key="estado19628" className="font-bold text-gray-900 dark:text-gray-200">Vigente</span>,
    'Regla general: el tratamiento de datos personales requiere consentimiento del titular o autorización legal, y solo puede hacerse para las finalidades permitidas por el ordenamiento',
  ],
  [
    <Strong key="ley21719">Ley 21.719</Strong>,
    <span key="estado21719">
      <Strong>No vigente.</Strong> Publicada el 13-12-2024; su vigencia fue postergada al{' '}
      <Strong>15 de octubre de 2027</Strong> por la <Strong>Ley 21.855</Strong> (Diario Oficial
      23-11-2026)
    </span>,
    'Cuando entre en vigencia reemplazará el régimen de la Ley 19.628 y exigirá consentimiento previo, inequívoco y revocable, entre otras obligaciones',
  ],
  [
    <Strong key="ley19496">Ley 19.496</Strong>,
    'Vigente',
    'Deber de información veraz y oportuna al consumidor en el comercio electrónico',
  ],
]

const categoryRows: ReactNode[][] = [
  [
    <Strong key="cat-necessary">Estrictamente necesarias</Strong>,
    <Strong key="usa-necessary">Sí</Strong>,
    'No',
    'Sostienen el inicio de sesión y la operación de la tienda. Sin ellas el sitio no funciona',
  ],
  [
    <Strong key="cat-preferences">Preferencias</Strong>,
    <Strong key="usa-preferences">Sí</Strong>,
    'No (se activan por acción del usuario)',
    'Tema visual, correo recordado, configuración de impresora. Solo se escriben cuando el usuario las elige',
  ],
  [
    <Strong key="cat-analytics">Analítica / medición</Strong>,
    <Strong key="usa-analytics">No</Strong>,
    'Sí, cuando exista',
    'No hay ninguna implementada',
  ],
  [
    <Strong key="cat-ads">Publicidad / marketing</Strong>,
    <Strong key="usa-ads">No</Strong>,
    'Sí, cuando exista',
    'No hay ninguna implementada',
  ],
  [
    <Strong key="cat-social">Redes sociales / contenido embebido</Strong>,
    <Strong key="usa-social">No</Strong>,
    'Sí, cuando exista',
    'No hay iframes de terceros en el sitio público',
  ],
]

const cookieRows: ReactNode[][] = [
  [
    <Mono key="cookie-auth">sb-&lt;ref&gt;-auth-token</Mono>,
    <span key="purpose-auth">
      Mantener la sesión iniciada. Contiene el token de acceso (JWT), el token de refresco y los
      metadatos de la sesión que el servidor necesita para autenticar cada request
    </span>,
    <span key="duration-auth">
      Hasta <Strong>400 días</Strong> (<Mono>Max-Age</Mono> = 34.560.000 s). El token de acceso que
      contiene dura 1 hora (valor por defecto de Supabase) y se renueva automáticamente mientras la
      sesión esté activa
    </span>,
    <span key="issuer-auth">
      Supabase, sobre el dominio de la tienda (cookie propia). Emitida por <Mono>@supabase/ssr</Mono>
    </span>,
    <span key="attrs-auth">
      <Mono>Path=/</Mono>, <Mono>SameSite=Lax</Mono>, <Mono>Secure</Mono> en producción,{' '}
      <Mono>HttpOnly=false</Mono>
    </span>,
  ],
  [
    <Mono key="cookie-chunk">sb-&lt;ref&gt;-auth-token.0, .1, …</Mono>,
    <span key="purpose-chunk">
      El mismo contenido de la cookie anterior, dividido en fragmentos de 3.180 caracteres cuando la
      sesión no cabe en una sola cookie
    </span>,
    <span key="duration-chunk">Igual que la cookie que fragmentan</span>,
    <span key="issuer-chunk">Ídem</span>,
    <span key="attrs-chunk">Ídem</span>,
  ],
  [
    <Mono key="cookie-pkce">sb-&lt;ref&gt;-auth-token-code-verifier</Mono>,
    <span key="purpose-pkce">
      Verificador del flujo PKCE: evita que un tercero pueda canjear el código de autorización si
      intercepta la redirección de login (incluido el inicio de sesión con Google)
    </span>,
    <span key="duration-pkce">
      Se elimina al completarse el intercambio del código (segundos o minutos)
    </span>,
    <span key="issuer-pkce">Ídem</span>,
    <span key="attrs-pkce">Ídem</span>,
  ],
]

const localStorageRows: ReactNode[][] = [
  [
    <Mono key="ls-theme">theme</Mono>,
    'Preferencia de tema visual (claro/oscuro)',
    'Hasta que borre los datos del sitio',
    'El usuario cambia el tema',
  ],
  [
    <Mono key="ls-email">yahpos.login.email</Mono>,
    'El correo electrónico escrito en el formulario de acceso, para no reescribirlo',
    'Hasta que borre los datos del sitio, o hasta desmarcar «recordarme»',
    'El usuario marca «recordarme» al iniciar sesión',
  ],
  [
    <Mono key="ls-order">pendingOrderId</Mono>,
    'Identificador de la orden en curso, para recuperarla después de volver de la pasarela de pago',
    'Se elimina al confirmarse la orden',
    'Se inicia un pago con redirección',
  ],
  [
    <Mono key="ls-printer">yahpos_hardware_printer</Mono>,
    'Configuración de la impresora térmica del punto de venta',
    'Hasta que borre los datos del sitio',
    'Un operador configura la impresora (solo en el POS)',
  ],
  [
    <Mono key="ls-display">yahpos-tenant:customer-display:&lt;tienda&gt;</Mono>,
    'Estado que se muestra en la pantalla secundaria del cliente en el POS',
    'Hasta que borre los datos del sitio',
    'Se usa el display de cliente (solo en el POS)',
  ],
  [
    <Mono key="ls-auth">yahpos-tenant:&lt;tienda&gt;:yahpos-auth</Mono>,
    'Sesión de la aplicación: usuario, rol y tienda activa',
    'Hasta cerrar sesión',
    'Se inicia sesión',
  ],
]

const indexedDbRows: ReactNode[][] = [
  [
    <Mono key="idb-cart">yahpos-tenant:&lt;tienda&gt;:austral-market-cart</Mono>,
    'Contenido del carrito de compra',
    'Hasta que se completa o se vacía el carrito',
  ],
  [
    <Mono key="idb-pos">yahpos-tenant:&lt;tienda&gt;:austral-market-pos-session</Mono>,
    'Sesión de punto de venta: ventas pendientes de sincronizar, documentos SII pendientes, movimientos de caja y registro de auditoría local',
    'Hasta cerrar sesión',
  ],
  [
    <Mono key="idb-sii">yahpos-tenant:&lt;tienda&gt;:sii-storage</Mono>,
    'Estado de la interfaz de facturación electrónica',
    'Hasta cerrar sesión',
  ],
]

const sessionStorageRows: ReactNode[][] = [
  [
    <Mono key="ss-folio">sii-pruebas-folio:&lt;tienda&gt;:&lt;tipo&gt;</Mono>,
    'Marca de tiempo del último envío de prueba al SII, para evitar duplicados por doble clic',
    'Hasta cerrar la pestaña',
  ],
]

const cacheRows: ReactNode[][] = [
  ['Precache de Workbox', 'Assets del build de la aplicación', 'Se renueva con cada despliegue'],
  [<Mono key="cache-images">static-image-assets</Mono>, 'Imágenes de productos y del sitio', '30 días'],
  [
    <span key="cache-js-css">
      <Mono>static-js-assets</Mono>, <Mono>static-style-assets</Mono>,{' '}
      <Mono>next-static-js-assets</Mono>, <Mono>next-image</Mono>
    </span>,
    'JavaScript, CSS e imágenes optimizadas',
    '1 día',
  ],
  [
    <span key="cache-fonts">
      <Mono>static-font-assets</Mono>, <Mono>google-fonts-stylesheets</Mono>
    </span>,
    'Tipografías',
    '7 días',
  ],
  [<Mono key="cache-webfonts">google-fonts-webfonts</Mono>, 'Tipografías', '1 año'],
  [
    <span key="cache-media">
      <Mono>static-audio-assets</Mono>, <Mono>static-video-assets</Mono>
    </span>,
    'Audio y video',
    '1 día',
  ],
]

const thirdPartyRows: ReactNode[][] = [
  [
    <Strong key="tp-supabase">Supabase</Strong>,
    'Encargado: autenticación y base de datos',
    'Credenciales, sesión, datos de la cuenta y de las transacciones',
    'No aplica: la cookie se emite en el dominio de la tienda',
  ],
  [
    <Strong key="tp-vercel">Vercel</Strong>,
    'Encargado: hosting y entrega del sitio',
    'Logs técnicos de request (IP, user-agent)',
    'No',
  ],
  [
    <span key="tp-gateways">
      <Strong>Pasarelas de pago</Strong>
      <span className="mt-1 block text-xs font-medium text-gray-500">
        MercadoPago · Transbank Webpay · Tuu
      </span>
    </span>,
    'Responsables independientes durante el pago',
    'Datos de la transacción y del medio de pago',
    <span key="tp-gateways-cookies">
      <Strong>Sí</Strong>, en el dominio de cada pasarela, bajo su propia política. No las
      controlamos ni las listamos aquí
    </span>,
  ],
  [
    <Strong key="tp-blumi">Blumi</Strong>,
    'Encargado: emisión de documentos tributarios electrónicos',
    'Datos del emisor y del documento',
    'No: es una integración servidor a servidor',
  ],
]

const browserRows: ReactNode[][] = [
  [
    'Chrome / Edge',
    'Configuración → Privacidad y seguridad → Cookies y otros datos de sitios → Ver todos los datos y permisos del sitio',
  ],
  ['Firefox', 'Ajustes → Privacidad y seguridad → Cookies y datos del sitio → Administrar datos'],
  ['Safari', 'Preferencias → Privacidad → Gestionar datos de sitios web'],
]

const versionRows: ReactNode[][] = [
  [
    '1.0',
    '2026-12-01',
    <span key="v1">
      Versión inicial. Inventario verificado contra el código en producción: 2 cookies de Supabase
      (una fragmentable), 6 claves de <Mono>localStorage</Mono>, 3 de <Mono>IndexedDB</Mono>, 1 de{' '}
      <Mono>sessionStorage</Mono> y 10 cachés de service worker. Sin analítica ni publicidad
    </span>,
  ],
]

export default function PoliticaDeCookiesPage() {
  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-20 dark:bg-gray-950">
      <div className="mx-auto max-w-4xl px-6">
        <div className="mb-16 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-primary/10 px-4 py-2 text-xs font-black uppercase tracking-widest text-brand-primary">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Legal &amp; Transparencia
          </div>
          <h1 className="mb-4 text-5xl font-black uppercase italic tracking-tighter">
            Política de <span className="text-brand-primary">Cookies</span>
          </h1>
          <p className="mx-auto max-w-2xl font-medium text-gray-500">
            Versión 1.0 — 1 de diciembre de 2026. Qué guarda este sitio en su navegador, para qué,
            por cuánto tiempo y quién lo emite.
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
            domicilio legal marcado <Mono>[COMPLETAR]</Mono>. La verificación técnica que respalda
            cada fila del inventario consta en el anexo interno de inventario de cookies y
            almacenamiento, con archivo y línea del código que genera cada cookie y cada clave.
          </p>

          <Section icon={Cookie} title="1. Qué cubre esta política">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Esta política informa qué cookies y qué otras formas de almacenamiento en el navegador
              usa este sitio: <Mono>localStorage</Mono>, <Mono>sessionStorage</Mono>,{' '}
              <Mono>IndexedDB</Mono> y <Mono>Cache Storage</Mono> (caché del service worker).
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              No usamos cookies ni identificadores con fines publicitarios, de perfilamiento ni de
              analítica de terceros. El inventario de las secciones 5 a 7 es exhaustivo:{' '}
              <Strong>todo lo que el sitio guarda en el navegador aparece listado ahí</Strong>.
            </p>
          </Section>

          <Section icon={Scale} title="2. Marco legal aplicable">
            <LegalTable
              label="Normas aplicables, su estado y qué aportan"
              head={['Norma', 'Estado a la fecha de esta política', 'Qué aporta']}
              rows={legalFrameworkRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Advertencia relevante:</Strong> Chile no tiene una ley específica de cookies
              equivalente al artículo 22 de la LSSI española. Las cookies que identifican a una
              persona son datos personales y, por lo tanto, se rigen por las reglas generales de la
              Ley 19.628 —hoy— y de la Ley 21.719 —desde el 15-10-2027—. Esta política se redactó
              para cumplir con ambos regímenes, de modo que no haya que reescribirla cuando entre en
              vigencia la Ley 21.719.
            </p>
          </Section>

          <Section icon={ListChecks} title="3. Resumen: qué encontrará en este sitio">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Solo almacenamiento estrictamente necesario y de preferencias.</Strong>
            </p>
            <ul className="list-disc space-y-2 pl-6 text-sm text-gray-600 marker:text-brand-primary/60 dark:text-gray-400">
              <li>
                <Strong>No</Strong> usamos Google Analytics, Google Tag Manager, Meta Pixel ni
                ningún otro medidor de audiencia.
              </li>
              <li>
                <Strong>No</Strong> usamos cookies publicitarias, de retargeting ni de redes
                sociales.
              </li>
              <li>
                <Strong>No</Strong> creamos perfiles de navegación ni vendemos datos a terceros.
              </li>
              <li>
                <Strong>No</Strong> mostramos un banner de consentimiento, y esto es deliberado: no
                hay cookies no esenciales que consentir. Un banner que pidiera permiso para algo que
                no ocurre sería información engañosa.
              </li>
            </ul>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Si en el futuro se incorpora analítica, publicidad o cualquier cookie no esencial, esta
              política cambiará de versión <Strong>antes</Strong> de que esa cookie se active, y el
              sitio pedirá consentimiento previo con un mecanismo que permita rechazar con la misma
              facilidad con que se acepta (ver sección 10).
            </p>
          </Section>

          <Section icon={Layers} title="4. Categorías de almacenamiento">
            <LegalTable
              label="Categorías de almacenamiento, uso actual y consentimiento"
              head={['Categoría', '¿Se usa hoy?', 'Requiere consentimiento previo', 'Detalle']}
              rows={categoryRows}
            />
          </Section>

          <Section icon={Database} title="5. Inventario de cookies">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Todas las cookies del sitio son <Strong>propias</Strong> (se sirven desde el dominio
              de la tienda) y las emite la capa de autenticación. El sufijo <Mono>&lt;ref&gt;</Mono>{' '}
              corresponde al identificador del proyecto de Supabase que usa esta instalación.
            </p>

            <SubHeading>5.1 Cookies estrictamente necesarias</SubHeading>
            <LegalTable
              label="Inventario de cookies estrictamente necesarias"
              head={['Cookie', 'Finalidad', 'Duración', 'Tercero / emisor', 'Atributos']}
              rows={cookieRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Por qué <Mono>HttpOnly=false</Mono>:</Strong> el cliente de navegador de
              Supabase necesita leer y escribir esta cookie para refrescar la sesión. Es una decisión
              de diseño de la librería, no una omisión. La mitigación aplicada es la política de
              seguridad de contenido (CSP) con nonce por request, que restringe la ejecución de
              scripts a los del propio sitio.
            </p>

            <SubHeading>5.2 Cookies de preferencias</SubHeading>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Ninguna. Las preferencias se guardan en <Mono>localStorage</Mono>, no en cookies
              (sección 6).
            </p>

            <SubHeading>5.3 Cookies de analítica, publicidad y terceros</SubHeading>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Ninguna.</Strong> No hay cookies de Google, Meta, TikTok, LinkedIn, Hotjar,
              Clarity, PostHog, Mixpanel ni de ninguna otra plataforma de medición o publicidad.
            </p>
          </Section>

          <Section icon={HardDrive} title="6. Almacenamiento local del navegador">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Además de cookies, el sitio guarda datos en el navegador. No se transmiten en cada
              request (a diferencia de las cookies), pero siguen siendo información almacenada en su
              dispositivo y se informan por transparencia.
            </p>

            <SubHeading>6.1 localStorage</SubHeading>
            <LegalTable
              label="Claves de localStorage, contenido, duración y cuándo se escriben"
              head={['Clave', 'Qué guarda', 'Duración', 'Se escribe cuando']}
              rows={localStorageRows}
            />

            <SubHeading>6.2 IndexedDB</SubHeading>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Base de datos local <Mono>keyval-store</Mono>, almacén <Mono>keyval</Mono>. Se usa
              para los datos operativos que deben sobrevivir a un corte de conexión.{' '}
              <Strong>
                Todas las claves llevan el prefijo <Mono>yahpos-tenant:&lt;tienda&gt;:</Mono>
              </Strong>{' '}
              para que los datos de una tienda no se mezclen con los de otra.
            </p>
            <LegalTable
              label="Claves de IndexedDB, contenido y duración"
              head={['Clave', 'Qué guarda', 'Duración']}
              rows={indexedDbRows}
            />
            <Note>
              El detalle de <Mono>austral-market-pos-session</Mono> incluye datos operativos del
              negocio (montos, medios de pago, folios). Se guardan localmente para permitir operar
              sin conexión y se sincronizan con el servidor cuando vuelve la red. No se comparten con
              terceros.
            </Note>

            <SubHeading>6.3 sessionStorage</SubHeading>
            <LegalTable
              label="Claves de sessionStorage, contenido y duración"
              head={['Clave', 'Qué guarda', 'Duración']}
              rows={sessionStorageRows}
            />
          </Section>

          <Section icon={RefreshCw} title="7. Service worker y caché del navegador">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              El sitio registra un service worker (<Mono>/sw.js</Mono>) que guarda en{' '}
              <Mono>Cache Storage</Mono> los archivos estáticos para que la tienda y el punto de
              venta carguen rápido y funcionen con conectividad intermitente. No contiene datos
              personales: son archivos del propio sitio (JavaScript, CSS, imágenes, tipografías).
            </p>
            <LegalTable
              label="Cachés del service worker, contenido y vigencia"
              head={['Caché', 'Contenido', 'Vigencia máxima']}
              rows={cacheRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Nota sobre tipografías:</Strong> las fuentes se sirven desde el propio dominio
              (se descargan en el build con <Mono>next/font</Mono>). Las reglas de caché para{' '}
              <Mono>fonts.gstatic.com</Mono> y <Mono>fonts.googleapis.com</Mono> existen en el
              service worker generado pero <Strong>no se activan en la práctica</Strong>, porque el
              sitio no hace requests a Google en tiempo de ejecución. No hay transferencia de su IP a
              Google por este concepto.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              El service worker se registra solo cuando el sitio resuelve una tienda (subdominio de
              tienda). En el dominio raíz se desregistra.
            </p>
          </Section>

          <Section icon={Globe} title="8. Terceros y transferencias internacionales">
            <LegalTable
              label="Proveedores, su rol, qué reciben y si usan cookies en su dominio"
              head={['Proveedor', 'Rol', 'Qué recibe', 'Cookies en su dominio']}
              rows={thirdPartyRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Los proveedores de infraestructura (Supabase, Vercel) pueden almacenar datos fuera de
              Chile. Al usar el sitio usted consiente esta transferencia, que es necesaria para
              prestar el servicio. La Ley 21.719, cuando entre en vigencia, exigirá formalizar estas
              transferencias con garantías contractuales adecuadas; el proveedor deberá actualizar
              esta sección antes del 15-10-2027.
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>
                No vendemos, arrendamos ni cedemos datos personales a terceros con fines
                publicitarios.
              </Strong>
            </p>
          </Section>

          <Section icon={Trash2} title="9. Cómo ver y borrar lo que el sitio guarda">
            <SubHeading>9.1 Desde el propio sitio</SubHeading>
            <ul className="list-disc space-y-2 pl-6 text-sm text-gray-600 marker:text-brand-primary/60 dark:text-gray-400">
              <li>
                <Strong>Cerrar sesión</Strong> elimina la cookie de sesión{' '}
                <Mono>sb-&lt;ref&gt;-auth-token</Mono> y las claves de sesión y de tienda activa del
                almacenamiento local.
              </li>
              <li>
                <Strong>Desmarcar «recordarme»</Strong> en el formulario de acceso elimina{' '}
                <Mono>yahpos.login.email</Mono>.
              </li>
            </ul>

            <SubHeading>9.2 Desde el navegador</SubHeading>
            <LegalTable
              label="Ruta de configuración de cookies en cada navegador"
              head={['Navegador', 'Ruta']}
              rows={browserRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Borrar los datos del sitio cierra su sesión. Deberá volver a iniciar sesión; no se
              pierde ninguna compra ya confirmada, porque las órdenes viven en el servidor y no en el
              navegador.
            </p>

            <SubHeading>9.3 Bloqueo total</SubHeading>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Si bloquea todas las cookies, el sitio seguirá mostrando el catálogo, pero{' '}
              <Strong>no podrá iniciar sesión ni comprar</Strong>, porque la autenticación depende de
              la cookie de sesión. Es la consecuencia esperable de que la única cookie existente sea
              la que sostiene el acceso.
            </p>
          </Section>

          <Section icon={ToggleRight} title="10. Consentimiento y cómo revocarlo">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              <Strong>Hoy no se solicita consentimiento porque no hay nada que consentir.</Strong>{' '}
              Todas las cookies del sitio son estrictamente necesarias y están exentas de
              consentimiento previo: sin ellas no hay inicio de sesión ni carrito. Las preferencias
              se activan por una acción explícita del usuario, no por defecto.
            </p>
            <CookiePreferencesLink
              label="Revisar mis preferencias de cookies"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-150 px-4 py-2 text-xs font-black uppercase tracking-widest text-foreground transition-colors hover:bg-surface-200"
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Si en el futuro se incorpora almacenamiento no esencial, el proveedor se compromete a:
            </p>
            <ol className="list-decimal space-y-2 pl-6 text-sm text-gray-600 marker:font-bold marker:text-brand-primary/60 dark:text-gray-400">
              <li>
                <Strong>Bloquearlo antes del consentimiento.</Strong> La cookie o el script no se
                carga hasta que el usuario acepte. No se usa consentimiento implícito ni «al
                continuar navegando usted acepta».
              </li>
              <li>
                <Strong>Pedir consentimiento previo, inequívoco y específico</Strong>, con una acción
                afirmativa.
              </li>
              <li>
                <Strong>Ofrecer rechazo tan fácil como la aceptación</Strong>: mismo nivel visual,
                misma cantidad de clics.
              </li>
              <li>
                <Strong>Permitir revocar</Strong> en cualquier momento, con la misma facilidad, desde
                un enlace permanente en el pie del sitio.
              </li>
              <li>
                <Strong>Versionar esta política antes</Strong> de activar la nueva categoría e
                incorporarla al inventario de la sección 5.
              </li>
              <li>
                <Strong>Registrar la prueba del consentimiento</Strong>, porque la Ley 21.719 pone en
                el responsable la carga de probar que lo obtuvo.
              </li>
            </ol>
          </Section>

          <Section icon={History} title="11. Cambios y versionado">
            <LegalTable
              label="Historial de versiones de esta política"
              head={['Versión', 'Fecha', 'Cambio']}
              rows={versionRows}
            />
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Cada cambio de contenido sube la versión y queda registrado en esta tabla. La fecha de
              la cabecera es la de la última modificación efectiva, no la de la última visita.
            </p>
          </Section>

          <Section icon={Mail} title="12. Contacto">
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Para consultas sobre cookies, para ejercer sus derechos sobre datos personales o para
              pedir el detalle de un tratamiento:
            </p>
            <p>
              <a
                className="text-lg font-black text-brand-primary underline-offset-4 hover:underline"
                href="mailto:privacidad@yahpos.cl"
              >
                privacidad@yahpos.cl
              </a>
            </p>
            <p className="leading-relaxed text-gray-600 dark:text-gray-400">
              Ver también la{' '}
              <Link className={linkClass} href="/privacidad">
                Política de Privacidad
              </Link>
              , que explica qué datos personales tratamos, con qué finalidad, por cuánto tiempo y cómo
              ejercer sus derechos.
            </p>
          </Section>

          <div className="flex flex-col items-center justify-between gap-6 border-t border-gray-100 pt-8 dark:border-gray-800 md:flex-row">
            <div className="flex items-center gap-2 text-sm font-bold text-gray-400">
              <Mail className="h-4 w-4" aria-hidden="true" />
              <a className="hover:text-brand-primary" href="mailto:privacidad@yahpos.cl">
                privacidad@yahpos.cl
              </a>
            </div>
            <nav
              aria-label="Documentos legales"
              className="flex flex-wrap items-center justify-center gap-4 text-[10px] font-black uppercase tracking-widest"
            >
              <Link className="text-gray-400 transition-colors hover:text-brand-primary" href="/terminos">
                Términos
              </Link>
              <Link className="text-gray-400 transition-colors hover:text-brand-primary" href="/privacidad">
                Privacidad
              </Link>
              <Link
                className="text-brand-primary"
                href="/politica-de-cookies"
                aria-current="page"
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
