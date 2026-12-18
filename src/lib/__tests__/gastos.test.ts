import { describe, expect, it } from "vitest";
import { PROVEEDOR_NUEVO, baseDesdeTotal, documentoDe, gastosEvento, posibleRepetida, totalRecibida, type GastoApuntado } from "../gastos";

describe("gastos", () => {
  it("total a pagar con IVA y retención de IRPF", () => {
    expect(totalRecibida(1000, 21, 15)).toBe(1060);
    expect(totalRecibida(114.21, 21, 0)).toBe(138.19);
  });

  it("gastos de un evento, sin IVA", () => {
    expect(gastosEvento([{ base: 250 }, { base: 66.63 }, { base: 45.61 }])).toBe(362.24);
  });

  it("base de un cargo del banco del que se sabe el total: la factura en papel, con su IVA", () => {
    // 300,42 € pagados con tarjeta en una tienda, con factura al 21 %
    expect(baseDesdeTotal(300.42, 21)).toBe(248.28);
    expect(totalRecibida(baseDesdeTotal(300.42, 21), 21, 0)).toBe(300.42);
    // Sin factura (IVA 0 %), la base es lo pagado
    expect(baseDesdeTotal(62.77, 0)).toBe(62.77);
    expect(baseDesdeTotal(55, 10)).toBe(50);
    // Con retención de IRPF: 1.000 + 21 % − 15 % = 1.060
    expect(baseDesdeTotal(1060, 21, 15)).toBe(1000);
  });

  it("qué hay de cada gasto: el archivo, la factura en papel o nada", () => {
    expect(documentoDe({ archivo_item_id: "01ABC", en_papel: false })).toBe("archivo");
    expect(documentoDe({ archivo_item_id: null, en_papel: true })).toBe("papel");
    // Si además se ha escaneado, manda el archivo
    expect(documentoDe({ archivo_item_id: "01ABC", en_papel: true })).toBe("archivo");
    expect(documentoDe({ archivo_item_id: null, en_papel: false })).toBe("ninguno");
    expect(documentoDe({})).toBe("ninguno");
  });
});

