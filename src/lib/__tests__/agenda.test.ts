import { describe, expect, it } from "vitest";
import {
  claveTelefono, clientesConEseNombre, contactoQueFalta, eventosAbiertos, filtrarClientes, mismaPersona, montarAgenda, personasGuardadas,
  sinTildes, sugerenciasDeClientes, sugerenciasDePersonas, telefonoWhatsapp, textoActividad, textoContacto,
  type FilasAgenda, type PresupuestoAgenda,
} from "../agenda";

const presu = (id: string, codigo: string, estado: string, oportunidad: string | null, extra: Partial<PresupuestoAgenda> = {}) => ({
  id, codigo, estado, opcion_nombre: null, oportunidad_id: oportunidad, tipo_evento: "boda", fecha_precision: "dia" as const,
  fecha_evento: "2027-09-25", fecha_fin: null, ubicacion: "Finca Los Almendros", provincia: "Toledo", material: "2 carpas beduinas",
  intermediario_id: null, comision_pct: null, ...extra,
});

const FILAS: FilasAgenda = {
  clientes: [
    { id: "c2", nombre: "Zoe Martín", tipo_cliente: "empresa" },
    { id: "c1", nombre: "Lucía Herrero", tipo_cliente: "particular" },
    { id: "c3", nombre: "Álvaro Peña", tipo_cliente: null },
  ],
  contactos: [
    { id: "k1", cliente_id: "c1", nombre: "Lucia Herrero", rol: "novios", telefono: "600 11 22 33", email: null },
    { id: "k2", cliente_id: "c1", nombre: "Marta López", rol: "wedding_planner", telefono: null, email: "marta@ejemplo.com" },
    { id: "k3", cliente_id: "c2", nombre: "Marta Lopez", rol: null, telefono: "+34 655 44 33 22", email: "MARTA@ejemplo.com" },
    { id: "k4", cliente_id: "c2", nombre: "Sin datos", rol: "otro", telefono: null, email: " " },
    { id: "k5", cliente_id: "borrado", nombre: "De un cliente en la papelera", rol: null, telefono: "611111111", email: null },
  ],
  presupuestos: [
    { ...presu("p1", "CD 101", "pendiente", "o1"), cliente_id: "c1" },
    { ...presu("p2", "CD 102", "borrador", "o1", { opcion_nombre: "Plan B" }), cliente_id: "c1" },
    { ...presu("p3", "CD 050", "aceptado", "o2"), cliente_id: "c1" },
    { ...presu("p4", "CD 051", "descartada", "o2"), cliente_id: "c1" },
    { ...presu("p5", "CD 020", "caducado", "o3"), cliente_id: "c1" },
    { ...presu("p6", "CD 090", "pendiente", null), cliente_id: "c2" },
  ],
  eventos: [{ cliente_id: "c1" }, { cliente_id: "c9" }],
  leads: [
    { id: "l1", cliente_nombre: "Boda Ortega", contacto_nombre: "Pilar Ortega", telefono: "622 000 111", email: null },
    { id: "l2", cliente_nombre: "lucía herrero", contacto_nombre: null, telefono: "600112233", email: "lucia@ejemplo.com" },
    { id: "l3", cliente_nombre: "Sin teléfono ni correo", contacto_nombre: null, telefono: null, email: null },
  ],
  intermediarios: [
    { id: "i1", nombre: "Eventos Lavanda", tipo: "wedding_planner", contacto_nombre: "María", telefono: "633 000 000", email: null },
    { id: "i2", nombre: "Gilca Sound", tipo: "gilca_sound", contacto_nombre: null, telefono: null, email: "hola@ejemplo.com" },
  ],
};

const agenda = montarAgenda(FILAS);
const rol = (c: string | null) => ({ novios: "Novio/a", wedding_planner: "Wedding planner", otro: "Otro" })[c ?? ""] ?? c ?? "";
const tipo = (c: string | null) => ({ particular: "Particular", empresa: "Empresa" })[c ?? ""] ?? c ?? "";

describe("comparar personas", () => {
  it("los nombres se comparan sin tildes, mayúsculas ni espacios de más", () => {
    expect(sinTildes("  ÁNGELA   Muñoz ")).toBe("angela munoz");
  });

  it("un teléfono es el mismo con o sin +34, espacios o guiones", () => {
    expect(claveTelefono("+34 600-11 22.33")).toBe("600112233");
    expect(claveTelefono("0034600112233")).toBe(claveTelefono("600 112 233"));
    expect(claveTelefono(null)).toBe("");
  });

  it("misma persona: mismo nombre y ningún dato que lo contradiga", () => {
    const lucia = { nombre: "Lucía Herrero", telefono: "600 11 22 33", email: null };
    expect(mismaPersona(lucia, { nombre: "lucia herrero", telefono: "+34600112233", email: "c@ejemplo.com" })).toBe(true);
    expect(mismaPersona(lucia, { nombre: "Lucía Herrero" })).toBe(true);
    expect(mismaPersona(lucia, { nombre: "Lucía Herrero", telefono: "699 99 99 99" })).toBe(false); // la madre se llama igual
    expect(mismaPersona({ nombre: "Ana", email: "a@ejemplo.com" }, { nombre: "Ana", email: "otra@ejemplo.com" })).toBe(false);
    expect(mismaPersona(lucia, { nombre: "Lucía Herrera", telefono: "600 11 22 33" })).toBe(false);
  });
});

