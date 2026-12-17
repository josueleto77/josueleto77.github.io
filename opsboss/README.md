# Tasquill

CRM de operaciones para **Nexis Power** (Solar · Roofing · HVAC).
App estática (sin build) publicada en **https://tasquill.com** (antes ops.lumiobuilders.com) (repo `josueleto77/opsboss`, GitHub Pages con `CNAME`). Esta carpeta es la fuente: después de cada cambio se copia al repo `opsboss` (todo menos `tests/`). La copia vieja `https://josueleto77.github.io/opsboss/` sigue funcionando.

| Archivo | Qué es |
|---|---|
| `index.html`, `app.js`, `styles.css` | La app del equipo |
| `portal.html`, `portal.js` | Portal del cliente: ver, firmar y pagar estimados y facturas |
| `config.js` | URL y clave **publicable** de Supabase (nunca la secreta) |
| `supabase/schema.sql` | Tablas, seguridad (RLS) y tiempo real |
| `supabase/portal.sql` | Portal del cliente: links, firmas, pagos |
| `supabase/functions/opsboss-pay` | Crea el pago en Stripe Checkout (monto calculado en el servidor) |
| `supabase/functions/opsboss-stripe-webhook` | Recibe la confirmación de Stripe y registra el pago |

Proyecto de Supabase: `opsboss` (organización Nexis, ref `nkmgpsbqmqwlsaxtbgaq`). Todo ya está instalado.

## Portal del cliente

1. En un estimado o factura, haz clic en **🔗 Enviar link para firmar** o **🔗 Link de pago**.
2. Envía el link por SMS o email. El cliente no necesita cuenta.
3. El cliente elige una opción, firma con el dedo y aprueba. Se guarda la firma con nombre, fecha, IP y navegador.
4. Si el estimado pide depósito, se crea la factura del depósito al instante. Tasquill crea el trabajo y dispara los workflows.
5. El cliente paga con tarjeta o ACH (si activaste Stripe) o ve tus otras formas de pago.

En Tasquill ves cuántas veces abrió el link, la firma y los pagos, todo en tiempo real.

## Activar pagos en línea con Stripe (una sola vez)

1. **Stripe → Developers → API keys:** copia la *Secret key* (`sk_live_...`, o `sk_test_...` para probar).
2. **Supabase → proyecto opsboss → Edge Functions → Secrets:** agrega `STRIPE_SECRET_KEY` con ese valor.
3. **Stripe → Developers → Webhooks → Add endpoint:**
   - URL: `https://nkmgpsbqmqwlsaxtbgaq.supabase.co/functions/v1/opsboss-stripe-webhook`
   - Eventos: `checkout.session.completed` y `checkout.session.async_payment_succeeded`
   - Copia el *Signing secret* (`whsec_...`).
4. **Supabase → Edge Functions → Secrets:** agrega `STRIPE_WEBHOOK_SECRET` con ese valor.
5. **Tasquill → Configuración → Portal del cliente:** marca **Aceptar pagos con tarjeta / ACH**.
6. *(Opcional)* **Stripe → Settings → Payment methods:** activa *ACH Direct Debit*. Para proyectos grandes cuesta mucho menos que la tarjeta.

Nunca pegues la secret key en el código, en `config.js` ni en un chat: va solo en los Secrets de Supabase.

## Conectar QuickBooks Online (una sola vez)

Tasquill lee QuickBooks en modo solo lectura (facturas, pagos, notas de crédito, facturas de proveedor, gastos y depósitos). No escribe nada en QuickBooks.

1. En https://developer.intuit.com crea una app con el alcance **Accounting**.
2. En la app, agrega esta Redirect URI:
   `https://nkmgpsbqmqwlsaxtbgaq.supabase.co/functions/v1/opsboss-qbo`
3. En Supabase → Edge Functions → Secrets agrega `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET` y `QBO_ENV` (`production` o `sandbox`).
4. En Tasquill → Accounting (QuickBooks) → **Connect QuickBooks** y luego **Sync now**.

Mientras tanto se puede importar el CSV de QuickBooks (Reports → Transaction List by Date → Export). Repetir la importación no duplica registros.

## HighLevel: fuentes de leads y citas

En Settings → **Lead sources** cada fuente (Website, Meta, HVAC forms, Solar calendar, Last English Form 2026 v2) tiene su propia URL de webhook. Pega cada URL en el workflow de HighLevel correspondiente (acción Webhook, POST). También hay URLs para citas (agendada / reprogramada / cancelada) y para bajas (DND). Usa **Verify IDs in HighLevel** para comprobar que los IDs de formularios y calendarios siguen vigentes.

Los mensajes automáticos empiezan en **modo de prueba**: no se envían hasta activar “Automatic outbound messages” en Settings.

## Pruebas

Sirve la raíz del repo (`python3 -m http.server 8765`) y ejecuta:
`node opsboss/tests/acceptance-financial.js` y `node opsboss/tests/phase3.js`.

## Campo y posventa (Fase 4)

