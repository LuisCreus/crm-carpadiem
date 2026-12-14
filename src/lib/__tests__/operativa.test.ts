import { describe, expect, it } from "vitest";
import {
  GRUPOS_AVISOS, agruparAvisos, calcularAvisos, controlMaterial, numerosPeriodo, rangoOcupacion, reservas, semanaDe, solapesMaterial,
  type EventoAvisos, type FacturaAvisos, type TipoAviso,
} from "../operativa";

describe("control de material", () => {
  it("OK, FALTAN, SOBRAN y pendiente de volver", () => {
    const r = controlMaterial([
      { material: "Picas 1 m", cantidad: 32, sentido: "sale" },
      { material: "picas 1 m ", cantidad: 23, sentido: "entra" },
      { material: "Carpa 12x15", cantidad: 2, sentido: "sale" },
      { material: "Carpa 12x15", cantidad: 2, sentido: "entra" },
      { material: "Slingers", cantidad: 16, sentido: "sale" },
      { material: "Slingers", cantidad: 17, sentido: "entra" },
      { material: "Motos", cantidad: 2, sentido: "sale" },
    ]);
    const por = Object.fromEntries(r.map((l) => [l.material, l]));
    expect(por["Picas 1 m"]).toMatchObject({ estado: "faltan", diferencia: -9 });
    expect(por["Carpa 12x15"].estado).toBe("ok");
    expect(por["Slingers"]).toMatchObject({ estado: "sobran", diferencia: 1 });
    expect(por["Motos"].estado).toBe("pendiente");
  });
});

describe("ocupación de material", () => {
  const inventario = [{ id: "beduina", material: "Beduina 12x15", cantidad: 3 }];

  it("avisa cuando eventos solapados piden más de lo que hay", () => {
    const s = solapesMaterial([
      { id: "a", nombre: "Boda A", desde: "2027-05-07", hasta: "2027-05-09", material: [{ inventarioId: "beduina", cantidad: 2 }] },
      { id: "b", nombre: "Boda B", desde: "2027-05-08", hasta: "2027-05-10", material: [{ inventarioId: "beduina", cantidad: 2 }] },
      { id: "c", nombre: "Boda C", desde: "2027-05-20", hasta: "2027-05-21", material: [{ inventarioId: "beduina", cantidad: 3 }] },
    ], inventario);
    expect(s).toEqual([{
      inventarioId: "beduina", material: "Beduina 12x15", desde: "2027-05-08", hasta: "2027-05-09",
      pedido: 4, disponible: 3, eventos: ["Boda A", "Boda B"], eventoIds: ["a", "b"],
    }]);
  });

  it("cuenta los proyectos de larga duración durante todo su periodo", () => {
    const s = solapesMaterial([
      { id: "p", nombre: "Peñalagos", desde: "2026-07-01", hasta: "2027-06-30", material: [{ inventarioId: "beduina", cantidad: 1 }] },
      { id: "b", nombre: "Boda", desde: "2026-09-05", hasta: "2026-09-06", material: [{ inventarioId: "beduina", cantidad: 3 }] },
    ], inventario);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ desde: "2026-09-05", hasta: "2026-09-06", pedido: 4 });
  });

  it("el material está fuera desde el montaje hasta el desmontaje", () => {
    expect(rangoOcupacion({
      fecha_precision: "dia", fecha_inicio: "2027-05-08", fecha_fin: null,
      montaje_inicio: "2027-05-06T09:00:00+02:00", desmontaje_inicio: "2027-05-10T10:00:00+02:00",
    })).toEqual({ desde: "2027-05-06", hasta: "2027-05-10" });
    expect(rangoOcupacion({ fecha_precision: "mes", fecha_inicio: "2027-06-01", fecha_fin: null })).toEqual({ desde: "2027-06-01", hasta: "2027-06-30" });
    expect(rangoOcupacion({ fecha_precision: "por_definir", fecha_inicio: null, fecha_fin: null })).toBeNull();
  });
});

