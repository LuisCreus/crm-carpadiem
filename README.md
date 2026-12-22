# CRM Carpa Diem

CRM web de CARPADIEM IBÉRICA S.L. para gestionar leads, presupuestos (con la plantilla Word en SharePoint), eventos y planificación. Multiusuario y en tiempo real.

> Las especificaciones completas están en [`CLAUDE.md`](CLAUDE.md).

## Estado

| Fase | Qué | Estado |
|---|---|---|
| 0 | Cuentas, registro en Entra ID, repositorio | Hecha |
| 1 | Diseño de Inicio, Ficha de presupuesto y Planificación | Hecha |
| 2 | Login, modelo de datos, tiempo real, roles, historial y papelera | Hecha |
| 3 | Presupuestos, leads, eventos, planificación e importación de prueba | Hecha |
| 4 | Word y SharePoint (en `00. CRM PRUEBAS`) | Hecha |
| 5 | Montajes, hoja de montaje, material, inventario, avisos, Inicio y búsqueda | Hecha |
| 6 | Móvil: PWA instalable y diseño en vertical | Hecha |
| 7 | Copias de seguridad semanales en Excel | Hecha |
| 8–9 | Demo con el equipo y producción (datos del Excel importados, carpetas reales) | Hecha |
| 10 | Arreglos tras revisar el flujo con los datos reales | Hecha |
| 11 | Facturación: qué falta por facturar, numeración CD AAAA/n, pagadas = cobros | Hecha |
| 12 | PDF de las facturas con la plantilla de la hoja Emitir (02. PLANTILLAS/03. FACTURAS) → PENDIENTE SARA | Hecha |
| 13 | Botón «Correo»: borrador en Outlook (lcreus@carpa-diem.com) con el PDF de la factura | Hecha |
| 14 | Facturas recibidas de proveedores (gastos por evento o generales) → PENDIENTE SARA/02. RECIBIDAS | Hecha |
| 15 | Pagos a proveedores: fichero SEPA XML para Santander Empresas; Contactos (proveedores + intermediarios) | Hecha |
| 16 | Rentabilidad por evento (mes a mes) y «Pasar a la gestoría» por trimestre (mueve PDF, Excel resumen, borrador en Outlook) | Hecha |
| 17 | Conciliar con el banco: se sube el extracto del Santander (Norma 43, Excel o CSV) y cada movimiento se enlaza con su factura, se apunta como gasto (con reglas que se recuerdan) o se ignora. Una remesa de transferencias (un solo cargo en el banco) se concilia con todas las facturas de su fichero de pagos | Hecha |
| 18 | Finanzas: P&L por fecha de factura (lo facturado y lo que nos facturan cada mes), ingresos por categoría de producto (las del Excel contable: cada factura según su tipo y su descripción), costes variables y fijos, personal e intereses a mano, CAPEX con amortización desde la compra, EBITDA, EBIT, IS y beneficio neto | Hecha |
| Revisión | Seguridad (SharePoint acotado a CARPA DIEM, solo Microsoft, facturas y numeración protegidas), cobros sin duplicar, banco más robusto, carga de datos compartida, código «CD 001/27» desde 2027, Finanzas/Banco/Gestoría solo administrador | Hecha |
| Seguimiento | «Marcar como enviado» en la tarjeta Envío del presupuesto, con el día en que se envió (se puede corregir); si pasan los días de seguimiento (Ajustes) y sigue sin respuesta, sale un recordatorio en Inicio para escribir al cliente | Hecha |
| Versiones | «Crear V02» ya no copia el Word: todas las versiones de un presupuesto usan el mismo Word y cada una guarda su PDF (V01, V02…). El PDF de otra versión no se pisa nunca | Hecha |
| Avisos de Inicio | Los avisos salen agrupados por categorías que se despliegan (leads, presupuestos, montajes y eventos, facturas y cobros, pagos a proveedores). Cada aviso se puede «Quitar» (deja de salir para todo el equipo y se recupera desde «Quitados») y la próxima acción de un lead se marca como «Hecho» | Hecha |
| Facturas sin evento | En Facturas, «Nueva factura» prepara una factura que no es de ningún evento (una venta, una comisión, un alquiler suelto…): a quién se factura (salen clientes, proveedores y a quien ya se ha facturado), concepto e importe, y se emite como las demás, con la misma numeración. No apunta cobros en ningún presupuesto, no sale en «Revisar emparejamiento» y en la P&L va a la categoría que diga su concepto (si no, «Otros») | Hecha |
| Revisión de la P&L | La P&L enseña siempre todas las partidas de coste de la lista (fijos y variables), en su orden y aunque estén a cero, como el Excel contable: así se ve si falta alguna (el seguro, los peajes…). Los gastos sin factura solo entran al conciliar el banco, y debajo de la tabla se dice de qué fecha a qué fecha está cargado el extracto. El lector de facturas en PDF acierta más: importes en columnas o pegados (busca la base, la cuota de IVA y el total que cuadran entre sí), facturas en inglés (céntimos con punto), la fecha de la factura y no la del albarán, el vencimiento o el alquiler, y nunca toma un importe por el número de factura. Al guardar un gasto nuevo (en Gastos o desde el banco) se avisa si puede estar ya apuntado: mismo proveedor y número, o mismo importe en fechas cercanas; las facturas repetidas cuentan dos veces en la P&L | Hecha |
| Proyectos largos en el calendario | En Planificación, un proyecto de larga duración (Peñalagos) enseña cada mes lo suyo en vez de «sin importe»: la mensualidad de ese mes (cobrada, pendiente de cobro o sin facturar) y las demás facturas del proyecto con fecha de ese mes. Cada mensualidad es del mes que nombra su concepto («Mensualidad agosto»), aunque la factura se hiciera antes o después. El total de cada mes lo incluye y el nº de eventos del año cuenta cada evento una sola vez. La P&L no cambia: sigue por fecha de factura | Hecha |
| Facturas en papel | Las facturas que nos dan impresas (gasolineras, tiendas…) y que se entregan en mano a la gestoría no se escanean: al apuntar el cargo del banco («Apuntar factura o gasto») o en Facturas → Recibidas se marca «La tengo en papel». El gasto queda como una factura más, con su IVA (en la P&L cuenta la base) y sin archivo: en las listas sale como «factura en papel», en Gestoría como «En papel · se entrega en mano» (al pasar el trimestre se listan las que hay que llevar) y en el Excel del trimestre va en la columna «Documento». La regla del banco recuerda que ese cargo viene con factura en papel, y el texto que se propone para recordar un pago con tarjeta es el nombre de la tienda. Un gasto apuntado sin IVA que resulta tener factura se corrige en «Editar» (marcar «en papel» → «Poner el 21 % sin cambiar el total») | Hecha |
| Rentabilidad bruta media | En Finanzas → Rentabilidad, arriba, junto a ingresos, gastos y margen bruto: la media del % de margen de los eventos ya celebrados del año (cada evento cuenta igual, sea grande o pequeño) y, si hay eventos celebrados en otros años, la de todos. No entran los eventos por hacer (aún sin gastos), los cancelados ni los proyectos de larga duración | Hecha |
| Correo de la gestoría | La gestoría no entra en nuestro SharePoint, así que el correo del trimestre lleva adjuntas todas las facturas: «Pasar a la gestoría» (Facturas → Gestoría) crea un borrador en Outlook con un ZIP con los PDF (carpetas 01. EMITIDAS y 02. RECIBIDAS) y el Excel resumen, que en «Documento» dice el nombre de cada PDF y en «Pasada a gestoría» el día. Antes de crearlo se ve lo que va y se pueden cambiar el asunto y el texto («Buenos días, …: Te envío adjuntas las facturas del 4º trimestre de 2026…», como en el CRM de Gilca Sound; el nombre de la persona de la gestoría se pone en Ajustes). Si ya se había pasado parte del trimestre, se elige entre mandarlo todo o solo lo que la gestoría todavía no tiene; con todo pasado, «Volver a preparar el correo» lo crea otra vez. Además mueve los PDF de PENDIENTE SARA a su trimestre (también el que se le pone a una factura después de pasarla), marca las facturas y guarda el Excel. Si el ZIP pasa de 25 MB o Outlook no lo acepta, queda guardado en la carpeta del trimestre para adjuntarlo a mano. Los archivos de PENDIENTE SARA que no son de ninguna factura del CRM ni se mandan ni se mueven: la pantalla los lista. El CRM nunca envía: el correo se revisa y se envía desde Outlook | Hecha |
| Agenda de clientes y contactos | Contactos → «Clientes»: todos los clientes con sus contactos (nombre, rol, teléfono y email), con buscador (por nombre, teléfono, email o nº de presupuesto) y una ficha por cliente con sus presupuestos, eventos y leads, desde la que se llama o se escribe, se añaden o corrigen contactos y se crea un presupuesto. Al crear un presupuesto o un lead, el cliente se elige de la agenda al escribir (no se da de alta dos veces: si el nombre coincide con uno guardado hay que decir si es el mismo) y sus contactos ya salen puestos; en los contactos se sugieren las personas ya guardadas (de otros clientes, intermediarios o leads) y se rellenan su rol, teléfono y email. Un contacto que el cliente ya tiene no se repite: solo se le completa lo que faltaba. Si el cliente tiene presupuestos sin respuesta, se pregunta si el nuevo es otra opción del mismo evento (misma carpeta; al aceptar una, las demás se descartan solas). Cada opción puede llevar nombre («Plan A», «Plan B»…): sale junto al número y en el nombre del Word y del PDF (`PRESUPUESTO CD 102 LUCÍA HERRERO PLAN B V01`), no en la carpeta. El administrador puede unir dos fichas del mismo cliente («Unir ficha repetida»). El buscador general (Ctrl+K) también encuentra clientes y la copia semanal lleva una hoja «Contactos» | Hecha |