- **Field work orders** (menú Field): cada trabajo abre su orden móvil con alcance, tareas, fotos, horas (reloj de entrada/salida), materiales, números de serie, reporte de problemas y firma del cliente. Las fotos tomadas sin señal se guardan en el teléfono y se suben solas al volver la conexión (o con “Retry now”).
- Al **completar** una instalación se crea el paquete de entrega (PDF), se piden las tareas que falten (fotos, series, inspecciones, firma), arrancan las garantías y el equipo queda en la ficha del cliente.
- **Service & warranties**: tickets ligados al proyecto y al equipo, visita en el calendario, tiempo y repuestos, costo de garantía cargado al proyecto original o factura al cliente.
- **Portal del proyecto**: en el proyecto, botón “Customer portal” → link para el cliente con avance, visitas, documentos, facturas/pagos, garantías y solicitudes de servicio (sin costos ni notas internas).
- Prueba: `node opsboss/tests/phase4.js`.

## Roles de la compañía (quién ve qué)

Cada persona entra con un rol; el menú y la base de datos aplican el mismo límite (`supabase/roles_v2.sql`).

| Rol en la app | Para quién | Ve / usa | No ve |
|---|---|---|---|
| **CEO / Owner** | Dirección | Todo | — |
| **Admin (direction)** | Dirección | Todo menos invitar owners | — |
| **Operations manager** | Jefe de operaciones | Proyectos, calendario, permisos, compras, documentos del equipo, finanzas por proyecto, excepciones | Contabilidad, comisiones |
| **Operations** | Operación | Proyectos, calendario, permisos, compras | Contabilidad, comisiones |
| **Scheduler** | Programación | Calendario, proyectos, cuadrillas, permisos, clientes, órdenes de trabajo | Precios, estimados, facturas, compras |
| **Material organizer** | Materiales y compras | Órdenes de compra, materiales, facturas de proveedor, price book | Contabilidad, comisiones |
| **Sales manager** | Gerente de ventas | Todo el pipeline y los deals de todos los vendedores, clientes, estimados, proyectos, equipo | Facturas, costos, comisiones, contabilidad |
| **Sales rep** | Vendedores | Solo sus deals, clientes y proyectos; sus comisiones | Lo de otros vendedores, costos |
| **Marketing** | Marketing | Leads, pipeline, clientes, workflows/automatizaciones, tareas | Precios, facturas, proyectos, compras |
| **Accounting** | Contables | Dinero, facturas, comisiones, contabilidad (QuickBooks), compras | — |
| **Office** | Oficina | Clientes, calendario, facturas, permisos | Contabilidad, comisiones |
| **Field technician** | Técnicos propios | Solo sus proyectos asignados | Precios, costos, otros clientes |
| **Contractor** | Contratistas: **Solar electrician, HVAC electrician, Roofer** | Solo sus proyectos asignados y sus documentos | Precios, costos, otros clientes |

- El oficio del contratista se elige al invitarlo (**Team → ✉ Invite user → Contractor → Trade**) o en su ficha de equipo; también fija su división (solar, HVAC, roofing).
- Los roles actuales de cada persona no cambiaron; para pasar a alguien a un rol nuevo: **Settings → Team & access** y elegir el rol.
- Prueba: `node opsboss/tests/roles.js`.

## Invitar usuarios por email

- **Team → ✉ Invite user** (o **Settings → Team & access**): nombre, email y rol → **✉ Send invitation**.
- El usuario recibe un email directo (“Create my password”) con su link personal (vale una vez, 14 días).
- Abre el link, elige su contraseña y **su cuenta se abre sola**, sin volver a iniciar sesión.
- **✉ Resend invite** manda el email otra vez con un link nuevo (el anterior deja de funcionar).
- Si el correo (Resend) no está configurado o falla, la app lo dice y muestra el link para copiarlo o mandarlo por texto.
- Solo owner/admin pueden invitar; el servidor valida el rol y que el link apunte a la app (tasquill.com).
- Prueba: `node opsboss/tests/invite-join.js` y `node opsboss/tests/roles.js`.

## Permisos por rol (servidor)

Las reglas viven en la base de datos (`supabase/roles.sql`), no solo en la pantalla:
- **Contabilidad (QuickBooks), tarifas por técnico y comisiones**: solo owner, admin y finance.
- **Compras, facturas de proveedor y excepciones**: owner, admin, finance, operaciones y compras.
- **Subcontratista**: solo ve sus trabajos asignados (y su cliente, tareas, permisos, garantías y fotos). Para vincularlo, pon su correo de acceso en Team → técnico → “Login email”.
- **Aprobaciones**: solo owner/admin/finance pueden aprobar órdenes de cambio y de compra o cambiar el presupuesto bloqueado; los demás quedan en “pending”.
- **Settings**: solo owner/admin/finance los cambian.
- **Auditoría** (menú Audit log y pestaña History del proyecto): el servidor registra quién cambió etapas, estados, costos, cobros, aprobaciones, tarifas y comisiones.
- Prueba: `node opsboss/tests/roles.js`.