describe("avisos del Inicio", () => {
  const ajustes = { diasSeguimiento: 7, diasLimiteSeguro: 10, diasAvisoSeguro: 3 };
  const evento = (e: Partial<EventoAvisos>): EventoAvisos => ({
    id: "e", cliente: "Cliente", estado: "activo", modalidad: "confirmado", fecha_precision: "dia",
    fecha_inicio: "2026-12-05", fecha_fin: null, montaje_inicio: null, desmontaje_inicio: null,
    importe: 1000, cobrado: 0, ubicacion: "Madrid", ...e,
  });

  it("seguimiento 7 días después de enviado", () => {
    const pres = [
      { id: "1", codigo: "CD 079", cliente: "Ortega", estado: "pendiente" as const, enviado_at: "2026-10-21T10:00:00Z" },
      { id: "2", codigo: "CD 080", cliente: "Ruiz", estado: "pendiente" as const, enviado_at: "2026-10-25T10:00:00Z" },
    ];
    const a = calcularAvisos("2026-10-28", { presupuestos: pres, eventos: [], leads: [] }, ajustes);
    expect(a.map((x) => x.titulo)).toEqual(["CD 079 · Ortega"]);
  });

  it("presupuestos nuevos: una semana sin cambios desde que se crean, cambian de estado o se les escribe", () => {
    const p = (id: string, estado: "borrador" | "pendiente" | "aceptado", desde: string, enviado_at: string | null = null) =>
      ({ id, codigo: `CD ${id}`, cliente: "C", estado, enviado_at, seguimiento_desde: desde });
    const a = calcularAvisos("2026-11-10", {
      presupuestos: [
        p("081", "borrador", "2026-11-02T09:00:00Z"), // creado hace 8 días y sigue en borrador
        p("082", "pendiente", "2026-11-05T09:00:00Z", "2026-10-20T09:00:00Z"), // le escribimos el día 5: aún no toca
        p("083", "aceptado", "2026-10-01T09:00:00Z"),
      ], eventos: [], leads: [],
    }, ajustes);
    expect(a.map((x) => [x.titulo, x.fecha, x.presupuestoId])).toEqual([["CD 081 · C", "2026-11-09", "081"]]);
    expect(a[0].detalle).toMatch(/Borrador sin cambios desde el/);
  });

  it("enviado y sin respuesta: el recordatorio sale a la semana del día del envío", () => {
    const datos = {
      presupuestos: [{ id: "078", codigo: "CD 078", cliente: "Montse", estado: "pendiente" as const, enviado_at: "2026-11-17T17:00:00Z", seguimiento_desde: "2026-11-17T17:00:00Z" }],
      eventos: [], leads: [],
    };
    expect(calcularAvisos("2026-11-23", datos, ajustes)).toEqual([]); // todavía no
    const a = calcularAvisos("2026-11-24", datos, ajustes);
    expect(a.map((x) => [x.titulo, x.fecha, x.presupuestoId])).toEqual([["CD 078 · Montse", "2026-11-24", "078"]]);
    expect(a[0].detalle).toMatch(/^Enviado el .+ · sin respuesta · escribe al cliente$/);
  });

  it("montaje mañana, plazo de seguro y cobro pendiente tras el evento", () => {
    const a = calcularAvisos("2026-10-28", {
      presupuestos: [], leads: [],
      eventos: [
        evento({ id: "m", cliente: "Montaje", montaje_inicio: "2026-10-29T09:00:00+01:00" }),
        evento({ id: "s", cliente: "Seguro", modalidad: "seguro", fecha_inicio: "2026-11-09" }), // límite 30/10
        evento({ id: "c", cliente: "Cobro", fecha_inicio: "2026-10-18", importe: 3900, cobrado: 1750 }),
        evento({ id: "ok", cliente: "Cobrado", fecha_inicio: "2026-10-18", importe: 1000, cobrado: 1000 }),
      ],
    }, ajustes);
    const tipos = Object.fromEntries(a.map((x) => [x.titulo, x.tipo]));
    expect(tipos).toEqual({ Montaje: "montaje", Seguro: "seguro", Cobro: "cobro" });
    expect(a.find((x) => x.tipo === "montaje")!.urgente).toBe(true);
  });

  it("la semana va de lunes a domingo", () => {
    expect(semanaDe("2026-10-28")).toEqual({ desde: "2026-10-26", hasta: "2026-11-01" });
  });
});

