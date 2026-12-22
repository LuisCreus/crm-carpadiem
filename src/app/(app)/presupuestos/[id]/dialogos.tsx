"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Campo, claseSelect } from "@/components/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useListas } from "@/hooks/use-listas";
import { crearClienteNavegador } from "@/lib/supabase/client";
import { CONCEPTOS_COBRO, type Contacto, type Presupuesto } from "@/lib/datos/tipos";
import { formatoEuros, hoyMadrid, leerEuros } from "@/lib/formato";
import type { PrecisionFecha } from "@/lib/negocio";
import { cn } from "@/lib/utils";
import { useUnaVez } from "@/hooks/use-una-vez";
import { CamposMaterial, cantidadesDePresupuesto, columnasMaterial } from "@/components/campos-material";
import { completarTexto, type Cantidades } from "@/lib/material";

type Abierto = { abierto: boolean; cerrar: () => void };

export function DialogoAceptar({ abierto, cerrar, presupuesto }: Abierto & { presupuesto: Presupuesto }) {
  const [modalidad, setModalidad] = useState<"confirmado" | "seguro">("confirmado");
  const [guardando, setGuardando] = useState(false);

  async function aceptar() {
    setGuardando(true);
    const { error } = await crearClienteNavegador().rpc("aceptar_presupuesto", { p_id: presupuesto.id, p_modalidad: modalidad });
    setGuardando(false);
    if (error) return toast.error(error.message);
    toast.success("Aceptado ✓ · el evento ya está en la Planificación");
    cerrar();
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && cerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Aceptar {presupuesto.codigo}</DialogTitle>
          <DialogDescription>
            Se crea el evento y, si hay otras opciones de esta oportunidad sin aceptar, pasan a “Descartada”.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {([
            ["confirmado", "Confirmado", "El evento va sí o sí."],
            ["seguro", "Seguro de lluvia", "El cliente paga un % y reservamos el material; decide hasta 10 días antes."],
          ] as const).map(([valor, titulo, texto]) => (
            <button key={valor} type="button" aria-pressed={modalidad === valor} onClick={() => setModalidad(valor)}
              className={cn("rounded-lg border p-3 text-left", modalidad === valor && "border-foreground ring-1 ring-foreground")}>
              <div className="text-sm font-medium">{titulo}</div>
              <div className="text-[13px] text-muted-foreground">{texto}</div>
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button onClick={aceptar} disabled={guardando}>{guardando ? "Aceptando…" : "Aceptar presupuesto"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoRechazar({ abierto, cerrar, presupuesto }: Abierto & { presupuesto: Presupuesto }) {
  const [motivo, setMotivo] = useState("");

  async function rechazar() {
    const { error } = await crearClienteNavegador().from("presupuestos")
      .update({ estado: "rechazado", motivo_rechazo: motivo.trim() || null }).eq("id", presupuesto.id);
    if (error) return toast.error(error.message);
    toast.success("Marcado como rechazado");
    cerrar();
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && cerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rechazado</DialogTitle>
        </DialogHeader>
        <Campo id="motivo" etiqueta="Motivo (opcional)">
          <Textarea id="motivo" rows={3} placeholder="Precio, fecha, otra empresa…" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button onClick={rechazar}>Marcar como rechazado</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoCobro({ abierto, cerrar, presupuestoId, pendiente, reservaPendiente }: Abierto & {
  presupuestoId: string; pendiente: number | null; reservaPendiente: number | null;
}) {
  const { enCurso, unaVez } = useUnaVez();
  const hoy = hoyMadrid();
  const [fecha, setFecha] = useState(hoy);
  const [importe, setImporte] = useState("");
  const [concepto, setConcepto] = useState<keyof typeof CONCEPTOS_COBRO>(reservaPendiente ? "reserva" : "resto");
  const [notas, setNotas] = useState("");

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const valor = leerEuros(importe);
    if (valor === null || !(valor > 0)) return toast.error("Escribe el importe cobrado, por ejemplo 1.500 o 3.973,80");
    const { error } = await crearClienteNavegador().from("cobros")
      .insert({ presupuesto_id: presupuestoId, fecha, importe: valor, concepto, notas: notas.trim() || null });
    if (error) return toast.error(error.message);
    toast.success("Cobro apuntado ✓");
    setImporte("");
    setNotas("");
    cerrar();
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && cerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cobro sin factura</DialogTitle>
          <DialogDescription>
            Solo para lo que el cliente ya ha pagado <b>sin factura</b>. Si se va a facturar (la reserva, el resto), no lo apuntes aquí:
            emite la factura en Facturas y, cuando pague, márcala como pagada; el cobro se apunta solo.
            {pendiente !== null && <> Pendiente de cobro: {formatoEuros(pendiente)}.</>}
          </DialogDescription>
        </DialogHeader>
        <form id="form-cobro" onSubmit={unaVez(guardar)} className="grid gap-4 sm:grid-cols-2">
          <Campo id="cobro-importe" etiqueta="Importe SIN IVA (€)">
            <Input id="cobro-importe" inputMode="decimal" autoFocus required value={importe} onChange={(e) => setImporte(e.target.value)} />
            <span className="text-xs text-muted-foreground">Como el importe del presupuesto: si llegaron 1.210 € con IVA, escribe 1.000 €.</span>
          </Campo>
          <Campo id="cobro-fecha" etiqueta="Fecha">
            <Input id="cobro-fecha" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Campo>
          <Campo id="cobro-concepto" etiqueta="Concepto" className="sm:col-span-2">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(CONCEPTOS_COBRO).map(([valor, texto]) => (
                <button key={valor} type="button" aria-pressed={concepto === valor}
                  onClick={() => {
                    setConcepto(valor as keyof typeof CONCEPTOS_COBRO);
                    if (!importe && valor === "reserva" && reservaPendiente) setImporte(String(reservaPendiente));
                    if (!importe && valor === "resto" && pendiente) setImporte(String(pendiente));
                  }}
                  className={cn("rounded-full border px-3 py-1 text-sm", concepto === valor ? "border-foreground bg-foreground text-background" : "bg-background")}>
                  {texto}
                </button>
              ))}
            </div>
          </Campo>
          <Campo id="cobro-notas" etiqueta="Notas" className="sm:col-span-2">
            <Input id="cobro-notas" placeholder="Transferencia, Bizum…" value={notas} onChange={(e) => setNotas(e.target.value)} />
          </Campo>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button type="submit" form="form-cobro" disabled={enCurso}>Guardar cobro</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoDatos({ abierto, cerrar, presupuesto }: Abierto & { presupuesto: Presupuesto }) {
  const { enCurso, unaVez } = useUnaVez();
  const listas = useListas();
  const p = presupuesto;
  const [precision, setPrecision] = useState<PrecisionFecha>(p.fecha_precision);
  const [fecha, setFecha] = useState(p.fecha_precision === "dia" ? p.fecha_evento ?? "" : "");
  const [mes, setMes] = useState(p.fecha_precision === "mes" ? (p.fecha_evento ?? "").slice(0, 7) : "");
  const [fechaFin, setFechaFin] = useState(p.fecha_fin ?? "");
  const [campos, setCampos] = useState({
    cliente: p.cliente?.nombre ?? "",
    tipo_cliente: p.cliente?.tipo_cliente ?? "",
    tipo_evento: p.tipo_evento ?? "",
    ubicacion: p.ubicacion ?? "",
    provincia: p.provincia ?? "",
    material: p.material ?? "",
    comercial_id: p.comercial_id ?? "",
    intermediario_id: p.intermediario_id ?? "",
    comision_pct: p.comision_pct !== null ? String(p.comision_pct) : "",
    reserva_pct: p.reserva_pct !== null ? String(p.reserva_pct) : "",
    plantilla: p.plantilla,
    opcion_nombre: p.opcion_nombre ?? "",
  });
  const set = (k: keyof typeof campos, v: string) => setCampos({ ...campos, [k]: v });
  const [cantidades, setCantidades] = useState<Cantidades>(cantidadesDePresupuesto(p));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const fechaEvento = precision === "dia" ? fecha : precision === "mes" && mes ? `${mes}-01` : null;
    if (precision !== "por_definir" && !fechaEvento) return toast.error("Falta la fecha");
    const sb = crearClienteNavegador();
    const { error } = await sb.from("presupuestos").update({
      tipo_evento: campos.tipo_evento || null,
      fecha_precision: precision,
      fecha_evento: fechaEvento,
      fecha_fin: precision === "dia" && fechaFin ? fechaFin : null,
      ubicacion: campos.ubicacion.trim() || null,
      provincia: campos.provincia.trim() || null,
      material: completarTexto(campos.material, cantidades).trim() || null,
      ...columnasMaterial(cantidades),
      comercial_id: campos.comercial_id || null,
      intermediario_id: campos.intermediario_id || null,
      comision_pct: campos.intermediario_id && campos.comision_pct !== "" ? Number(campos.comision_pct) : null,
      reserva_pct: campos.reserva_pct !== "" ? Number(campos.reserva_pct) : null,
      plantilla: campos.plantilla,
      opcion_nombre: campos.opcion_nombre.trim() || null,
    }).eq("id", p.id);
    if (error) return toast.error(error.message);
    if (p.cliente) {
      const cambios: Record<string, string> = {};
      if (campos.cliente.trim() && campos.cliente.trim() !== p.cliente.nombre) cambios.nombre = campos.cliente.trim();
      if (campos.tipo_cliente && campos.tipo_cliente !== p.cliente.tipo_cliente) cambios.tipo_cliente = campos.tipo_cliente;
      if (Object.keys(cambios).length) {
        const r = await sb.from("clientes").update(cambios).eq("id", p.cliente.id);
        if (r.error) return toast.error(r.error.message);
      }
    }
    toast.success("Guardado ✓");
    cerrar();
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && cerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar datos de {p.codigo}</DialogTitle>
          <DialogDescription>Si cambian la fecha o el cliente, el CRM te propondrá mover o renombrar la carpeta. Los cambios pasan también al evento.</DialogDescription>
        </DialogHeader>
        <form id="form-datos" onSubmit={unaVez(guardar)} className="grid gap-4 sm:grid-cols-2">
          <Campo id="d-cliente" etiqueta="Cliente" className="sm:col-span-2">
            <Input id="d-cliente" value={campos.cliente} onChange={(e) => set("cliente", e.target.value)} />
          </Campo>
          <Campo id="d-tipo-cliente" etiqueta="Tipo de cliente">
            <select id="d-tipo-cliente" className={claseSelect} value={campos.tipo_cliente} onChange={(e) => set("tipo_cliente", e.target.value)}>
              {!campos.tipo_cliente && <option value="">—</option>}
              {listas.tiposCliente.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="d-tipo" etiqueta="Tipo de evento">
            <select id="d-tipo" className={claseSelect} value={campos.tipo_evento} onChange={(e) => set("tipo_evento", e.target.value)}>
              <option value="">—</option>
              {listas.tiposEvento.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="d-precision" etiqueta="Fecha">
            <select id="d-precision" className={claseSelect} value={precision} onChange={(e) => setPrecision(e.target.value as PrecisionFecha)}>
              <option value="dia">Fecha exacta</option>
              <option value="mes">Solo mes y año</option>
              <option value="por_definir">Por definir</option>
            </select>
          </Campo>
          {precision === "dia" && (
            <>
              <Campo id="d-fecha" etiqueta="Fecha del evento">
                <Input id="d-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </Campo>
              <Campo id="d-fin" etiqueta="Fecha de fin">
                <Input id="d-fin" type="date" min={fecha} value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
              </Campo>
            </>
          )}
          {precision === "mes" && (
            <Campo id="d-mes" etiqueta="Mes previsto">
              <Input id="d-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
            </Campo>
          )}
          <Campo id="d-ubicacion" etiqueta="Ubicación">
            <Input id="d-ubicacion" value={campos.ubicacion} onChange={(e) => set("ubicacion", e.target.value)} />
          </Campo>
          <Campo id="d-provincia" etiqueta="Provincia">
            <Input id="d-provincia" value={campos.provincia} onChange={(e) => set("provincia", e.target.value)} />
          </Campo>
          <Campo id="d-material" etiqueta="Material" className="sm:col-span-2">
            <Textarea id="d-material" rows={2} value={campos.material} onChange={(e) => set("material", e.target.value)} />
          </Campo>
          <CamposMaterial material={campos.material} valor={cantidades} cambiar={setCantidades} presupuestoId={p.id}
            aManoInicial={Boolean(p.uds_beduinas || p.uds_modulares || Number(p.m2_tarima) || p.uds_sombrillas)}
            fechas={{ precision, inicio: precision === "dia" ? fecha || null : precision === "mes" && mes ? `${mes}-01` : null, fin: precision === "dia" ? fechaFin || null : null }} />
          <Campo id="d-comercial" etiqueta="Comercial">
            <select id="d-comercial" className={claseSelect} value={campos.comercial_id} onChange={(e) => set("comercial_id", e.target.value)}>
              <option value="">—</option>
              {listas.comerciales.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="d-reserva" etiqueta="% de reserva">
            <Input id="d-reserva" type="number" min={0} max={100} value={campos.reserva_pct} onChange={(e) => set("reserva_pct", e.target.value)} />
          </Campo>
          <Campo id="d-intermediario" etiqueta="Intermediario">
            <select id="d-intermediario" className={claseSelect} value={campos.intermediario_id} onChange={(e) => set("intermediario_id", e.target.value)}>
              <option value="">Ninguno</option>
              {listas.intermediarios.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="d-comision" etiqueta="Comisión %">
            <Input id="d-comision" type="number" min={0} max={100} step="0.5" disabled={!campos.intermediario_id}
              value={campos.comision_pct} onChange={(e) => set("comision_pct", e.target.value)} />
          </Campo>
          <Campo id="d-plantilla" etiqueta="Plantilla">
            <select id="d-plantilla" className={claseSelect} value={campos.plantilla} onChange={(e) => set("plantilla", e.target.value)}>
              <option value="carpadiem">Carpa Diem</option>
              <option value="neutra">Neutra</option>
            </select>
          </Campo>
          <Campo id="d-opcion" etiqueta="Nombre de la opción (opcional)">
            <Input id="d-opcion" maxLength={40} placeholder="Plan A, Plan B…" value={campos.opcion_nombre} onChange={(e) => set("opcion_nombre", e.target.value)} />
          </Campo>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            El nombre de la opción sale junto al número y en el nombre de los documentos que se creen a partir de ahora (los que ya existen conservan el suyo).
            El nombre del cliente es el de su ficha: si lo cambias aquí, cambia en todos sus presupuestos.
          </p>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button type="submit" form="form-datos" disabled={enCurso}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoContacto({ abierto, cerrar, clienteId, contacto }: Abierto & { clienteId: string; contacto?: Contacto }) {
  const { enCurso, unaVez } = useUnaVez();
  const listas = useListas();
  const [c, setC] = useState({
    nombre: contacto?.nombre ?? "", rol: contacto?.rol ?? "", telefono: contacto?.telefono ?? "", email: contacto?.email ?? "",
  });

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const datos = { nombre: c.nombre.trim(), rol: c.rol || null, telefono: c.telefono.trim() || null, email: c.email.trim() || null };
    const sb = crearClienteNavegador();
    const { error } = contacto
      ? await sb.from("contactos").update(datos).eq("id", contacto.id)
      : await sb.from("contactos").insert({ ...datos, cliente_id: clienteId });
    if (error) return toast.error(error.message);
    toast.success(contacto ? "Contacto guardado ✓" : "Contacto añadido ✓");
    setC({ nombre: "", rol: "", telefono: "", email: "" });
    cerrar();
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && cerrar()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{contacto ? "Editar contacto" : "Nuevo contacto"}</DialogTitle></DialogHeader>
        <form id="form-contacto" onSubmit={unaVez(guardar)} className="grid gap-4 sm:grid-cols-2">
          <Campo id="c-nombre" etiqueta="Nombre"><Input id="c-nombre" required autoFocus value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} /></Campo>
          <Campo id="c-rol" etiqueta="Rol">
            <select id="c-rol" className={claseSelect} value={c.rol} onChange={(e) => setC({ ...c, rol: e.target.value })}>
              <option value="">—</option>
              {listas.rolesContacto.map((r) => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="c-tel" etiqueta="Teléfono"><Input id="c-tel" type="tel" value={c.telefono} onChange={(e) => setC({ ...c, telefono: e.target.value })} /></Campo>
          <Campo id="c-email" etiqueta="Email"><Input id="c-email" type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Campo>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button type="submit" form="form-contacto" disabled={enCurso}>{contacto ? "Guardar" : "Añadir"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