## Asistente de IA (Claude) — con aprobación humana

En cada proyecto, botón **✨ AI**: resumen del expediente con riesgos, próximas acciones y datos faltantes; lectura de documentos (PDF o foto) para llenar especificaciones, equipo, permisos o facturas de proveedor; y borradores de mensajes al cliente. La IA solo propone: nada se guarda, aplica o envía sin que una persona lo apruebe.

Activar (una vez):
1. Crea una clave en https://console.anthropic.com → API keys.
2. Supabase → Edge Functions → Secrets → agrega `ANTHROPIC_API_KEY`.
3. Tasquill → Settings → **AI assistant** → actívalo (owner/admin/finance).

No se envían teléfonos, correos, direcciones, notas de acceso, fotos, firmas ni tarifas/comisiones individuales. Cada uso queda en el Automation log (máx. 40 por persona por hora). Prueba: `node opsboss/tests/ai.js`.

## Importación desde HubSpot

Los 8 pipelines de deals de HubSpot (todos menos Recruiting) están copiados en Tasquill con sus mismas etapas (Pipelines → pestañas; los de más de 13 etapas se muestran en dos filas).

Para traer los deals:
1. HubSpot → Settings → Integrations → **Private Apps** → Create. Scopes de **lectura**: contacts, companies, deals, owners, notes y tasks. Copia el token.
2. Supabase → Edge Functions → Secrets → agrega `HUBSPOT_TOKEN` con ese token.
3. Tasquill → Settings → **HubSpot import** → “Import from HubSpot” (owner/admin).

Cada deal entra como lead en su pipeline y etapa, con su contacto (o empresa) como cliente sin duplicar, sus notas en el historial y sus tareas abiertas. Repetir la importación actualiza los mismos registros; si alguien movió un lead en Tasquill, se respeta su etapa. No escribe nada en HubSpot. Función: `supabase/functions/opsboss-hubspot`.

## Pipelines: tablero estilo HubSpot, reglas y límites de días

El tablero funciona como el de HubSpot: todas las etapas abiertas en una fila de columnas de ancho fijo, con desplazamiento lateral dentro del tablero; cada columna muestra la cantidad de deals arriba y el total y el monto ponderado abajo. Las tarjetas muestran el deal, monto, fecha de cierre o instalación, contacto, responsable, próximo paso y días en la etapa.

En **Edit pipelines**, cada etapa tiene:
- **Días límite** (por defecto 7): la tarjeta se pone ámbar al llegar al límite y roja al doble; el encabezado cuenta los atorados.
- **＋ Required**: campos que se piden al mover un deal a esa etapa (valor del contrato, financiamiento, fecha de visita, número de permiso, fecha de aprobación, número de IC, fecha y equipo de instalación, inspección, PTO o una nota). Se guardan en el deal y se ven/editan en el panel lateral (“Project details”).

Prueba: `node opsboss/tests/pipeline-phases.js`.

## Acceso por persona: técnicos, vendedores e invitaciones

**Team → ✉ Invite user** (o “Give app access” en la tarjeta de cada persona) crea su ficha de equipo y un link personal con el rol elegido (ver **Roles de la compañía**).
- **Técnicos y subcontratistas**: solo sus proyectos asignados. El admin elige qué pueden usar: órdenes de campo y fotos, su calendario y sus proyectos (casillas en la tarjeta del equipo; se aplican la próxima vez que abran Tasquill).
- **Vendedores**: solo sus deals (asignados a ellos o creados por ellos), sus clientes, estimados y proyectos. Pueden crear y editar deals y subir documentos; no pueden reasignar el responsable.
- **Documentos**: en el panel de cada deal y en la pestaña Documents de cada proyecto (hasta 25 MB por archivo).

Las reglas viven en el servidor (`supabase/access.sql`). Prueba: `node opsboss/tests/roles.js`.

## Entrar con Google

En la pantalla de login aparece **Continue with Google** cuando el proveedor Google está activado en Supabase (si no, el botón no se muestra). Solo entra quien ya es miembro del equipo o tiene una invitación pendiente con ese mismo correo; cualquier otra cuenta de Google ve “No access yet”. Si la persona ya tenía cuenta con contraseña y el mismo correo, Supabase une las dos y sigue siendo la misma cuenta.

Configuración (una vez, admin):
1. Google Cloud → el mismo proyecto de Google Calendar → Clients → el cliente web → agregar en *Authorized redirect URIs*: `https://nkmgpsbqmqwlsaxtbgaq.supabase.co/auth/v1/callback`. En *Authorized JavaScript origins*: `https://tasquill.com`.
2. Supabase → Authentication → Sign In / Providers → **Google** → Enable, pegar Client ID y Client secret → Save.
3. Supabase → Authentication → URL Configuration: *Site URL* `https://tasquill.com` y en *Redirect URLs* `https://tasquill.com/**` (y `https://josueleto77.github.io/opsboss/**` mientras se use la dirección vieja).

## Google Calendar

