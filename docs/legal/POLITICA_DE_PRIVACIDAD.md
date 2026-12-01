# Política de Privacidad

**Versión:** 1.0
**Fecha de publicación:** 1 de diciembre de 2026
**Última revisión de contenido técnico:** 1 de diciembre de 2026
**Ruta pública prevista:** `/privacidad`

| Campo | Valor |
|---|---|
| Responsable del tratamiento | Austral Market SpA — RUT 21012281-8 |
| Domicilio legal | `[COMPLETAR ANTES DE PUBLICAR]` |
| Correo de privacidad | privacidad@yahpos.com |
| Correo de contacto general | contacto@yahpos.com |
| Encargado de la plataforma | YAHPOS! Tech |

> **Estado de este documento:** texto listo para publicación, salvo el domicilio legal marcado
> `[COMPLETAR]`. Los datos técnicos (qué se guarda, dónde y por cuánto tiempo) están verificados
> contra el código; el respaldo está en
> [`INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md`](./INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md).

---

## 1. Quién es el responsable

El responsable del tratamiento de sus datos personales es **Austral Market SpA**, RUT 21012281-8,
que opera esta tienda.

La plataforma tecnológica es provista por **YAHPOS! Tech**, que actúa como **encargado del
tratamiento**: trata los datos por cuenta y orden del responsable, solo para operar el servicio y
bajo obligación de confidencialidad.

> **Si usted está comprando en otra tienda de la plataforma**, el responsable es el comercio dueño
> de esa tienda, no Austral Market SpA. Cada tienda tiene su propio RUT y su propia política.

---

## 2. Qué datos tratamos

| Categoría | Datos concretos | De dónde salen |
|---|---|---|
| **Identificación** | Nombre, apellido, RUT | Usted los entrega al registrarse o al comprar |
| **Contacto** | Correo electrónico, teléfono, dirección de despacho y de facturación | Usted los entrega al registrarse o al comprar |
| **Cuenta** | Correo de acceso, contraseña (almacenada como hash por el proveedor de autenticación, nunca en texto plano), rol y tienda asociada | Se generan al crear la cuenta |
| **Transacciones** | Productos comprados, montos, descuentos, medio de pago, estado del pedido, número de seguimiento | Se generan al comprar |
| **Tributarios** | RUT, razón social, giro y dirección del receptor cuando se emite documento tributario | Usted los entrega o se derivan de la compra |
| **Fidelización** | Puntos acumulados y canjeados | Se generan al comprar |
| **Operación de punto de venta** | Ventas, movimientos de caja, registro de auditoría de acciones del personal | Se generan al operar el POS |
| **Técnicos** | Dirección IP, tipo de navegador, fecha y hora del request, registros de error | Se generan automáticamente al usar el sitio |

**No tratamos datos sensibles** en el sentido del artículo 2 de la Ley 19.628 (salud, origen racial,
opiniones políticas, creencias religiosas, vida sexual). Tampoco tratamos datos de menores de edad
de forma consciente (ver sección 9).

**No almacenamos datos de tarjetas.** El pago se procesa en el sitio de la pasarela
correspondiente; nosotros recibimos únicamente el resultado de la transacción (aprobada, rechazada,
monto y número de operación).

**Vales de comida (JUNAEB, Pluxe, Edenred):** se registran solo como **medio de pago** en la venta.
No se captura ni almacena la identidad del beneficiario, el número del vale ni ningún dato del
programa social. Una venta con vale, además, no genera documento tributario electrónico.

---

## 3. Para qué usamos sus datos y con qué fundamento

| Finalidad | Datos que usa | Fundamento legal |
|---|---|---|
| **Crear y administrar su cuenta**, autenticarlo y mantener su sesión | Identificación, contacto, cuenta | Ejecución del contrato (términos de uso) y su consentimiento al registrarse |
| **Procesar y despachar sus pedidos**, incluido el seguimiento | Identificación, contacto, transacciones | Ejecución del contrato |
| **Procesar el pago** y prevenir fraude en la transacción | Transacciones | Ejecución del contrato e interés legítimo en prevenir fraude |
| **Emitir documentos tributarios electrónicos** y cumplir obligaciones ante el SII | Tributarios, transacciones | Obligación legal (Código Tributario y normativa del SII) |
| **Administrar el programa de fidelización** | Identificación, fidelización | Ejecución del contrato |
| **Atender consultas, reclamos y solicitudes de derechos** | Identificación, contacto | Obligación legal y su consentimiento |
| **Operar el punto de venta** (ventas presenciales, caja, auditoría) | Operación de POS | Ejecución del contrato y obligación legal de registro |
| **Mantener la seguridad del servicio**: rate limiting, detección de abuso, diagnóstico de errores | Técnicos | Interés legítimo en proteger el servicio y a los usuarios |
| **Enviarle comunicaciones comerciales** (solo si lo autoriza) | Contacto | Su consentimiento, revocable en cualquier momento |

