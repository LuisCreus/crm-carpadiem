import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import JSZip from "jszip";
import ExcelJS from "exceljs";

// SharePoint de mentira: carpetas con sus archivos, y lo que el CRM mueve, crea o sube
const sp = vi.hoisted(() => ({
  carpetas: new Map<string, { id: string; name: string; folder?: unknown }[]>(),
  movidos: [] as { id: string; destino: string; nombre: string }[],
  subidos: [] as { ruta: string; bytes: number }[],
  creadas: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/graph/sharepoint", () => {
  class ErrorSharePoint extends Error {
    constructor(mensaje: string, public estado?: number) { super(mensaje); }
  }
  const donde = (id: string) => [...sp.carpetas].find(([, archivos]) => archivos.some((a) => a.id === id));
  return {
    ErrorSharePoint,
    TIPO_XLSX: "xlsx",
    rutaReal: (ruta: string) => ruta,
    listarCarpeta: async (ruta: string) => sp.carpetas.get(ruta) ?? [],
    elementoPorId: async (id: string) => {
      const c = donde(id);
      return c ? { id, name: c[1].find((a) => a.id === id)!.name, webUrl: "", lastModifiedDateTime: "", parentReference: { path: `/drive/root:/${encodeURIComponent(c[0])}` } } : null;
    },
    descargar: async (id: string) => {
      if (!donde(id)) throw new ErrorSharePoint("El archivo ya no está en SharePoint", 404);
      return new TextEncoder().encode(`%PDF ${id}`);
    },
    asegurarCarpeta: async (ruta: string) => { sp.creadas.push(ruta); return { id: ruta, name: ruta, webUrl: "", lastModifiedDateTime: "" }; },
    moverRenombrar: async (id: string, destino: string, nombre: string) => {
      const c = donde(id);
      if (!c) throw new ErrorSharePoint("El archivo ya no está en SharePoint", 404);
      c[1].splice(c[1].findIndex((a) => a.id === id), 1);
      sp.carpetas.set(destino, [...(sp.carpetas.get(destino) ?? []), { id, name: nombre }]);
      sp.movidos.push({ id, destino, nombre });
      return { id, name: nombre, webUrl: "", lastModifiedDateTime: "" };
    },
    subir: async (ruta: string, contenido: Uint8Array) => {
      sp.subidos.push({ ruta, bytes: contenido.length });
      return { id: "x", name: ruta, webUrl: `https://sharepoint/${ruta}`, lastModifiedDateTime: "" };
    },
  };
});

import { componerCorreo, mirarTrimestre, moverYMarcar } from "../gestoria-servidor";

const F = "CARPA DIEM/03. FINANCIERO/01. FACTURAS";
const PEND = `${F}/01. PENDIENTE SARA`;
const TRIM = `${F}/2026/4 TRIMESTRE`;
const PASADA = "2026-12-21T11:52:00Z";

type Fila = Record<string, unknown>;
const emitida = (x: Fila): Fila => ({ codigo: "CD 2026/27", numero: 27, fecha_emision: "2026-11-02", fact_nombre: "Cliente", fact_nif: null, concepto: "Reserva", importe: 1000, iva_pct: 21, suplidos: 0, estado: "enviada", pdf_item_id: null, pdf_nombre: null, gestoria_at: PASADA, ...x });
const recibida = (x: Fila): Fila => ({ numero: null, fecha: "2026-11-03", concepto: "Gasto", base: 100, iva_pct: 21, irpf_pct: 0, total: 121, estado: "pagada", archivo_item_id: null, archivo_nombre: null, en_papel: false, gestoria_at: PASADA, proveedor: { nombre: "Proveedor", nif: null }, ...x });

// Supabase de mentira: devuelve las facturas del trimestre y apunta lo que se marca
function baseDeDatos(emitidas: Fila[], recibidas: Fila[], ajustes: Fila = { email_gestoria: "marta@gestoria.es; otra@gestoria.es", nombre_gestoria: "Marta" }) {
  const marcadas: { tabla: string; ids: string[] }[] = [];
  const from = (tabla: string) => {
    let actualiza = false;
    let ids: string[] | null = null;
    const filas = tabla === "facturas" ? emitidas : recibidas;
    const columna = tabla === "facturas" ? "pdf_item_id" : "archivo_item_id";
    const resolver = () => {
      if (actualiza) {
        marcadas.push({ tabla, ids: ids ?? [] });
        return { data: null, error: null };
      }
      return { data: ids ? filas.filter((f) => ids!.includes(f[columna] as string)) : filas, error: null };
    };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "is", "neq", "gte", "lte", "order"]) q[m] = () => q;
    q.update = () => { actualiza = true; return q; };
    q.in = (_c: string, lista: string[]) => { ids = lista; return q; };
    q.maybeSingle = async () => ({ data: ajustes, error: null });
    q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
    return q;
  };
  return { sb: { from } as unknown as SupabaseClient, marcadas };
}