Cada persona conecta su propia cuenta en **Settings → Google Calendar**. Los proyectos agendados y las visitas asignadas a esa persona se copian a su calendario de Google (de 7 días atrás a 120 adelante) y se actualizan solos cuando se reagenda, se reasigna o se cancela. En **Schedule & Dispatch** se ve cuándo cada persona está ocupada en Google y se marca en rojo si choca con un proyecto.

Configuración (una vez, admin):
1. https://console.cloud.google.com → crear proyecto “Tasquill”.
2. APIs & Services → Library → habilitar **Google Calendar API**.
3. OAuth consent screen (Google Auth Platform): tipo **Internal** si usan Google Workspace (solo cuentas de la empresa).
4. Clients → Create client → **Web application**. Authorized redirect URI: `https://nkmgpsbqmqwlsaxtbgaq.supabase.co/functions/v1/opsboss-gcal`
5. Copiar Client ID y Client secret a Supabase → Edge Functions → Secrets como `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

Función: `supabase/functions/opsboss-gcal`. La persona debe tener su correo como “Login email” en Team.

## Comisiones: plan por vendedor (EPC para solar, % para HVAC) y pagos

- **Solar**: (EPC vendido − baseline del rep) × watts del sistema − adders del proyecto (techo, eléctrico, árboles…) − otras deducciones + bono (p. ej. batería). Leads generados por la empresa: el rep recibe el % de la regla (30% por defecto). Mismo cálculo que HubSpot.
- **HVAC**: % del contrato, 8% por defecto; cada rep puede tener su propio %.
- **Commissions → Sales rep plans**: plan de cada rep — Representative 3.30 (nuevos), Elite 3.00, Executive 2.65, Connecticut 3.25 o Custom — y su % de HVAC. Es privado (owner/admin/finance).
- En el proyecto, **Simulate / approve** pide watts, EPC vendido, deducciones, bono y si fue lead de la empresa, y muestra el cálculo.
- **Mark paid** guarda fecha, forma de pago y referencia; “By sales rep” resume ganado, pagado y adeudado.
- El vendedor ve **My commissions**: ganado, pagado (con fecha y forma de pago) y lo que se le debe.

## Fotos por paquete

Cada proyecto tiene paquetes de fotos separados: **Site survey**, **Solar install**, **HVAC install** (y Roofing). El técnico elige el paquete y toma las fotos de su checklist; el PDF se genera por paquete. Las listas se editan en Settings → Required photos. Tomar fotos es solo para técnicos (permiso “Field work orders & photos”); los vendedores no tienen acceso.

Prueba: `node opsboss/tests/commissions-photos.js`.

## Inicio por rol y menú simplificado

- **Home** es la primera pantalla y cambia según el rol:
  - **Técnico**: sus trabajos de hoy en orden, con botones grandes (Navigate, Call, Open job, Photos) y los próximos 7 días.
  - **Vendedor**: deals abiertos, qué hacer hoy (próximos pasos vencidos o de hoy), deals atorados, deals sin próximo paso y comisiones que se le deben.
  - **Oficina / operaciones / compras**: trabajos de hoy, lo que necesita atención, proyectos por agendar y permisos en curso.
  - **Owner / admin**: cobrado este mes, pipeline abierto, trabajos de la semana, lo que nos deben, alertas y los deals atorados más grandes.
  - **Finanzas**: cuentas por cobrar, vencidas, comisiones por pagar y facturas de proveedor.
- El menú muestra solo lo esencial de cada rol (6–7 opciones); lo demás queda en **More**.
- **Money** reúne Finance, Invoices, Commissions, Purchasing, Accounting y Exceptions en un solo lugar.

## Línea de tiempo del cliente y avance del proyecto

- Cada cliente abre en **Timeline**: todo lo que pasó con él en un solo lugar — deals y cambios de etapa, notas, llamadas y mensajes registrados, estimados (creado, enviado, aprobado), proyectos y su historial, visitas agendadas, fotos por paquete, documentos, facturas y pagos, tareas y tickets. Filtros: Notes & calls, Sales, Projects, Money, Photos & docs. Arriba se registra una llamada, texto, visita o nota en un clic.
- Cada proyecto muestra una **barra de avance** (paso actual, días en el paso, fecha en que llegó a cada paso), también en la línea de tiempo del cliente.

Prueba: `node opsboss/tests/timeline.js`.

## Permisos, interconexión y PTO

- La página **Permits, interconnection & PTO** separa lo que espera de nosotros (por enviar o corregir), lo que espera del municipio o la utility (ordenado por qué tan atrasado está, con barra de días vs. límite), inspecciones y aprobados.
- **Día límite** por tipo (Building 14, Electrical 10, Roofing 7, Mechanical 10, Interconnection 30, PTO 21, HOA 30; botón “Day limits”). Con 3+ permisos aprobados de un mismo municipio / utility, su promedio real pasa a ser su límite; la tabla “How long each town / utility takes” lo muestra.
- Al pasarse del límite se crea **una** tarea de seguimiento y aparece en alertas. **☎ Follow up** registra la llamada (y el número de aplicación) con la próxima fecha, y cierra la tarea.
- Cada proyecto tiene **＋ Standard** para crear sus permisos según el servicio (solar: building, electrical, interconnection, PTO; HVAC: mechanical, electrical; roofing: roofing). También se crean solos al entrar a la etapa de permisos.
- Se guarda la fecha de aprobación; los permisos aparecen en la línea de tiempo del cliente.

## Setup

**Setup** (owner/admin, en More) muestra los pasos esenciales y opcionales con su estado y un botón a cada lugar: datos de la empresa, equipo y accesos, pipelines, HubSpot, HighLevel, Google Calendar, planes de comisión, fotos, QuickBooks, Stripe e IA. El inicio del dueño muestra un aviso mientras falten pasos.

Prueba: `node opsboss/tests/permits.js`.

## Asistente diario (Today’s briefing)

En **Home** (owner/admin, ventas, oficina/operaciones, finanzas) aparece **Today’s briefing**:
- **Prioridades del día** según el rol: leads nuevos sin contactar, próximos pasos vencidos, deals atorados más del límite de su etapa, permisos atrasados, proyectos sin agendar o bloqueados, facturas vencidas y tareas vencidas. Una sola entrada por cliente/proyecto, la más urgente. Cada una lleva al registro.
- **Mensajes de seguimiento listos para aprobar**, en el idioma del cliente. Se pueden editar; **Approve** crea la tarea “Send SMS” (y se envía por HighLevel si el envío automático está activo), y queda en la línea de tiempo del cliente. **Skip** lo descarta por hoy.
- Sin IA funciona con reglas. Con el asistente de IA activado (Settings → AI assistant), Claude ordena las prioridades y redacta los mensajes; solo recibe nombre de pila, etapa, días y montos — nunca teléfonos, correos ni direcciones — y nada se envía sin aprobación. Se actualiza cuando cambia lo pendiente (IA como mucho cada 30 minutos) y con **Refresh**.

Prueba: `node opsboss/tests/briefing.js`.

## Rebates e incentivos

- **Rebates & incentives** (en More y en Money): por aplicar, esperando al programa (días vs. límite, ordenados por atraso), pagados, y cuánto tarda cada programa en la realidad (con 3+ casos pagados, su promedio pasa a ser su límite).
- Programas incluidos (editables con **Programs**): Mass Save heat pump rebate (a Nexis, 60 días), Mass Save HEAT Loan (a Nexis, 30), SMART (al cliente, 90), ConnectedSolutions para baterías (al cliente, 60) y crédito fiscal federal (al cliente, solo papeleo).
- En cada proyecto, pestaña **Rebates** → **＋ Suggested for this project**: HVAC agrega Mass Save y, si el financiamiento es HEAT Loan, el préstamo; solar agrega SMART, ConnectedSolutions si lleva batería, y el crédito fiscal.
- Estados con fechas (aplicado, aprobado, pagado con monto recibido), seguimiento con número de referencia, una tarea automática y una alerta cuando un rebate se atrasa, y aparece en la línea de tiempo del cliente y en el resumen diario. Lo que se le debe a Nexis se ve en “Owed to Nexis”.

Prueba: `node opsboss/tests/rebates.js`.

## Portales de permisos e interconexión

En **Permits** hay un directorio de portales:
- **Utilities** (verificados): Eversource MA (PowerClerk con el usuario de eversource.com; emdg@ / wmdg@eversource.com), mapa de capacidad de Eversource, National Grid MA (System Data Portal; el login de la aplicación en línea no está confirmado — confirmar con distributed.generation@nationalgrid.com y guardarlo), Unitil (formulario en línea; generator@unitil.com) y la guía de interconexión de mass.gov.
- **Municipios** verificados: Boston (ISD), Danvers, Amherst, Milton, Gloucester y Norfolk. Para cualquier otro municipio de MA: **🔍 Find portal** (búsqueda) y **＋ Save link** — queda guardado para todo el equipo (owner, admin, operaciones, oficina).
- Cada permiso muestra **↗ Portal** si su municipio / utility tiene link, o Find / Save si no. Arriba se listan los municipios de permisos abiertos que todavía no tienen link.
- Se guarda el link y con qué cuenta se entra, **nunca contraseñas** (la app rechaza textos con “password”).

## Registro del deal

Al hacer clic en el **nombre** de un deal (tablero, tabla, panel lateral con “Open record ↗”, o la línea de tiempo del cliente) se abre su registro, al estilo HubSpot pero más simple:
- **Izquierda**: nombre, cliente, monto, etapa, botones rápidos (Note, Call, Text, Email, Task) y **About this deal** (pipeline, etapa, monto, responsable, fecha de cierre, seguimiento, fuente) editable en el lugar; datos del proyecto si la etapa los pide.
- **Centro**: barra de etapas (clic para mover; botones de ganado / perdido), **Overview** (próximo paso, monto, días en la etapa vs. límite, última actividad, descripción, actividad reciente) y **Activity** (registrar nota, llamada, texto, correo o tarea; filtros).
- **Derecha**: contacto (llamar, escribir, mapa), tareas abiertas, estimados, proyectos con su avance, documentos y otros deals del cliente.

Prueba: `node opsboss/tests/deal.js`.

## Today (pantalla de inicio)

- Une Home, My Work y Alerts en una sola lista: **Overdue & urgent**, **Today** y **Next 7 days**. Cada fila dice qué es, la acción pendiente, el responsable y el vencimiento, con los botones para actuar ahí mismo (Call, Log call, Done, Schedule, Assign crew, Prepare invoice, See costs).
- Por rol: ventas ve leads sin contactar, citas, propuestas y seguimientos; operaciones ve obras por programar, permisos, bloqueos y cuadrillas; finanzas ve facturas vencidas, obras listas para facturar y gastos sin proyecto; dirección ve además el margen bajo y los proyectos atrasados.
- Los indicadores de arriba filtran la lista con los registros que forman cada cifra.
- Filtros por área, servicio y responsable. Las tareas vencidas hace más de 30 días van a **Older** (no se borran) y se cargan de 25 en 25.
- **Log call**: resultado, nota y próximo paso (agendar visita o tarea) sin volver a escribir los datos del cliente.
- Ficha de proyecto: botón principal según la etapa (resolver bloqueo, solicitar permiso, programar, asignar cuadrilla, preparar factura o avanzar) y la línea **Missing**.
- Prueba: `tests/today.js`.

## Documentos del deal por pipeline

Cada deal tiene una lista de documentos según su pipeline. Cada tipo tiene su botón de subir y se marca ✓ cuando ya tiene archivo; el encabezado cuenta cuántos tipos están completos (p. ej. *Documents 2/5*):

| Pipeline | Documentos |
|---|---|
| Solar | Utility bill · Solar design · Engineering documents · Permit documentation · Contract |
| HVAC | Utility bill · Manual J · Proposal · Permit documentation · Contract |
| Roofing | Utility bill · Roof report · Permit documentation · Contract |

Al crear un deal (New Lead) se pueden adjuntar desde el mismo formulario; se suben al guardar. Lo que no encaja en un tipo va a **Other documents**. Los archivos van al bucket privado `opsboss-photos` (`leads/<id>/…`), hasta 25 MB cada uno. La lista está en `DEAL_DOCS` (app.js).

## Documentos de la compañía

- **Company documents** (menú): carpetas Licenses, Insurance, Vehicles, Contractor licenses y Contractor insurance. Solo owner, admin, operaciones, oficina y finanzas las ven.
- Cada técnico o subcontratista tiene **My documents**: ve lo que su rol exige y sube cada documento (número y vencimiento) desde el celular. El archivo va directo a la carpeta de la compañía, marcado con su nombre, y queda **Waiting for review**.
- Requeridos por defecto: técnicos → Licenses, Insurance, Vehicles; subcontratistas → Contractor licenses, Contractor insurance, Vehicles. Se cambia en **Required documents**; el tipo de cada persona se elige en Team compliance.
- Mientras le falten documentos, el técnico ve un aviso obligatorio en su inicio. La oficina ve en Today lo que hay que revisar, quién no ha subido y lo que vence en 30 días.
- Aprobar o rechazar con motivo (el técnico recibe una tarea para subirlo de nuevo).
- Servidor: colección `compdocs` y archivos en `company/<carpeta>/<técnico>/`; un técnico solo puede leer y subir los suyos y no puede aprobarlos (`supabase/access.sql`).
- Prueba: `tests/compdocs.js`.

## Proposal builder (propuestas Nexis Power)

Menú **Sales & Jobs → Proposal builder** (`#/quote`), o **✦ Build proposal** en un deal. El rep elige el cliente y uno o varios servicios, y el precio se calcula mientras escribe. Los precios y fórmulas vienen del Nexis Command Center:

- **Solar:** paneles × watts × $/W (piso **$3.10/W**, avisa si vende por debajo). Adders del catálogo del Command Center ($/W, fijos, por pie, por rafter o con precio a mano). Si el sistema es menor de 4.5 kW se suma el adder de $1,500. La comisión del rep es (venta − piso) × W, más el 2% del Align Protection Plan. La producción (1,150 kWh/kW) y los ahorros (tarifa $0.30/kWh que sube 3% al año) son estimados.
- **Roofing:** squares × (1 + 10% de desperdicio) × $/sq (por defecto $700, piso $643). El costo es $450/sq. La comisión depende del margen neto: 13.5% si es ≥40%, 10% si es ≥35% y 8% si es menor. Los extras y el decking tienen comisión del 8%, y la chimenea $50 fijos.
- **HVAC:** el rep pone un cuarto por línea (wall, floor, cassette, slim duct o air handler) y la herramienta escoge las unidades exteriores del catálogo del Command Center (171 equipos, con preferencia por las hyper-heat).
  - Precio = COGS / (1 − margen − comisión). El margen es 35% en standard y 40% en premium; la comisión es 8%, o 10% en premium.
  - COGS = equipo + accesorios + 6.25% de impuesto sobre materiales + mano de obra ($300 + $400 por unidad interior + $650 por exterior) + adders al costo.
  - Rebate Mass Save: $2,650 por tonelada en whole-home o $1,125 en partial-home, con tope de $8,500. El HEAT Loan es al 0% a 84 meses.