## Piezas

| Pieza | Servicio |
|---|---|
| Código | GitHub (repositorio privado `LuisCreus/crm-carpadiem`) |
| App web | Next.js 16 + TypeScript + Tailwind 4 + shadcn/ui |
| Base de datos y tiempo real | Supabase, proyecto `dvfqrleonfkyibsrfzut` (región París) |
| Login | Microsoft Entra ID (registro "CRM Carpa Diem") a través de Supabase Auth |
| Documentos | SharePoint con Microsoft Graph (Fase 4) |
| Hosting de la demo | Vercel (equipo `carpa-diem`) |

## Arrancar el proyecto en el ordenador

Hace falta Node.js 24 y Git (ya instalados).

```bash
npm install          # solo la primera vez o si cambian las dependencias
npm run dev          # abre http://localhost:3000
```

Antes, crea `.env.local` copiando `.env.example` y rellena las claves.

Otros comandos:

```bash
npm test             # tests (numeración, historial, papelera, formatos…)
npm run build        # compila como en producción
npm run db:push      # sube las migraciones nuevas a Supabase (pide confirmación)
```

> Las tres primeras migraciones se aplicaron pegándolas en el *SQL Editor* de Supabase. Antes de usar `db:push` por primera vez hay que enlazar el proyecto (`npx.cmd supabase login` y `npx.cmd supabase link --project-ref dvfqrleonfkyibsrfzut`) y marcarlas como aplicadas con `npx.cmd supabase migration repair --status applied 20261028170000 20261028170100 20261028170200`.

