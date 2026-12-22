"use client";

import { useCompartido } from "@/hooks/use-compartido";
import { leerTodo } from "@/lib/supabase/leer-todo";
import { montarAgenda, type Agenda, type FilasAgenda } from "@/lib/agenda";

const VACIA: Agenda = { clientes: [], leads: [], intermediarios: [] };

// La agenda: clientes con sus contactos y presupuestos, más los leads y los intermediarios.
// Una sola carga para toda la pantalla, siempre al día (si alguien guarda un contacto, sale al momento).
export function useAgenda() {
  const { datos, error } = useCompartido<Agenda>("agenda",
    ["clientes", "contactos", "presupuestos", "eventos", "leads", "intermediarios"],
    async (sb) => {
      const [clientes, contactos, presupuestos, eventos, leads, intermediarios] = await Promise.all([
        leerTodo((d, h) => sb.from("clientes").select("id, nombre, tipo_cliente").is("deleted_at", null).order("id").range(d, h)),
        leerTodo((d, h) => sb.from("contactos").select("id, cliente_id, nombre, rol, telefono, email")
          .is("deleted_at", null).order("orden").order("created_at").order("id").range(d, h)),
        leerTodo((d, h) => sb.from("presupuestos")
          .select("id, cliente_id, codigo, estado, opcion_nombre, oportunidad_id, tipo_evento, fecha_precision, fecha_evento, fecha_fin, ubicacion, provincia, material, intermediario_id, comision_pct")
          .is("deleted_at", null).order("anio").order("numero").order("id").range(d, h)),
        leerTodo((d, h) => sb.from("eventos").select("cliente_id").is("deleted_at", null).order("id").range(d, h)),
        leerTodo((d, h) => sb.from("leads").select("id, cliente_nombre, contacto_nombre, telefono, email")
          .is("deleted_at", null).order("created_at", { ascending: false }).order("id").range(d, h)),
        leerTodo((d, h) => sb.from("intermediarios").select("id, nombre, tipo, contacto_nombre, telefono, email")
          .is("deleted_at", null).order("nombre").order("id").range(d, h)),
      ]);
      return montarAgenda({ clientes, contactos, presupuestos, eventos, leads, intermediarios } as FilasAgenda);
    },
  );
  return { agenda: datos ?? VACIA, cargando: datos === undefined && !error, error };
}
