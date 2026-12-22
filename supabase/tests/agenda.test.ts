import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, crearBaseDePrueba, crearUsuario } from "./pg-prueba";

// Agenda de clientes y contactos: no repetir contactos, nombre de la opción y unir fichas repetidas

let db: PGlite;
let luis: string;
let jimena: string;

beforeEach(async () => {
  db = await crearBaseDePrueba();
  luis = await crearUsuario(db, "lcreus@carpa-diem.com");
  jimena = await crearUsuario(db, "jimena@carpa-diem.com");
});

const como = <T>(fn: () => Promise<T>) => comoUsuario(db, jimena, fn);
const comoAdmin = <T>(fn: () => Promise<T>) => comoUsuario(db, luis, fn);

type Presu = { id: string; codigo: string; cliente_id: string; oportunidad_id: string; opcion_nombre: string | null };
type Contacto = { nombre: string; rol: string | null; telefono: string | null; email: string | null; orden: number };

async function crear(datos: Record<string, unknown>): Promise<Presu> {
  return como(async () => {
    const { rows } = await db.query<Presu>(
      "select id, codigo, cliente_id, oportunidad_id, opcion_nombre from public.crear_presupuesto($1)", [JSON.stringify(datos)]);
    return rows[0];
  });
}

async function contactosDe(clienteId: string): Promise<Contacto[]> {
  const { rows } = await db.query<Contacto>(
    "select nombre, rol, telefono, email, orden from public.contactos where cliente_id = $1 and deleted_at is null order by orden, created_at", [clienteId]);
  return rows;
}

const BASE = {
  cliente_nombre: "Lucía Herrero",
  tipo_cliente: "particular",
  tipo_evento: "boda",
  fecha_precision: "dia",
  fecha_evento: "2027-09-25",
  material: "2 carpas beduinas",
  reserva_pct: 30,
  contactos: [{ nombre: "Lucía Herrero", rol: "novios", telefono: "600 11 22 33", email: "" }],
};

describe("contactos al crear un presupuesto", () => {
  it("el plan B del mismo cliente no repite el contacto: solo le completa lo que faltaba", async () => {
    const a = await crear({ ...BASE, opcion_nombre: " Plan A " });
    // Mismo nombre escrito de otra forma, el mismo teléfono con +34 y, ahora sí, el email
    const b = await crear({
      ...BASE, cliente_id: a.cliente_id, oportunidad_id: a.oportunidad_id, opcion_nombre: "Plan B",
      contactos: [{ nombre: "  lucia  HERRERO ", rol: "familia", telefono: "+34 600112233", email: "Lucia@ejemplo.com" }],
    });

    expect(b.cliente_id).toBe(a.cliente_id);
    expect(await contactosDe(a.cliente_id)).toEqual([
      { nombre: "Lucía Herrero", rol: "novios", telefono: "600 11 22 33", email: "Lucia@ejemplo.com", orden: 0 },
    ]);
    expect([a.opcion_nombre, b.opcion_nombre]).toEqual(["Plan A", "Plan B"]);
  });

  it("otra persona (otro nombre, o el mismo nombre con otro teléfono) sí se añade, detrás de las que había", async () => {
    const a = await crear(BASE);
    await crear({
      ...BASE, cliente_id: a.cliente_id,
      contactos: [
        { nombre: "Marta López", rol: "wedding_planner", telefono: "", email: "marta@ejemplo.com" },
        { nombre: "Lucía Herrero", rol: "familia", telefono: "699 99 99 99", email: "" }, // la madre se llama igual
      ],
    });

    expect(await contactosDe(a.cliente_id)).toEqual([
      { nombre: "Lucía Herrero", rol: "novios", telefono: "600 11 22 33", email: null, orden: 0 },
      { nombre: "Marta López", rol: "wedding_planner", telefono: null, email: "marta@ejemplo.com", orden: 1 },
      { nombre: "Lucía Herrero", rol: "familia", telefono: "699 99 99 99", email: null, orden: 2 },
    ]);
  });

  it("la misma persona escrita dos veces en el formulario se guarda una sola vez", async () => {
    const a = await crear({
      ...BASE,
      contactos: [
        { nombre: "Lucía Herrero", rol: "", telefono: "600112233", email: "" },
        { nombre: "lucia herrero", rol: "novios", telefono: "", email: "c@ejemplo.com" },
        { nombre: "   " },
      ],
    });
    expect(await contactosDe(a.cliente_id)).toEqual([
      { nombre: "Lucía Herrero", rol: "novios", telefono: "600112233", email: "c@ejemplo.com", orden: 0 },
    ]);
  });

  it("sin nombre de opción queda vacío (como hasta ahora)", async () => {
    const a = await crear(BASE);
    const b = await crear({ ...BASE, cliente_id: a.cliente_id, opcion_nombre: "   " });
    expect([a.opcion_nombre, b.opcion_nombre]).toEqual([null, null]);
  });

  it("al cliente guardado sin tipo se le pone el del formulario; el que ya tenía no se cambia", async () => {
    const tipoDe = async (id: string) =>
      (await db.query<{ tipo_cliente: string | null }>("select tipo_cliente from public.clientes where id = $1", [id])).rows[0].tipo_cliente;
    const sinTipo = await crear({ ...BASE, cliente_nombre: "Finca El Olivar", tipo_cliente: "" });
    expect(await tipoDe(sinTipo.cliente_id)).toBeNull();
    await crear({ ...BASE, cliente_id: sinTipo.cliente_id, tipo_cliente: "finca" });
    expect(await tipoDe(sinTipo.cliente_id)).toBe("finca");
    await crear({ ...BASE, cliente_id: sinTipo.cliente_id, tipo_cliente: "empresa" });
    expect(await tipoDe(sinTipo.cliente_id)).toBe("finca");
  });
});

