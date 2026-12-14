// Operativa de eventos: control de material, solapes de inventario, avisos y números.
// Funciones puras (sin base de datos) para poder probarlas con tests.

import { formatoEuros, hoyMadrid } from "@/lib/formato";
import { avisarSeguro, fechaLimiteSeguro, type EstadoPresupuesto, type PrecisionFecha } from "@/lib/negocio";
import { cuotaDelMes, mensualidadesPendientes, nombreMes, ultimoDia, type Cuota } from "@/lib/cuotas";

// ---------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------

export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

// "2026-11-07" se queda igual; un instante ("2026-11-06T23:30:00Z") pasa al día de Madrid (el 7)
export const diaDe = (fechaHora: string | null | undefined) =>
  !fechaHora ? null : fechaHora.length <= 10 ? fechaHora : hoyMadrid(new Date(fechaHora));

// Lunes y domingo de la semana de "hoy"
export function semanaDe(hoy: string): { desde: string; hasta: string } {
  const [a, m, d] = hoy.split("-").map(Number);
  const dia = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7;
  const desde = sumarDias(hoy, -dia);
  return { desde, hasta: sumarDias(desde, 6) };
}

// ---------------------------------------------------------------------
// Control de material por evento: OK / FALTAN / SOBRAN
// ---------------------------------------------------------------------

export type Movimiento = { material: string; cantidad: number; sentido: "sale" | "entra" };
export type EstadoMaterial = "pendiente" | "ok" | "faltan" | "sobran";
export type LineaControl = { material: string; sale: number; entra: number; estado: EstadoMaterial; diferencia: number };

const claveMaterial = (m: string) => m.trim().toLocaleLowerCase("es-ES").replace(/\s+/g, " ");

export function controlMaterial(movimientos: Movimiento[]): LineaControl[] {
  const lineas = new Map<string, LineaControl & { conEntrada: boolean }>();
  for (const mv of movimientos) {
    const k = claveMaterial(mv.material);
    const l = lineas.get(k) ?? { material: mv.material.trim(), sale: 0, entra: 0, estado: "pendiente", diferencia: 0, conEntrada: false };
    if (mv.sentido === "sale") l.sale += mv.cantidad;
    else { l.entra += mv.cantidad; l.conEntrada = true; }
    lineas.set(k, l);
  }
  return [...lineas.values()].map(({ conEntrada, ...l }) => {
    const diferencia = l.entra - l.sale;
    const estado: EstadoMaterial = !conEntrada ? "pendiente" : diferencia === 0 ? "ok" : diferencia < 0 ? "faltan" : "sobran";
    return { ...l, diferencia, estado };
  });
}

// ---------------------------------------------------------------------
// Ocupación de material: avisa si eventos solapados piden más de lo que hay
// ---------------------------------------------------------------------

export type EventoOcupacion = {
  id: string;
  nombre: string;
  // Días que el material está fuera: del montaje al desmontaje (o las fechas del evento)
  desde: string;
  hasta: string;
  material: { inventarioId: string; cantidad: number }[];
};
export type Inventario = { id: string; material: string; cantidad: number };
export type Solape = { inventarioId: string; material: string; desde: string; hasta: string; pedido: number; disponible: number; eventos: string[]; eventoIds: string[] };

export function rangoOcupacion(e: {
  fecha_precision: PrecisionFecha; fecha_inicio: string | null; fecha_fin: string | null;
  montaje_inicio?: string | null; desmontaje_fin?: string | null; desmontaje_inicio?: string | null;
}): { desde: string; hasta: string } | null {
  if (e.fecha_precision === "por_definir" || !e.fecha_inicio) return null;
  let desde = e.fecha_inicio;
  let hasta = e.fecha_fin && e.fecha_fin > e.fecha_inicio ? e.fecha_fin : e.fecha_inicio;
  if (e.fecha_precision === "mes") {
    // Solo mes: se reserva el mes entero para no quedarse corto
    const [a, m] = e.fecha_inicio.split("-").map(Number);
    desde = `${a}-${String(m).padStart(2, "0")}-01`;
    hasta = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  }
  const montaje = diaDe(e.montaje_inicio);
  const desmontaje = diaDe(e.desmontaje_fin ?? e.desmontaje_inicio);
  if (montaje && montaje < desde) desde = montaje;
  if (desmontaje && desmontaje > hasta) hasta = desmontaje;
  return { desde, hasta };
}

