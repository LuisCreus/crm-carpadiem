"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Campo, claseSelect } from "@/components/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAgenda } from "@/hooks/use-agenda";
import { useListas } from "@/hooks/use-listas";
import { useUnaVez } from "@/hooks/use-una-vez";
import { clientesConEseNombre } from "@/lib/agenda";
import { crearClienteNavegador } from "@/lib/supabase/client";

export type ClienteEditable = { id: string; nombre: string; tipo_cliente: string | null; notas: string | null };

// Alta de un cliente en la agenda (con su primer contacto) o cambio de sus datos
export function DialogoCliente({ cliente, cerrar, alCrear }: {
  cliente?: ClienteEditable;
  cerrar: () => void;
  alCrear?: (id: string) => void;
}) {
  const { enCurso, unaVez } = useUnaVez();
  const listas = useListas();
  const { agenda } = useAgenda();
  const [c, setC] = useState({
    // Al editar se respeta lo que tenga (también «sin tipo»); uno nuevo empieza como particular
    nombre: cliente?.nombre ?? "", tipo_cliente: cliente ? cliente.tipo_cliente ?? "" : "particular", notas: cliente?.notas ?? "",
    contacto: "", rol: "", telefono: "", email: "",
  });
  const set = (k: keyof typeof c, v: string) => setC({ ...c, [k]: v });

  // Otro cliente que ya se llama así (para no darlo de alta dos veces)
  const repetidos = useMemo(
    () => clientesConEseNombre(agenda.clientes, c.nombre).filter((x) => x.id !== cliente?.id),
    [agenda.clientes, c.nombre, cliente?.id],
  );

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const sb = crearClienteNavegador();
    const datos = { nombre: c.nombre.trim(), tipo_cliente: c.tipo_cliente || null, notas: c.notas.trim() || null };
    if (!datos.nombre) return toast.error("Falta el nombre");

    if (cliente) {
      const { error } = await sb.from("clientes").update(datos).eq("id", cliente.id);
      if (error) return toast.error(error.message);
      toast.success("Guardado ✓");
      return cerrar();
    }

    const { data, error } = await sb.from("clientes").insert(datos).select("id").single();
    if (error || !data) return toast.error(error?.message ?? "No se pudo guardar");
    // El contacto: la persona indicada o, si no se escribe otra, el propio cliente
    if (c.contacto.trim() || c.telefono.trim() || c.email.trim()) {
      const r = await sb.from("contactos").insert({
        cliente_id: data.id, nombre: c.contacto.trim() || datos.nombre, rol: c.rol || null,
        telefono: c.telefono.trim() || null, email: c.email.trim() || null,
      });
      if (r.error) toast.error(`El cliente está guardado, pero el contacto no: ${r.error.message}`);
    }
    toast.success(`${datos.nombre} guardado en la agenda ✓`);
    cerrar();
    alCrear?.(data.id);
  }

  return (
    <Dialog open onOpenChange={(a) => !a && cerrar()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{cliente ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
          <DialogDescription>
            {cliente
              ? "Si cambias el nombre, en sus presupuestos el CRM te propondrá renombrar la carpeta de SharePoint."
              : "Se guarda en la agenda: al crear un presupuesto o un lead te saldrá sugerido con sus datos."}
          </DialogDescription>
        </DialogHeader>
        <form id="form-cliente" onSubmit={unaVez(guardar)} className="grid gap-4 sm:grid-cols-2">
          <Campo id="cl-nombre" etiqueta="Nombre" className="sm:col-span-2">
            <Input id="cl-nombre" required autoFocus placeholder="Nombre y apellidos o empresa" value={c.nombre} onChange={(e) => set("nombre", e.target.value)} />
            {repetidos.length > 0 && (
              <p className="rounded-lg border border-[#F3DFB8] bg-[#FDF3E1] px-2.5 py-1.5 text-[13px] text-[#5C3D07]">
                Ya hay un cliente guardado con ese nombre:{" "}
                <Link href={`/clientes/${repetidos[0].id}`} className="font-medium" onClick={cerrar}>abrir su ficha</Link>.
                {" "}Si es otra persona que se llama igual, sigue.
              </p>
            )}
          </Campo>
          <Campo id="cl-tipo" etiqueta="Tipo de cliente" className={cliente ? "sm:col-span-2" : undefined}>
            <select id="cl-tipo" className={claseSelect} value={c.tipo_cliente} onChange={(e) => set("tipo_cliente", e.target.value)}>
              {!c.tipo_cliente && <option value="">—</option>}
              {listas.tiposCliente.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
            </select>
          </Campo>
          {!cliente && (
            <>
              <Campo id="cl-rol" etiqueta="Rol del contacto">
                <select id="cl-rol" className={claseSelect} value={c.rol} onChange={(e) => set("rol", e.target.value)}>
                  <option value="">—</option>
                  {listas.rolesContacto.map((r) => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
                </select>
              </Campo>
              <Campo id="cl-tel" etiqueta="Teléfono">
                <Input id="cl-tel" type="tel" value={c.telefono} onChange={(e) => set("telefono", e.target.value)} />
              </Campo>
              <Campo id="cl-email" etiqueta="Email">
                <Input id="cl-email" type="email" value={c.email} onChange={(e) => set("email", e.target.value)} />
              </Campo>
              <Campo id="cl-contacto" etiqueta="Persona de contacto (si no es el propio cliente)" className="sm:col-span-2">
                <Input id="cl-contacto" value={c.contacto} onChange={(e) => set("contacto", e.target.value)} />
              </Campo>
            </>
          )}
          <Campo id="cl-notas" etiqueta="Notas" className="sm:col-span-2">
            <Textarea id="cl-notas" rows={2} value={c.notas} onChange={(e) => set("notas", e.target.value)} />
          </Campo>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button type="submit" form="form-cliente" disabled={enCurso}>{enCurso ? "Guardando…" : "Guardar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
