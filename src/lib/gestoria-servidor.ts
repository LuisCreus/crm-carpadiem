import "server-only";

// Pasar un trimestre a la gestoría: lo que se lee de la base de datos y de SharePoint, lo que va en el
// correo (el ZIP con los PDF y el Excel) y mover los PDF a su carpeta. Sin sesión ni Outlook: quién puede
// hacerlo y el borrador están en gestoria.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ErrorSharePoint, TIPO_XLSX, asegurarCarpeta, descargar, elementoPorId, listarCarpeta, moverRenombrar, rutaReal, subir,
} from "@/lib/graph/sharepoint";
import { CARPETA_PENDIENTE_SARA, carpetaTrimestre, documentoGestoria, excelTrimestre, nombreExcelTrimestre } from "@/lib/gestoria-excel";
import {
  CARPETAS_ZIP, conArchivo, filasDelCorreo, nombresEnZip, nombresSinRepetir, separarCorreos,
  type Cuales, type FilaGestoria, type TipoFila, type Ubicacion,
} from "@/lib/gestoria-correo";
import { zipDe, type ArchivoZip } from "@/lib/gestoria-zip";
import { documentoDe } from "@/lib/gastos";
import { ESTADOS_FACTURA, totalFactura } from "@/lib/facturacion";
import { rangoTrimestre } from "@/lib/rentabilidad";
import { hoyMadrid } from "@/lib/formato";
import { uno } from "@/lib/datos/tipos";

const redondear = (n: number) => Math.round(n * 100) / 100;

export const yaNoEsta = (e: unknown) => e instanceof ErrorSharePoint && (e.estado === 404 || /ya no está/i.test(e.message));

// De cinco en cinco, para no saturar a Microsoft
async function enTandas<T>(lista: T[], fn: (x: T) => Promise<void>, cuantos = 5) {
  for (let i = 0; i < lista.length; i += cuantos) await Promise.all(lista.slice(i, i + cuantos).map(fn));
}

// ---------------------------------------------------------------------
// Las facturas del trimestre
// ---------------------------------------------------------------------
type Emitida = {
  id: string; codigo: string | null; fecha_emision: string | null; fact_nombre: string | null; fact_nif: string | null; concepto: string | null;
  importe: number; iva_pct: number; suplidos: number; estado: string; pdf_item_id: string | null; pdf_nombre: string | null; gestoria_at: string | null;
};
type Recibida = {
  id: string; numero: string | null; fecha: string; concepto: string | null; base: number; iva_pct: number; irpf_pct: number; total: number; estado: string;
  archivo_item_id: string | null; archivo_nombre: string | null; en_papel: boolean; gestoria_at: string | null; proveedor: unknown;
};
export type DatosTrimestre = { emitidas: Emitida[]; recibidas: Recibida[]; emailGestoria: string | null; nombreGestoria: string | null };

export async function cargarTrimestre(sb: SupabaseClient, anio: number, t: number): Promise<DatosTrimestre> {
  if (!Number.isInteger(anio) || ![1, 2, 3, 4].includes(t)) throw new Error("Trimestre no válido");
  const { desde, hasta } = rangoTrimestre(anio, t);
  const [em, re] = await Promise.all([
    sb.from("facturas").select("id, codigo, numero, fecha_emision, fact_nombre, fact_nif, concepto, importe, iva_pct, suplidos, estado, pdf_item_id, pdf_nombre, gestoria_at")
      .is("deleted_at", null).neq("estado", "prevista").gte("fecha_emision", desde).lte("fecha_emision", hasta).order("numero"),
    sb.from("facturas_recibidas").select("id, numero, fecha, concepto, base, iva_pct, irpf_pct, total, estado, archivo_item_id, archivo_nombre, en_papel, gestoria_at, proveedor:proveedores(nombre, nif)")
      .is("deleted_at", null).gte("fecha", desde).lte("fecha", hasta).order("fecha").order("id"),
  ]);
  if (em.error) throw new Error(em.error.message);
  if (re.error) throw new Error(re.error.message);
  // A quién se le manda (Ajustes). El nombre para el saludo es posterior: si la columna aún no existe, se sigue sin él
  const conNombre = await sb.from("ajustes").select("email_gestoria, nombre_gestoria").maybeSingle();
  const ajustes = (conNombre.error ? (await sb.from("ajustes").select("email_gestoria").maybeSingle()).data : conNombre.data) as { email_gestoria?: string | null; nombre_gestoria?: string | null } | null;
  return {
    emitidas: (em.data ?? []) as unknown as Emitida[], recibidas: (re.data ?? []) as unknown as Recibida[],
    emailGestoria: ajustes?.email_gestoria?.trim() || null, nombreGestoria: ajustes?.nombre_gestoria?.trim() || null,
  };
}

