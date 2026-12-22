"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Autocompletar } from "@/components/autocompletar";
import { Cabecera } from "@/components/cabecera";
import { Campo, claseSelect } from "@/components/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CamposMaterial, columnasMaterial } from "@/components/campos-material";
import { completarTexto, SIN_MATERIAL, type Cantidades } from "@/lib/material";
import { useAgenda } from "@/hooks/use-agenda";
import { nombreDe, useListas } from "@/hooks/use-listas";
import { crearClienteNavegador } from "@/lib/supabase/client";
import { uno } from "@/lib/datos/tipos";
import { crearDocumento, estadoSharePoint } from "@/lib/documentos";
import {
  clientesConEseNombre, eventosAbiertos, personasGuardadas, sugerenciasDeClientes, sugerenciasDePersonas, textoActividad,
  contactoQueFalta, type EventoAbierto,
} from "@/lib/agenda";
import { leerFechaAprox, textoFechaEvento, type PrecisionFecha } from "@/lib/negocio";
import { cn } from "@/lib/utils";

type ContactoForm = { nombre: string; rol: string; telefono: string; email: string };
type ClienteExistente = { id: string; nombre: string; tipo_cliente: string | null };
// Lo que se copia de otro presupuesto cuando el nuevo es otra opción del mismo evento
type DatosEvento = {
  tipoEvento: string; precision: PrecisionFecha; fecha: string; mes: string; fechaFin: string;
  ubicacion: string; provincia: string; intermediarioId: string; comision: string;
};

const contactoVacio = (): ContactoForm => ({ nombre: "", rol: "", telefono: "", email: "" });
const conAlgo = (c: ContactoForm) => Boolean(c.nombre.trim() || c.telefono.trim() || c.email.trim());

type Props = { nombreUsuario: string; leadId?: string; duplicarId?: string; opcionDeId?: string; clienteId?: string };

