"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mail, MessageCircle, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { DialogoContacto } from "@/app/(app)/presupuestos/[id]/dialogos";
import { Autocompletar } from "@/components/autocompletar";
import { Campo } from "@/components/campo";
import { CLASE_CONFIRMADO, CLASE_SEGURO, Etiqueta, EtiquetaEstado } from "@/components/etiqueta-estado";
import { HistorialDialogo } from "@/components/historial-dialogo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEsAdmin } from "@/components/usuario";
import { useAgenda } from "@/hooks/use-agenda";
import { nombreDe, useListas } from "@/hooks/use-listas";
import { useTablaEnVivo } from "@/hooks/use-tabla-en-vivo";
import { useUnaVez } from "@/hooks/use-una-vez";
import { sugerenciasDeClientes, telefonoWhatsapp, textoActividad } from "@/lib/agenda";
import { moverAPapelera } from "@/lib/datos/papelera";
import { SELECT_PRESUPUESTO_LISTA, type Contacto, type DatosFacturacion, type PresupuestoLista } from "@/lib/datos/tipos";
import { formatoEuros } from "@/lib/formato";
import { textoFechaEvento, type PrecisionFecha } from "@/lib/negocio";
import { crearClienteNavegador } from "@/lib/supabase/client";
import { DialogoCliente, type ClienteEditable } from "../dialogo-cliente";

type EventoCliente = {
  id: string;
  fecha_precision: PrecisionFecha;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  ubicacion: string | null;
  material: string | null;
  modalidad: "confirmado" | "seguro";
  estado: string;
  contacto_destino_id: string | null;
};
type LeadCliente = { id: string; cliente_nombre: string; que_pide: string | null; fecha_evento_aprox: string | null };

type Datos = {
  cliente: ClienteEditable & DatosFacturacion;
  contactos: Contacto[];
  presupuestos: PresupuestoLista[];
  eventos: EventoCliente[];
  leads: LeadCliente[];
  facturas: number;
};