// Cada factura con lo que hace falta para el correo y para mover su archivo
type Pieza = { id: string; tipo: TipoFila; etiqueta: string; archivoId: string | null; archivoNombre: string | null; enPapel: boolean; pasadaAt: string | null };
const proveedorDe = (g: Recibida) => uno(g.proveedor) as { nombre: string; nif: string | null } | null;

function piezasDe(d: DatosTrimestre): Pieza[] {
  return [
    ...d.emitidas.map((f): Pieza => ({
      id: f.id, tipo: "emitida", etiqueta: f.codigo ?? "Factura", archivoId: f.pdf_item_id, enPapel: false, pasadaAt: f.gestoria_at,
      archivoNombre: f.pdf_item_id ? f.pdf_nombre ?? `FACTURA ${(f.codigo ?? "").replace(/[\\/]/g, "-")}.pdf` : null,
    })),
    ...d.recibidas.map((g): Pieza => ({
      id: g.id, tipo: "recibida", etiqueta: `${proveedorDe(g)?.nombre ?? "Proveedor"}${g.numero ? ` nº ${g.numero}` : ""}`,
      archivoId: g.archivo_item_id, enPapel: documentoDe(g) === "papel", pasadaAt: g.gestoria_at,
      archivoNombre: g.archivo_item_id ? g.archivo_nombre ?? "Factura.pdf" : null,
    })),
  ];
}

// ---------------------------------------------------------------------
// Dónde está cada archivo. Se miran las carpetas una vez (pendientes y trimestre) en lugar de preguntar
// archivo por archivo; solo se pregunta por los que no aparecen en ninguna de las dos.
// ---------------------------------------------------------------------
type Entrada = { id: string; name: string; folder?: unknown };
type Carpetas = { pendiente: Set<string>; trimestre: Set<string>; pendientes: Record<TipoFila, Entrada[]>; enTrimestre: Record<TipoFila, Entrada[]> };

async function mirarCarpetas(anio: number, t: number): Promise<Carpetas> {
  const pend = rutaReal(CARPETA_PENDIENTE_SARA);
  const trim = rutaReal(carpetaTrimestre(anio, t));
  const [p0, pe, pr, t0, te, tr] = await Promise.all(
    [pend, `${pend}/${CARPETAS_ZIP.emitida}`, `${pend}/${CARPETAS_ZIP.recibida}`, trim, `${trim}/${CARPETAS_ZIP.emitida}`, `${trim}/${CARPETAS_ZIP.recibida}`].map((r) => listarCarpeta(r)),
  );
  const ids = (...listas: Entrada[][]) => new Set(listas.flat().filter((x) => !x.folder).map((x) => x.id));
  return { pendiente: ids(p0, pe, pr), trimestre: ids(t0, te, tr), pendientes: { emitida: pe, recibida: pr }, enTrimestre: { emitida: te, recibida: tr } };
}

// Un archivo que no está en ninguna de las dos carpetas: puede estar en otra (Sara lo ha movido a mano),
// ya no existir o estar fuera de CARPA DIEM (el CRM no lee ahí: cuenta como que no está)
async function ubicacionSuelta(itemId: string, anio: number, t: number): Promise<Ubicacion> {
  let e: Awaited<ReturnType<typeof elementoPorId>>;
  try {
    e = await elementoPorId(itemId);
  } catch (error) {
    if (error instanceof ErrorSharePoint && (error.estado === 400 || error.estado === 403)) return "sin_archivo";
    throw error;
  }
  if (!e) return "sin_archivo";
  const ruta = decodeURIComponent(e.parentReference?.path ?? "");
  if (ruta.includes("01. PENDIENTE SARA")) return "pendiente";
  if (ruta.includes(`${anio}/${t} TRIMESTRE`)) return "trimestre";
  return "otra";
}