export function solapesMaterial(eventos: EventoOcupacion[], inventario: Inventario[]): Solape[] {
  const resultado: Solape[] = [];
  for (const item of inventario) {
    const usan = eventos.filter((e) => e.material.some((m) => m.inventarioId === item.id && m.cantidad > 0));
    if (!usan.length) continue;
    // Recorrer los días en los que cambia la ocupación
    const fechas = [...new Set(usan.flatMap((e) => [e.desde, sumarDias(e.hasta, 1)]))].sort();
    let actual: Solape | null = null;
    for (let i = 0; i < fechas.length - 1; i++) {
      const dia = fechas[i];
      const activos = usan.filter((e) => e.desde <= dia && dia <= e.hasta);
      const pedido = activos.reduce((s, e) => s + cantidadDe(e, item.id), 0);
      const hastaTramo = sumarDias(fechas[i + 1], -1);
      if (pedido > item.cantidad) {
        const nombres = activos.map((e) => e.nombre);
        if (actual && actual.pedido === pedido && actual.eventos.join() === nombres.join() && sumarDias(actual.hasta, 1) === dia) {
          actual.hasta = hastaTramo;
        } else {
          actual = { inventarioId: item.id, material: item.material, desde: dia, hasta: hastaTramo, pedido, disponible: item.cantidad, eventos: nombres, eventoIds: activos.map((e) => e.id) };
          resultado.push(actual);
        }
      } else {
        actual = null;
      }
    }
  }
  return resultado.sort((a, b) => a.desde.localeCompare(b.desde));
}

function cantidadDe(e: EventoOcupacion, inventarioId: string) {
  return e.material.filter((m) => m.inventarioId === inventarioId).reduce((s, m) => s + m.cantidad, 0);
}

// ---------------------------------------------------------------------
// Avisos (Inicio)
// ---------------------------------------------------------------------

export type TipoAviso = "seguimiento" | "accion_lead" | "reunion" | "lead_parado" | "montaje" | "desmontaje" | "seguro" | "cobro" | "factura" | "factura_cobro" | "pago";
// clave: identifica el aviso (tipo + registro + fecha). Sirve para «Quitar» un aviso de Inicio: si la
// situación cambia (otra fecha, otro seguimiento…), la clave es otra y el aviso vuelve a salir.
export type Aviso = { clave: string; tipo: TipoAviso; fecha: string; titulo: string; detalle: string; href: string; urgente: boolean; presupuestoId?: string; leadId?: string };

// Categorías de Inicio (en el orden del menú): los avisos salen agrupados y cada grupo se despliega
export const GRUPOS_AVISOS: { clave: string; nombre: string; tipos: TipoAviso[] }[] = [
  { clave: "leads", nombre: "Leads", tipos: ["reunion", "accion_lead", "lead_parado"] },
  { clave: "presupuestos", nombre: "Presupuestos", tipos: ["seguimiento"] },
  { clave: "eventos", nombre: "Montajes y eventos", tipos: ["montaje", "desmontaje", "seguro"] },
  { clave: "facturas", nombre: "Facturas y cobros", tipos: ["factura", "factura_cobro", "cobro"] },
  { clave: "pagos", nombre: "Pagos a proveedores", tipos: ["pago"] },
];
export type GrupoAvisos = { clave: string; nombre: string; avisos: Aviso[]; urgentes: number };
export function agruparAvisos(avisos: Aviso[]): GrupoAvisos[] {
  return GRUPOS_AVISOS
    .map((g) => {
      const lista = avisos.filter((a) => g.tipos.includes(a.tipo));
      return { clave: g.clave, nombre: g.nombre, avisos: lista, urgentes: lista.filter((a) => a.urgente).length };
    })
    .filter((g) => g.avisos.length > 0);
}