```bash
# (en PowerShell usa npx.cmd y npm.cmd: Windows bloquea npx.ps1)
```

## Qué hace cada parte

```
src/
  app/
    login/               Pantalla de entrada ("Entrar con Microsoft")
    auth/callback/       Vuelta desde Microsoft tras iniciar sesión
    auth/salir/          Cerrar sesión
    (app)/               Todo lo que necesita sesión iniciada
      layout.tsx         Menú lateral (ordenador) y pestañas de abajo (móvil)
      page.tsx           Inicio
      page.tsx, inicio.tsx  Inicio: avisos de hoy y de la semana, próximos eventos y números
      presupuestos/      Lista y buscador, nuevo/duplicar/otra opción, ficha con Word, PDF y cobros
      leads/             Alta rápida, Kanban y tabla
      eventos/           Lista y ficha: seguro de lluvia, montaje, hoja de montaje y material
      planificacion/     12 meses, calendario mensual y semanal (montajes en colores)
      facturas/          Por emitir, emitidas sin cobrar y pagadas
      inventario/        Material y avisos de solapes
      clientes/          La agenda: clientes con sus contactos, buscador y ficha de cada cliente
      intermediarios/    Wedding planners, fincas… con historial
      ajustes/           Solo admin: usuarios, dominios permitidos y numeración por año
      papelera/          Solo admin: restaurar o borrar definitivamente
      mas/               Pestaña "Más" del móvil
  components/            Piezas de interfaz (shadcn/ui en components/ui)
  hooks/use-tabla-en-vivo.ts   Carga datos y los recarga al instante cuando alguien cambia algo
  lib/
    auth.ts              Usuario actual y comprobación de administrador
    formato.ts           Importes "13.246 €" y fechas "dd/mm/aaaa"
    negocio.ts           Estados, nombres de carpetas y archivos, seguro de lluvia
    agenda.ts            Agenda: qué clientes y personas se sugieren, cuándo dos contactos son la misma persona
    operativa.ts         Control de material, solapes de inventario, avisos y números
    planificacion.ts     Reparto de eventos por meses y calendario
    word/controles.ts    Controles de contenido del Word (rellenar, leer el total)
    graph/sharepoint.ts  SharePoint por Microsoft Graph (carpetas, archivos, PDF)
    documentos.ts        Acciones de Word/PDF/carpetas que usa la ficha del presupuesto
    hoja-montaje.ts      PDF de la hoja de montaje (sin precios)
    supabase/            Conexión con Supabase (navegador, servidor y proxy de sesión)
  proxy.ts               Refresca la sesión y manda a /login a quien no la tenga

supabase/
  migrations/            El modelo de datos, en SQL (se aplica con `npm run db:push`)
    …_base.sql           Ajustes, usuarios, listas editables e historial de cambios
    …_negocio.sql        Clientes, leads, presupuestos, numeración, cobros, eventos, inventario
    …_permisos.sql       Quién puede ver y cambiar qué, papelera y tiempo real
  tests/                 Tests de la base de datos sobre un Postgres en memoria
```