async function ubicaciones(anio: number, t: number, piezas: Pieza[]) {
  const carpetas = await mirarCarpetas(anio, t);
  const otras = new Map<string, Ubicacion>();
  const sinVer = [...new Set(piezas.map((p) => p.archivoId).filter((id): id is string => Boolean(id) && !carpetas.pendiente.has(id!) && !carpetas.trimestre.has(id!)))];
  await enTandas(sinVer, async (id) => { otras.set(id, await ubicacionSuelta(id, anio, t)); });
  const de = (p: Pick<Pieza, "archivoId" | "enPapel">): Ubicacion => {
    if (p.enPapel) return "papel";
    if (!p.archivoId) return "sin_archivo";
    return carpetas.pendiente.has(p.archivoId) ? "pendiente" : carpetas.trimestre.has(p.archivoId) ? "trimestre" : otras.get(p.archivoId) ?? "sin_archivo";
  };
  return { carpetas, de };
}

// Archivos de PENDIENTE SARA que no son de ninguna factura viva del CRM (de este trimestre o de otro):
// el CRM ni los manda ni los mueve; solo avisa
async function archivosSueltos(sb: SupabaseClient, carpetas: Carpetas): Promise<string[]> {
  const candidatos = (["emitida", "recibida"] as const).flatMap((tipo) => carpetas.pendientes[tipo].filter((a) => !a.folder).map((a) => ({ ...a, sub: CARPETAS_ZIP[tipo] })));
  const conocidos = new Set<string>();
  const ids = candidatos.map((a) => a.id);
  for (let i = 0; i < ids.length; i += 40) {
    const tanda = ids.slice(i, i + 40);
    const [em, re] = await Promise.all([
      sb.from("facturas").select("pdf_item_id").in("pdf_item_id", tanda).is("deleted_at", null),
      sb.from("facturas_recibidas").select("archivo_item_id").in("archivo_item_id", tanda).is("deleted_at", null),
    ]);
    if (em.error) throw new Error(em.error.message);
    if (re.error) throw new Error(re.error.message);
    for (const f of em.data ?? []) if (f.pdf_item_id) conocidos.add(f.pdf_item_id as string);
    for (const g of re.data ?? []) if (g.archivo_item_id) conocidos.add(g.archivo_item_id as string);
  }
  return candidatos.filter((a) => !conocidos.has(a.id)).map((a) => `${a.sub}/${a.name}`);
}

// ---------------------------------------------------------------------
// La pantalla: las facturas del trimestre, dónde está su PDF y qué hay suelto en PENDIENTE SARA
// ---------------------------------------------------------------------
export async function mirarTrimestre(sb: SupabaseClient, anio: number, t: number) {
  const d = await cargarTrimestre(sb, anio, t);
  const piezas = piezasDe(d);
  const { carpetas, de } = await ubicaciones(anio, t, piezas);
  const porId = new Map(piezas.map((p) => [p.id, p]));
  const comun = (id: string) => {
    const p = porId.get(id)!;
    return { archivo: p.archivoNombre, archivoId: p.archivoId, ubicacion: de(p), pasadaAt: p.pasadaAt };
  };
  const filas: FilaGestoria[] = [
    ...d.emitidas.map((f): FilaGestoria => ({
      id: f.id, tipo: "emitida", nombre: `${f.codigo} · ${f.fact_nombre ?? ""}`, detalle: f.concepto ?? "", fecha: f.fecha_emision!,
      total: totalFactura({ importe: Number(f.importe), iva_pct: Number(f.iva_pct), suplidos: Number(f.suplidos) }).total, ...comun(f.id),
    })),
    ...d.recibidas.map((g): FilaGestoria => ({
      id: g.id, tipo: "recibida", nombre: `${proveedorDe(g)?.nombre ?? "Proveedor"}${g.numero ? ` · nº ${g.numero}` : ""}`, detalle: g.concepto ?? "", fecha: g.fecha,
      total: Number(g.total), ...comun(g.id),
    })),
  ];
  return { filas, sueltos: await archivosSueltos(sb, carpetas), emailGestoria: d.emailGestoria, nombreGestoria: d.nombreGestoria };
}

