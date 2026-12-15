import { describe, expect, it } from "vitest";
import { cuotaDelMes, mensualidadesPendientes, mesDeMensualidad, mesDeProyecto, mesesAFacturar, type FacturaProyecto } from "../cuotas";

describe("cuotas de una carpa de temporada", () => {
  const cuotas = [{ desde: "2026-06", importe: 670 }, { desde: "2026-09", importe: 480 }];

  it("la cuota cambia a partir del mes indicado", () => {
    expect(cuotaDelMes(cuotas, "2026-06")).toBe(670);
    expect(cuotaDelMes(cuotas, "2026-08")).toBe(670);
    expect(cuotaDelMes(cuotas, "2026-09")).toBe(480);
    expect(cuotaDelMes(cuotas, "2026-05", 500)).toBe(500);
  });

  it("toca facturar los meses terminados y el actual desde 5 días antes de fin de mes", () => {
    expect(mesesAFacturar("2026-06-01", "2026-11-30", "2026-11-03")).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
    expect(mesesAFacturar("2026-06-01", "2026-11-30", "2026-11-25")).toContain("2026-11");
    // Fuera de temporada no se factura
    expect(mesesAFacturar("2026-06-01", "2026-11-30", "2027-01-15")).toHaveLength(6);
  });

  it("Peñalagos hoy: 5 mensualidades emitidas (junio-octubre); noviembre avisa a final de mes", () => {
    expect(mensualidadesPendientes("2026-06-01", "2026-11-30", "2026-11-03", 5)).toEqual([]);
    expect(mensualidadesPendientes("2026-06-01", "2026-11-30", "2026-11-26", 5)).toEqual(["2026-11"]);
    expect(mensualidadesPendientes("2026-06-01", "2026-11-30", "2026-12-02", 5)).toEqual(["2026-11"]);
  });
});

describe("a qué mes corresponde cada mensualidad", () => {
  it("el mes que nombra su texto, aunque la factura se haga antes o después", () => {
    // La de agosto se facturó el 31 de julio; la de junio, el 10 de julio
    expect(mesDeMensualidad({ descripcion: "Mensualidad  agosto", fecha_emision: "2026-07-31" })).toBe("2026-08");
    expect(mesDeMensualidad({ descripcion: "Mensualidad de junio", fecha_emision: "2026-07-10" })).toBe("2026-06");
    expect(mesDeMensualidad({ descripcion: null, concepto: "Honorarios correspondientes a servicio de CARPAS en NOVIEMBRE de 2026", fecha_emision: "2026-11-30" })).toBe("2026-11");
    expect(mesDeMensualidad({ descripcion: "Alquiler septiembre", concepto: "Honorarios de OCTUBRE de 2026", fecha_emision: "2026-09-30" })).toBe("2026-09");
  });

  it("sin año en el texto, el mes de ese nombre más cercano a la fecha de la factura", () => {
    expect(mesDeMensualidad({ descripcion: "Mensualidad diciembre", fecha_emision: "2027-01-05" })).toBe("2026-12");
    expect(mesDeMensualidad({ descripcion: "Mensualidad enero", fecha_emision: "2026-12-30" })).toBe("2027-01");
    expect(mesDeMensualidad({ descripcion: "Mensualidad de marzo de 2027", fecha_emision: "2026-12-30" })).toBe("2027-03");
  });

  it("si el texto no nombra ningún mes, el de la fecha de la factura", () => {
    expect(mesDeMensualidad({ descripcion: "Mensualidad", concepto: "Carpa del mayor", fecha_emision: "2026-10-27" })).toBe("2026-10");
    expect(mesDeMensualidad({ descripcion: null, fecha_emision: null })).toBeNull();
  });
});

describe("lo que le toca a un proyecto de larga duración cada mes (calendario)", () => {
  // Peñalagos 2026: de junio a noviembre, 670 €/mes
  const proyecto = { inicio: "2026-06-01", fin: "2026-11-30", cuotas: [{ desde: "2026-06", importe: 670 }], cuota: 670 };
  const mensualidad = (descripcion: string, fecha_emision: string, estado = "pagada"): FacturaProyecto => ({ tipo: "mensualidad", importe: 670, estado, fecha_emision, descripcion });
  const facturas: FacturaProyecto[] = [
    { tipo: "otra", importe: 2000, estado: "pagada", fecha_emision: "2026-06-08", descripcion: "1 carpa beduina 12x15" },
    mensualidad("Mensualidad de junio", "2026-07-10"),
    mensualidad("Mensualidad  julio", "2026-07-28"),
    mensualidad("Mensualidad  agosto", "2026-07-31"),
    mensualidad("Mensualidad  septiembre", "2026-09-30"),
    { tipo: "mensualidad", importe: 670, estado: "emitida", fecha_emision: "2026-10-27", descripcion: "Mensualidad octubre" },
  ];

  it("agosto enseña su mensualidad (670 € cobrados), aunque la factura sea del 31 de julio", () => {
    expect(mesDeProyecto("2026-08", facturas, proyecto)).toEqual({ importe: 670, cobrado: 670, sinFacturar: 0 });
    // Y julio solo la suya, no las tres que se facturaron en julio
    expect(mesDeProyecto("2026-07", facturas, proyecto)).toEqual({ importe: 670, cobrado: 670, sinFacturar: 0 });
  });

  it("las facturas que no son mensualidades cuentan en el mes de su fecha", () => {
    expect(mesDeProyecto("2026-06", facturas, proyecto)).toEqual({ importe: 2670, cobrado: 2670, sinFacturar: 0 });
  });

  it("emitida sin cobrar: falta por cobrar; sin mensualidad todavía: la cuota, sin facturar", () => {
    expect(mesDeProyecto("2026-10", facturas, proyecto)).toEqual({ importe: 670, cobrado: 0, sinFacturar: 0 });
    expect(mesDeProyecto("2026-11", facturas, proyecto)).toEqual({ importe: 670, cobrado: 0, sinFacturar: 670 });
    // La cuota de cada mes es la de su tramo
    expect(mesDeProyecto("2026-11", facturas, { ...proyecto, cuotas: [...proyecto.cuotas, { desde: "2026-11", importe: 480 }] })?.sinFacturar).toBe(480);
  });

  it("fuera de la temporada no hay nada, y las facturas por emitir no cuentan", () => {
    expect(mesDeProyecto("2026-05", facturas, proyecto)).toBeNull();
    expect(mesDeProyecto("2026-12", facturas, proyecto)).toBeNull();
    expect(mesDeProyecto("2026-12", [...facturas, mensualidad("Mensualidad diciembre", "2026-12-30", "prevista")], proyecto)).toBeNull();
    // Sin cuota y sin facturas, nada que enseñar
    expect(mesDeProyecto("2026-08", [], { inicio: "2026-06-01", fin: "2026-11-30", cuotas: [], cuota: null })).toBeNull();
  });
});