// Un 4º trimestre ya pasado en el que quedan cosas por hacer
function trimestre() {
  sp.carpetas.set(`${PEND}/01. EMITIDAS`, [{ id: "E3", name: "FACTURA CD 29.pdf" }]);
  sp.carpetas.set(`${PEND}/02. RECIBIDAS`, [
    { id: "R3", name: "Invoice-0001.pdf" },    // se enlazó con su gasto después de pasarlo
    { id: "R4", name: "FACTURA 8.pdf" },       // factura nueva
    { id: "R5", name: "Factura.pdf" },         // nueva, y en el trimestre ya hay otra «Factura.pdf»
    { id: "S1", name: "FACTURA 8.pdf (copia).pdf" }, // de ninguna factura del CRM
  ]);
  sp.carpetas.set(TRIM, [{ id: "c1", name: "01. EMITIDAS", folder: {} }, { id: "c2", name: "02. RECIBIDAS", folder: {} }]);
  sp.carpetas.set(`${TRIM}/01. EMITIDAS`, [{ id: "E1", name: "FACTURA CD 27.pdf" }]);
  sp.carpetas.set(`${TRIM}/02. RECIBIDAS`, [{ id: "R1", name: "FACTURA 00021.pdf" }, { id: "R2", name: "Factura.pdf" }]);
  sp.carpetas.set(`${F}/2026/OTRA`, [{ id: "R6", name: "Movida a mano.pdf" }]);
  return baseDeDatos(
    [
      emitida({ id: "e1", codigo: "CD 2026/27", pdf_item_id: "E1", pdf_nombre: "FACTURA CD 27.pdf" }),
      emitida({ id: "e2", codigo: "CD 2026/28", pdf_item_id: null }), // sin PDF
      emitida({ id: "e3", codigo: "CD 2026/29", pdf_item_id: "E3", pdf_nombre: "FACTURA CD 29.pdf", gestoria_at: null }),
    ],
    [
      // Una factura repartida entre dos eventos: dos gastos, un PDF
      recibida({ id: "r1a", numero: "00021", archivo_item_id: "R1", archivo_nombre: "FACTURA 00021.pdf" }),
      recibida({ id: "r1b", numero: "00021", archivo_item_id: "R1", archivo_nombre: "FACTURA 00021.pdf" }),
      recibida({ id: "r2", archivo_item_id: "R2", archivo_nombre: "Factura.pdf" }),
      recibida({ id: "r3", archivo_item_id: "R3", archivo_nombre: "Invoice-0001.pdf" }),
      recibida({ id: "r4", numero: "8", archivo_item_id: "R4", archivo_nombre: "FACTURA 8.pdf", gestoria_at: null }),
      recibida({ id: "r5", archivo_item_id: "R5", archivo_nombre: "Factura.pdf", gestoria_at: null }),
      recibida({ id: "r6", archivo_item_id: "R6", archivo_nombre: "Movida a mano.pdf" }),
      recibida({ id: "r7", numero: "77", archivo_item_id: "PERDIDO", archivo_nombre: "Borrada.pdf" }), // ya no está en SharePoint
      recibida({ id: "r8" }), // cargo del banco sin factura
      recibida({ id: "r9", en_papel: true, gestoria_at: null }),
    ],
  );
}

