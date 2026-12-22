// Agenda de clientes y contactos: qué se sugiere al escribir en «Nuevo presupuesto» y en los leads,
// cómo se reconoce a la misma persona y cómo se busca en la lista de clientes.
// Un contacto pertenece a un cliente; cuando la misma persona sale en otro cliente (una wedding
// planner, una finca…) sus datos se copian, y aquí se enseña una sola vez.

import type { PrecisionFecha } from "@/lib/negocio";

export type ContactoAgenda = { id: string; nombre: string; rol: string | null; telefono: string | null; email: string | null };

export type PresupuestoAgenda = {
  id: string;
  codigo: string;
  estado: string;
  opcion_nombre: string | null;
  oportunidad_id: string | null;
  tipo_evento: string | null;
  fecha_precision: PrecisionFecha;
  fecha_evento: string | null;
  fecha_fin: string | null;
  ubicacion: string | null;
  provincia: string | null;
  material: string | null;
  intermediario_id: string | null;
  comision_pct: number | null;
};

export type ClienteAgenda = {
  id: string;
  nombre: string;
  tipo_cliente: string | null;
  contactos: ContactoAgenda[];
  presupuestos: PresupuestoAgenda[];
  eventos: number;
};

export type LeadAgenda = { id: string; cliente_nombre: string; contacto_nombre: string | null; telefono: string | null; email: string | null };
export type IntermediarioAgenda = { id: string; nombre: string; tipo: string; contacto_nombre: string | null; telefono: string | null; email: string | null };

export type Agenda = { clientes: ClienteAgenda[]; leads: LeadAgenda[]; intermediarios: IntermediarioAgenda[] };

// Una persona de la agenda, venga de donde venga (contacto de un cliente, intermediario o lead)
export type Persona = {
  clave: string;
  nombre: string;
  rol: string | null;
  telefono: string | null;
  email: string | null;
  origen: string;
  clienteId?: string;
};

// Lo que enseña el campo con sugerencias («buscar» es texto por el que también se encuentra, sin pintarlo)
export type SugerenciaAgenda = { id: string; texto: string; detalle?: string; buscar?: string };

type DatosPersona = { nombre: string; telefono?: string | null; email?: string | null };

// ---------------------------------------------------------------------
// Comparar
// ---------------------------------------------------------------------

// Sin mayúsculas, tildes ni espacios de más: «  ÁNGELA  Muñoz » = «angela munoz»
export function sinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const cifras = (telefono: string | null | undefined) => (telefono ?? "").replace(/\D/g, "");

// Dos teléfonos son el mismo si coinciden sus 9 últimas cifras (con o sin +34, espacios o guiones)
export function claveTelefono(telefono: string | null | undefined): string {
  return cifras(telefono).slice(-9);
}

const claveEmail = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

// Número para abrir WhatsApp (wa.me): solo cifras y, si es un móvil español sin prefijo, con el 34 delante
export function telefonoWhatsapp(telefono: string): string {
  const limpio = telefono.replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^00/, "");
  return limpio.length === 9 ? `34${limpio}` : limpio;
}

// La misma persona: mismo nombre y ningún teléfono ni email que lo contradiga
export function mismaPersona(a: DatosPersona, b: DatosPersona): boolean {
  if (sinTildes(a.nombre) !== sinTildes(b.nombre)) return false;
  const [ta, tb] = [claveTelefono(a.telefono), claveTelefono(b.telefono)];
  if (ta && tb && ta !== tb) return false;
  const [ea, eb] = [claveEmail(a.email), claveEmail(b.email)];
  if (ea && eb && ea !== eb) return false;
  return true;
}

// Qué hay que guardar de una persona cuando el cliente ya tiene contactos:
//  · nada (null) si ya está guardada y no trae ningún dato nuevo;
//  · ella misma, con el nombre tal como está guardada, si trae el teléfono o el email que faltaba
//    (así al guardar se le completa, en vez de repetirla);
//  · tal cual si no está guardada, o si trae un teléfono o un email distintos de los guardados.
// La persona guardada se reconoce por el nombre o, si está escrito de otra forma («Lucía» y
// «Lucía Herrero»), por tener el mismo teléfono o el mismo email.
export function contactoQueFalta<T extends DatosPersona>(guardados: DatosPersona[], persona: T): T | null {
  const [t, e] = [claveTelefono(persona.telefono), claveEmail(persona.email)];
  const igual = guardados.find((c) => mismaPersona(c, persona))
    ?? guardados.find((c) => (t !== "" && claveTelefono(c.telefono) === t) || (e !== "" && claveEmail(c.email) === e));
  if (!igual) return persona;
  const [gt, ge] = [claveTelefono(igual.telefono), claveEmail(igual.email)];
  if ((t && gt && t !== gt) || (e && ge && e !== ge)) return persona;
  return (t && !gt) || (e && !ge) ? { ...persona, nombre: igual.nombre } : null;
}