export type PresupuestoAvisos = {
  id: string; codigo: string; cliente: string; estado: EstadoPresupuesto; enviado_at: string | null;
  seguimiento_desde?: string | null; // creado, último cambio de estado o último seguimiento (solo los nuevos)
};
export type EventoAvisos = {
  id: string; cliente: string; estado: string; modalidad: "confirmado" | "seguro";
  fecha_precision: PrecisionFecha; fecha_inicio: string | null; fecha_fin: string | null;
  montaje_inicio: string | null; desmontaje_inicio: string | null;
  importe: number | null; cobrado: number; ubicacion: string | null;
  es_larga_duracion?: boolean; cuota_mensual?: number | null; cuotas?: Cuota[];
};
export type FacturaAvisos = {
  id: string; evento_id: string | null; tipo: string; estado: string; importe: number;
  codigo: string | null; fecha_emision: string | null; correo_preparado_at?: string | null;
  fact_nombre?: string | null; // a quién se factura: es el título del aviso de las que no son de ningún evento
};
export type LeadAvisos = {
  id: string; cliente_nombre: string; estado: string; proxima_accion_fecha: string | null; proxima_accion_texto: string | null;
  reunion_at?: string | null; seguimiento_desde?: string | null; contacto_nombre?: string | null;
};

export type AjustesAvisos = {
  diasSeguimiento: number; diasLimiteSeguro: number; diasAvisoSeguro: number;
  diasAvisoResto?: number; diasAvisoCobroFactura?: number; diasAvisoPago?: number;
};
export type GastoAvisos = { id: string; proveedor: string; total: number; vencimiento: string | null; estado: string };

const hora = (fechaHora: string) => new Date(fechaHora).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });

export function calcularAvisos(
  hoy: string,
  datos: { presupuestos: PresupuestoAvisos[]; eventos: EventoAvisos[]; leads: LeadAvisos[]; facturas?: FacturaAvisos[]; gastos?: GastoAvisos[] },
  ajustes: AjustesAvisos,
): Aviso[] {
  const avisos: Aviso[] = [];
  const { hasta: finSemana } = semanaDe(hoy);
  const manana = sumarDias(hoy, 1);

  // Seguimiento: N días (7) sin cambios desde que se creó, cambió de estado o se le escribió al cliente
  for (const p of datos.presupuestos) {
    if (p.seguimiento_desde) {
      if (p.estado !== "borrador" && p.estado !== "pendiente") continue;
      const desde = diaDe(p.seguimiento_desde)!;
      const toca = sumarDias(desde, ajustes.diasSeguimiento);
      if (toca <= hoy) {
        // Enviado y sin novedades desde ese día: "Enviado el 17/11 · sin respuesta"
        const enviado = p.estado === "pendiente" && diaDe(p.enviado_at) === desde;
        avisos.push({
          clave: `seguimiento:${p.id}:${toca}`, tipo: "seguimiento", fecha: toca, titulo: `${p.codigo} · ${p.cliente}`, href: `/presupuestos/${p.id}`, urgente: true, presupuestoId: p.id,
          detalle: enviado
            ? `Enviado el ${formatoCorto(desde)} · sin respuesta · escribe al cliente`
            : `${p.estado === "borrador" ? "Borrador" : "Pendiente"} sin cambios desde el ${formatoCorto(desde)} · escribe al cliente`,
        });
      }
      continue;
    }
    // Los de antes: enviado hace N días o más y sigue Pendiente
    if (p.estado !== "pendiente" || !p.enviado_at) continue;
    const toca = sumarDias(diaDe(p.enviado_at)!, ajustes.diasSeguimiento);
    if (toca <= hoy) {
      avisos.push({ clave: `seguimiento:${p.id}:${toca}`, tipo: "seguimiento", fecha: toca, titulo: `${p.codigo} · ${p.cliente}`, detalle: `Enviado el ${formatoCorto(diaDe(p.enviado_at)!)} · sin respuesta`, href: `/presupuestos/${p.id}`, urgente: true, presupuestoId: p.id });
    }
  }

  // Reuniones agendadas con leads: desde una semana antes hasta el mismo día
  for (const l of datos.leads) {
    if (!l.reunion_at || ["perdido"].includes(l.estado)) continue;
    const dia = diaDe(l.reunion_at)!;
    if (dia < hoy || dia > sumarDias(hoy, 7)) continue;
    const hora = new Date(l.reunion_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
    avisos.push({
      clave: `reunion:${l.id}:${dia}`, tipo: "reunion", fecha: dia, titulo: `Reunión con ${l.cliente_nombre}`, href: "/leads", urgente: dia <= sumarDias(hoy, 1), leadId: l.id,
      detalle: `${dia === hoy ? "Hoy" : dia === sumarDias(hoy, 1) ? "Mañana" : formatoCorto(dia)} a las ${hora}${l.contacto_nombre ? ` · ${l.contacto_nombre}` : ""}`,
    });
  }

  // Leads sin avances en una semana (y sin nada pendiente agendado): ¿sigue adelante o se ha caído?
  for (const l of datos.leads) {
    if (!l.seguimiento_desde || ["ganado", "perdido", "presupuesto_enviado"].includes(l.estado)) continue;
    if ((l.proxima_accion_fecha && l.proxima_accion_fecha >= hoy) || (l.reunion_at && diaDe(l.reunion_at)! >= hoy)) continue;
    const desde = diaDe(l.seguimiento_desde)!;
    const toca = sumarDias(desde, ajustes.diasSeguimiento);
    if (toca > hoy) continue;
    avisos.push({
      clave: `lead_parado:${l.id}:${toca}`, tipo: "lead_parado", fecha: toca, titulo: l.cliente_nombre, href: "/leads", urgente: false, leadId: l.id,
      detalle: `Sin avances desde el ${formatoCorto(desde)}: ¿sigue adelante o se ha caído?`,
    });
  }

  // Próximas acciones de leads, vencidas o de esta semana
  for (const l of datos.leads) {
    if (!l.proxima_accion_fecha || ["ganado", "perdido"].includes(l.estado) || l.proxima_accion_fecha > finSemana) continue;
    avisos.push({ clave: `accion_lead:${l.id}:${l.proxima_accion_fecha}`, tipo: "accion_lead", fecha: l.proxima_accion_fecha, titulo: l.cliente_nombre, detalle: l.proxima_accion_texto || "Próxima acción", href: "/leads", urgente: l.proxima_accion_fecha <= hoy, leadId: l.id });
  }

  for (const e of datos.eventos) {
    if (e.estado !== "activo") continue;
    const montaje = diaDe(e.montaje_inicio);
    if (montaje && montaje >= hoy && montaje <= finSemana) {
      avisos.push({ clave: `montaje:${e.id}:${montaje}`, tipo: "montaje", fecha: montaje, titulo: e.cliente, detalle: `${e.ubicacion ?? ""} · ${hora(e.montaje_inicio!)}`.replace(/^ · /, ""), href: `/eventos/${e.id}`, urgente: montaje <= manana });
    }
    const desmontaje = diaDe(e.desmontaje_inicio);
    if (desmontaje && desmontaje >= hoy && desmontaje <= finSemana) {
      avisos.push({ clave: `desmontaje:${e.id}:${desmontaje}`, tipo: "desmontaje", fecha: desmontaje, titulo: e.cliente, detalle: `${e.ubicacion ?? ""} · ${hora(e.desmontaje_inicio!)}`.replace(/^ · /, ""), href: `/eventos/${e.id}`, urgente: desmontaje <= manana });
    }
    // Seguro de lluvia: avisar desde N días antes del plazo
    if (e.modalidad === "seguro" && e.fecha_precision === "dia" && e.fecha_inicio) {
      const limite = fechaLimiteSeguro(e.fecha_inicio, ajustes.diasLimiteSeguro);
      if (avisarSeguro(e.fecha_inicio, hoy, ajustes.diasLimiteSeguro, ajustes.diasAvisoSeguro) || (limite < hoy && e.fecha_inicio >= hoy)) {
        avisos.push({ clave: `seguro:${e.id}:${limite}`, tipo: "seguro", fecha: limite, titulo: e.cliente, detalle: limite < hoy ? `Plazo vencido el ${formatoCorto(limite)}: ¿sigue adelante?` : `Decide como tarde el ${formatoCorto(limite)}`, href: `/eventos/${e.id}`, urgente: limite <= hoy });
      }
    }
    // Cobro pendiente después del evento
    const fin = e.fecha_fin ?? e.fecha_inicio;
    if (e.fecha_precision === "dia" && fin && fin < hoy && e.importe !== null && e.cobrado < e.importe) {
      avisos.push({ clave: `cobro:${e.id}`, tipo: "cobro", fecha: fin, titulo: e.cliente, detalle: `Evento del ${formatoCorto(fin)} · faltan ${formatoEuros(e.importe - e.cobrado)}`, href: `/eventos/${e.id}`, urgente: true });
    }
  }

  avisos.push(...avisosFacturas(hoy, datos.eventos, datos.facturas ?? [], ajustes));

  // Facturas de proveedores que vencen pronto o ya han vencido
  for (const g of datos.gastos ?? []) {
    if (g.estado !== "pendiente" || !g.vencimiento) continue;
    if (sumarDias(g.vencimiento, -(ajustes.diasAvisoPago ?? 3)) > hoy) continue;
    avisos.push({ clave: `pago:${g.id}`, tipo: "pago", fecha: g.vencimiento, titulo: g.proveedor, href: "/facturas/recibidas", urgente: g.vencimiento <= hoy,
      detalle: `${g.vencimiento < hoy ? "Vencida el" : "Vence el"} ${formatoCorto(g.vencimiento)} · ${euros(g.total)}` });
  }
  return avisos.sort((a, b) => Number(b.urgente) - Number(a.urgente) || a.fecha.localeCompare(b.fecha));
}

const euros = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 2, useGrouping: true })} €`;

// Facturas: reserva por emitir (en cuanto se acepta), resto desde N días antes del evento,
// las que no son de ningún evento en cuanto se preparan, emitidas sin cobrar desde N días después
// y la mensualidad de los proyectos de larga duración
function avisosFacturas(hoy: string, eventos: EventoAvisos[], facturas: FacturaAvisos[], ajustes: AjustesAvisos): Aviso[] {
  const avisos: Aviso[] = [];
  const evento = new Map(eventos.map((e) => [e.id, e]));
  const diasResto = ajustes.diasAvisoResto ?? 7;
  const diasCobro = ajustes.diasAvisoCobroFactura ?? 15;
  for (const f of facturas) {
    const e = f.evento_id ? evento.get(f.evento_id) : undefined;
    const href = e ? `/eventos/${e.id}` : "/facturas";
    const quien = e?.cliente ?? f.fact_nombre ?? "Factura";
    // Sin evento: no hay fecha que esperar, se emite cuando se prepara
    if (f.estado === "prevista" && !f.evento_id) {
      avisos.push({ clave: `factura:${f.id}`, tipo: "factura", fecha: hoy, titulo: quien, detalle: `Factura sin evento por emitir · ${euros(f.importe)}`, href, urgente: true });
    }
    if (f.estado === "prevista" && e?.estado === "activo") {
      if (f.tipo === "reserva") {
        avisos.push({ clave: `factura:${f.id}`, tipo: "factura", fecha: hoy, titulo: quien, detalle: `Factura de reserva por emitir · ${euros(f.importe)}`, href, urgente: true });
      } else if (f.tipo !== "mensualidad" && e.fecha_precision === "dia" && e.fecha_inicio) {
        const desde = sumarDias(e.fecha_inicio, -diasResto);
        if (desde <= hoy) {
          const que = f.tipo === "resto" ? "Factura del resto" : "Factura";
          avisos.push({ clave: `factura:${f.id}`, tipo: "factura", fecha: e.fecha_inicio, titulo: quien,
            detalle: `${que} por emitir · ${euros(f.importe)} · evento el ${formatoCorto(e.fecha_inicio)}`,
            href, urgente: e.fecha_inicio <= hoy });
        }
      }
    }
    // Emitida pero sin enviar al cliente
    if (f.estado === "emitida" && f.correo_preparado_at === null) {
      avisos.push({ clave: `factura_envio:${f.id}`, tipo: "factura", fecha: f.fecha_emision ?? hoy, titulo: `${f.codigo} · ${quien}`, detalle: "Emitida, falta enviarla al cliente", href: "/facturas", urgente: true });
      continue;
    }
    if (f.estado === "emitida" && f.fecha_emision) {
      const toca = sumarDias(f.fecha_emision, diasCobro);
      if (toca <= hoy) {
        avisos.push({ clave: `factura_cobro:${f.id}`, tipo: "factura_cobro", fecha: toca, titulo: `${f.codigo} · ${quien}`, detalle: `Emitida el ${formatoCorto(f.fecha_emision)} · sin cobrar (${euros(f.importe)} sin IVA)`, href, urgente: true });
      }
    }
  }
  // Carpas de temporada: la mensualidad se factura a final de cada mes (aviso desde 5 días antes)
  for (const e of eventos) {
    if (e.estado !== "activo" || !e.es_larga_duracion || !e.fecha_inicio) continue;
    const emitidas = facturas.filter((f) => f.evento_id === e.id && f.tipo === "mensualidad" && f.estado !== "prevista").length;
    for (const mes of mensualidadesPendientes(e.fecha_inicio, e.fecha_fin, hoy, emitidas)) {
      const cuota = cuotaDelMes(e.cuotas ?? [], mes, e.cuota_mensual ?? null);
      const fin = ultimoDia(mes);
      const actual = mes === hoy.slice(0, 7);
      avisos.push({
        clave: `mensualidad:${e.id}:${mes}`, tipo: "factura", fecha: fin, titulo: e.cliente, href: `/eventos/${e.id}`, urgente: !actual || hoy >= fin,
        detalle: `Mensualidad de ${nombreMes(mes)} ${actual ? "por emitir a final de mes" : "sin emitir"}${cuota ? ` · ${euros(cuota)}` : ""}`,
      });
    }
  }
  return avisos;
}

function formatoCorto(fecha: string) {
  const [a, m, d] = fecha.split("-");
  return `${d}/${m}/${a}`;
}

// ---------------------------------------------------------------------
// Números del mes y del año
// ---------------------------------------------------------------------

export type PresupuestoNumeros = { estado: EstadoPresupuesto; enviado_at: string | null; importe: number | null; reserva_pct: number | null; anio?: number };
export type Numeros = {
  enviados: number;
  aceptados: number;
  tasaAceptacion: number | null;
  presupuestado: number;
  aceptado: number;
};

const ACEPTADOS: EstadoPresupuesto[] = ["aceptado", "reserva_pagada", "pagado"];

// Sobre los presupuestos ENVIADOS en el periodo (aaaa-mm o aaaa). Los importados del
// Excel no tienen fecha de envío: cuentan en el año de su número, pero no en ningún mes.
// Las "Descartada" no cuentan: son otras opciones de una oportunidad que ya se aceptó.
function enviadoEn(p: PresupuestoNumeros, periodo: string): boolean {
  if (p.estado === "descartada") return false;
  if (p.enviado_at) return diaDe(p.enviado_at)!.startsWith(periodo);
  return periodo.length === 4 && p.estado !== "borrador" && String(p.anio) === periodo;
}

export function numerosPeriodo(presupuestos: PresupuestoNumeros[], periodo: string): Numeros {
  const delPeriodo = presupuestos.filter((p) => enviadoEn(p, periodo));
  const aceptadosLista = delPeriodo.filter((p) => ACEPTADOS.includes(p.estado));
  return {
    enviados: delPeriodo.length,
    aceptados: aceptadosLista.length,
    tasaAceptacion: delPeriodo.length ? aceptadosLista.length / delPeriodo.length : null,
    presupuestado: delPeriodo.reduce((s, p) => s + (p.importe ?? 0), 0),
    aceptado: aceptadosLista.reduce((s, p) => s + (p.importe ?? 0), 0),
  };
}

// Reservas cobradas frente a pendientes de los presupuestos aceptados.
// Los que no tienen % de reserva o importe (muchos importados) no se pueden calcular: se cuentan aparte.
export function reservas(presupuestos: (PresupuestoNumeros & { cobrado: number })[]): { cobradas: number; pendientes: number; sinDatos: number } {
  let cobradas = 0;
  let pendientes = 0;
  let sinDatos = 0;
  for (const p of presupuestos.filter((x) => ACEPTADOS.includes(x.estado))) {
    if (p.reserva_pct === null || p.importe === null) {
      sinDatos++;
      continue;
    }
    const reserva = Math.round(p.importe * p.reserva_pct) / 100;
    cobradas += Math.min(p.cobrado, reserva || p.cobrado);
    pendientes += Math.max(reserva - p.cobrado, 0);
  }
  return { cobradas, pendientes, sinDatos };
}