beforeEach(() => {
  sp.carpetas.clear();
  sp.movidos.length = 0;
  sp.subidos.length = 0;
  sp.creadas.length = 0;
});

describe("la pantalla de Gestoría", () => {
  it("dice dónde está cada PDF y qué archivos de PENDIENTE SARA no son de ninguna factura", async () => {
    const { sb } = trimestre();
    const t = await mirarTrimestre(sb, 2026, 4);
    expect(Object.fromEntries(t.filas.map((f) => [f.id, f.ubicacion]))).toEqual({
      e1: "trimestre", e2: "sin_archivo", e3: "pendiente",
      r1a: "trimestre", r1b: "trimestre", r2: "trimestre", r3: "pendiente", r4: "pendiente", r5: "pendiente", r6: "otra", r7: "sin_archivo", r8: "sin_archivo", r9: "papel",
    });
    // Por el archivo, no por el nombre: una copia suelta no se da por buena aunque se llame parecido
    expect(t.sueltos).toEqual(["02. RECIBIDAS/FACTURA 8.pdf (copia).pdf"]);
    expect([t.emailGestoria, t.nombreGestoria]).toEqual(["marta@gestoria.es; otra@gestoria.es", "Marta"]);
    expect(sp.movidos).toEqual([]);
  });

  it("no acepta un trimestre que no existe", async () => {
    await expect(mirarTrimestre(trimestre().sb, 2026, 5)).rejects.toThrow("Trimestre no válido");
  });
});

describe("lo que va en el correo", () => {
  it("todo el trimestre: un ZIP con cada PDF una vez, en su carpeta, y el Excel con el nombre de cada uno", async () => {
    const { sb, marcadas } = trimestre();
    const c = await componerCorreo(sb, 2026, 4, "todas");
    expect(c.para).toEqual(["marta@gestoria.es", "otra@gestoria.es"]);
    expect(c.pdfs).toEqual({ emitidas: 2, recibidas: 6 });
    const zip = await JSZip.loadAsync(c.zip!);
    const dentro = Object.values(zip.files).filter((f) => !f.dir).map((f) => f.name).sort();
    expect(dentro).toEqual([
      "01. EMITIDAS/FACTURA CD 27.pdf", "01. EMITIDAS/FACTURA CD 29.pdf",
      "02. RECIBIDAS/FACTURA 00021.pdf", "02. RECIBIDAS/FACTURA 8.pdf", "02. RECIBIDAS/Factura (2).pdf", "02. RECIBIDAS/Factura.pdf",
      "02. RECIBIDAS/Invoice-0001.pdf", "02. RECIBIDAS/Movida a mano.pdf",
    ]);
    expect([...c.rutas].sort()).toEqual(dentro);
    // Cada archivo lleva su contenido (los dos «Factura.pdf» no se mezclan)
    expect(await zip.file("02. RECIBIDAS/Factura.pdf")!.async("string")).toBe("%PDF R2");
    expect(await zip.file("02. RECIBIDAS/Factura (2).pdf")!.async("string")).toBe("%PDF R5");
    // Lo que no tiene archivo va en el Excel, no en el ZIP, y se avisa
    expect(c.sinArchivo).toEqual(["CD 2026/28", "Proveedor nº 77"]);

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(c.xlsx.buffer as ArrayBuffer);
    const documentos = (hoja: string, columna: number, filas: number) => Array.from({ length: filas }, (_, i) => libro.getWorksheet(hoja)!.getRow(i + 2).getCell(columna).value);
    expect(documentos("Emitidas", 12, 3)).toEqual(["FACTURA CD 27.pdf", "Sin documento", "FACTURA CD 29.pdf"]);
    expect(documentos("Recibidas", 13, 10)).toEqual([
      "FACTURA 00021.pdf", "FACTURA 00021.pdf", "Factura.pdf", "Invoice-0001.pdf", "FACTURA 8.pdf", "Factura (2).pdf", "Movida a mano.pdf",
      "Sin documento", "Sin documento", "En papel (se entrega en mano)",
    ]);
    // Componer el correo no mueve ni marca nada
    expect([sp.movidos, sp.subidos, marcadas]).toEqual([[], [], []]);
  });

  it("solo lo nuevo: lo que está sin pasar y los PDF que siguen en PENDIENTE SARA", async () => {
    const c = await componerCorreo(trimestre().sb, 2026, 4, "nuevas");
    expect([...c.rutas].sort()).toEqual(["01. EMITIDAS/FACTURA CD 29.pdf", "02. RECIBIDAS/FACTURA 8.pdf", "02. RECIBIDAS/Factura (2).pdf", "02. RECIBIDAS/Invoice-0001.pdf"]);
    expect(c.pdfs).toEqual({ emitidas: 1, recibidas: 3 });
    expect(c.sinArchivo).toEqual([]);
  });

  it("sin ningún PDF no hay ZIP, y un email mal escrito en Ajustes se avisa antes de crear nada", async () => {
    const solo = baseDeDatos([], [recibida({ id: "r8" })], { email_gestoria: null });
    const c = await componerCorreo(solo.sb, 2026, 4, "todas");
    expect([c.zip, c.para, c.pdfs]).toEqual([null, [], { emitidas: 0, recibidas: 0 }]);
    await expect(componerCorreo(baseDeDatos([], [], { email_gestoria: "marta arroba gestoria" }).sb, 2026, 4, "todas")).rejects.toThrow("no parece válido");
  });
});