describe("contactos ya guardados", () => {
  const guardados = [
    { nombre: "Lucía", telefono: "600 11 22 33", email: null },
    { nombre: "Marta López", telefono: null, email: "marta@ejemplo.com" },
    { nombre: "Pedro Ruiz", telefono: "611 00 00 00", email: "pedro@ejemplo.com" },
  ];

  it("quien ya está guardado y no trae nada nuevo no se vuelve a guardar, aunque el nombre esté escrito de otra forma", () => {
    expect(contactoQueFalta(guardados, { nombre: "Lucía Herrero", telefono: "+34 600112233", email: "" })).toBeNull();
    expect(contactoQueFalta(guardados, { nombre: "Marta (wedding planner)", telefono: "", email: "MARTA@ejemplo.com " })).toBeNull();
    // Sin teléfono ni email solo se puede comparar el nombre
    expect(contactoQueFalta(guardados, { nombre: "LUCIA", telefono: "", email: "" })).toBeNull();
  });

  it("si trae el teléfono o el email que faltaba, se manda con el nombre guardado para que se le complete", () => {
    expect(contactoQueFalta(guardados, { nombre: "marta lopez", telefono: "655 44 33 22", email: null }))
      .toEqual({ nombre: "Marta López", telefono: "655 44 33 22", email: null });
    // Otro nombre pero el mismo teléfono, y además un email que no teníamos
    expect(contactoQueFalta(guardados, { nombre: "Lucía Herrero", telefono: "600112233", email: "lucia@ejemplo.com", rol: "novios" }))
      .toEqual({ nombre: "Lucía", telefono: "600112233", email: "lucia@ejemplo.com", rol: "novios" });
  });

  it("otra persona, o la misma con un teléfono o un email distintos, se deja tal cual", () => {
    const sofia = { nombre: "Sofía", telefono: "622 00 00 00", email: null };
    expect(contactoQueFalta(guardados, sofia)).toBe(sofia);
    const otraLucia = { nombre: "Lucía", telefono: "699 99 99 99", email: null };
    expect(contactoQueFalta(guardados, otraLucia)).toBe(otraLucia);
    // El mismo teléfono que Pedro, pero con otro email del que tiene guardado: que lo decida quien rellena
    const conflicto = { nombre: "Pedro R.", telefono: "611000000", email: "otro@ejemplo.com" };
    expect(contactoQueFalta(guardados, conflicto)).toBe(conflicto);
    const soloNombre = { nombre: "Lucía Herrero", telefono: null, email: null };
    expect(contactoQueFalta(guardados, soloNombre)).toBe(soloNombre);
    expect(contactoQueFalta([], sofia)).toBe(sofia);
  });

  it("el número de WhatsApp lleva el 34 delante si es un móvil español sin prefijo", () => {
    expect(telefonoWhatsapp("600 11 22 33")).toBe("34600112233");
    expect(telefonoWhatsapp("+34 600-11-22-33")).toBe("34600112233");
    expect(telefonoWhatsapp("0033 6 12 34 56 78")).toBe("33612345678");
  });
});

describe("montar la agenda", () => {
  it("cada cliente con sus contactos, sus presupuestos y sus eventos, por orden alfabético", () => {
    expect(agenda.clientes.map((c) => c.nombre)).toEqual(["Álvaro Peña", "Lucía Herrero", "Zoe Martín"]);
    const lucia = agenda.clientes[1];
    expect(lucia.contactos.map((k) => k.nombre)).toEqual(["Lucia Herrero", "Marta López"]);
    expect(lucia.presupuestos).toHaveLength(5);
    expect(lucia.eventos).toBe(1);
    expect(lucia.contactos[0]).not.toHaveProperty("cliente_id");
    expect(textoActividad(lucia)).toBe("5 presupuestos · 1 evento");
    expect(textoActividad(agenda.clientes[2])).toBe("1 presupuesto");
    expect(textoActividad(agenda.clientes[0])).toBe("");
  });

  it("el texto de un contacto lleva solo lo que tiene", () => {
    expect(textoContacto(agenda.clientes[1].contactos[0], rol)).toBe("Lucia Herrero · Novio/a · 600 11 22 33");
    expect(textoContacto({ id: "x", nombre: "Pepe", rol: null, telefono: null, email: null }, rol)).toBe("Pepe");
  });
});