// ---------------------------------------------------------------------
// El Excel del trimestre completo (también lo que ya se pasó antes). «Documento» es el nombre del archivo
// dentro del ZIP; lo que está sin pasar se da por pasado hoy, que es cuando se manda.
// ---------------------------------------------------------------------
function excelDe(anio: number, t: number, d: DatosTrimestre, nombres: ReturnType<typeof nombresEnZip>, existe: (archivoId: string) => boolean) {
  const hoy = hoyMadrid();
  const pasada = (at: string | null) => (at ? hoyMadrid(new Date(at)) : hoy);
  const archivo = (id: string | null) => (id && existe(id) ? nombres.get(id)?.nombre ?? null : null);
  return excelTrimestre(anio, t,
    d.emitidas.map((f) => {
      const imp = { importe: Number(f.importe), iva_pct: Number(f.iva_pct), suplidos: Number(f.suplidos) };
      const { iva, total } = totalFactura(imp);
      return {
        codigo: f.codigo!, fecha: f.fecha_emision!, nombre: f.fact_nombre ?? "", nif: f.fact_nif, concepto: f.concepto, base: imp.importe, ivaPct: imp.iva_pct, iva, suplidos: imp.suplidos, total,
        estado: ESTADOS_FACTURA[f.estado as keyof typeof ESTADOS_FACTURA]?.texto ?? f.estado,
        documento: documentoGestoria(archivo(f.pdf_item_id) ? "archivo" : "ninguno", archivo(f.pdf_item_id)), pasada: pasada(f.gestoria_at),
      };
    }),
    d.recibidas.map((g) => {
      const p = proveedorDe(g);
      const base = Number(g.base);
      const doc = documentoDe(g);
      return {
        fecha: g.fecha, numero: g.numero, proveedor: p?.nombre ?? "", nif: p?.nif ?? null, concepto: g.concepto, base, ivaPct: Number(g.iva_pct), iva: redondear(base * Number(g.iva_pct) / 100),
        irpfPct: Number(g.irpf_pct), irpf: redondear(base * Number(g.irpf_pct) / 100), total: Number(g.total), estado: g.estado === "pagada" ? "Pagada" : "Por pagar",
        documento: documentoGestoria(doc === "archivo" && !archivo(g.archivo_item_id) ? "ninguno" : doc, archivo(g.archivo_item_id)), pasada: pasada(g.gestoria_at),
      };
    }));
}

// ---------------------------------------------------------------------
// 1. Lo que va en el correo: el Excel y el ZIP con los PDF (no crea el borrador ni cambia nada)
// ---------------------------------------------------------------------
async function descargarConCalma(id: string): Promise<Uint8Array> {
  for (let intento = 1; ; intento++) {
    try {
      return await descargar(id);
    } catch (e) {
      if (yaNoEsta(e) || intento >= 3) throw e;
      await new Promise((r) => setTimeout(r, 1200 * intento));
    }
  }
}

export type CorreoCompuesto = {
  para: string[];
  xlsx: Uint8Array;
  // null si no hay ningún PDF que adjuntar
  zip: Uint8Array | null;
  // Lo que lleva el ZIP («02. RECIBIDAS/Factura.pdf»)
  rutas: string[];
  pdfs: { emitidas: number; recibidas: number };
  // Facturas con archivo apuntado que ya no está en SharePoint, y emitidas sin PDF: van en el Excel, no en el ZIP
  sinArchivo: string[];
};