describe("avisos de facturas", () => {
  const ev = (id: string, fecha: string, extra = {}) => ({
    id, cliente: "Cliente " + id, estado: "activo", modalidad: "confirmado" as const, fecha_precision: "dia" as const,
    fecha_inicio: fecha, fecha_fin: null, montaje_inicio: null, desmontaje_inicio: null, importe: 10000, cobrado: 0, ubicacion: null, ...extra,
  });
  const fa = (evento: string, tipo: string, estado: string, fecha_emision: string | null = null) =>
    ({ id: evento + tipo, evento_id: evento, tipo, estado, importe: 3000, codigo: estado === "prevista" ? null : "CD 2026/30", fecha_emision });
  const AJ = { diasSeguimiento: 7, diasLimiteSeguro: 10, diasAvisoSeguro: 3, diasAvisoResto: 7, diasAvisoCobroFactura: 15 };
  const avisos = (eventos: ReturnType<typeof ev>[], facturas: FacturaAvisos[]) =>
    calcularAvisos("2026-11-02", { presupuestos: [], eventos, leads: [], facturas }, AJ).filter((a) => a.tipo.startsWith("factura"));

  it("reserva por emitir en cuanto se acepta; resto desde 7 días antes del evento", () => {
    expect(avisos([ev("a", "2027-06-01")], [fa("a", "reserva", "prevista"), fa("a", "resto", "prevista")]).map((a) => a.detalle))
      .toEqual(["Factura de reserva por emitir · 3.000 €"]);
    expect(avisos([ev("b", "2026-11-08")], [fa("b", "resto", "prevista")]).map((a) => a.detalle))
      .toEqual(["Factura del resto por emitir · 3.000 € · evento el 08/11/2026"]);
  });

  it("emitida sin enviar al cliente", () => {
    const sinEnviar = { ...fa("c", "resto", "emitida", "2026-11-01"), correo_preparado_at: null };
    expect(avisos([ev("c", "2026-12-01")], [sinEnviar]).map((a) => a.detalle)).toEqual(["Emitida, falta enviarla al cliente"]);
  });

  it("sin evento: por emitir en cuanto se prepara, y después como las demás, con el nombre de a quién se factura", () => {
    const suelta = (estado: string, fecha_emision: string | null = null) =>
      ({ ...fa("x", "otra", estado, fecha_emision), evento_id: null, fact_nombre: "Tarimas del Sur S.L.", correo_preparado_at: estado === "prevista" ? null : "2026-10-10T09:00:00Z" });
    expect(avisos([], [suelta("prevista")]).map((a) => [a.titulo, a.detalle, a.href, a.urgente]))
      .toEqual([["Tarimas del Sur S.L.", "Factura sin evento por emitir · 3.000 €", "/facturas", true]]);
    expect(avisos([], [{ ...suelta("emitida", "2026-11-01"), correo_preparado_at: null }]).map((a) => [a.titulo, a.detalle]))
      .toEqual([["CD 2026/30 · Tarimas del Sur S.L.", "Emitida, falta enviarla al cliente"]]);
    expect(avisos([], [suelta("emitida", "2026-10-10")]).map((a) => [a.tipo, a.titulo, a.href]))
      .toEqual([["factura_cobro", "CD 2026/30 · Tarimas del Sur S.L.", "/facturas"]]);
    expect(avisos([], [suelta("pagada", "2026-10-10")])).toHaveLength(0);
  });

  it("emitida sin cobrar a los 15 días", () => {
    expect(avisos([ev("c", "2026-12-01")], [fa("c", "reserva", "emitida", "2026-10-20")])).toHaveLength(0);
    expect(avisos([ev("c", "2026-12-01")], [fa("c", "reserva", "emitida", "2026-10-18")])[0].tipo).toBe("factura_cobro");
  });

  it("carpa de temporada: avisa de las mensualidades sin emitir y de la del mes a final de mes", () => {
    const p = ev("p", "2026-06-01", { es_larga_duracion: true, fecha_fin: "2026-11-30", cuotas: [{ desde: "2026-06", importe: 670 }, { desde: "2026-10", importe: 480 }] });
    const emitidas = (n: number) => Array.from({ length: n }, (_, i) => ({ ...fa("p", "mensualidad", "pagada", "2026-07-10"), id: "m" + i }));
    // Hoy 2 de noviembre: junio-octubre emitidas → nada; con 4 emitidas falta octubre (480 €)
    expect(avisos([p], emitidas(5))).toHaveLength(0);
    expect(avisos([p], emitidas(4)).map((a) => a.detalle)).toEqual(["Mensualidad de octubre de 2026 sin emitir · 480 €"]);
  });
});