export function FormularioPresupuesto({ nombreUsuario, leadId, duplicarId, opcionDeId, clienteId }: Props) {
  const router = useRouter();
  const listas = useListas();
  const { agenda, error: errorAgenda } = useAgenda();

  const [clienteNombre, setClienteNombre] = useState("");
  const [cliente, setCliente] = useState<ClienteExistente | null>(null);
  // «Se llama igual que un cliente guardado, pero es otra persona»
  const [esOtro, setEsOtro] = useState(false);
  const [oportunidadId, setOportunidadId] = useState<string | null>(null);
  // Respuesta a «¿es otra opción de un evento que ya le has presupuestado?»
  const [esOpcion, setEsOpcion] = useState<"" | "si" | "no">("");
  // Lo que había escrito antes de contestar que sí (vuelve si se cambia de idea) y el tipo de antes de elegir cliente
  const [antesDeOpcion, setAntesDeOpcion] = useState<DatosEvento | null>(null);
  const [tipoAntes, setTipoAntes] = useState<string | null>(null);
  const [opcionNombre, setOpcionNombre] = useState("");
  const [tipoCliente, setTipoCliente] = useState("particular");
  const [contactos, setContactos] = useState<ContactoForm[]>([contactoVacio()]);
  const [tipoEvento, setTipoEvento] = useState("boda");
  const [intermediarioId, setIntermediarioId] = useState("");
  const [comision, setComision] = useState("");
  const [precision, setPrecision] = useState<PrecisionFecha>("dia");
  const [fecha, setFecha] = useState("");
  const [mes, setMes] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [provincia, setProvincia] = useState("");
  const [material, setMaterial] = useState("");
  const [cantidades, setCantidades] = useState<Cantidades>(SIN_MATERIAL);
  const [comercialId, setComercialId] = useState("");
  const [reserva, setReserva] = useState<string | null>(null);
  const [plantilla, setPlantilla] = useState<"carpadiem" | "neutra">("carpadiem");
  const [guardando, setGuardando] = useState(false);
  const [origen, setOrigen] = useState<string | null>(null);

  // Comercial por defecto: el que se llama como el usuario (mientras no se elija otro)
  const comercialPropio = listas.comerciales.find((c) => c.nombre.toLowerCase() === nombreUsuario.split(" ")[0].toLowerCase());
  const comercialMostrado = comercialId || comercialPropio?.id || "";

  // % de reserva por defecto según el tipo de cliente (si no se ha tocado a mano)
  const reservaPorDefecto = listas.tiposCliente.find((t) => t.codigo === tipoCliente)?.reserva_pct ?? null;
  const reservaMostrada = reserva ?? (reservaPorDefecto !== null ? String(reservaPorDefecto) : "");

  // La agenda: clientes y personas ya guardados, para no volver a escribirlos
  const guardado = useMemo(() => (cliente ? agenda.clientes.find((c) => c.id === cliente.id) ?? null : null), [agenda.clientes, cliente]);
  const sugClientes = useMemo(
    () => sugerenciasDeClientes(agenda.clientes, (c) => nombreDe(listas.tiposCliente, c)),
    [agenda.clientes, listas.tiposCliente],
  );
  const personas = useMemo(() => personasGuardadas(agenda), [agenda]);
  const sugPersonas = useMemo(
    // Los contactos del propio cliente ya se ven arriba: aquí, los de los demás
    () => sugerenciasDePersonas(personas.filter((p) => !cliente || p.clienteId !== cliente.id), (r) => nombreDe(listas.rolesContacto, r)),
    [personas, cliente, listas.rolesContacto],
  );
  // Un cliente guardado que se llama exactamente igual que lo escrito
  const repetidos = useMemo(() => (cliente ? [] : clientesConEseNombre(agenda.clientes, clienteNombre)), [agenda.clientes, cliente, clienteNombre]);
  // Eventos de este cliente con presupuestos todavía sin respuesta: el nuevo puede ser otra opción
  const abiertos = useMemo(() => (opcionDeId ? [] : eventosAbiertos(guardado)), [guardado, opcionDeId]);

  function elegirCliente(c: ClienteExistente) {
    setCliente({ id: c.id, nombre: c.nombre, tipo_cliente: c.tipo_cliente });
    setClienteNombre(c.nombre);
    setTipoAntes(tipoCliente);
    if (c.tipo_cliente) setTipoCliente(c.tipo_cliente);
    // Sus contactos ya están guardados: solo se quedan los que se hayan escrito aquí
    setContactos((cs) => cs.filter(conAlgo));
    setOportunidadId(null);
    setEsOpcion("");
    setAntesDeOpcion(null);
    setEsOtro(false);
  }

  function ponerEvento(d: DatosEvento) {
    setTipoEvento(d.tipoEvento);
    setPrecision(d.precision);
    setFecha(d.fecha);
    setMes(d.mes);
    setFechaFin(d.fechaFin);
    setUbicacion(d.ubicacion);
    setProvincia(d.provincia);
    setIntermediarioId(d.intermediarioId);
    setComision(d.comision);
  }

  // Otra opción del mismo evento: misma oportunidad (misma carpeta), misma fecha y mismo lugar
  function elegirOpcion(g: EventoAbierto) {
    const p = g.presupuestos[0];
    if (esOpcion !== "si") setAntesDeOpcion({ tipoEvento, precision, fecha, mes, fechaFin, ubicacion, provincia, intermediarioId, comision });
    setEsOpcion("si");
    setOportunidadId(g.oportunidad_id);
    ponerEvento({
      tipoEvento: p.tipo_evento ?? tipoEvento,
      precision: p.fecha_precision,
      fecha: p.fecha_precision === "dia" ? p.fecha_evento ?? "" : "",
      mes: p.fecha_precision === "mes" ? (p.fecha_evento ?? "").slice(0, 7) : "",
      fechaFin: p.fecha_fin ?? "",
      ubicacion: p.ubicacion ?? "",
      provincia: p.provincia ?? "",
      intermediarioId: p.intermediario_id ?? "",
      comision: p.comision_pct !== null ? String(p.comision_pct) : "",
    });
  }

  // «No, es otro evento» (o se cambia de cliente): vuelve lo que había antes de copiar del otro presupuesto
  function dejarOpcion() {
    setOportunidadId(null);
    if (antesDeOpcion) ponerEvento(antesDeOpcion);
    setAntesDeOpcion(null);
  }

  function quitarCliente() {
    setCliente(null);
    setEsOpcion("");
    dejarOpcion();
    if (tipoAntes !== null) setTipoCliente(tipoAntes);
    setTipoAntes(null);
    setContactos((cs) => (cs.length ? cs : [contactoVacio()]));
  }

  // Rellenar desde un lead, un presupuesto a duplicar, como otra opción o para un cliente de la agenda
  useEffect(() => {
    const sb = crearClienteNavegador();
    if (leadId) {
      void (async () => {
        const { data: l } = await sb.from("leads").select("*").eq("id", leadId).maybeSingle();
        if (!l) return;
        // Lo que no tiene campo propio se ve en el subtítulo para no perderlo
        const extra = [l.fecha_evento_aprox && `fecha aprox.: ${l.fecha_evento_aprox}`, l.comentarios].filter(Boolean).join(" · ");
        setOrigen(`Desde el lead de ${l.cliente_nombre}${extra ? ` — ${extra}` : ""}`);
        setClienteNombre(l.cliente_nombre ?? "");
        const f = leerFechaAprox(l.fecha_evento_aprox ?? "");
        if (f) {
          setPrecision(f.precision);
          if (f.precision === "dia") setFecha(f.fecha);
          else setMes(f.fecha.slice(0, 7));
        }
        if (l.tipo_cliente) setTipoCliente(l.tipo_cliente);
        if (l.comercial_id) setComercialId(l.comercial_id);
        const delLead: ContactoForm = { nombre: l.contacto_nombre ?? l.cliente_nombre ?? "", rol: "", telefono: l.telefono ?? "", email: l.email ?? "" };
        setContactos([delLead]);
        setUbicacion(l.lugar_aprox ?? "");
        setMaterial(l.que_pide ?? "");
        // Si el lead ya tiene cliente, se usa el mismo (no se duplica), y a quien ya está entre sus contactos no se le repite
        if (!l.cliente_id) return;
        const [{ data: c }, { data: guardados }] = await Promise.all([
          sb.from("clientes").select("id, nombre, tipo_cliente").eq("id", l.cliente_id).is("deleted_at", null).maybeSingle(),
          sb.from("contactos").select("nombre, telefono, email").eq("cliente_id", l.cliente_id).is("deleted_at", null),
        ]);
        if (!c) return;
        setCliente(c as ClienteExistente);
        setClienteNombre(c.nombre);
        if (c.tipo_cliente) setTipoCliente(c.tipo_cliente);
        // Solo queda la fila si trae algo que no teníamos (un teléfono o un email nuevos, u otra persona)
        const falta = contactoQueFalta(guardados ?? [], delLead);
        setContactos(falta ? [falta] : []);
      })();
    }
    if (clienteId && !leadId && !opcionDeId) {
      sb.from("clientes").select("id, nombre, tipo_cliente").eq("id", clienteId).is("deleted_at", null).maybeSingle().then(({ data: c }) => {
        if (!c) return;
        setCliente(c as ClienteExistente);
        setClienteNombre(c.nombre);
        if (c.tipo_cliente) setTipoCliente(c.tipo_cliente);
        setContactos((cs) => cs.filter(conAlgo));
      });
    }
    const copiarDe = duplicarId ?? opcionDeId;
    if (copiarDe) {
      sb.from("presupuestos").select("*, cliente:clientes(id, nombre, tipo_cliente)").eq("id", copiarDe).maybeSingle().then(({ data: p }) => {
        if (!p) return;
        setTipoEvento(p.tipo_evento ?? "boda");
        setMaterial(p.material ?? "");
        setPlantilla(p.plantilla);
        if (p.reserva_pct !== null) setReserva(String(p.reserva_pct));
        if (opcionDeId) {
          // Otra opción: mismo cliente, misma oportunidad, misma fecha y lugar
          const c = uno(p.cliente) as ClienteExistente | null;
          setOrigen(`Nueva opción para ${c?.nombre} (como ${p.codigo})`);
          setCliente(c);
          setClienteNombre(c?.nombre ?? "");
          if (c?.tipo_cliente) setTipoCliente(c.tipo_cliente);
          setOportunidadId(p.oportunidad_id);
          setContactos([]);
          setPrecision(p.fecha_precision);
          if (p.fecha_precision === "dia") setFecha(p.fecha_evento ?? "");
          if (p.fecha_precision === "mes") setMes((p.fecha_evento ?? "").slice(0, 7));
          setFechaFin(p.fecha_fin ?? "");
          setUbicacion(p.ubicacion ?? "");
          setProvincia(p.provincia ?? "");
          setIntermediarioId(p.intermediario_id ?? "");
          setComision(p.comision_pct !== null ? String(p.comision_pct) : "");
        } else {
          setOrigen(`Duplicado de ${p.codigo} para otro cliente`);
          setProvincia(p.provincia ?? "");
        }
      });
    }
  }, [leadId, duplicarId, opcionDeId, clienteId]);

  const intermediario = useMemo(() => listas.intermediarios.find((i) => i.id === intermediarioId), [listas.intermediarios, intermediarioId]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!cliente && !clienteNombre.trim()) {
      toast.error("Falta el cliente");
      return;
    }
    if (!cliente && repetidos.length > 0 && !esOtro) {
      toast.error(`Ya hay un cliente guardado que se llama ${repetidos[0].nombre}: dime arriba si es el mismo o es otro`);
      return;
    }
    const fechaEvento = precision === "dia" ? fecha : precision === "mes" && mes ? `${mes}-01` : "";
    if (precision !== "por_definir" && !fechaEvento) {
      toast.error(precision === "dia" ? "Falta la fecha del evento" : "Falta el mes del evento");
      return;
    }
    // El evento del que iba a ser otra opción ya tiene respuesta (alguien lo ha aceptado o rechazado mientras tanto)
    if (esOpcion === "si" && guardado && !abiertos.some((g) => g.oportunidad_id === oportunidadId)) {
      setEsOpcion("");
      setOportunidadId(null);
      setAntesDeOpcion(null);
      toast.error("El presupuesto del que iba a ser otra opción ya tiene respuesta. Si sigues, se creará como un presupuesto aparte: revisa los datos y vuelve a pulsar «Crear presupuesto»", { duration: 15000 });
      return;
    }
    // Un contacto con teléfono o email pero sin nombre es el propio cliente
    const nombreContacto = cliente?.nombre ?? clienteNombre.trim();
    setGuardando(true);
    const { data, error } = await crearClienteNavegador().rpc("crear_presupuesto", {
      p: {
        cliente_id: cliente?.id ?? "",
        cliente_nombre: clienteNombre.trim(),
        tipo_cliente: tipoCliente,
        contactos: contactos.filter(conAlgo).map((c) => ({ ...c, nombre: c.nombre.trim() || nombreContacto })),
        oportunidad_id: oportunidadId ?? "",
        opcion_nombre: opcionNombre.trim(),
        lead_id: leadId ?? "",
        tipo_evento: tipoEvento,
        intermediario_id: intermediarioId,
        comision_pct: comision,
        fecha_precision: precision,
        fecha_evento: fechaEvento,
        fecha_fin: precision === "dia" ? fechaFin : "",
        ubicacion,
        provincia,
        material: completarTexto(material, cantidades),
        comercial_id: comercialMostrado,
        reserva_pct: reservaMostrada,
        plantilla,
      },
    });
    if (error || !data) {
      setGuardando(false);
      toast.error(`No se pudo crear: ${error?.message ?? "error desconocido"}`);
      return;
    }
    // Desde aquí el botón sigue desactivado hasta salir de la pantalla: otro clic crearía un segundo presupuesto
    const creado = data as { id: string; codigo: string };
    try {
      await crearClienteNavegador().from("presupuestos").update(columnasMaterial(cantidades)).eq("id", creado.id);
      toast.success(`${creado.codigo} creado ✓`);

      // Carpeta + Word en SharePoint (si falla, el presupuesto ya está creado y se puede reintentar)
      const sp = await estadoSharePoint().catch(() => null);
      if (sp?.configurado) {
        const id = toast.loading("Creando la carpeta y el Word…");
        const doc = await crearDocumento(creado.id, duplicarId).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "no se pudo conectar" }));
        if (doc.ok) {
          toast.success(`${doc.nombre} creado ✓ · abriendo Word…`, { id });
          if (doc.aviso) toast.warning(doc.aviso, { duration: 20000 });
          window.location.href = doc.escritorio;
        } else {
          toast.error(`El presupuesto está creado, pero el Word no: ${doc.error}`, { id });
        }
      }
    } finally {
      router.push(`/presupuestos/${creado.id}`);
    }
  }

  const cambiarContacto = (i: number, campo: keyof ContactoForm, valor: string) =>
    setContactos(contactos.map((c, j) => (j === i ? { ...c, [campo]: valor } : c)));

  // Una persona de la agenda: se rellenan su rol, su teléfono y su email
  function elegirPersona(i: number, clave: string) {
    const p = personas.find((x) => x.clave === clave);
    if (!p) return;
    const rol = p.rol && listas.rolesContacto.some((r) => r.codigo === p.rol) ? p.rol : null;
    // Lo que esa persona no tenga guardado se queda como estaba escrito
    setContactos(contactos.map((c, j) => (j === i
      ? { nombre: p.nombre, rol: rol ?? c.rol, telefono: p.telefono ?? c.telefono, email: p.email ?? c.email }
      : c)));
  }

  const textoPresupuesto = (g: EventoAbierto) => {
    const p = g.presupuestos[0];
    return [
      textoFechaEvento(p.fecha_precision, p.fecha_evento, p.fecha_fin),
      [p.ubicacion, p.provincia].filter(Boolean).join(", "),
      g.presupuestos.length === 1 ? p.material : null,
    ].filter(Boolean).join(" · ");
  };

  return (
    <form onSubmit={guardar} className="max-w-3xl">
      <Cabecera titulo="Nuevo presupuesto" subtitulo={origen ?? "El número se asigna al guardar"} />

      <div className="grid gap-6">
        {errorAgenda && (
          <p role="alert" className="text-sm text-destructive">
            No he podido cargar los clientes guardados ({errorAgenda}): no saldrán sugerencias. Recarga la página antes de dar de alta un cliente que ya exista.
          </p>
        )}
        <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
          <h2 className="text-[15px] font-semibold sm:col-span-2">Cliente</h2>
          <Campo id="cliente" etiqueta="Cliente" className="sm:col-span-2">
            {cliente ? (
              <div className="flex min-h-8 items-center gap-2 rounded-lg border bg-muted px-2.5 py-1 text-sm">
                <span className="min-w-0 flex-1">
                  {cliente.nombre}{" "}
                  <span className="text-muted-foreground">
                    · cliente guardado{guardado && textoActividad(guardado) ? ` · ${textoActividad(guardado)}` : ""}
                  </span>
                </span>
                {!opcionDeId && (
                  <button type="button" aria-label="Cambiar cliente" onClick={quitarCliente}>
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            ) : (
              <>
                <Autocompletar id="cliente" required autoFocus={!leadId && !clienteId} minimo={2} preseleccionar={false} placeholder="Nombre y apellidos o empresa"
                  valor={clienteNombre} sugerencias={sugClientes}
                  onTexto={(t) => { setClienteNombre(t); setEsOtro(false); }}
                  onElegir={(s) => { const c = agenda.clientes.find((x) => x.id === s.id); if (c) elegirCliente(c); }} />
                {repetidos.length > 0 && !esOtro ? (
                  <div role="alert" className="rounded-lg border border-[#F3DFB8] bg-[#FDF3E1] p-2.5 text-[13px] text-[#5C3D07]">
                    <p>Ya tienes guardado un cliente que se llama así. ¿Es el mismo?</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {repetidos.map((r) => (
                        <Button key={r.id} type="button" size="sm" onClick={() => elegirCliente(r)}>
                          Sí, usar {r.nombre}{r.presupuestos.length ? ` (${r.presupuestos.map((p) => p.codigo).join(", ")})` : ""}
                        </Button>
                      ))}
                      <Button type="button" size="sm" variant="outline" className="bg-card" onClick={() => setEsOtro(true)}>No, es otro cliente</Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Al escribir salen los clientes ya guardados (también por su teléfono o su email): elige uno y no tendrás que repetir sus datos.
                  </p>
                )}
              </>
            )}
          </Campo>
          <Campo id="tipo-cliente" etiqueta="Tipo de cliente">
            <select id="tipo-cliente" className={claseSelect} value={tipoCliente} disabled={Boolean(cliente?.tipo_cliente)}
              onChange={(e) => { setTipoCliente(e.target.value); setReserva(null); }}>
              {listas.tiposCliente.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="tipo-evento" etiqueta="Tipo de evento">
            <select id="tipo-evento" className={claseSelect} value={tipoEvento} onChange={(e) => setTipoEvento(e.target.value)}>
              {listas.tiposEvento.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
            </select>
          </Campo>

          {cliente && abiertos.length > 0 && (
            <fieldset className="grid gap-2 rounded-lg border p-3 sm:col-span-2">
              <legend className="px-1 text-sm font-medium">¿Es otra opción para un evento que ya le has presupuestado?</legend>
              {abiertos.map((g) => (
                <label key={g.oportunidad_id} className="flex items-start gap-2 text-sm">
                  <input type="radio" name="otra-opcion" required className="mt-1"
                    checked={esOpcion === "si" && oportunidadId === g.oportunidad_id} onChange={() => elegirOpcion(g)} />
                  <span>
                    Sí, otra opción de{" "}
                    <b className="font-semibold">{g.presupuestos.map((p) => (p.opcion_nombre ? `${p.codigo} (${p.opcion_nombre})` : p.codigo)).join(", ")}</b>
                    <span className="text-muted-foreground"> · {textoPresupuesto(g)}</span>
                  </span>
                </label>
              ))}
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="otra-opcion" required className="mt-1"
                  checked={esOpcion === "no"} onChange={() => { setEsOpcion("no"); dejarOpcion(); }} />
                <span>No, es otro evento</span>
              </label>
              <p className="text-xs text-muted-foreground">
                {esOpcion === "si"
                  ? "He copiado la fecha y el lugar del otro presupuesto. Las opciones comparten carpeta y, cuando el cliente acepta una, las demás pasan solas a «Descartada»."
                  : "Las opciones de un mismo evento comparten carpeta y, cuando el cliente acepta una, las demás pasan solas a «Descartada»."}
              </p>
            </fieldset>
          )}

          <div className="grid gap-3 sm:col-span-2">
            <div className="text-sm font-medium">Contactos</div>
            {cliente && guardado && guardado.contactos.length > 0 && (
              <div>
                <ul className="rounded-lg border bg-muted/40 px-3 text-sm">
                  {guardado.contactos.map((k) => (
                    <li key={k.id} className="border-t py-2 first:border-0">
                      <span className="font-medium">{k.nombre}</span>
                      {k.rol && <span className="text-muted-foreground"> · {nombreDe(listas.rolesContacto, k.rol)}</span>}
                      <span className="block break-words text-[13px] text-muted-foreground">{[k.telefono, k.email].filter(Boolean).join(" · ") || "Sin teléfono ni email"}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Ya están guardados: no hace falta volver a escribirlos. Para cambiarlos,{" "}
                  <Link href={`/clientes/${cliente.id}`} target="_blank">abre su ficha</Link>.
                </p>
              </div>
            )}
            {cliente && guardado && guardado.contactos.length === 0 && contactos.length === 0 && (
              <p className="text-[13px] text-muted-foreground">Este cliente todavía no tiene ningún contacto guardado: añade a la persona con la que habláis.</p>
            )}
            {contactos.map((c, i) => (
              <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1.3fr_1fr_1fr_1.3fr_auto]">
                <Autocompletar etiqueta="Nombre del contacto" placeholder="Nombre" minimo={2} preseleccionar={false} claseLista="sm:min-w-80"
                  valor={c.nombre} sugerencias={sugPersonas}
                  onTexto={(t) => cambiarContacto(i, "nombre", t)} onElegir={(s) => elegirPersona(i, s.id)} />
                <select aria-label="Rol" className={claseSelect} value={c.rol} onChange={(e) => cambiarContacto(i, "rol", e.target.value)}>
                  <option value="">Rol…</option>
                  {listas.rolesContacto.map((r) => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
                </select>
                <Input aria-label="Teléfono" type="tel" placeholder="Teléfono" value={c.telefono} onChange={(e) => cambiarContacto(i, "telefono", e.target.value)} />
                <Input aria-label="Email" type="email" placeholder="Email" value={c.email} onChange={(e) => cambiarContacto(i, "email", e.target.value)} />
                <Button type="button" variant="ghost" size="icon" aria-label="Quitar contacto" onClick={() => setContactos(contactos.filter((_, j) => j !== i))}>
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setContactos([...contactos, contactoVacio()])}>
              <Plus className="size-4" aria-hidden /> {cliente && guardado?.contactos.length ? "Añadir otro contacto" : "Añadir contacto"}
            </Button>
            {sugPersonas.length > 0 && contactos.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Al escribir el nombre salen las personas que ya están en la agenda (de otros clientes, intermediarios o leads): elige una y se rellenan sus datos.
              </p>
            )}
          </div>
        </section>

        <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
          <h2 className="text-[15px] font-semibold sm:col-span-2">Evento</h2>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Fecha del evento</legend>
            <div className="flex flex-wrap gap-1.5">
              {([["dia", "Fecha exacta"], ["mes", "Solo mes y año"], ["por_definir", "Por definir"]] as const).map(([valor, texto]) => (
                <button key={valor} type="button" aria-pressed={precision === valor} onClick={() => setPrecision(valor)}
                  className={cn("rounded-full border px-3 py-1 text-sm", precision === valor ? "border-foreground bg-foreground text-background" : "bg-background")}>
                  {texto}
                </button>
              ))}
            </div>
          </fieldset>
          {precision === "dia" && (
            <>
              <Campo id="fecha" etiqueta="Fecha">
                <Input id="fecha" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </Campo>
              <Campo id="fecha-fin" etiqueta="Fecha de fin (si dura varios días)">
                <Input id="fecha-fin" type="date" min={fecha} value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
              </Campo>
            </>
          )}
          {precision === "mes" && (
            <Campo id="mes" etiqueta="Mes previsto">
              <Input id="mes" type="month" required value={mes} onChange={(e) => setMes(e.target.value)} />
            </Campo>
          )}
          <Campo id="ubicacion" etiqueta="Ubicación">
            <Input id="ubicacion" placeholder="Finca, dirección o pueblo" value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} />
          </Campo>
          <Campo id="provincia" etiqueta="Provincia">
            <Input id="provincia" value={provincia} onChange={(e) => setProvincia(e.target.value)} />
          </Campo>
          <Campo id="material" etiqueta="Descripción breve del material" className="sm:col-span-2">
            <Textarea id="material" rows={2} placeholder="2 beduinas 12x15 + tarima 72 m²" value={material} onChange={(e) => setMaterial(e.target.value)} />
          </Campo>
          <CamposMaterial material={material} valor={cantidades} cambiar={setCantidades}
            fechas={{ precision, inicio: precision === "dia" ? fecha || null : precision === "mes" && mes ? `${mes}-01` : null, fin: precision === "dia" ? fechaFin || null : null }} />
          <Campo id="opcion-nombre" etiqueta="Nombre de esta opción (opcional)" className="sm:col-span-2">
            <Input id="opcion-nombre" maxLength={40} placeholder="Plan A, Plan B, Con tarima…" value={opcionNombre} onChange={(e) => setOpcionNombre(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              Solo si al cliente le das varias opciones: sale junto al número del presupuesto y en el nombre del Word y del PDF.
            </p>
          </Campo>
        </section>

        <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
          <h2 className="text-[15px] font-semibold sm:col-span-2">Venta</h2>
          <Campo id="comercial" etiqueta="Comercial">
            <select id="comercial" className={claseSelect} value={comercialMostrado} onChange={(e) => setComercialId(e.target.value)}>
              <option value="">—</option>
              {listas.comerciales.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="reserva" etiqueta="% de reserva">
            <Input id="reserva" type="number" inputMode="decimal" min={0} max={100} step="1" value={reservaMostrada}
              placeholder={reservaPorDefecto === null ? "Sin valor por defecto" : undefined}
              onChange={(e) => setReserva(e.target.value)} />
          </Campo>
          <Campo id="intermediario" etiqueta="Intermediario (opcional)">
            <select id="intermediario" className={claseSelect} value={intermediarioId}
              onChange={(e) => {
                setIntermediarioId(e.target.value);
                const i = listas.intermediarios.find((x) => x.id === e.target.value);
                setComision(i?.comision_pct != null ? String(i.comision_pct) : "");
              }}>
              <option value="">Ninguno</option>
              {listas.intermediarios.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </select>
          </Campo>
          <Campo id="comision" etiqueta="Comisión %">
            <Input id="comision" type="number" inputMode="decimal" min={0} max={100} step="0.5" disabled={!intermediario}
              value={comision} onChange={(e) => setComision(e.target.value)} />
          </Campo>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Plantilla</legend>
            <div className="flex gap-1.5">
              {([["carpadiem", "Carpa Diem"], ["neutra", "Neutra"]] as const).map(([valor, texto]) => (
                <button key={valor} type="button" aria-pressed={plantilla === valor} onClick={() => setPlantilla(valor)}
                  className={cn("rounded-full border px-3 py-1 text-sm", plantilla === valor ? "border-foreground bg-foreground text-background" : "bg-background")}>
                  {texto}
                </button>
              ))}
            </div>
          </fieldset>
        </section>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" render={<Link href="/presupuestos" />}>Cancelar</Button>
          <Button type="submit" size="lg" disabled={guardando}>{guardando ? "Creando…" : "Crear presupuesto"}</Button>
        </div>
      </div>
    </form>
  );
}
