import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, crearBaseDePrueba, crearUsuario } from "./pg-prueba";

let db: PGlite;
let jimena: string;

beforeEach(async () => {
  db = await crearBaseDePrueba();
  await crearUsuario(db, "lcreus@carpa-diem.com");
  jimena = await crearUsuario(db, "jimena@carpa-diem.com");
});

const como = <T>(fn: () => Promise<T>) => comoUsuario(db, jimena, fn);

type Fila = { id: string; tipo: string; importe: string; estado: string; codigo: string | null; automatica: boolean };

async function presupuestoAceptado(importe: number, reservaPct: number | null) {
  const { rows } = await como(() => db.query<{ id: string }>("select id from public.crear_presupuesto($1)", [JSON.stringify({
    cliente_nombre: "Carlota Durán", tipo_cliente: "particular", tipo_evento: "boda", fecha_precision: "dia",
    fecha_evento: "2027-05-08", ubicacion: "Toledo", material: "2 beduinas", reserva_pct: reservaPct,
  })]));
  const id = rows[0].id;
  await como(() => db.query("update public.presupuestos set importe = $2 where id = $1", [id, importe]));
  await como(() => db.query("select public.aceptar_presupuesto($1)", [id]));
  const ev = await db.query<{ id: string; cliente_id: string }>("select id, cliente_id from public.eventos where presupuesto_id = $1", [id]);
  return { presupuestoId: id, eventoId: ev.rows[0].id, clienteId: ev.rows[0].cliente_id };
}

async function facturas(eventoId: string) {
  const { rows } = await db.query<Fila>(
    "select id, tipo, importe::text, estado, codigo, automatica from public.facturas where evento_id = $1 and deleted_at is null order by tipo",
    [eventoId]);
  return rows;
}

async function datosFiscales(clienteId: string) {
  await como(() => db.query("update public.clientes set fact_nombre = 'Carlota Durán', fact_nif = '12345678Z' where id = $1", [clienteId]));
}