describe("avisos de pagos a proveedores", () => {
  const g = (vencimiento: string | null) => ({ id: "g", proveedor: "David Mendoza", total: 1060, vencimiento, estado: "pendiente" });
  const avisos = (gastos: ReturnType<typeof g>[]) =>
    calcularAvisos("2026-11-03", { presupuestos: [], eventos: [], leads: [], gastos }, { diasSeguimiento: 7, diasLimiteSeguro: 10, diasAvisoSeguro: 3, diasAvisoPago: 3 })
      .filter((a) => a.tipo === "pago").map((a) => a.detalle);

  it("avisa desde 3 días antes del vencimiento y de las vencidas", () => {
    expect(avisos([g("2026-11-10")])).toEqual([]);
    expect(avisos([g("2026-11-05")])).toEqual(["Vence el 05/11/2026 · 1.060 €"]);
    expect(avisos([g("2026-10-30")])).toEqual(["Vencida el 30/10/2026 · 1.060 €"]);
    expect(avisos([g(null)])).toEqual([]);
  });
});

describe("números del Inicio", () => {
  const p = (estado: string, enviado: string | null, importe: number, reserva = 30, cobrado = 0) =>
    ({ estado: estado as never, enviado_at: enviado, importe, reserva_pct: reserva, cobrado });

  it("enviados, aceptación y € del mes", () => {
    const lista = [
      p("pendiente", "2026-10-02T10:00:00Z", 10000),
      p("aceptado", "2026-10-05T10:00:00Z", 5000),
      p("rechazado", "2026-10-07T10:00:00Z", 3000),
      p("pagado", "2026-09-30T10:00:00Z", 2000),
      p("borrador", null, 1000),
    ];
    expect(numerosPeriodo(lista, "2026-10")).toEqual({ enviados: 3, aceptados: 1, tasaAceptacion: 1 / 3, presupuestado: 18000, aceptado: 5000 });
    expect(numerosPeriodo(lista, "2026").enviados).toBe(4);
  });

  it("los importados sin fecha de envío cuentan en el año de su número, no en el mes", () => {
    const lista = [
      { ...p("pagado", null, 4000), anio: 2026 },
      { ...p("caducado", null, 1000), anio: 2026 },
      { ...p("borrador", null, 500), anio: 2026 },
    ];
    expect(numerosPeriodo(lista, "2026")).toEqual({ enviados: 2, aceptados: 1, tasaAceptacion: 0.5, presupuestado: 5000, aceptado: 4000 });
    expect(numerosPeriodo(lista, "2026-10").enviados).toBe(0);
  });

  it("reservas cobradas frente a pendientes", () => {
    expect(reservas([p("aceptado", null, 10000, 30, 1000), p("reserva_pagada", null, 1000, 30, 300)]))
      .toEqual({ cobradas: 1300, pendientes: 2000, sinDatos: 0 });
    expect(reservas([{ ...p("pagado", null, 4000, 0, 4000), reserva_pct: null }]))
      .toEqual({ cobradas: 0, pendientes: 0, sinDatos: 1 });
  });
});