- **Bundle:** $500 menos por cada servicio extra, hasta $1,000. El descuento adicional es libre, con aviso si pasa del 5%.

Al guardar se crea (o actualiza) un **estimado** con las líneas, los costos y el depósito (el mayor de los servicios: $2,000 solar o $1,000 roofing). Abre la **propuesta para el cliente** (`#/proposal/<id>`), con la marca Nexis Power y estas secciones:
- resumen de la inversión;
- detalle por servicio: qué incluye, garantía y ahorros;
- formas de pago;
- próximos pasos;
- letra pequeña.

Se imprime a PDF y el **Send signing link** de siempre la muestra en el portal para que el cliente firme. El cliente nunca ve costos, márgenes ni comisiones: solo la parte pública (`proposal.pub`). Los admins y finanzas cambian precios, adders, materiales de techo, colores, logo y textos de garantía en **⚙ Pricing**. Las propuestas ya guardadas mantienen su precio.

Prueba: `node opsboss/tests/proposal.js`.

### Fotos del proposal (portada y equipos)

- **Portada:** lleva una foto según el primer servicio: casa con paneles (solar), casa con techo nuevo (roofing), mini split + condensador (HVAC). Si la marca de HVAC elegida (Midea, Mitsubishi…) tiene su propia foto de portada, se usa esa.
- **Your equipment:** sección con foto, modelo y detalle de cada equipo: panel, inversor, batería, material del techo, y en HVAC las unidades interiores por tipo y las exteriores, con la marca elegida.
- **Fotos por defecto:** imágenes genéricas sin marca, generadas con IA, en `opsboss/img/proposal/`.
- **Fotos de marca:** se suben en **⚙ Pricing → Proposal photos**, con un espacio por marca y por tipo de unidad. Usen las fotos oficiales del kit de mercadeo del fabricante. Se guardan en el bucket público `opsboss-brand` de Supabase; solo owner y admin pueden subir.
- Las propuestas guardadas mantienen sus fotos. Para que una tome las fotos nuevas, ábranla y guárdenla otra vez.