describe("unir dos fichas del mismo cliente", () => {
  async function dosFichas() {
    // La misma clienta dada de alta dos veces, una opción en cada ficha
    const a = await crear({ ...BASE, cliente_nombre: "Nuria Peñalver", contactos: [{ nombre: "Nuria", rol: "", telefono: "611 22 33 44", email: "" }] });
    const b = await crear({
      ...BASE, cliente_nombre: "Nuria Peñalver", tipo_cliente: "",
      contactos: [
        { nombre: "nuria", rol: "novios", telefono: "", email: "nuria@ejemplo.com" },
        { nombre: "Finca El Encinar", rol: "finca", telefono: "925 00 00 00", email: "" },
      ],
    });
    expect(b.cliente_id).not.toBe(a.cliente_id);
    return { a, b };
  }

  it("solo el administrador puede unir clientes", async () => {
    const { a, b } = await dosFichas();
    await expect(como(() => db.query("select public.unir_clientes($1, $2)", [b.cliente_id, a.cliente_id])))
      .rejects.toThrow(/Solo el administrador/);
  });

  it("todo pasa a la ficha que queda y la otra va a la papelera", async () => {
    const { a, b } = await dosFichas();
    // La ficha que sobra tiene un evento (con su contacto en destino), un lead y datos de facturación
    await como(() => db.query("update public.presupuestos set importe = 6520 where id = $1", [b.id]));
    await como(() => db.query("select public.aceptar_presupuesto($1)", [b.id]));
    const { rows: [nuria] } = await db.query<{ id: string }>(
      "select id from public.contactos where cliente_id = $1 and nombre = 'nuria'", [b.cliente_id]);
    await como(() => db.query("update public.eventos set contacto_destino_id = $1 where presupuesto_id = $2", [nuria.id, b.id]));
    await como(() => db.query("insert into public.leads (cliente_nombre, cliente_id) values ('Nuria Peñalver', $1)", [b.cliente_id]));
    await como(() => db.query("update public.clientes set fact_nombre = 'Nuria Peñalver Ruiz', fact_nif = '00000000T', notas = 'Viene por la finca' where id = $1", [b.cliente_id]));
    const facturasAntes = await db.query("select id from public.facturas where cliente_id = $1", [b.cliente_id]);
    expect(facturasAntes.rows.length).toBeGreaterThan(0);

    await comoAdmin(() => db.query("select public.unir_clientes($1, $2)", [b.cliente_id, a.cliente_id]));

    // Los dos presupuestos, sus oportunidades, el evento, el lead y las facturas son ya de la ficha que queda
    for (const tabla of ["presupuestos", "oportunidades", "eventos", "leads", "facturas"]) {
      const { rows } = await db.query<{ queda: number; sobra: number }>(
        `select count(*) filter (where cliente_id = $1)::int as queda, count(*) filter (where cliente_id = $2)::int as sobra from public.${tabla}`,
        [a.cliente_id, b.cliente_id]);
      expect([tabla, rows[0].sobra]).toEqual([tabla, 0]);
      expect(rows[0].queda).toBeGreaterThan(0);
    }
    expect((await db.query("select id from public.presupuestos where cliente_id = $1", [a.cliente_id])).rows).toHaveLength(2);

    // Nuria no se repite (se le completan el rol y el email) y la finca pasa detrás
    expect(await contactosDe(a.cliente_id)).toEqual([
      { nombre: "Nuria", rol: "novios", telefono: "611 22 33 44", email: "nuria@ejemplo.com", orden: 0 },
      { nombre: "Finca El Encinar", rol: "finca", telefono: "925 00 00 00", email: null, orden: 1 },
    ]);
    // El contacto en destino del evento sigue siendo Nuria (ahora, la de la ficha que queda)
    const { rows: [ev] } = await db.query<{ nombre: string; cliente_id: string }>(
      "select c.nombre, c.cliente_id from public.eventos e join public.contactos c on c.id = e.contacto_destino_id where e.presupuesto_id = $1", [b.id]);
    expect(ev).toEqual({ nombre: "Nuria", cliente_id: a.cliente_id });

    // Lo que solo tenía la ficha que sobra no se pierde; la que sobra queda en la papelera
    const { rows: [queda] } = await db.query<{ tipo_cliente: string; fact_nif: string; notas: string; deleted_at: string | null }>(
      "select tipo_cliente, fact_nif, notas, deleted_at from public.clientes where id = $1", [a.cliente_id]);
    expect(queda).toEqual({ tipo_cliente: "particular", fact_nif: "00000000T", notas: "Viene por la finca", deleted_at: null });
    const { rows: [sobra] } = await db.query<{ borrado: boolean; por: string }>(
      "select deleted_at is not null as borrado, deleted_by as por from public.clientes where id = $1", [b.cliente_id]);
    expect(sobra).toEqual({ borrado: true, por: luis });
  });

  it("los datos de facturación de la ficha que queda mandan", async () => {
    const { a, b } = await dosFichas();
    await como(() => db.query("update public.clientes set fact_nombre = 'La buena', fact_nif = '11111111H' where id = $1", [a.cliente_id]));
    await como(() => db.query("update public.clientes set fact_nombre = 'La otra', fact_nif = '22222222J', fact_email = 'otra@ejemplo.com' where id = $1", [b.cliente_id]));
    await comoAdmin(() => db.query("select public.unir_clientes($1, $2)", [b.cliente_id, a.cliente_id]));
    const { rows: [queda] } = await db.query<{ fact_nombre: string; fact_nif: string; fact_email: string | null }>(
      "select fact_nombre, fact_nif, fact_email from public.clientes where id = $1", [a.cliente_id]);
    expect(queda).toEqual({ fact_nombre: "La buena", fact_nif: "11111111H", fact_email: null });
  });

  it("no se presupuesta a la ficha que ya no existe, ni se cuelga una opción del evento de otro cliente", async () => {
    const { a, b } = await dosFichas();
    // Antes de unir: el evento de una ficha no vale para la otra, ni para un cliente nuevo
    await expect(crear({ ...BASE, cliente_id: a.cliente_id, oportunidad_id: b.oportunidad_id })).rejects.toThrow(/otra opción/);
    await expect(crear({ ...BASE, cliente_nombre: "Otra persona", oportunidad_id: b.oportunidad_id })).rejects.toThrow(/otra opción/);
    expect((await db.query("select id from public.clientes where nombre = 'Otra persona'")).rows).toEqual([]);

    await comoAdmin(() => db.query("select public.unir_clientes($1, $2)", [b.cliente_id, a.cliente_id]));
    // Quien tenía abierto el formulario con la ficha que ha desaparecido se entera al crear
    await expect(crear({ ...BASE, cliente_id: b.cliente_id })).rejects.toThrow(/ya no está en la agenda/);
    // Y el evento de la ficha que sobraba ya es de la que queda: admite otra opción
    const c = await crear({ ...BASE, cliente_id: a.cliente_id, oportunidad_id: b.oportunidad_id, opcion_nombre: "Plan C", contactos: [] });
    expect([c.cliente_id, c.oportunidad_id, c.opcion_nombre]).toEqual([a.cliente_id, b.oportunidad_id, "Plan C"]);
  });

  it("el contacto repetido va a la papelera ya dentro de la ficha que queda", async () => {
    const { a, b } = await dosFichas();
    await comoAdmin(() => db.query("select public.unir_clientes($1, $2)", [b.cliente_id, a.cliente_id]));
    // En la ficha que sobra no queda ninguno (ni vivo ni borrado): si se restaura, sale en la buena
    expect((await db.query("select id from public.contactos where cliente_id = $1", [b.cliente_id])).rows).toEqual([]);
    const { rows } = await db.query<{ nombre: string }>(
      "select nombre from public.contactos where cliente_id = $1 and deleted_at is not null", [a.cliente_id]);
    expect(rows).toEqual([{ nombre: "nuria" }]);
  });

  it("no se une una ficha consigo misma ni con una que está en la papelera", async () => {
    const { a, b } = await dosFichas();
    await expect(comoAdmin(() => db.query("select public.unir_clientes($1, $1)", [a.cliente_id]))).rejects.toThrow(/misma ficha/);
    await comoAdmin(() => db.query("select public.unir_clientes($1, $2)", [b.cliente_id, a.cliente_id]));
    await expect(comoAdmin(() => db.query("select public.unir_clientes($1, $2)", [a.cliente_id, b.cliente_id]))).rejects.toThrow(/No encuentro/);
  });
});

describe("claves para comparar", () => {
  it("nombres sin tildes, mayúsculas ni espacios de más; teléfonos por sus 9 últimas cifras", async () => {
    const { rows } = await db.query<{ n: boolean; t: boolean; vacio: boolean }>(
      `select public.nombre_clave('  ÁNGELA   Muñoz ') = public.nombre_clave('angela munoz') as n,
              public.telefono_clave('+34 600-11.22 33') = public.telefono_clave('600112233') as t,
              public.telefono_clave(' ') is null as vacio`);
    expect(rows[0]).toEqual({ n: true, t: true, vacio: true });
  });
});