describe("recordatorios de leads", () => {
  const ajustes = { diasSeguimiento: 7, diasLimiteSeguro: 10, diasAvisoSeguro: 3 };
  const lead = (x: Record<string, unknown>) => ({ id: "l", cliente_nombre: "Catering La Blonda", estado: "interesado", proxima_accion_fecha: null, proxima_accion_texto: null, ...x });
  it("reunión agendada: sale la semana antes y el mismo día", () => {
    const a = calcularAvisos("2026-11-04", { presupuestos: [], eventos: [], leads: [
      lead({ id: "r1", reunion_at: "2026-11-05T10:00:00Z", contacto_nombre: "Jimena Moreno", seguimiento_desde: "2026-11-04T09:00:00Z" }),
      lead({ id: "r2", reunion_at: "2026-11-20T10:00:00Z", seguimiento_desde: "2026-11-04T09:00:00Z" }),
    ] }, ajustes);
    expect(a.map((x) => [x.tipo, x.titulo, x.detalle])).toEqual([["reunion", "Reunión con Catering La Blonda", "Mañana a las 11:00 · Jimena Moreno"]]);
  });
  it("una semana sin avances y sin nada agendado: recordatorio", () => {
    const a = calcularAvisos("2026-11-12", { presupuestos: [], eventos: [], leads: [
      lead({ id: "parado", seguimiento_desde: "2026-11-04T09:00:00Z" }),
      lead({ id: "con-accion", seguimiento_desde: "2026-11-01T09:00:00Z", proxima_accion_fecha: "2026-11-20" }),
      lead({ id: "ganado", estado: "ganado", seguimiento_desde: "2026-10-01T09:00:00Z" }),
    ] }, ajustes);
    expect(a.filter((x) => x.tipo === "lead_parado").map((x) => x.leadId)).toEqual(["parado"]);
  });
});

