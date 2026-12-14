import { describe, expect, it } from "vitest";
import { conceptoAlEmitir, conceptoMensualidad, destinatariosFactura, resumenFacturacion, textoCorreoFactura, tipoFacturaTexto, totalFactura } from "../facturacion";
import type { Factura } from "../datos/tipos";

const f = (tipo: Factura["tipo"], estado: Factura["estado"], importe: number) => ({ tipo, estado, importe, iva_pct: 21, suplidos: 0 }) as Factura;

describe("facturación", () => {
  it("total con IVA y suplidos, como la hoja Emitir", () => {
    expect(totalFactura({ importe: 670, iva_pct: 21, suplidos: 0 })).toEqual({ base: 670, iva: 140.7, total: 810.7 });
    expect(totalFactura({ importe: 1000, iva_pct: 21, suplidos: 50 }).total).toBe(1260);
  });

  it("resumen del evento: facturado, por facturar y por cobrar (sin IVA)", () => {
    const lista = [f("reserva", "pagada", 2165), f("resto", "emitida", 1299), f("resto", "prevista", 866)];
    expect(resumenFacturacion(4330, lista, 3464)).toEqual({ total: 4330, facturado: 3464, porFacturar: 866, cobrado: 3464, porCobrar: 866 });
  });

  it("concepto de la mensualidad", () => {
    expect(conceptoMensualidad("2026-11-03")).toBe("Honorarios correspondientes a servicio de CARPAS en NOVIEMBRE de 2026");
  });

  it("concepto propuesto al emitir: reserva, resto con el mes de emisión y el escrito a mano", () => {
    const hoy = "2026-11-03";
    expect(conceptoAlEmitir({ tipo: "reserva", concepto: "x", automatica: true }, hoy))
      .toBe('Honorarios correspondientes a "primer pago y reserva de material"');
    expect(conceptoAlEmitir({ tipo: "resto", concepto: "… en JULIO de 2027", automatica: true }, hoy))
      .toBe("Honorarios correspondientes a servicio de CARPAS en NOVIEMBRE de 2026");
    expect(conceptoAlEmitir({ tipo: "otra", concepto: "Alquiler de tarima", automatica: false }, hoy)).toBe("Alquiler de tarima");
  });

  it("una factura que no es de ningún evento se nombra «Sin evento»", () => {
    expect(tipoFacturaTexto({ tipo: "otra", evento_id: null })).toBe("Sin evento");
    expect(tipoFacturaTexto({ tipo: "otra", evento_id: "e1" })).toBe("Otra");
    expect(tipoFacturaTexto({ tipo: "reserva", evento_id: "e1" })).toBe("Reserva");
  });

  it("a quién se factura: clientes con datos, ya facturados, resto de clientes y proveedores, sin repetir", () => {
    const sin = { fact_nombre: null, fact_nif: null, fact_domicilio: null, fact_cp_ciudad: null, fact_email: null };
    const lista = destinatariosFactura(
      [
        { id: "c0", nombre: "Aniversario Zoe", ...sin, fact_nombre: "Zoe Eventos S.L.", fact_nif: "B22222222" },
        { id: "c1", nombre: "Boda Carlota", ...sin, fact_nombre: "Carlota Durán Pérez", fact_nif: "12345678Z", fact_cp_ciudad: "28033 Madrid" },
        { id: "c2", nombre: "Marta López", ...sin },
      ],
      [
        { ...sin, fact_nombre: "CARLOTA DURAN PEREZ", fact_nif: "12345678-Z" }, // la misma persona: no se repite
        { ...sin, fact_nombre: "Gilca Sound S.L.", fact_nif: "B11111111", fact_email: "admin@gilca.test" },
        { ...sin, fact_nombre: "Gilca Sound S.L.", fact_nif: "B11111111" }, // dos facturas al mismo: una vez
      ],
      [
        { id: "p1", nombre: "GILCA SOUND SL", nif: "B11111111", email: null }, // ya sale por facturado (mismo NIF)
        { id: "p2", nombre: "David Mendoza", nif: "87654321X", email: "david@montajes.test" },
      ]);
    // Los clientes con datos, por el nombre de facturación (que es el que se ve), no por el del cliente
    expect(lista.map((d) => [d.texto, d.detalle])).toEqual([
      ["Carlota Durán Pérez", "12345678Z · cliente: Boda Carlota"],
      ["Zoe Eventos S.L.", "B22222222 · cliente: Aniversario Zoe"],
      ["Gilca Sound S.L.", "B11111111 · ya facturado"],
      ["Marta López", "cliente · faltan sus datos de facturación"],
      ["David Mendoza", "87654321X · proveedor"],
    ]);
    expect(lista[0]).toMatchObject({ fact_nif: "12345678Z", fact_cp_ciudad: "28033 Madrid" });
    expect(lista[2].fact_email).toBe("admin@gilca.test");
    expect(lista[4]).toMatchObject({ fact_nombre: "David Mendoza", fact_nif: "87654321X", fact_email: "david@montajes.test" });
  });

  it("texto del correo con el total con IVA", () => {
    const c = textoCorreoFactura({ codigo: "CD 2026/26", tipo: "reserva", importe: 3000, iva_pct: 21, suplidos: 0 }, null);
    expect(c.asunto).toBe("Factura CD 2026/26 · Carpa Diem");
    expect(c.texto).toContain("factura CD 2026/26 correspondiente a la reserva por importe de 3.630,00 € (IVA incluido)");
  });
});