// ---------------------------------------------------------------------
// Montar la agenda con lo que devuelve la base de datos
// ---------------------------------------------------------------------

export type FilasAgenda = {
  clientes: { id: string; nombre: string; tipo_cliente: string | null }[];
  contactos: (ContactoAgenda & { cliente_id: string })[];
  presupuestos: (PresupuestoAgenda & { cliente_id: string })[];
  eventos: { cliente_id: string }[];
  leads: LeadAgenda[];
  intermediarios: IntermediarioAgenda[];
};

export function montarAgenda(filas: FilasAgenda): Agenda {
  const porCliente = new Map<string, ClienteAgenda>();
  for (const c of filas.clientes) porCliente.set(c.id, { ...c, contactos: [], presupuestos: [], eventos: 0 });
  for (const { cliente_id, ...contacto } of filas.contactos) porCliente.get(cliente_id)?.contactos.push(contacto);
  for (const { cliente_id, ...presupuesto } of filas.presupuestos) porCliente.get(cliente_id)?.presupuestos.push(presupuesto);
  for (const e of filas.eventos) {
    const c = porCliente.get(e.cliente_id);
    if (c) c.eventos += 1;
  }
  const clientes = [...porCliente.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
  return { clientes, leads: filas.leads, intermediarios: filas.intermediarios };
}

// ---------------------------------------------------------------------
// Personas guardadas (para rellenar un contacto sin volver a escribirlo)
// ---------------------------------------------------------------------

// Tipos de intermediario que también existen como rol de contacto
const ROL_DE_INTERMEDIARIO: Record<string, string> = { wedding_planner: "wedding_planner", finca: "finca", empresa: "empresa" };

// Todas las personas con teléfono o email, cada una una sola vez. Mandan los contactos de clientes;
// después, los intermediarios y los leads. A la que sale varias veces se le completa lo que falte.
export function personasGuardadas(agenda: Agenda): Persona[] {
  const candidatas: Persona[] = [];
  for (const c of agenda.clientes) {
    for (const k of c.contactos) {
      candidatas.push({
        clave: `c:${k.id}`, nombre: k.nombre, rol: k.rol, telefono: k.telefono, email: k.email, clienteId: c.id,
        origen: sinTildes(k.nombre) === sinTildes(c.nombre) ? "Cliente" : `Cliente: ${c.nombre}`,
      });
    }
  }
  for (const i of agenda.intermediarios) {
    candidatas.push({
      clave: `i:${i.id}`, nombre: i.contacto_nombre?.trim() || i.nombre, rol: ROL_DE_INTERMEDIARIO[i.tipo] ?? null,
      telefono: i.telefono, email: i.email,
      origen: i.contacto_nombre?.trim() && sinTildes(i.contacto_nombre) !== sinTildes(i.nombre) ? `Intermediario: ${i.nombre}` : "Intermediario",
    });
  }
  for (const l of agenda.leads) {
    candidatas.push({
      clave: `l:${l.id}`, nombre: l.contacto_nombre?.trim() || l.cliente_nombre, rol: null, telefono: l.telefono, email: l.email,
      origen: l.contacto_nombre?.trim() && sinTildes(l.contacto_nombre) !== sinTildes(l.cliente_nombre) ? `Lead: ${l.cliente_nombre}` : "Lead",
    });
  }

  const porNombre = new Map<string, Persona[]>();
  const personas: Persona[] = [];
  for (const p of candidatas) {
    const nombre = p.nombre.trim();
    if (!nombre || !(p.telefono?.trim() || p.email?.trim())) continue;
    const mismas = porNombre.get(sinTildes(nombre)) ?? [];
    const ya = mismas.find((x) => mismaPersona(x, p));
    if (ya) {
      ya.telefono = ya.telefono?.trim() || p.telefono?.trim() || null;
      ya.email = ya.email?.trim() || p.email?.trim() || null;
      ya.rol = ya.rol ?? p.rol;
      continue;
    }
    const nueva = { ...p, nombre, telefono: p.telefono?.trim() || null, email: p.email?.trim() || null };
    personas.push(nueva);
    porNombre.set(sinTildes(nombre), [...mismas, nueva]);
  }
  return personas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
}

export function sugerenciasDePersonas(personas: Persona[], nombreRol: (codigo: string | null) => string): SugerenciaAgenda[] {
  return personas.map((p) => ({
    id: p.clave,
    texto: p.nombre,
    detalle: [p.rol ? nombreRol(p.rol) : null, p.telefono, p.email, p.origen].filter(Boolean).join(" · "),
    buscar: cifras(p.telefono),
  }));
}

// ---------------------------------------------------------------------
// Clientes guardados
// ---------------------------------------------------------------------

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// «Lucía · Novio/a · 600 11 22 33 · lucia@…»
export function textoContacto(c: ContactoAgenda, nombreRol: (codigo: string | null) => string): string {
  return [c.nombre, c.rol ? nombreRol(c.rol) : null, c.telefono, c.email].filter(Boolean).join(" · ");
}

// «2 presupuestos · 1 evento»
export function textoActividad(c: { presupuestos: unknown[]; eventos: number }): string {
  return [
    c.presupuestos.length ? plural(c.presupuestos.length, "presupuesto", "presupuestos") : null,
    c.eventos ? plural(c.eventos, "evento", "eventos") : null,
  ].filter(Boolean).join(" · ");
}

// Todo por lo que se encuentra a un cliente: su nombre, sus contactos (nombre, teléfono, email) y sus presupuestos
function pajarCliente(c: ClienteAgenda): string {
  return [
    c.nombre,
    ...c.contactos.flatMap((k) => [k.nombre, k.telefono, cifras(k.telefono), k.email]),
    ...c.presupuestos.flatMap((p) => [p.codigo, p.codigo.replace(/\s/g, "")]),
  ].filter(Boolean).join(" ");
}

export function sugerenciasDeClientes(clientes: ClienteAgenda[], nombreTipo: (codigo: string | null) => string): SugerenciaAgenda[] {
  return clientes.map((c) => {
    // El contacto que más datos tiene; su nombre solo se pinta si no es el del propio cliente
    const k = c.contactos.find((x) => x.telefono || x.email) ?? c.contactos[0];
    const contacto = k
      ? [sinTildes(k.nombre) === sinTildes(c.nombre) ? null : k.nombre, k.telefono ?? k.email].filter(Boolean).join(", ")
      : null;
    return {
      id: c.id,
      texto: c.nombre,
      detalle: [c.tipo_cliente ? nombreTipo(c.tipo_cliente) : null, contacto, textoActividad(c)].filter(Boolean).join(" · "),
      buscar: pajarCliente(c),
    };
  });
}

// Clientes guardados que se llaman exactamente así (para no dar de alta dos veces al mismo)
export function clientesConEseNombre(clientes: ClienteAgenda[], nombre: string): ClienteAgenda[] {
  const clave = sinTildes(nombre);
  return clave ? clientes.filter((c) => sinTildes(c.nombre) === clave) : [];
}

// Buscador de la lista: todas las palabras escritas, en cualquier orden y sin importar tildes
export function filtrarClientes(clientes: ClienteAgenda[], texto: string): ClienteAgenda[] {
  const palabras = sinTildes(texto).split(" ").filter(Boolean);
  if (!palabras.length) return clientes;
  return clientes.filter((c) => {
    const pajar = sinTildes(pajarCliente(c));
    return palabras.every((p) => pajar.includes(p));
  });
}

// ---------------------------------------------------------------------
// Opciones: presupuestos del cliente todavía sin respuesta, por evento
// ---------------------------------------------------------------------

const ABIERTOS = new Set(["borrador", "pendiente"]);
const ACEPTADOS = new Set(["aceptado", "reserva_pagada", "pagado"]);

export type EventoAbierto = { oportunidad_id: string; presupuestos: PresupuestoAgenda[] };

// Un presupuesto nuevo para este cliente puede ser «otra opción» de cualquiera de estos eventos
// (los que tienen algún presupuesto en borrador o pendiente y ninguno aceptado todavía)
export function eventosAbiertos(cliente: ClienteAgenda | null | undefined): EventoAbierto[] {
  const grupos = new Map<string, PresupuestoAgenda[]>();
  for (const p of cliente?.presupuestos ?? []) {
    if (p.oportunidad_id) grupos.set(p.oportunidad_id, [...(grupos.get(p.oportunidad_id) ?? []), p]);
  }
  return [...grupos.entries()]
    .filter(([, ps]) => ps.some((p) => ABIERTOS.has(p.estado)) && !ps.some((p) => ACEPTADOS.has(p.estado)))
    .map(([oportunidad_id, ps]) => ({ oportunidad_id, presupuestos: ps.filter((p) => ABIERTOS.has(p.estado)) }));
}