describe("personas guardadas", () => {
  const personas = personasGuardadas(agenda);

  it("cada persona sale una sola vez, con todo lo que se sabe de ella", () => {
    expect(personas.map((p) => p.nombre)).toEqual(["Gilca Sound", "Lucia Herrero", "María", "Marta López", "Pilar Ortega"]);
    // Marta está en dos clientes: una sola vez, con el email de uno y el teléfono del otro
    expect(personas.find((p) => p.nombre === "Marta López")).toEqual({
      clave: "c:k2", nombre: "Marta López", rol: "wedding_planner", telefono: "+34 655 44 33 22", email: "marta@ejemplo.com",
      origen: "Cliente: Lucía Herrero", clienteId: "c1",
    });
    // Lucía es cliente y además vino como lead: se completa con el email del lead
    expect(personas.find((p) => p.clave === "c:k1")).toMatchObject({ telefono: "600 11 22 33", email: "lucia@ejemplo.com", origen: "Cliente" });
  });

  it("quien no tiene teléfono ni email no se sugiere; los intermediarios y los leads dicen de dónde vienen", () => {
    expect(personas.some((p) => p.nombre === "Sin datos" || p.nombre === "Sin teléfono ni correo")).toBe(false);
    expect(personas.find((p) => p.nombre === "María")).toMatchObject({ origen: "Intermediario: Eventos Lavanda", rol: "wedding_planner" });
    expect(personas.find((p) => p.nombre === "Gilca Sound")).toMatchObject({ origen: "Intermediario", rol: null });
    expect(personas.find((p) => p.nombre === "Pilar Ortega")).toMatchObject({ origen: "Lead: Boda Ortega" });
  });

  it("las sugerencias enseñan rol, teléfono, email y origen, y se encuentran por el teléfono sin espacios", () => {
    const s = sugerenciasDePersonas(personas, rol).find((x) => x.id === "c:k2");
    expect(s).toEqual({
      id: "c:k2", texto: "Marta López", detalle: "Wedding planner · +34 655 44 33 22 · marta@ejemplo.com · Cliente: Lucía Herrero",
      buscar: "34655443322",
    });
  });
});

describe("clientes guardados", () => {
  it("la sugerencia de un cliente enseña su tipo, su contacto y lo que tiene", () => {
    const s = sugerenciasDeClientes(agenda.clientes, tipo);
    expect(s.find((x) => x.id === "c1")).toMatchObject({ texto: "Lucía Herrero", detalle: "Particular · 600 11 22 33 · 5 presupuestos · 1 evento" });
    expect(s.find((x) => x.id === "c2")).toMatchObject({ texto: "Zoe Martín", detalle: "Empresa · Marta Lopez, +34 655 44 33 22 · 1 presupuesto" });
    expect(s.find((x) => x.id === "c3")).toMatchObject({ texto: "Álvaro Peña", detalle: "" });
  });

  it("se encuentra por el nombre, por un contacto, por el teléfono, por el email o por un presupuesto", () => {
    const nombres = (t: string) => filtrarClientes(agenda.clientes, t).map((c) => c.nombre);
    expect(nombres("")).toHaveLength(3);
    expect(nombres("lucia herrero")).toEqual(["Lucía Herrero"]);
    expect(nombres("marta")).toEqual(["Lucía Herrero", "Zoe Martín"]);
    expect(nombres("600112233")).toEqual(["Lucía Herrero"]);
    expect(nombres("655 44")).toEqual(["Zoe Martín"]);
    expect(nombres("MARTA@EJEMPLO")).toEqual(["Lucía Herrero", "Zoe Martín"]);
    expect(nombres("cd 101")).toEqual(["Lucía Herrero"]);
    expect(nombres("cd090")).toEqual(["Zoe Martín"]);
    expect(nombres("nadie")).toEqual([]);
  });

  it("avisa de un cliente que ya está guardado con ese mismo nombre", () => {
    expect(clientesConEseNombre(agenda.clientes, "  lucia   HERRERO ").map((c) => c.id)).toEqual(["c1"]);
    expect(clientesConEseNombre(agenda.clientes, "Lucía")).toEqual([]);
    expect(clientesConEseNombre(agenda.clientes, "  ")).toEqual([]);
  });
});

describe("otra opción del mismo evento", () => {
  it("solo se ofrecen los eventos con presupuestos sin respuesta y sin ninguno aceptado", () => {
    const abiertos = eventosAbiertos(agenda.clientes[1]);
    expect(abiertos).toHaveLength(1);
    expect(abiertos[0].oportunidad_id).toBe("o1");
    expect(abiertos[0].presupuestos.map((p) => p.codigo)).toEqual(["CD 101", "CD 102"]);
  });

  it("un presupuesto sin oportunidad o un cliente sin presupuestos no ofrecen nada", () => {
    expect(eventosAbiertos(agenda.clientes[2])).toEqual([]);
    expect(eventosAbiertos(agenda.clientes[0])).toEqual([]);
    expect(eventosAbiertos(null)).toEqual([]);
  });
});
