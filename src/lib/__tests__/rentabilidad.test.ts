import { describe, expect, it } from "vitest";
import { rangoTrimestre, rentabilidadEvento, rentabilidadMedia, resumenMensual, trimestreDe, yaCelebrado, type EventoRentabilidad } from "../rentabilidad";

const ev = (id: string, extra: Partial<EventoRentabilidad> = {}): EventoRentabilidad => ({
  id, cliente: id, estado: "activo", fecha_precision: "dia", fecha_inicio: "2026-06-20", importe: 10000,
  importe_retenido: null, es_larga_duracion: false, comision_pct: null, ...extra,
});
const g = (evento_id: string | null, base: number, fecha = "2026-06-21", categoria: string | null = "montadores") => ({ evento_id, base, fecha, categoria });

describe("rentabilidad de un evento", () => {
  it("importe aceptado menos gastos, sin IVA", () => {
    expect(rentabilidadEvento(ev("a"), [g("a", 1640), g("a", 1620), g("b", 999)], [])).toEqual({
      ingresos: 10000, gastos: 3260, comisionPrevista: 0, margen: 6740, margenPct: 0.674,
    });
  });

  it("comisión del intermediario prevista hasta que llega su factura", () => {
    const e = ev("a", { comision_pct: 10 });
    expect(rentabilidadEvento(e, [], []).comisionPrevista).toBe(1000);
    expect(rentabilidadEvento(e, [g("a", 900, "2026-06-25", "comisiones")], [])).toMatchObject({ comisionPrevista: 0, gastos: 900, margen: 9100 });
  });

  it("cancelado quedándonos la reserva: el ingreso es lo retenido", () => {
    expect(rentabilidadEvento(ev("a", { estado: "cancelado_reserva_retenida", importe_retenido: 1536 }), [], []).ingresos).toBe(1536);
  });
});

describe("resumen mes a mes", () => {
  it("cada evento en su mes; Peñalagos por mensualidades; los cancelados no cuentan", () => {
    const eventos = [
      ev("boda"),
      ev("caido", { estado: "cancelado" }),
      ev("penalagos", { es_larga_duracion: true, fecha_precision: "por_definir", fecha_inicio: null, importe: null }),
      ev("sinfecha", { fecha_precision: "por_definir", fecha_inicio: null, importe: 500 }),
    ];
    const facturas = [
      { evento_id: "penalagos", importe: 670, estado: "pagada", fecha_emision: "2026-07-10" },
      { evento_id: "penalagos", importe: 670, estado: "emitida", fecha_emision: "2026-10-27" },
      { evento_id: "penalagos", importe: 670, estado: "prevista", fecha_emision: null },
    ];
    const meses = resumenMensual(2026, eventos, [g("boda", 3260)], facturas);
    expect(meses.find((m) => m.clave === "2026-06")).toEqual({ clave: "2026-06", ingresos: 10000, gastos: 3260, margen: 6740, eventos: 1 });
    expect(meses.find((m) => m.clave === "2026-07")?.ingresos).toBe(670);
    expect(meses.find((m) => m.clave === "2026-10")?.ingresos).toBe(670);
    expect(meses.at(-1)).toMatchObject({ clave: "sin-fecha", ingresos: 500 });
    expect(meses).toHaveLength(13);
  });
});

describe("rentabilidad bruta media", () => {
  const hoy = "2026-12-15";

  it("media del % de margen: cada evento cuenta igual, sea grande o pequeño", () => {
    const eventos = [ev("boda", { importe: 10000 }), ev("sombrillas", { importe: 1000 })];
    // 50 % y 90 % → 70 % (el margen total sobre los ingresos sería el 54 %)
    const r = rentabilidadMedia(eventos, [g("boda", 5000), g("sombrillas", 100)], [], hoy);
    expect(r.eventos).toBe(2);
    expect(r.media).toBeCloseTo(0.7);
  });

  it("solo los ya celebrados: ni por hacer, ni cancelados, ni larga duración, ni sin importe", () => {
    const eventos = [
      ev("hecho"), // 10.000 − 4.000 → 60 %
      ev("hoy", { fecha_inicio: hoy }),
      ev("futuro", { fecha_inicio: "2027-05-08" }),
      ev("sinfecha", { fecha_precision: "por_definir", fecha_inicio: null }),
      ev("caido", { estado: "cancelado" }),
      ev("retenida", { estado: "cancelado_reserva_retenida", importe_retenido: 1536 }),
      ev("penalagos", { es_larga_duracion: true }),
      ev("gratis", { importe: 0 }),
    ];
    const facturas = [{ evento_id: "penalagos", importe: 670, estado: "pagada", fecha_emision: "2026-07-10" }];
    expect(rentabilidadMedia(eventos, [g("hecho", 4000)], facturas, hoy)).toEqual({ media: 0.6, eventos: 1 });
  });

  it("si solo se sabe el mes, cuenta cuando ese mes ha pasado", () => {
    expect(yaCelebrado(ev("a", { fecha_precision: "mes", fecha_inicio: "2026-12-01" }), hoy)).toBe(false);
    expect(yaCelebrado(ev("a", { fecha_precision: "mes", fecha_inicio: "2026-11-01" }), hoy)).toBe(true);
    expect(yaCelebrado(ev("a", { fecha_inicio: "2026-12-14" }), hoy)).toBe(true);
  });

  it("de un año o de todos los años; sin eventos celebrados no hay media", () => {
    const eventos = [ev("a"), ev("b", { fecha_inicio: "2027-03-01", importe: 2000 })];
    const gastos = [g("a", 2000), g("b", 1000, "2027-03-02")];
    const en2028 = "2028-01-10";
    expect(rentabilidadMedia(eventos, gastos, [], en2028, 2026)).toEqual({ media: 0.8, eventos: 1 });
    expect(rentabilidadMedia(eventos, gastos, [], en2028, 2027)).toEqual({ media: 0.5, eventos: 1 });
    expect(rentabilidadMedia(eventos, gastos, [], en2028).media).toBeCloseTo(0.65);
    expect(rentabilidadMedia(eventos, gastos, [], hoy, 2027)).toEqual({ media: null, eventos: 0 });
  });
});

describe("trimestres", () => {
  it("trimestre de una fecha y sus días", () => {
    expect(trimestreDe("2026-11-03")).toBe(4);
    expect(trimestreDe("2026-03-31")).toBe(1);
    expect(rangoTrimestre(2026, 4)).toEqual({ desde: "2026-10-01", hasta: "2026-12-31" });
    expect(rangoTrimestre(2028, 1)).toEqual({ desde: "2028-01-01", hasta: "2028-03-31" });
  });
});