**No usamos sus datos para perfilamiento publicitario ni los cedemos a terceros con fines de
marketing.** No hay cesión de datos a anunciantes porque el sitio no tiene publicidad de terceros.

Puede oponerse en cualquier momento al uso de sus datos con fines de publicidad, investigación de
mercado o encuestas, conforme al artículo 3 de la Ley 19.628.

---

## 4. Cookies y almacenamiento en el navegador

Usamos solo cookies y almacenamiento estrictamente necesarios para sostener la sesión y la
operación de la tienda. **No hay analítica, publicidad ni rastreadores de terceros.**

El inventario completo —nombre de cada cookie, finalidad, duración y tercero— está en la
[Política de Cookies](/politica-de-cookies). No lo repetimos acá para que exista una sola fuente de
verdad que se actualice en un solo lugar.

---

## 5. Con quién compartimos los datos

| Destinatario | Rol | Qué recibe | Para qué |
|---|---|---|---|
| **Supabase** | Encargado | Cuenta, credenciales, datos de la tienda y transacciones | Autenticación y base de datos |
| **Vercel** | Encargado | Logs técnicos del request | Hosting y entrega del sitio |
| **Pasarelas de pago** (MercadoPago, Transbank Webpay, Tuu) | Responsables independientes | Datos de la transacción y del medio de pago | Procesar el pago |
| **Blumi** | Encargado | Datos del emisor y del documento tributario | Emisión de documentos electrónicos ante el SII |
| **SII** | Organismo público | Documentos tributarios electrónicos | Obligación legal |
| **Upstash** | Encargado | Dirección IP y contador de requests | Limitar abuso del servicio (rate limiting) |

**No vendemos, arrendamos ni cedemos datos personales a terceros.** Solo compartimos lo necesario
para cada finalidad, con proveedores que tienen obligaciones contractuales de confidencialidad y
seguridad.

Cuando usted paga, la pasarela trata sus datos como responsable independiente, bajo su propia
política de privacidad. Le recomendamos leerla.

---

## 6. Transferencias internacionales

Los proveedores de infraestructura (Supabase, Vercel, Upstash) pueden almacenar y procesar datos
fuera de Chile. La transferencia es necesaria para prestar el servicio y usted la consiente al usar
el sitio.

La Ley 21.719, cuando entre en vigencia el **15 de octubre de 2027**, exigirá formalizar estas
transferencias con garantías contractuales adecuadas y, en ciertos casos, autorización del titular.
Antes de esa fecha esta sección deberá actualizarse con el detalle de cada proveedor, el país de
destino y el instrumento contractual aplicable.

---

## 7. Por cuánto tiempo conservamos los datos

| Dato | Plazo | Por qué |
|---|---|---|
| Cuenta y perfil | Mientras la cuenta esté activa | Es lo que permite prestar el servicio |
| Órdenes, pagos y documentos tributarios | **6 años** desde el vencimiento del plazo para pagar los impuestos correspondientes | Obligación tributaria: artículos 17 y 200 del Código Tributario y artículo 58 del DL 825. Puede ser mayor si hay un período cuya revisión no esté prescrita |
| Puntos de fidelización | Mientras la cuenta esté activa | Se pierden al eliminar la cuenta |
| Registro de auditoría del POS | Mientras la cuenta de la tienda esté activa | Trazabilidad de operaciones |
| Datos técnicos y logs | Durante el tiempo necesario para seguridad y diagnóstico | Se conservan en el proveedor de hosting, no en la base de datos de la aplicación |
| Carrito y estado de sesión en el navegador | Hasta cerrar sesión o borrar los datos del sitio | Viven en su dispositivo, no en nuestros servidores |

Al eliminar su cuenta suprimimos o anonimizamos sus datos personales, salvo aquellos que debamos
conservar por obligación legal (los tributarios, por el plazo de la tabla). Los datos que deban
conservarse quedan **bloqueados**: no se usan para ninguna otra finalidad.

---

## 8. Sus derechos

Usted puede ejercer en cualquier momento:

- **Acceso**: saber qué datos suyos tratamos, para qué y a quién se los hemos comunicado.
- **Rectificación**: corregir datos inexactos, incompletos o desactualizados.
- **Cancelación o supresión**: pedir la eliminación de sus datos cuando no exista fundamento legal
  para conservarlos o hayan caducado.
- **Oposición**: pedir que no usemos sus datos para determinadas finalidades, en particular
  publicidad, investigación de mercado o encuestas.
- **Bloqueo**: pedir la suspensión temporal del tratamiento cuando la exactitud de los datos sea
  dudosa y no corresponda cancelarlos.

Estos derechos están reconocidos hoy por la Ley 19.628. Desde el **15 de octubre de 2027**, la Ley
21.719 agregará el derecho a la **portabilidad** y a la **oposición a decisiones basadas únicamente
en tratamiento automatizado**, además de crear la Agencia de Protección de Datos Personales ante la
cual podrá reclamar.

### Cómo ejercerlos

Escríbanos a **privacidad@yahpos.com** indicando:

1. Nombre completo y RUT.
2. El derecho que desea ejercer.
3. Los datos o el tratamiento al que se refiere.
4. Un medio para responderle.

Podemos pedirle que acredite su identidad para evitar que un tercero acceda a sus datos. Nuestro
plazo objetivo de respuesta es de **15 días hábiles** desde que recibimos la solicitud completa.

### Dónde reclamar

Mientras la Ley 21.719 no esté vigente, no existe una agencia administrativa ante la cual reclamar:
las controversias se resuelven ante los tribunales de justicia. Desde el **15 de octubre de 2027**
podrá presentar su reclamo ante la **Agencia de Protección de Datos Personales**.

---

## 9. Menores de edad

El sitio no está dirigido a menores de 14 años y no recopilamos conscientemente sus datos. Si
detectamos que se creó una cuenta con datos de un menor sin autorización de su representante legal,
la eliminaremos. Si usted detecta ese caso, escríbanos a privacidad@yahpos.com.

---

## 10. Seguridad

Aplicamos medidas técnicas y organizativas proporcionales al riesgo:

| Medida | Qué protege |
|---|---|
| **TLS/HTTPS en producción** | Todo el tráfico entre su navegador y el servidor |
| **Cookies `Secure` y `SameSite=Lax`** | Evitan la interceptación y el envío cruzado de la sesión |
| **Política de seguridad de contenido (CSP) con nonce por request** | Reduce el impacto de una inyección de scripts |
| **Row Level Security en la base de datos** | Impide que una tienda o un usuario lea datos de otro |
| **Contraseñas almacenadas como hash** por el proveedor de autenticación | Nunca se guardan en texto plano |
| **Cifrado AES-256-GCM** de las credenciales del SII | Protege las llaves de firma de documentos tributarios |
| **PIN de supervisor del POS almacenado como hash bcrypt** y validado dentro de la base (`stores.supervisor_pin_hash`) | El PIN nunca viaja al navegador ni se guarda en texto plano |
| **Cifrado AES-256-CBC con derivación scrypt** del secreto maestro y validación TOTP (Authy) | Protege el acceso a las operaciones privilegiadas de la plataforma |
| **Limitación de tasa (rate limiting)** en endpoints críticos | Frena ataques de fuerza bruta y abuso |
| **Registro de auditoría local en el POS** | Trazabilidad de las operaciones del personal |

Ningún sistema es invulnerable. Si ocurre una brecha que afecte sus datos personales, se lo
comunicaremos y adoptaremos las medidas de contención. La Ley 21.719, desde el 15-10-2027, fijará
plazos y formalidades específicas para esa notificación.

> **Nota de redacción:** la versión anterior de esta página afirmaba estar «protegida por
> encriptación de grado militar AES-256». Se eliminó: es una expresión publicitaria que no
> describe una medida verificable del servicio. Lo que sí existe está en la tabla de arriba.

---

## 11. Cambios a esta política

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-01 | Versión inicial. Reemplaza el texto genérico anterior, que no informaba base legal, plazos de conservación, destinatarios ni procedimiento de derechos |

Cada cambio de contenido sube la versión y queda registrado en esta tabla. Si el cambio afecta
finalidades o fundamentos legales, se comunicará por correo a los usuarios registrados antes de que
entre en vigencia.

---

## 12. Contacto

**privacidad@yahpos.com** — derechos, consultas y reclamos sobre datos personales.

**contacto@yahpos.com** — consultas generales y comerciales.

Ver también la [Política de Cookies](/politica-de-cookies) y los [Términos y Condiciones](/terminos).