## Cómo funciona la seguridad

- **Entrar:** solo con Microsoft, solo cuentas del tenant de Grupo Gilca y solo de los dominios de *Ajustes → Dominios permitidos* (de momento `carpa-diem.com`). Si alguien de otro dominio lo intenta, la base de datos rechaza el alta.
- **Administrador:** `lcreus@carpa-diem.com` recibe el rol de administrador al entrar por primera vez. Desde *Ajustes* puede hacer administrador a otra persona o desactivar un usuario.
- **Permisos en la base de datos** (no solo en la pantalla): todo el equipo ve y edita todo; solo el administrador cambia listas y ajustes, ve la papelera, restaura y borra definitivamente.
- **Borrar:** cualquier usuario puede "borrar", pero el registro va a la papelera.
- **Historial:** cada alta, cambio, borrado y restauración queda registrado con quién, cuándo y qué cambió (valor anterior → nuevo). Nadie puede modificarlo.
- **Numeración:** `CD` + 3 dígitos, correlativa por año de creación. La da la base de datos con un bloqueo, así que nunca se repite aunque dos personas creen presupuestos a la vez. 2026 empieza en el 13.

## Decisiones técnicas

- **Cache Components de Next.js desactivado:** el CRM es una app con sesión y los datos llegan en vivo desde Supabase, así que no aporta nada y complica el código.
- **Login a través de Supabase Auth (proveedor Azure):** así la base de datos sabe quién es cada usuario y aplica los permisos fila a fila.
- **SharePoint con permiso `Sites.Selected`:** el CRM solo podrá tocar el sitio GrupoGS (se configura en la Fase 4).

## Copias de seguridad

- **Cada lunes a las 6:00 UTC** (7:00 en invierno y 8:00 en verano, hora de Madrid) Vercel llama a `/api/copias/semanal` (ver `vercel.json`). Se genera `CRM CARPA DIEM AAAA-MM-DD.xlsx` con las hojas Presupuestos, Eventos, Leads, Contactos (la agenda), Cobros, Facturas, Gastos, Material, P&L, Equipos y Banco, y se guarda en `SP_COPIAS`. Se conservan las 12 últimas; las anteriores van a la papelera de reciclaje de SharePoint.
- **Ajustes → Copias de seguridad** (solo administrador): "Exportar ahora" y "Descargar Excel".
- **Base de datos:** el plan gratuito de Supabase **no hace copias automáticas**. El plan Pro (unos 25 $/mes) guarda una copia diaria de los últimos **7 días**; con el complemento PITR se puede volver a cualquier momento (con coste extra). Lo decidiremos en la Fase 9.

## Secretos

Las claves **nunca** se suben a GitHub. Van en `.env.local` (ignorado por git), en Supabase y en las variables de entorno de Vercel.

- **Secreto de cliente de Entra ID:** caduca a los 24 meses de crearlo. Antes de que caduque, crea uno nuevo en Entra ID y cámbialo en Supabase (*Authentication → Providers → Azure*), en `.env.local` y en Vercel.

## Preparado para el ERP (no construido)

Facturas, datos fiscales, costes por evento y margen colgarán de `eventos` y `presupuestos`. Todas las tablas ya guardan quién y cuándo, y los importes son `numeric(12,2)`.