### Proposal v2 (documento por páginas) y marca por cuenta

- **Estructura:** el proposal es un documento de varias páginas, con la misma información que el PDF de roofing de Nexis pero con diseño propio:
  1. Portada con foto y resumen.
  2. Why {empresa}.
  3. Your roof / system.
  4. Why {marca}.
  5. Your investment, con desglose y calendario de pagos.
  6. Your warranties, del fabricante y de mano de obra.
  7. Everything included.
  8. What happens next.
- **Diseño:** tipografía Manrope (títulos) y Source Sans 3 (texto), tarjetas redondeadas, encabezados numerados y tarjetas de precio con degradado en el color de la marca.
- **Impresión:** se imprime en tamaño carta, una sección por página.
- **Marca (⚙ Pricing → Proposal branding):**
  - Logo, nombre y colores. Por defecto sale Tasquill.
  - Cada cuenta puede poner su propia marca; sin logo, se usa el nombre como wordmark.
- **Perfil de empresa (⚙ Pricing → Company profile):**
  - Intro, estadísticas, credenciales, foto de trabajo, reseñas y años de garantía de mano de obra por división.
  - `{company}` se reemplaza por el nombre de la empresa.
- **Biblioteca de productos (⚙ Pricing → Product library):**
  - Cada producto tiene foto real, logo de la marca, descripción y su página "Why".
  - Un producto se usa cuando su texto de *match* aparece en el material de techo, en el modelo de panel o inversor, o en la marca de HVAC.
  - Vienen cargados GAF Timberline HDZ®, Enphase IQ8 y Mitsubishi Hyper-Heat.
  - Logos oficiales de marca: GAF (del PDF), Enphase, Mitsubishi Electric, Midea y Fujitsu (de Wikimedia Commons, `img/proposal/logo-*.png`). Cada tarjeta de "Your equipment" muestra el logo de su marca (`BRAND_LOGOS` en app.js, o el logo del producto en la biblioteca).
  - Midea y Fujitsu General tienen su página "Why" en la biblioteca (sin cifras de temperatura; ajústenlas en Product library con los datos del modelo). Las fotos de portada, del producto y del equipo son propias (`img/proposal/roof-cover.jpg`, `roof-shingle-detail.jpg`, `job-roof-crew.jpg`), no las del PDF. Un producto puede tener `cover` (foto de portada) además de `photo`.
  - Solar y HVAC tienen lo mismo: portada (`solar-cover.jpg`, `hvac-cover.jpg`), foto de producto (`solar-microinverter.jpg` para Enphase, `hvac-outdoor-winter.jpg` para Mitsubishi) y foto del equipo de trabajo por servicio (`job-solar-crew.jpg`, `job-hvac-tech.jpg`). En Company profile hay una foto y caption por división (roofing, solar, HVAC); el proposal usa la del primer servicio.
  - Para otras marcas (Midea, Fujitsu, paneles…) usen "+ HVAC brand" y suban las fotos oficiales del fabricante.