describe("¿está ya apuntada? (facturas repetidas)", () => {
  const artex: GastoApuntado = { id: "a1", proveedor_id: "artex", numero: "26646", fecha: "2026-11-13", total: 1159.18 };
  const claudeBanco: GastoApuntado = { id: "c1", proveedor_id: "anthropic", numero: null, fecha: "2026-10-30", total: 73.56 };
  const microsoftBanco: GastoApuntado = { id: "m1", proveedor_id: null, numero: null, fecha: "2026-10-01", total: 17.62 };
  const apuntadas = [artex, claudeBanco, microsoftBanco];

  it("mismo proveedor y mismo número: es la misma, aunque cambie el importe o la fecha (y se escriba distinto)", () => {
    expect(posibleRepetida({ proveedor_id: "artex", numero: "FAC - 26646", fecha: "2026-11-16", total: 958 }, [{ ...artex, numero: "fac-26646" }]))
      .toEqual({ motivo: "numero", gasto: { ...artex, numero: "fac-26646" } });
    expect(posibleRepetida({ proveedor_id: "artex", numero: "26646", fecha: "2027-02-01", total: 1159.18 }, apuntadas)?.motivo).toBe("numero");
    // El mismo número en otro proveedor no dice nada
    expect(posibleRepetida({ proveedor_id: "safara", numero: "26646", fecha: "2026-11-13", total: 500 }, apuntadas)).toBeNull();
    // Ni el mismo número un año después (quien empieza la numeración cada enero: «factura 8» de 2026 y de 2027)
    const maketa: GastoApuntado = { id: "k8", proveedor_id: "maketa", numero: "8", fecha: "2026-12-03", total: 1331 };
    expect(posibleRepetida({ proveedor_id: "maketa", numero: "8", fecha: "2027-08-02", total: 1331 }, [maketa])).toBeNull();
    expect(posibleRepetida({ proveedor_id: "maketa", numero: "8", fecha: "2026-12-04", total: 1331 }, [maketa])?.motivo).toBe("numero");
  });

  it("mismo total en fechas cercanas: el cargo apuntado desde el banco y, después, su PDF", () => {
    expect(posibleRepetida({ proveedor_id: "anthropic", numero: "UKNOXAQF-0007", fecha: "2026-10-28", total: 73.56 }, apuntadas))
      .toEqual({ motivo: "importe", gasto: claudeBanco });
    // Un apunte sin proveedor (recibo del banco) con el mismo total también cuenta
    expect(posibleRepetida({ proveedor_id: "microsoft", numero: "G1", fecha: "2026-09-28", total: 17.62 }, apuntadas)?.gasto.id).toBe("m1");
    // Y al revés: un cargo sin proveedor contra una factura que ya está
    expect(posibleRepetida({ proveedor_id: null, numero: null, fecha: "2026-10-30", total: 73.56 }, apuntadas)?.gasto.id).toBe("c1");
    // Un proveedor que todavía no está guardado solo puede repetirse con un apunte sin proveedor
    expect(posibleRepetida({ proveedor_id: PROVEEDOR_NUEVO, numero: null, fecha: "2026-10-30", total: 73.56 }, apuntadas)).toBeNull();
    expect(posibleRepetida({ proveedor_id: PROVEEDOR_NUEVO, numero: "G1", fecha: "2026-10-02", total: 17.62 }, apuntadas)?.gasto.id).toBe("m1");
    // El mismo número y el mismo total sin saber el proveedor de una de las dos
    expect(posibleRepetida({ proveedor_id: null, numero: "26646", fecha: "2026-11-13", total: 1159.18 }, apuntadas)?.motivo).toBe("importe");
  });

  it("no avisa de las cuotas de cada mes, ni de dos facturas con números distintos, ni de otro proveedor", () => {
    expect(posibleRepetida({ proveedor_id: "anthropic", numero: null, fecha: "2026-11-30", total: 73.56 }, apuntadas)).toBeNull();
    expect(posibleRepetida({ proveedor_id: null, numero: null, fecha: "2026-10-28", total: 17.62 }, apuntadas)).toBeNull();
    const montaje: GastoApuntado = { id: "d1", proveedor_id: "david", numero: "14", fecha: "2026-06-06", total: 150 };
    expect(posibleRepetida({ proveedor_id: "david", numero: "15", fecha: "2026-06-07", total: 150 }, [montaje])).toBeNull();
    expect(posibleRepetida({ proveedor_id: "otro", numero: null, fecha: "2026-06-07", total: 150 }, [montaje])).toBeNull();
    expect(posibleRepetida({ proveedor_id: "david", numero: null, fecha: "2026-06-07", total: 150.01 }, [montaje])).toBeNull();
  });

  it("no se compara consigo misma (al editar) y, desde el banco, un gasto que ya tiene su cargo es otro pago", () => {
    expect(posibleRepetida({ id: "c1", proveedor_id: "anthropic", numero: null, fecha: "2026-10-30", total: 73.56 }, apuntadas)).toBeNull();
    expect(posibleRepetida({ proveedor_id: null, numero: null, fecha: "2026-10-03", total: 17.62 }, apuntadas)?.gasto.id).toBe("m1");
    expect(posibleRepetida({ proveedor_id: null, numero: null, fecha: "2026-10-03", total: 17.62 }, apuntadas, new Set(["m1"]))).toBeNull();
    // El número repetido avisa siempre, tenga o no su cargo
    expect(posibleRepetida({ proveedor_id: "artex", numero: "26646", fecha: "2026-11-16", total: 958 }, apuntadas, new Set(["a1"]))?.motivo).toBe("numero");
  });

  it("entre varias parecidas, la de fecha más cercana", () => {
    const a: GastoApuntado = { id: "x1", proveedor_id: "p", numero: null, fecha: "2026-05-01", total: 50 };
    const b: GastoApuntado = { id: "x2", proveedor_id: "p", numero: null, fecha: "2026-05-08", total: 50 };
    expect(posibleRepetida({ proveedor_id: "p", numero: null, fecha: "2026-05-07", total: 50 }, [a, b])?.gasto.id).toBe("x2");
  });
});