describe("pasar el trimestre", () => {
  it("mueve lo que sigue en PENDIENTE SARA (también el PDF de una factura ya pasada), sin pisar nombres, y marca solo lo que faltaba", async () => {
    const { sb, marcadas } = trimestre();
    const r = await moverYMarcar(sb, 2026, 4);
    expect(r.movidos).toBe(4);
    expect([...sp.movidos].sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "E3", destino: `${TRIM}/01. EMITIDAS`, nombre: "FACTURA CD 29.pdf" },
      { id: "R3", destino: `${TRIM}/02. RECIBIDAS`, nombre: "Invoice-0001.pdf" },
      { id: "R4", destino: `${TRIM}/02. RECIBIDAS`, nombre: "FACTURA 8.pdf" },
      { id: "R5", destino: `${TRIM}/02. RECIBIDAS`, nombre: "Factura (2).pdf" }, // ya había un «Factura.pdf»
    ]);
    // El archivo suelto se queda donde estaba
    expect(sp.carpetas.get(`${PEND}/02. RECIBIDAS`)).toEqual([{ id: "S1", name: "FACTURA 8.pdf (copia).pdf" }]);
    expect(r.marcadas).toBe(4);
    expect(marcadas).toEqual([{ tabla: "facturas", ids: ["e3"] }, { tabla: "facturas_recibidas", ids: ["r4", "r5", "r9"] }]);
    expect(sp.subidos.map((s) => s.ruta)).toEqual([`${TRIM}/RESUMEN FACTURAS CARPA DIEM 2026 4T.xlsx`]);
    expect(r.excelUrl).toContain("RESUMEN FACTURAS CARPA DIEM 2026 4T.xlsx");

    // Pulsar otra vez no mueve ni marca nada más (las marcas ya estarían puestas en la base de datos)
    sp.movidos.length = 0;
    expect((await mirarTrimestre(sb, 2026, 4)).filas.filter((f) => f.ubicacion === "pendiente")).toEqual([]);
    expect(sp.movidos).toEqual([]);
  });

  it("con todo en su sitio solo vuelve a guardar el Excel", async () => {
    sp.carpetas.set(`${TRIM}/01. EMITIDAS`, [{ id: "E1", name: "FACTURA CD 27.pdf" }]);
    const { sb, marcadas } = baseDeDatos([emitida({ id: "e1", pdf_item_id: "E1", pdf_nombre: "FACTURA CD 27.pdf" })], []);
    const r = await moverYMarcar(sb, 2026, 4);
    expect([r.movidos, r.marcadas, sp.movidos, marcadas.flatMap((m) => m.ids)]).toEqual([0, 0, [], []]);
    expect(sp.subidos).toHaveLength(1);
  });
});
