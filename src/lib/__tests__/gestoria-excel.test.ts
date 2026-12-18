import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { DOCUMENTO_GESTORIA, carpetaTrimestre, excelTrimestre, nombreExcelTrimestre } from "../gestoria-excel";

describe("Excel del trimestre para la gestoría", () => {
  it("libro de emitidas y recibidas con sus totales", async () => {
    const xlsx = await excelTrimestre(2026, 4,
      [{ codigo: "CD 2026/25", fecha: "2026-10-27", nombre: "Entidad Urbanística Peñalagos", nif: "G19023696", concepto: "Mensualidad", base: 670, ivaPct: 21, iva: 140.7, suplidos: 0, total: 810.7, estado: "Enviada" },
       { codigo: "CD 2026/26", fecha: "2026-11-02", nombre: "Carlota Durán", nif: "12345678Z", concepto: "Reserva", base: 1000, ivaPct: 21, iva: 210, suplidos: 0, total: 1210, estado: "Pagada" }],
      [{ fecha: "2026-11-01", numero: "21", proveedor: "David Mendoza", nif: "12345678Z", concepto: "Pago factura 21", base: 1000, ivaPct: 21, iva: 210, irpfPct: 15, irpf: 150, total: 1060, estado: "Por pagar", documento: DOCUMENTO_GESTORIA.archivo }]);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(xlsx.buffer as ArrayBuffer);
    expect(libro.worksheets.map((w) => w.name)).toEqual(["Emitidas", "Recibidas"]);
    const e = libro.getWorksheet("Emitidas")!;
    expect(e.rowCount).toBe(4);
    expect(e.getRow(4).getCell(1).value).toBe("TOTAL");
    expect(e.getRow(4).getCell(10).value).toBeCloseTo(2020.7);
    expect(libro.getWorksheet("Recibidas")!.getRow(3).getCell(10).value).toBe(150);
  });

  it("las recibidas dicen qué recibe la gestoría: el PDF, la factura en papel (en mano) o nada", async () => {
    const fila = { numero: null, nif: null, concepto: null, ivaPct: 21, irpfPct: 0, irpf: 0, estado: "Pagada" };
    const xlsx = await excelTrimestre(2026, 4, [], [
      { ...fila, fecha: "2026-11-03", numero: "26301", proveedor: "Safara", base: 1000, iva: 210, total: 1210, documento: DOCUMENTO_GESTORIA.archivo },
      { ...fila, fecha: "2026-12-04", proveedor: "Plásticos Resop", base: 248.28, iva: 52.14, total: 300.42, documento: DOCUMENTO_GESTORIA.papel },
      { ...fila, fecha: "2026-12-01", proveedor: "", base: 22.93, ivaPct: 0, iva: 0, total: 22.93, documento: DOCUMENTO_GESTORIA.ninguno },
    ]);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(xlsx.buffer as ArrayBuffer);
    const r = libro.getWorksheet("Recibidas")!;
    expect(r.getRow(1).getCell(13).value).toBe("Documento");
    expect([2, 3, 4].map((n) => r.getRow(n).getCell(13).value)).toEqual(["PDF en la carpeta", "En papel (se entrega en mano)", "Sin documento"]);
    expect(r.getRow(5).getCell(11).value).toBeCloseTo(1533.35);
  });

  it("nombres y carpeta del trimestre", () => {
    expect(nombreExcelTrimestre(2026, 4)).toBe("RESUMEN FACTURAS CARPA DIEM 2026 4T.xlsx");
    expect(carpetaTrimestre(2026, 4)).toBe("CARPA DIEM/03. FINANCIERO/01. FACTURAS/2026/4 TRIMESTRE");
  });
});