describe("avisos de Inicio: categorías y «Quitar»", () => {
  const ajustes = { diasSeguimiento: 7, diasLimiteSeguro: 10, diasAvisoSeguro: 3 };
  const lead = (x: Record<string, unknown>) => ({ id: "l", cliente_nombre: "Catering La Blonda", estado: "interesado", proxima_accion_fecha: null, proxima_accion_texto: null, ...x });

  it("cada tipo de aviso está en una categoría y solo en una (si no, el aviso no saldría en Inicio)", () => {
    // Si se añade un tipo nuevo, este objeto deja de compilar hasta que se apunta aquí… y en su grupo
    const todos: Record<TipoAviso, true> = {
      seguimiento: true, accion_lead: true, reunion: true, lead_parado: true, montaje: true, desmontaje: true,
      seguro: true, cobro: true, factura: true, factura_cobro: true, pago: true,
    };
    const enGrupos = GRUPOS_AVISOS.flatMap((g) => g.tipos);
    expect([...enGrupos].sort()).toEqual(Object.keys(todos).sort());
    expect(new Set(enGrupos).size).toBe(enGrupos.length);
  });

  it("agrupa en el orden del menú, cuenta los urgentes y no enseña categorías vacías", () => {
    const avisos = calcularAvisos("2026-11-12", {
      presupuestos: [{ id: "p1", codigo: "CD 078", cliente: "Montse", estado: "pendiente", enviado_at: "2026-11-01T10:00:00Z", seguimiento_desde: "2026-11-01T10:00:00Z" }],
      eventos: [],
      leads: [
        lead({ id: "parado", seguimiento_desde: "2026-11-04T09:00:00Z" }),
        lead({ id: "accion", proxima_accion_fecha: "2026-11-10", proxima_accion_texto: "Llamar", seguimiento_desde: "2026-11-11T09:00:00Z" }),
      ],
      gastos: [{ id: "g1", proveedor: "Safara", total: 665.5, vencimiento: "2026-11-01", estado: "pendiente" }],
    }, ajustes);
    const grupos = agruparAvisos(avisos);
    expect(grupos.map((g) => [g.clave, g.avisos.length, g.urgentes])).toEqual([["leads", 2, 1], ["presupuestos", 1, 1], ["pagos", 1, 1]]);
    expect(grupos.reduce((n, g) => n + g.avisos.length, 0)).toBe(avisos.length);
  });

  it("la clave de un aviso no cambia de un día para otro, pero sí cuando cambia la situación", () => {
    const con = (hoy: string, desde: string) => calcularAvisos(hoy, { presupuestos: [], eventos: [], leads: [lead({ id: "l1", seguimiento_desde: desde })] }, ajustes).map((x) => x.clave);
    // El mismo aviso, visto dos días distintos: misma clave (si se quitó, sigue quitado)
    expect(con("2026-11-12", "2026-11-04T09:00:00Z")).toEqual(["lead_parado:l1:2026-11-11"]);
    expect(con("2026-11-20", "2026-11-04T09:00:00Z")).toEqual(["lead_parado:l1:2026-11-11"]);
    // Hubo un avance el día 13 y vuelve a pararse: es un aviso nuevo y vuelve a salir
    expect(con("2026-11-21", "2026-11-13T09:00:00Z")).toEqual(["lead_parado:l1:2026-11-20"]);
  });

  it("todas las claves de una misma pantalla son distintas", () => {
    const evento = { cliente: "C", estado: "activo", modalidad: "confirmado" as const, fecha_precision: "dia" as const, fecha_fin: null, ubicacion: null, cobrado: 0 };
    const avisos = calcularAvisos("2026-11-12", {
      presupuestos: [], leads: [lead({ id: "l1", proxima_accion_fecha: "2026-11-12", reunion_at: "2026-11-13T10:00:00Z", seguimiento_desde: "2026-11-01T09:00:00Z" })],
      eventos: [
        { ...evento, id: "e1", fecha_inicio: "2026-11-14", montaje_inicio: "2026-11-13T09:00:00Z", desmontaje_inicio: "2026-11-15T09:00:00Z", importe: 1000 },
        { ...evento, id: "e2", fecha_inicio: "2026-11-01", montaje_inicio: null, desmontaje_inicio: null, importe: 1000 },
      ],
      facturas: [
        { id: "f1", evento_id: "e1", tipo: "reserva", estado: "prevista", importe: 300, codigo: null, fecha_emision: null },
        { id: "f2", evento_id: "e1", tipo: "resto", estado: "prevista", importe: 700, codigo: null, fecha_emision: null },
        { id: "f3", evento_id: "e2", tipo: "resto", estado: "emitida", importe: 1000, codigo: "CD 2026/40", fecha_emision: "2026-10-01", correo_preparado_at: null },
        { id: "f4", evento_id: "e2", tipo: "otra", estado: "emitida", importe: 50, codigo: "CD 2026/41", fecha_emision: "2026-10-01", correo_preparado_at: "2026-10-02T10:00:00Z" },
      ],
    }, { ...ajustes, diasAvisoResto: 7, diasAvisoCobroFactura: 15 });
    const claves = avisos.map((x) => x.clave);
    expect(claves.length).toBeGreaterThanOrEqual(8);
    expect(new Set(claves).size).toBe(claves.length);
  });
});