describe("plan de facturas del evento", () => {
  it("al aceptar: Reserva (importe × %) y Resto", async () => {
    const { eventoId } = await presupuestoAceptado(10000, 30);
    expect((await facturas(eventoId)).map((f) => [f.tipo, f.importe, f.estado])).toEqual([
      ["reserva", "3000.00", "prevista"],
      ["resto", "7000.00", "prevista"],
    ]);
  });

  it("sin % de reserva: una sola factura por el total", async () => {
    const { eventoId } = await presupuestoAceptado(5000, null);
    expect((await facturas(eventoId)).map((f) => [f.tipo, f.importe])).toEqual([["resto", "5000.00"]]);
  });

  it("se recalcula si cambia el importe o el % de reserva", async () => {
    const { presupuestoId, eventoId } = await presupuestoAceptado(10000, 30);
    await como(() => db.query("update public.presupuestos set importe = 12000, reserva_pct = 20 where id = $1", [presupuestoId]));
    expect((await facturas(eventoId)).map((f) => [f.tipo, f.importe])).toEqual([["reserva", "2400.00"], ["resto", "9600.00"]]);
  });

  it("una factura añadida a mano se descuenta del resto", async () => {
    const { eventoId, clienteId } = await presupuestoAceptado(10000, 30);
    await como(() => db.query("insert into public.facturas (evento_id, cliente_id, tipo, concepto, importe) values ($1, $2, 'otra', 'Tarima', 1000)", [eventoId, clienteId]));
    expect((await facturas(eventoId)).map((f) => [f.tipo, f.importe])).toEqual([["otra", "1000.00"], ["reserva", "3000.00"], ["resto", "6000.00"]]);
  });

  it("si se cambia a mano la reserva, se respeta y el resto se ajusta", async () => {
    const { eventoId } = await presupuestoAceptado(10000, 30);
    const reserva = (await facturas(eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("update public.facturas set importe = 2500 where id = $1", [reserva.id]));
    const lista = await facturas(eventoId);
    expect(lista.map((f) => [f.tipo, f.importe, f.automatica])).toEqual([["reserva", "2500.00", false], ["resto", "7500.00", true]]);
  });

  it("si se quita la reserva, no se vuelve a crear y todo va en el resto", async () => {
    const { eventoId } = await presupuestoAceptado(10000, 30);
    const reserva = (await facturas(eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("select public.papelera_mover('facturas', $1)", [reserva.id]));
    expect((await facturas(eventoId)).map((f) => [f.tipo, f.importe])).toEqual([["resto", "10000.00"]]);
  });

  it("si se cancela el evento, desaparecen las previstas", async () => {
    const { presupuestoId, eventoId } = await presupuestoAceptado(10000, 30);
    await como(() => db.query("update public.presupuestos set estado = 'rechazado' where id = $1", [presupuestoId]));
    expect(await facturas(eventoId)).toEqual([]);
  });
});

describe("emitir y cobrar", () => {
  it("emitir pide los datos de facturación", async () => {
    const { eventoId } = await presupuestoAceptado(10000, 30);
    const reserva = (await facturas(eventoId)).find((f) => f.tipo === "reserva")!;
    await expect(como(() => db.query("select public.emitir_factura($1)", [reserva.id]))).rejects.toThrow(/datos de facturación/);
  });

  it("numera CD AAAA/n seguido y sin repetir, continuando desde el último", async () => {
    await db.query("insert into public.numeracion_facturas (anio, ultimo_numero) values (extract(year from now())::int, 25)");
    const a = await presupuestoAceptado(10000, 30);
    await datosFiscales(a.clienteId);
    const reserva = (await facturas(a.eventoId)).find((f) => f.tipo === "reserva")!;
    const r1 = await como(() => db.query<{ c: string }>("select public.emitir_factura($1) c", [reserva.id]));
    // El resto se recalcula al emitir (fila nueva): se vuelve a leer
    const resto = (await facturas(a.eventoId)).find((f) => f.tipo === "resto")!;
    const r2 = await como(() => db.query<{ c: string }>("select public.emitir_factura($1) c", [resto.id]));
    const anio = new Date().getFullYear();
    expect([r1.rows[0].c, r2.rows[0].c]).toEqual([`CD ${anio}/26`, `CD ${anio}/27`]);
    await expect(como(() => db.query("select public.emitir_factura($1)", [reserva.id]))).rejects.toThrow(/ya está emitida/);
  });

  it("pagada → apunta el cobro y el presupuesto pasa a Reserva pagada; desmarcar lo quita", async () => {
    const a = await presupuestoAceptado(10000, 30);
    await datosFiscales(a.clienteId);
    const reserva = (await facturas(a.eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("select public.emitir_factura($1)", [reserva.id]));
    await como(() => db.query("select public.marcar_factura_pagada($1, '2026-11-02')", [reserva.id]));
    const estado = async () => (await db.query<{ estado: string }>("select estado from public.presupuestos where id = $1", [a.presupuestoId])).rows[0].estado;
    expect(await estado()).toBe("reserva_pagada");
    const cobros = await db.query<{ importe: string; notas: string }>("select importe::text, notas from public.cobros where presupuesto_id = $1 and deleted_at is null", [a.presupuestoId]);
    expect(cobros.rows[0].importe).toBe("3000.00");
    expect(cobros.rows[0].notas).toMatch(/^Factura CD \d{4}\/1$/);

    await como(() => db.query("select public.desmarcar_factura_pagada($1)", [reserva.id]));
    expect(await estado()).toBe("aceptado");
  });

  it("una factura emitida no se borra ni cambia de importe, y el número no se toca a mano", async () => {
    const a = await presupuestoAceptado(10000, 30);
    await datosFiscales(a.clienteId);
    const reserva = (await facturas(a.eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("select public.emitir_factura($1)", [reserva.id]));
    await expect(como(() => db.query("select public.papelera_mover('facturas', $1)", [reserva.id]))).rejects.toThrow(/no se puede borrar/);
    await expect(como(() => db.query("update public.facturas set importe = 1 where id = $1", [reserva.id]))).rejects.toThrow(/no se puede cambiar/);
    await expect(como(() => db.query("update public.facturas set numero = 99 where id = $1", [reserva.id]))).rejects.toThrow(/permission denied|solo se cambian/);
  });

  it("al emitir la reserva por otro importe, el resto se recalcula", async () => {
    const a = await presupuestoAceptado(10000, 30);
    await datosFiscales(a.clienteId);
    const reserva = (await facturas(a.eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("update public.facturas set importe = 2000 where id = $1", [reserva.id]));
    await como(() => db.query("select public.emitir_factura($1)", [reserva.id]));
    expect((await facturas(a.eventoId)).map((f) => [f.tipo, f.importe, f.estado])).toEqual([["reserva", "2000.00", "emitida"], ["resto", "8000.00", "prevista"]]);
  });

  it("un cobro apuntado a mano no se duplica al marcar pagada su factura, y no se borra suelto", async () => {
    const a = await presupuestoAceptado(10000, 30);
    await datosFiscales(a.clienteId);
    const reserva = (await facturas(a.eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("insert into public.cobros (presupuesto_id, fecha, importe, concepto) values ($1, '2026-11-01', 3000, 'reserva')", [a.presupuestoId]));
    await como(() => db.query("select public.emitir_factura($1)", [reserva.id]));
    await como(() => db.query("select public.marcar_factura_pagada($1, '2026-11-02')", [reserva.id]));
    const cobros = await db.query<{ id: string }>("select id from public.cobros where presupuesto_id = $1 and deleted_at is null", [a.presupuestoId]);
    expect(cobros.rows).toHaveLength(1);
    await expect(como(() => db.query("select public.papelera_mover('cobros', $1)", [cobros.rows[0].id]))).rejects.toThrow(/desmárcala/);
    await como(() => db.query("select public.desmarcar_factura_pagada($1)", [reserva.id]));
    expect((await db.query("select 1 from public.cobros where presupuesto_id = $1 and deleted_at is null", [a.presupuestoId])).rows).toHaveLength(0);
  });

  it("un presupuesto con facturas emitidas no vuelve a pendiente", async () => {
    const a = await presupuestoAceptado(10000, 30);
    await datosFiscales(a.clienteId);
    const reserva = (await facturas(a.eventoId)).find((f) => f.tipo === "reserva")!;
    await como(() => db.query("select public.emitir_factura($1)", [reserva.id]));
    await expect(como(() => db.query("update public.presupuestos set estado = 'pendiente' where id = $1", [a.presupuestoId]))).rejects.toThrow(/facturas emitidas/);
  });
});

describe("facturas sin evento", () => {
  // Como Facturas → «Nueva factura»: el id lo pone la app y los datos de a quién se factura van en la propia factura
  async function facturaSuelta(nif: string | null = "B12345678") {
    const id = crypto.randomUUID();
    await como(() => db.query(
      `insert into public.facturas (id, evento_id, cliente_id, sin_evento, tipo, concepto, importe, iva_pct, fact_nombre, fact_nif, fact_domicilio, fact_cp_ciudad, fact_email)
       values ($1, null, null, true, 'otra', 'Venta de 20 m2 de tarima', 500, 21, 'Tarimas del Sur S.L.', $2, null, null, null)`,
      [id, nif]));
    return id;
  }
  const fila = async (id: string) => (await db.query<{ estado: string; evento_id: string | null; sin_evento: boolean; importe: string; fact_nombre: string; cobro_id: string | null; deleted_at: string | null }>(
    "select estado, evento_id, sin_evento, importe::text, fact_nombre, cobro_id, deleted_at from public.facturas where id = $1", [id])).rows[0];

  it("la prepara cualquiera del equipo y se emite con el siguiente número y sus propios datos", async () => {
    await db.query("insert into public.numeracion_facturas (anio, ultimo_numero) values (extract(year from now())::int, 27)");
    const id = await facturaSuelta();
    const r = await como(() => db.query<{ c: string }>("select public.emitir_factura($1) c", [id]));
    expect(r.rows[0].c).toBe(`CD ${new Date().getFullYear()}/28`);
    expect(await fila(id)).toMatchObject({ estado: "emitida", evento_id: null, sin_evento: true, importe: "500.00", fact_nombre: "Tarimas del Sur S.L." });
  });

  it("sin NIF no se emite", async () => {
    const id = await facturaSuelta(null);
    await expect(como(() => db.query("select public.emitir_factura($1)", [id]))).rejects.toThrow(/datos de facturación/);
  });

  it("por emitir se cambia y se quita; emitida, ya no", async () => {
    const quitada = await facturaSuelta();
    await como(() => db.query("select public.papelera_mover('facturas', $1)", [quitada]));
    expect((await fila(quitada)).deleted_at).not.toBeNull();

    const id = await facturaSuelta();
    await como(() => db.query("update public.facturas set importe = 650, concepto = 'Venta de 26 m2 de tarima', fact_nombre = 'Tarimas del Sur SL' where id = $1", [id]));
    await como(() => db.query("select public.emitir_factura($1)", [id]));
    expect(await fila(id)).toMatchObject({ importe: "650.00", fact_nombre: "Tarimas del Sur SL" });
    await expect(como(() => db.query("update public.facturas set importe = 1 where id = $1", [id]))).rejects.toThrow(/no se puede cambiar/);
    await expect(como(() => db.query("select public.papelera_mover('facturas', $1)", [id]))).rejects.toThrow(/no se puede borrar/);
  });

  it("pagada: queda cobrada sin apuntar ningún cobro, y se puede desmarcar", async () => {
    const id = await facturaSuelta();
    await como(() => db.query("select public.emitir_factura($1)", [id]));
    await como(() => db.query("select public.marcar_factura_pagada($1, '2026-12-14')", [id]));
    expect(await fila(id)).toMatchObject({ estado: "pagada", cobro_id: null });
    expect((await db.query("select 1 from public.cobros")).rows).toHaveLength(0);
    await como(() => db.query("select public.desmarcar_factura_pagada($1)", [id]));
    expect((await fila(id)).estado).toBe("emitida");
  });

  it("no puede ser «sin evento» y de un evento a la vez; la marca se pone y se quita a mano", async () => {
    const a = await presupuestoAceptado(10000, 30);
    const id = await facturaSuelta();
    await expect(como(() => db.query("update public.facturas set evento_id = $2 where id = $1", [id, a.eventoId]))).rejects.toThrow(/facturas_sin_evento_check/);
    await como(() => db.query("update public.facturas set sin_evento = false where id = $1", [id]));
    await como(() => db.query("update public.facturas set evento_id = $2 where id = $1", [id, a.eventoId]));
    expect((await fila(id)).evento_id).toBe(a.eventoId);

    // Una ya emitida que se quedó sin evento se marca después (Finanzas → Revisar emparejamiento)
    const { rows } = await como(() => db.query<{ id: string }>(
      "insert into public.facturas (tipo, concepto, importe, fact_nombre, fact_nif) values ('otra', 'Comisión', 300, 'Gilca Sound S.L.', 'B00000000') returning id"));
    await como(() => db.query("select public.emitir_factura($1)", [rows[0].id]));
    await como(() => db.query("update public.facturas set sin_evento = true where id = $1", [rows[0].id]));
    expect(await fila(rows[0].id)).toMatchObject({ estado: "emitida", sin_evento: true });
  });
});
