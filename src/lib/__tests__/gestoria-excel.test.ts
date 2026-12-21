import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { carpetaTrimestre, documentoGestoria, excelTrimestre, nombreExcelTrimestre } from "../gestoria-excel";

describe("Excel del trimestre para la gestoría", () => {
  it("libro de emitidas y recibidas con sus totales", async () => {
    const xlsx = await excelTrimestre(2026, 4,
      [{ codigo: "CD 2026/25", fecha: "2026-10-27", nombre: "Entidad Urbanística Peñalagos", nif: "G19023696", concepto: "Mensualidad", base: 670, ivaPct: 21, iva: 140.7, suplidos: 0, total: 810.7, estado: "Enviada", documento: "FACTURA CD 2026-25.pdf", pasada: "2026-12-21" },
       { codigo: "CD 2026/26", fecha: "2026-11-02", nombre: "Carlota Durán", nif: "12345678Z", concepto: "Reserva", base: 1000, ivaPct: 21, iva: 210, suplidos: 0, total: 1210, estado: "Pagada", documento: "Sin documento", pasada: null }],
      [{ fecha: "2026-11-01", numero: "21", proveedor: "David Mendoza", nif: "12345678Z", concepto: "Pago factura 21", base: 1000, ivaPct: 21, iva: 210, irpfPct: 15, irpf: 150, total: 1060, estado: "Por pagar", documento: "FACTURA 21.pdf", pasada: "2026-12-21" }]);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(xlsx.buffer as ArrayBuffer);
    expect(libro.worksheets.map((w) => w.name)).toEqual(["Emitidas", "Recibidas"]);
    const e = libro.getWorksheet("Emitidas")!;
    expect(e.rowCount).toBe(4);
    expect(e.getRow(4).getCell(1).value).toBe("TOTAL");
    expect(e.getRow(4).getCell(10).value).toBeCloseTo(2020.7);
    expect(libro.getWorksheet("Recibidas")!.getRow(3).getCell(10).value).toBe(150);
  });

  it("las emitidas llevan el nombre de su PDF (el del ZIP) y el día en que se pasaron", async () => {
    const xlsx = await excelTrimestre(2026, 4,
      [{ codigo: "CD 2026/25", fecha: "2026-10-27", nombre: "Peñalagos", nif: null, concepto: null, base: 670, ivaPct: 21, iva: 140.7, suplidos: 0, total: 810.7, estado: "Enviada", documento: "FACTURA CD 2026-25.pdf", pasada: "2026-12-21" },
       { codigo: "CD 2026/26", fecha: "2026-11-02", nombre: "Carlota Durán", nif: null, concepto: null, base: 1000, ivaPct: 21, iva: 210, suplidos: 0, total: 1210, estado: "Pagada", documento: "Sin documento", pasada: null }], []);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(xlsx.buffer as ArrayBuffer);
    const e = libro.getWorksheet("Emitidas")!;
    expect([12, 13].map((n) => e.getRow(1).getCell(n).value)).toEqual(["Documento", "Pasada a gestoría"]);
    expect([2, 3].map((n) => e.getRow(n).getCell(12).value)).toEqual(["FACTURA CD 2026-25.pdf", "Sin documento"]);
    expect(e.getRow(2).getCell(13).value).toEqual(new Date(Date.UTC(2026, 11, 21)));
    expect(e.getRow(3).getCell(13).value).toBeNull();
    // La fila de totales no suma las columnas nuevas
    expect(e.getRow(4).getCell(12).value).toBeNull();
  });

  it("las recibidas dicen qué recibe la gestoría: el archivo del ZIP, la factura en papel (en mano) o nada", async () => {
    const fila = { numero: null, nif: null, concepto: null, ivaPct: 21, irpfPct: 0, irpf: 0, estado: "Pagada", pasada: "2026-12-21" };
    const xlsx = await excelTrimestre(2026, 4, [], [
      { ...fila, fecha: "2026-11-03", numero: "26301", proveedor: "Safara", base: 1000, iva: 210, total: 1210, documento: documentoGestoria("archivo", "FACTURA 26301.pdf") },
      { ...fila, fecha: "2026-12-04", proveedor: "Plásticos Resop", base: 248.28, iva: 52.14, total: 300.42, documento: documentoGestoria("papel", null) },
      { ...fila, fecha: "2026-12-01", proveedor: "", base: 22.93, ivaPct: 0, iva: 0, total: 22.93, documento: documentoGestoria("ninguno", null) },
    ]);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(xlsx.buffer as ArrayBuffer);
    const r = libro.getWorksheet("Recibidas")!;
    expect([13, 14].map((n) => r.getRow(1).getCell(n).value)).toEqual(["Documento", "Pasada a gestoría"]);
    expect([2, 3, 4].map((n) => r.getRow(n).getCell(13).value)).toEqual(["FACTURA 26301.pdf", "En papel (se entrega en mano)", "Sin documento"]);
    expect(r.getRow(5).getCell(11).value).toBeCloseTo(1533.35);
  });

  it("la gestoría no ve nuestras carpetas: «Documento» nunca habla de SharePoint", () => {
    expect(documentoGestoria("archivo", "Invoice-0001.pdf")).toBe("Invoice-0001.pdf");
    // Un archivo apuntado que ya no está en SharePoint no va en el ZIP: no se anuncia
    expect(documentoGestoria("archivo", null)).toBe("Sin documento");
    // Una factura en papel se entrega en mano aunque tuviera nombre de archivo
    expect(documentoGestoria("papel", "x.pdf")).toBe("En papel (se entrega en mano)");
  });

  it("nombres y carpeta del trimestre", () => {
    expect(nombreExcelTrimestre(2026, 4)).toBe("RESUMEN FACTURAS CARPA DIEM 2026 4T.xlsx");
    expect(carpetaTrimestre(2026, 4)).toBe("CARPA DIEM/03. FINANCIERO/01. FACTURAS/2026/4 TRIMESTRE");
  });
});
