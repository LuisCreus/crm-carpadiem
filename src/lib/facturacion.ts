// Cálculos de facturación (sin base de datos), para el evento, la lista de facturas y los avisos.
import type { DatosFacturacion, EstadoFactura, Factura, TipoFactura } from "@/lib/datos/tipos";
import { limpiarNombre } from "@/lib/negocio";

export const TIPOS_FACTURA: Record<TipoFactura, string> = {
  reserva: "Reserva",
  resto: "Resto",
  mensualidad: "Mensualidad",
  otra: "Otra",
};

// Cómo se nombra una factura en las listas: la que no es de ningún evento, «Sin evento»
export function tipoFacturaTexto(f: Pick<Factura, "tipo" | "evento_id">): string {
  return f.evento_id ? TIPOS_FACTURA[f.tipo] : "Sin evento";
}

// ---------------------------------------------------------------------
// A quién se factura una factura sin evento (sugerencias de «Nueva factura»)
// ---------------------------------------------------------------------
// Salen, por este orden: los clientes con datos de facturación, a quien ya se ha facturado,
// el resto de clientes y los proveedores. Sin repetir: manda el NIF y, si no, el nombre.
// Solo sirven para copiar los datos: la factura no queda enlazada con el cliente ni con el proveedor.
export type Destinatario = DatosFacturacion & { clave: string; texto: string; detalle: string };

const claveNombre = (s: string | null) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const claveNif = (nif: string | null) => (nif ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function destinatariosFactura(
  clientes: ({ id: string; nombre: string } & DatosFacturacion)[],
  facturadas: DatosFacturacion[], // facturas ya emitidas (las más recientes primero): sus datos son los que se usaron
  proveedores: { id: string; nombre: string; nif: string | null; email: string | null }[],
): Destinatario[] {
  const lista: Destinatario[] = [];
  const vistos = new Set<string>();
  const anadir = (d: Destinatario) => {
    const claves = [claveNif(d.fact_nif) && `nif:${claveNif(d.fact_nif)}`, claveNombre(d.fact_nombre) && `nombre:${claveNombre(d.fact_nombre)}`]
      .filter((c): c is string => Boolean(c));
    if (!claves.length || claves.some((c) => vistos.has(c))) return;
    for (const c of claves) vistos.add(c);
    lista.push(d);
  };
  const porNombre = <T extends { nombre: string }>(l: T[]) => [...l].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  // Por el nombre que se ve en la lista (el de facturación), no por el del cliente
  for (const c of clientes.filter((x) => x.fact_nombre).sort((a, b) => a.fact_nombre!.localeCompare(b.fact_nombre!, "es"))) {
    const otroNombre = claveNombre(c.nombre) !== claveNombre(c.fact_nombre);
    anadir({
      clave: `cliente:${c.id}`, texto: c.fact_nombre!,
      detalle: [c.fact_nif, otroNombre ? `cliente: ${c.nombre}` : "cliente"].filter(Boolean).join(" · "),
      fact_nombre: c.fact_nombre, fact_nif: c.fact_nif, fact_domicilio: c.fact_domicilio, fact_cp_ciudad: c.fact_cp_ciudad, fact_email: c.fact_email,
    });
  }
  facturadas.forEach((f, i) => {
    if (!f.fact_nombre) return;
    anadir({
      clave: `factura:${i}`, texto: f.fact_nombre,
      detalle: [f.fact_nif, "ya facturado"].filter(Boolean).join(" · "),
      fact_nombre: f.fact_nombre, fact_nif: f.fact_nif, fact_domicilio: f.fact_domicilio, fact_cp_ciudad: f.fact_cp_ciudad, fact_email: f.fact_email,
    });
  });
  for (const c of porNombre(clientes.filter((x) => !x.fact_nombre))) {
    anadir({
      clave: `cliente:${c.id}`, texto: c.nombre, detalle: "cliente · faltan sus datos de facturación",
      fact_nombre: c.nombre, fact_nif: null, fact_domicilio: null, fact_cp_ciudad: null, fact_email: null,
    });
  }
  for (const p of porNombre(proveedores)) {
    anadir({
      clave: `proveedor:${p.id}`, texto: p.nombre, detalle: [p.nif, "proveedor"].filter(Boolean).join(" · "),
      fact_nombre: p.nombre, fact_nif: p.nif, fact_domicilio: null, fact_cp_ciudad: null, fact_email: p.email,
    });
  }
  return lista;
}

export const ESTADOS_FACTURA: Record<EstadoFactura, { texto: string; clase: string }> = {
  prevista: { texto: "Por emitir", clase: "bg-muted text-muted-foreground" },
  emitida: { texto: "Emitida", clase: "bg-[#FDF3E1] text-[#8A5A0B]" },
  pagada: { texto: "Pagada", clase: "bg-[#E8F4EC] text-[#25683D]" },
};

const redondear = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100 * (1 + Number.EPSILON)) / 100;