export async function componerCorreo(sb: SupabaseClient, anio: number, t: number, cuales: Cuales): Promise<CorreoCompuesto> {
  const d = await cargarTrimestre(sb, anio, t);
  const para = separarCorreos(d.emailGestoria);
  if (para.malos.length) throw new Error(`El email de la gestoría que hay en Ajustes no parece válido: ${para.malos.join(", ")}`);

  const piezas = piezasDe(d);
  const { de } = await ubicaciones(anio, t, piezas);
  const nombres = nombresEnZip(piezas);
  const elegidas = filasDelCorreo(piezas.map((p) => ({ ...p, ubicacion: de(p) })), cuales === "nuevas" ? "nuevas" : "todas");

  // Los PDF, cada archivo una vez (una factura repartida entre dos eventos comparte el suyo)
  const distintos = new Map<string, (typeof elegidas)[number]>();
  for (const p of elegidas) if (p.archivoId && conArchivo(p) && !distintos.has(p.archivoId)) distintos.set(p.archivoId, p);
  const archivos: ArchivoZip[] = [];
  const perdidos = new Set<string>();
  await enTandas([...distintos.values()], async (p) => {
    try {
      const n = nombres.get(p.archivoId!)!;
      archivos.push({ ruta: `${n.carpeta}/${n.nombre}`, contenido: await descargarConCalma(p.archivoId!) });
    } catch (e) {
      if (!yaNoEsta(e)) throw e;
      perdidos.add(p.archivoId!);
    }
  });
  archivos.sort((a, b) => a.ruta.localeCompare(b.ruta, "es", { numeric: true }));
  const falta = (p: (typeof elegidas)[number]) => (p.archivoId ? p.ubicacion === "sin_archivo" || perdidos.has(p.archivoId) : p.tipo === "emitida");

  const sinVer = new Set(piezas.filter((p) => p.archivoId && de(p) === "sin_archivo").map((p) => p.archivoId!));
  const cuantos = (carpeta: string) => archivos.filter((a) => a.ruta.startsWith(`${carpeta}/`)).length;
  return {
    para: para.buenos,
    xlsx: await excelDe(anio, t, d, nombres, (id) => !perdidos.has(id) && !sinVer.has(id)),
    zip: archivos.length ? await zipDe(archivos) : null,
    rutas: archivos.map((a) => a.ruta),
    pdfs: { emitidas: cuantos(CARPETAS_ZIP.emitida), recibidas: cuantos(CARPETAS_ZIP.recibida) },
    sinArchivo: [...new Set(elegidas.filter(falta).map((p) => p.etiqueta))],
  };
}

// ---------------------------------------------------------------------
// 2. Pasar: los PDF a la carpeta de su trimestre, las facturas marcadas y el Excel guardado
// ---------------------------------------------------------------------
export async function moverYMarcar(sb: SupabaseClient, anio: number, t: number): Promise<{ movidos: number; marcadas: number; excelUrl: string }> {
  const d = await cargarTrimestre(sb, anio, t);
  const piezas = piezasDe(d);
  const carpeta = rutaReal(carpetaTrimestre(anio, t));
  const { carpetas, de } = await ubicaciones(anio, t, piezas);

  // Primero los archivos y después la marca: si se corta a medias, basta con volver a pulsar.
  // Se mueve todo lo del trimestre que siga en PENDIENTE SARA, también el PDF que se le puso a una factura
  // después de pasarla. Si en el destino ya hay un archivo con ese nombre, el que llega lleva « (2)».
  let movidos = 0;
  for (const tipo of ["emitida", "recibida"] as const) {
    const aMover = new Map<string, string>();
    for (const p of piezas) if (p.tipo === tipo && p.archivoId && de(p) === "pendiente" && !aMover.has(p.archivoId)) aMover.set(p.archivoId, p.archivoNombre ?? "Factura.pdf");
    if (!aMover.size) continue;
    const destino = `${carpeta}/${CARPETAS_ZIP[tipo]}`;
    await asegurarCarpeta(destino);
    const libres = nombresSinRepetir([...aMover.values()], carpetas.enTrimestre[tipo].map((a) => a.name));
    await enTandas([...aMover.keys()].map((id, i) => ({ id, nombre: libres[i] })), async (a) => { await moverRenombrar(a.id, destino, a.nombre); }, 4);
    movidos += aMover.size;
  }

  const ahora = new Date().toISOString();
  let marcadas = 0;
  for (const [tabla, ids] of [["facturas", d.emitidas.filter((x) => !x.gestoria_at).map((x) => x.id)], ["facturas_recibidas", d.recibidas.filter((x) => !x.gestoria_at).map((x) => x.id)]] as const) {
    for (let i = 0; i < ids.length; i += 100) {
      const r = await sb.from(tabla).update({ gestoria_at: ahora }).in("id", ids.slice(i, i + 100));
      if (r.error) throw new Error(r.error.message);
    }
    marcadas += ids.length;
  }

  // El mismo Excel que va en el correo, guardado con los PDF
  const sinVer = new Set(piezas.filter((p) => p.archivoId && de(p) === "sin_archivo").map((p) => p.archivoId!));
  const xlsx = await excelDe(anio, t, d, nombresEnZip(piezas), (id) => !sinVer.has(id));
  await asegurarCarpeta(carpeta);
  const excel = await subir(`${carpeta}/${nombreExcelTrimestre(anio, t)}`, xlsx, TIPO_XLSX);
  return { movidos, marcadas, excelUrl: excel.webUrl };
}