function Tarjeta({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="mb-3.5 flex items-center gap-2">
        <h2 className="flex-1 text-[15px] font-semibold">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

// Ficha de un cliente de la agenda: sus contactos y todo lo que le hemos presupuestado
export function FichaCliente({ id }: { id: string }) {
  const router = useRouter();
  const listas = useListas();
  const esAdmin = useEsAdmin();
  const [editar, setEditar] = useState(false);
  const [unir, setUnir] = useState(false);
  const [contacto, setContacto] = useState<Contacto | "nuevo" | null>(null);

  const { datos, cargando, error } = useTablaEnVivo<Datos>(
    ["clientes", "contactos", "presupuestos", "eventos", "leads", "facturas"],
    async (sb) => {
      const { data: c, error } = await sb.from("clientes")
        .select("id, nombre, tipo_cliente, notas, fact_nombre, fact_nif, fact_domicilio, fact_cp_ciudad, fact_email")
        .eq("id", id).is("deleted_at", null).maybeSingle();
      if (error) throw new Error(error.message);
      if (!c) return [];
      const [ct, pr, ev, le, fa] = await Promise.all([
        sb.from("contactos").select("id, nombre, rol, telefono, email").eq("cliente_id", id).is("deleted_at", null).order("orden").order("created_at"),
        sb.from("presupuestos").select(SELECT_PRESUPUESTO_LISTA).eq("cliente_id", id).is("deleted_at", null)
          .order("anio", { ascending: false }).order("numero", { ascending: false }),
        sb.from("eventos").select("id, fecha_precision, fecha_inicio, fecha_fin, ubicacion, material, modalidad, estado, contacto_destino_id")
          .eq("cliente_id", id).is("deleted_at", null).order("fecha_inicio", { ascending: false, nullsFirst: false }),
        sb.from("leads").select("id, cliente_nombre, que_pide, fecha_evento_aprox").eq("cliente_id", id).is("deleted_at", null),
        sb.from("facturas").select("id", { count: "exact", head: true }).eq("cliente_id", id).is("deleted_at", null),
      ]);
      const fallo = [ct, pr, ev, le, fa].find((r) => r.error);
      if (fallo?.error) throw new Error(fallo.error.message);
      return [{
        cliente: c as Datos["cliente"],
        contactos: (ct.data ?? []) as Contacto[],
        presupuestos: (pr.data ?? []) as unknown as PresupuestoLista[],
        eventos: (ev.data ?? []) as EventoCliente[],
        leads: (le.data ?? []) as LeadCliente[],
        facturas: fa.count ?? 0,
      }];
    },
  );

  const d = datos[0];
  if (cargando) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!d) {
    return (
      <p className="text-sm text-muted-foreground">
        Este cliente no existe o está en la papelera. <Link href="/clientes">Volver a los clientes</Link>
      </p>
    );
  }

  const { cliente, contactos, presupuestos, eventos, leads, facturas } = d;
  const actividad = textoActividad({ presupuestos, eventos: eventos.length });
  const principal = contactos.find((k) => k.telefono) ?? contactos[0];
  const conEmail = contactos.find((k) => k.email);
  // Solo se puede mandar a la papelera una ficha de la que no cuelga nada
  const vacia = presupuestos.length === 0 && eventos.length === 0 && leads.length === 0 && facturas === 0;
  const fiscales = [cliente.fact_nombre, cliente.fact_nif, cliente.fact_domicilio, cliente.fact_cp_ciudad, cliente.fact_email].filter(Boolean);

  async function borrarCliente() {
    if (!window.confirm(`¿Mover a ${cliente.nombre} a la papelera? El administrador podrá restaurarlo.`)) return;
    try {
      await moverAPapelera("clientes", cliente.id);
      toast.success(`${cliente.nombre} movido a la papelera`);
      router.push("/clientes");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar");
    }
  }

  async function borrarContacto(k: Contacto) {
    // El contacto que los montadores tienen en la hoja de montaje no se quita sin elegir antes otro
    const enDestino = eventos.find((e) => e.contacto_destino_id === k.id);
    if (enDestino) {
      toast.error(`${k.nombre} es el contacto en destino del evento del ${textoFechaEvento(enDestino.fecha_precision, enDestino.fecha_inicio, enDestino.fecha_fin)}: elige otro en el montaje de ese evento antes de quitarlo`);
      return;
    }
    if (!window.confirm(`¿Quitar a ${k.nombre} de los contactos de ${cliente.nombre}?`)) return;
    try {
      await moverAPapelera("contactos", k.id);
      toast.success("Contacto movido a la papelera");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar");
    }
  }

  const botonMovil = "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl border bg-card text-xs font-medium text-foreground no-underline";

  return (
    <>
      <div className="mb-3.5 text-[13px] text-muted-foreground">
        <Link href="/clientes" className="hover:text-foreground">Clientes</Link> / {cliente.nombre}
      </div>

      <div className="mb-7 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[1_1_360px] pr-12 md:pr-0">
          <h1 className="font-heading text-[32px] leading-tight md:text-[40px]">{cliente.nombre}</h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">
            {[cliente.tipo_cliente ? nombreDe(listas.tiposCliente, cliente.tipo_cliente) : null, actividad || "Sin presupuestos todavía"].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button render={<Link href={`/presupuestos/nuevo?cliente=${cliente.id}`} />}><Plus className="size-4" aria-hidden /> Nuevo presupuesto</Button>
          <Button variant="outline" onClick={() => setEditar(true)}>Editar</Button>
          {esAdmin && <Button variant="outline" onClick={() => setUnir(true)}>Unir ficha repetida</Button>}
          <HistorialDialogo tabla="clientes" registroId={cliente.id} titulo={cliente.nombre} />
          {vacia && (
            <Button variant="ghost" size="icon" aria-label="Mover a la papelera" onClick={borrarCliente}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {/* Móvil: llamar o escribir con un toque */}
      {(principal?.telefono || conEmail) && (
        <div className="mb-5 flex gap-2 md:hidden">
          {principal?.telefono && <a className={botonMovil} href={`tel:${principal.telefono}`}><Phone className="size-5" aria-hidden /> Llamar</a>}
          {principal?.telefono && (
            <a className={botonMovil} href={`https://wa.me/${telefonoWhatsapp(principal.telefono)}`} target="_blank" rel="noreferrer">
              <MessageCircle className="size-5" aria-hidden /> WhatsApp
            </a>
          )}
          {conEmail && <a className={botonMovil} href={`mailto:${conEmail.email}`}><Mail className="size-5" aria-hidden /> Email</a>}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <Tarjeta titulo="Contactos" accion={<Button size="sm" variant="outline" onClick={() => setContacto("nuevo")}>+ Añadir</Button>}>
            {contactos.length === 0 && <p className="text-sm text-muted-foreground">Sin contactos. Añade la persona con la que habláis: quedará guardada para sus próximos presupuestos.</p>}
            {contactos.map((k) => (
              <div key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t py-2.5 first:border-0">
                <div className="min-w-0 flex-1 basis-48 text-sm">
                  <div className="font-medium">{k.nombre}{k.rol && <span className="font-normal text-muted-foreground"> · {nombreDe(listas.rolesContacto, k.rol)}</span>}</div>
                  <div className="break-words text-[13px] text-muted-foreground">{[k.telefono, k.email].filter(Boolean).join(" · ") || "Sin teléfono ni email"}</div>
                </div>
                <div className="flex items-center gap-0.5">
                  {k.telefono && <Button variant="ghost" size="icon" aria-label={`Llamar a ${k.nombre}`} render={<a href={`tel:${k.telefono}`} />}><Phone className="size-4" aria-hidden /></Button>}
                  {k.telefono && <Button variant="ghost" size="icon" aria-label={`WhatsApp a ${k.nombre}`} render={<a href={`https://wa.me/${telefonoWhatsapp(k.telefono)}`} target="_blank" rel="noreferrer" />}><MessageCircle className="size-4" aria-hidden /></Button>}
                  {k.email && <Button variant="ghost" size="icon" aria-label={`Escribir a ${k.nombre}`} render={<a href={`mailto:${k.email}`} />}><Mail className="size-4" aria-hidden /></Button>}
                  <Button variant="ghost" size="icon" aria-label={`Editar ${k.nombre}`} onClick={() => setContacto(k)}><Pencil className="size-4" aria-hidden /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Quitar a ${k.nombre}`} onClick={() => borrarContacto(k)}><Trash2 className="size-4" aria-hidden /></Button>
                </div>
              </div>
            ))}
          </Tarjeta>

          {cliente.notas && (
            <Tarjeta titulo="Notas">
              <p className="text-sm whitespace-pre-line">{cliente.notas}</p>
            </Tarjeta>
          )}

          {fiscales.length > 0 && (
            <Tarjeta titulo="Datos de facturación">
              <p className="text-sm">{[cliente.fact_nombre, cliente.fact_nif].filter(Boolean).join(" · ")}</p>
              <p className="text-[13px] text-muted-foreground">{[cliente.fact_domicilio, cliente.fact_cp_ciudad, cliente.fact_email].filter(Boolean).join(" · ")}</p>
              <p className="mt-2 text-xs text-muted-foreground">Se rellenan y se cambian al preparar una factura suya.</p>
            </Tarjeta>
          )}
        </div>

        <div className="grid gap-6">
          <Tarjeta titulo="Presupuestos">
            {presupuestos.length === 0 && <p className="text-sm text-muted-foreground">Todavía no tiene presupuestos.</p>}
            <ul>
              {presupuestos.map((p) => (
                <li key={p.id} className="border-t py-2.5 text-sm first:border-0">
                  <div className="flex items-center gap-2.5">
                    <Link href={`/presupuestos/${p.id}`} className="font-semibold whitespace-nowrap">{p.codigo}</Link>
                    <span className="min-w-0 flex-1 truncate">
                      {p.opcion_nombre && <span className="font-medium">{p.opcion_nombre} · </span>}
                      <span className="text-muted-foreground">{p.material}</span>
                    </span>
                    <span className="whitespace-nowrap">{formatoEuros(p.importe !== null ? Number(p.importe) : null)}</span>
                    <EtiquetaEstado estado={p.estado} />
                  </div>
                  <div className="text-[13px] text-muted-foreground">
                    {[textoFechaEvento(p.fecha_precision, p.fecha_evento, p.fecha_fin), [p.ubicacion, p.provincia].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                  </div>
                </li>
              ))}
            </ul>
          </Tarjeta>

          {eventos.length > 0 && (
            <Tarjeta titulo="Eventos">
              <ul>
                {eventos.map((e) => (
                  <li key={e.id} className="flex items-center gap-2.5 border-t py-2.5 text-sm first:border-0">
                    <Link href={`/eventos/${e.id}`} className="font-semibold whitespace-nowrap">{textoFechaEvento(e.fecha_precision, e.fecha_inicio, e.fecha_fin)}</Link>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{[e.ubicacion, e.material].filter(Boolean).join(" · ")}</span>
                    {e.estado === "activo"
                      ? <Etiqueta className={e.modalidad === "seguro" ? CLASE_SEGURO : CLASE_CONFIRMADO}>{e.modalidad === "seguro" ? "Seguro" : "Confirmado"}</Etiqueta>
                      : <Etiqueta className="bg-muted text-muted-foreground">Cancelado</Etiqueta>}
                  </li>
                ))}
              </ul>
            </Tarjeta>
          )}

          {leads.length > 0 && (
            <Tarjeta titulo="Leads">
              <ul>
                {leads.map((l) => (
                  <li key={l.id} className="flex items-center gap-2.5 border-t py-2.5 text-sm first:border-0">
                    <Link href="/leads" className="font-semibold">{l.cliente_nombre}</Link>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{[l.fecha_evento_aprox, l.que_pide].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </Tarjeta>
          )}
        </div>
      </div>

      {editar && <DialogoCliente cliente={cliente} cerrar={() => setEditar(false)} />}
      {unir && <DialogoUnir cliente={cliente} cerrar={() => setUnir(false)} />}
      {contacto && (
        <DialogoContacto abierto clienteId={cliente.id} contacto={contacto === "nuevo" ? undefined : contacto} cerrar={() => setContacto(null)} />
      )}
    </>
  );
}

// Un cliente dado de alta dos veces: se elige la ficha repetida y todo lo suyo pasa a esta
function DialogoUnir({ cliente, cerrar }: { cliente: { id: string; nombre: string }; cerrar: () => void }) {
  const { enCurso, unaVez } = useUnaVez();
  const listas = useListas();
  const { agenda } = useAgenda();
  const [texto, setTexto] = useState("");
  const [otraId, setOtraId] = useState<string | null>(null);

  const otras = useMemo(() => agenda.clientes.filter((c) => c.id !== cliente.id), [agenda.clientes, cliente.id]);
  const sugerencias = useMemo(() => sugerenciasDeClientes(otras, (c) => nombreDe(listas.tiposCliente, c)), [otras, listas.tiposCliente]);
  const otra = otras.find((c) => c.id === otraId) ?? null;

  async function guardar() {
    if (!otra) return;
    const { error } = await crearClienteNavegador().rpc("unir_clientes", { p_sobra: otra.id, p_queda: cliente.id });
    if (error) return toast.error(error.message);
    toast.success("Fichas unidas ✓");
    cerrar();
  }

  return (
    <Dialog open onOpenChange={(a) => !a && cerrar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Unir una ficha repetida con {cliente.nombre}</DialogTitle>
          <DialogDescription>
            Para cuando el mismo cliente está dado de alta dos veces. Elige la ficha repetida: sus presupuestos, eventos, facturas, leads y contactos
            pasan a esta, y la repetida va a la papelera.
          </DialogDescription>
        </DialogHeader>
        <Campo id="unir-otra" etiqueta="Ficha repetida">
          <Autocompletar id="unir-otra" autoFocus valor={texto} sugerencias={sugerencias} placeholder="Escribe el nombre…"
            onTexto={(t) => { setTexto(t); setOtraId(null); }}
            onElegir={(s) => { setTexto(s.texto); setOtraId(s.id); }} />
        </Campo>
        {otra && (
          <p className="rounded-lg border border-[#F3DFB8] bg-[#FDF3E1] p-3 text-[13px] text-[#5C3D07]">
            Todo lo de <b>{otra.nombre}</b>{textoActividad(otra) ? ` (${textoActividad(otra)})` : ""} pasará a <b>{cliente.nombre}</b>.
            Los contactos que ya tengan los dos no se repiten. Las carpetas de SharePoint no se tocan.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button disabled={!otra || enCurso} onClick={unaVez(guardar)}>{enCurso ? "Uniendo…" : "Unir las dos fichas"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