// Base + IVA + suplidos, como en la hoja "Emitir"
export function totalFactura(f: Pick<Factura, "importe" | "iva_pct" | "suplidos">) {
  const iva = redondear(f.importe * f.iva_pct / 100);
  return { base: f.importe, iva, total: redondear(f.importe + iva + f.suplidos) };
}

// Resumen de un evento (importes sin IVA, como el presupuesto)
export function resumenFacturacion(importeEvento: number | null, facturas: Factura[], cobrado: number) {
  const emitidas = facturas.filter((f) => f.estado !== "prevista" && f.tipo !== "mensualidad");
  const facturado = redondear(emitidas.reduce((s, f) => s + f.importe, 0));
  const total = importeEvento ?? 0;
  return {
    total,
    facturado,
    porFacturar: redondear(Math.max(total - facturado, 0)),
    cobrado,
    porCobrar: redondear(Math.max(total - cobrado, 0)),
  };
}

// Mes en mayúsculas para el concepto: "OCTUBRE de 2026"
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
export function conceptoMensualidad(fecha: string): string {
  return `Honorarios correspondientes a servicio de CARPAS en ${MESES[Number(fecha.slice(5, 7)) - 1]} de ${fecha.slice(0, 4)}`;
}

export const CONCEPTO_RESERVA = 'Honorarios correspondientes a "primer pago y reserva de material"';

// Concepto que se propone al emitir (siempre editable): la reserva tiene el suyo; el resto,
// "… servicio de CARPAS en {MES} de {AÑO}" con el mes de emisión. Lo escrito a mano se respeta.
export function conceptoAlEmitir(f: Pick<Factura, "tipo" | "concepto" | "automatica">, hoy: string): string {
  if (!f.automatica && f.concepto?.trim()) return f.concepto;
  return f.tipo === "reserva" ? CONCEPTO_RESERVA : conceptoMensualidad(hoy);
}

// "FACTURA CD 26 CARLOTA DURÁN.pdf", con el nombre de a quién se factura (como las de 01. PENDIENTE SARA)
export function nombreArchivoFactura(numero: number, facturadoA: string): string {
  return `FACTURA CD ${numero} ${limpiarNombre(facturadoA).toLocaleUpperCase("es-ES")}.pdf`;
}

// Texto del correo que acompaña a la factura (se puede cambiar antes de prepararlo)
export function textoCorreoFactura(f: { codigo: string | null; tipo: string; importe: number; iva_pct: number; suplidos: number }, nombre: string | null) {
  const { total } = totalFactura(f);
  const importe = total.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
  return {
    asunto: `Factura ${f.codigo} · Carpa Diem`,
    texto: [
      `Hola${nombre ? ` ${nombre}` : ""},`,
      "",
      `Te adjuntamos la factura ${f.codigo}${f.tipo === "reserva" ? " correspondiente a la reserva" : ""} por importe de ${importe} € (IVA incluido).`,
      "",
      "Puedes abonarla por transferencia a la cuenta ES33 0049 5119 1721 1716 1045, indicando el número de factura.",
      "",
      "Muchas gracias.",
      "",
      "Un saludo,",
      "Carpa Diem",
    ].join("\n"),
  };
}