### Rendimiento

- **Causa:** el inicio de sesión descarga todos los registros. Un bug de escalamiento de alertas creó unas 56,000 tareas "Escalated (…)" en bucle (23 MB) y la app tardaba en abrir.
- **Corrección:** las tareas de escalamiento ya no se vuelven a escalar, y se crean como máximo 25 por pasada.
- **Limpieza:** se borraron las tareas basura. Hay copia de respaldo en `opsboss_private.tasks_escalation_backup_20261210`.

### Enviar la propuesta por email y firmar el contrato

- **✉ Email to customer** aparece en la propuesta, en el estimado y en el contrato. Abre un mensaje ya escrito (para, CC, asunto y texto) que se puede editar. El cliente recibe un correo con la marca Nexis Power: resumen de precios y el botón **Review & sign your proposal**, que lleva al portal. Las respuestas le llegan al rep. Al enviarlo, el estimado queda como *sent* y el envío se registra.
- **Envío directo:** lo hace la Edge Function `opsboss-email` con [Resend](https://resend.com). Para activarlo, un admin:
  1. crea la cuenta en Resend y verifica el dominio `tasquill.com` (agrega los registros DNS que pide Resend);
  2. en Supabase, *Edge Functions → Secrets*, agrega `RESEND_API_KEY` y, si quiere, `EMAIL_FROM` (por ejemplo `Nexis Power <team@tasquill.com>`). La llave nunca va en el código ni en el chat.
- **Si Resend no está configurado:** se envía por HighLevel si está conectado. Si no, se abre la app de correo del rep con el mensaje y el link ya puestos.
- **Contrato:** cada propuesta lleva su *Home Improvement Agreement*. Incluye partes, dirección, precio, depósito y saldo, y estas cláusulas: alcance, pagos (con el tope de 1/3 de depósito de MA), calendario, permisos, cambios, rebates, garantías, seguro y registro HIC con el aviso de c.142A, **derecho a cancelar en 3 días hábiles** y firma electrónica. El número HIC, el título y los términos se editan en **⚙ Pricing → Customer agreement**. Que los revise su abogado.
- **En el portal:** la propuesta termina con **✍ Sign Agreement**. El cliente abre el contrato, escribe su nombre, firma con el dedo o el mouse y acepta los términos. Al firmar, el servidor:
  - guarda una copia exacta de lo firmado (`agreement`), con IP y navegador;
  - crea la factura del depósito;
  - le muestra al cliente su contrato firmado, con el botón para pagar el depósito.
- En Tasquill, `#/agreement/<id>` muestra el contrato con la firma y se imprime a PDF.

Pruebas: `node opsboss/tests/agreement.js`.

## Planes de pago (Tasquill)
Cada empresa nueva empieza con **14 días de prueba** (todas las funciones, hasta 10 usuarios). Después elige un plan en **Settings → 💳 Plan & billing**:

| Plan | Usuarios incluidos | Precio | Usuario extra | IA / mes |
|---|---|---|---|---|
| Starter | 3 | $99/mes | $25 | 50 |
| Pro | 10 | $249/mes | $20 | 200 |
| Business | 25 | $499/mes | $15 | 600 |
| Enterprise | a medida | a medida | — | sin límite |

- Anual = 10 meses (2 gratis). Técnicos de campo cuentan como ½ usuario; subcontratistas y clientes del portal, gratis. Las invitaciones pendientes reservan su lugar.
- Los usuarios extra se suman solos a la suscripción (prorrateado) al invitar o quitar gente.
- Si un pago falla o se cancela: 7 días de gracia y después la cuenta queda en **solo lectura** (la base de datos rechaza cambios). Nunca se borran datos.
- Nexis Power (empresa principal) tiene plan interno: ilimitado y sin cobro.
- El super-admin ve el MRR en **Companies** y puede poner un plan a mano (Enterprise, “Billed by Tasquill” para cobrar fuera de Stripe, o extender la prueba).

**Activar el cobro con tarjeta (una sola vez, con la cuenta de Stripe de Tasquill):**
1. Supabase → Edge Functions → Secrets: `TASQUILL_STRIPE_SECRET_KEY` (sk_live_… o sk_test_…). Los productos y precios se crean solos en Stripe la primera vez.
2. Stripe → Developers → Webhooks → Add endpoint: `https://<proyecto>.supabase.co/functions/v1/opsboss-billing` con los eventos `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copia el *Signing secret* en el secreto `TASQUILL_STRIPE_WEBHOOK_SECRET`.
3. Stripe → Settings → Billing → Customer portal: guarda la configuración (permite actualizar tarjeta, ver facturas y cancelar).
Sin esos secretos, el botón de elegir plan muestra “Online billing isn’t set up yet” y el super-admin puede poner los planes a mano.
