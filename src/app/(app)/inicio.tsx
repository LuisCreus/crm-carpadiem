"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronRight, Mail, Phone, X } from "lucide-react";
import { Etiqueta, CLASE_CONFIRMADO, CLASE_SEGURO } from "@/components/etiqueta-estado";
import { Button } from "@/components/ui/button";
import { useTablaEnVivo } from "@/hooks/use-tabla-en-vivo";
import { nombreDe, useListas } from "@/hooks/use-listas";
import { uno } from "@/lib/datos/tipos";
import { formatoEuros, formatoFecha, hoyMadrid } from "@/lib/formato";
import { MESES, type EstadoPresupuesto, type PrecisionFecha } from "@/lib/negocio";
import { crearClienteNavegador } from "@/lib/supabase/client";
import { leerTodo } from "@/lib/supabase/leer-todo";
import { agruparAvisos, calcularAvisos, numerosPeriodo, reservas, type Aviso, type TipoAviso } from "@/lib/operativa";
import { cn } from "@/lib/utils";

const TIPOS: Record<TipoAviso, { texto: string; clase: string }> = {
  seguimiento: { texto: "Seguimiento", clase: "bg-[#EEF4F7] text-[#2F5D70]" },
  accion_lead: { texto: "Lead", clase: "bg-[#EEF4F7] text-[#2F5D70]" },
  reunion: { texto: "Reunión", clase: "bg-[#E8F4EC] text-[#25683D]" },
  lead_parado: { texto: "Lead sin avances", clase: "bg-[#FDF3E1] text-[#8A5A0B]" },
  montaje: { texto: "Montaje", clase: "bg-[#FDEDEC] text-[#B0302A]" },
  desmontaje: { texto: "Desmontaje", clase: "bg-[#F2F1EE] text-[#4B4B48]" },
  seguro: { texto: "Seguro de lluvia", clase: "bg-[#FDF3E1] text-[#8A5A0B]" },
  cobro: { texto: "Cobro", clase: "bg-[#F2F1EE] text-[#4B4B48]" },
  factura: { texto: "Factura", clase: "bg-[#FDF3E1] text-[#8A5A0B]" },
  factura_cobro: { texto: "Factura sin cobrar", clase: "bg-[#FDEDEC] text-[#B0302A]" },
  pago: { texto: "Pago a proveedor", clase: "bg-[#EEF4F7] text-[#2F5D70]" },
};

type Datos = {
  avisos: Aviso[];
  ocultos: string[]; // claves de los avisos que alguien ha quitado
  proximos: { id: string; cliente: string; tipo: string | null; material: string | null; lugar: string; fecha: string; precision: PrecisionFecha; modalidad: "confirmado" | "seguro" }[];
  presupuestos: { estado: EstadoPresupuesto; enviado_at: string | null; importe: number | null; reserva_pct: number | null; cobrado: number }[];
  telefonos: Record<string, { tel: string | null; email: string | null }>;
};

// Qué grupos de avisos están desplegados: se recuerda en este dispositivo
const GRUPOS_ABIERTOS = "inicio-grupos-abiertos";
function leerAbiertos(): Record<string, boolean> {
  try {
    return JSON.parse(window.localStorage.getItem(GRUPOS_ABIERTOS) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

function FilaAviso({ a, hoy, contacto, acciones, final, apagado }: {
  a: Aviso; hoy: string; contacto?: { tel: string | null; email: string | null }; acciones?: ReactNode; final?: ReactNode; apagado?: boolean;
}) {
  return (
    <li className={cn("flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t px-5 py-3", apagado && "opacity-70")}>
      <Etiqueta className={TIPOS[a.tipo].clase}>{TIPOS[a.tipo].texto}</Etiqueta>
      <Link href={a.href} className="min-w-0 flex-1 basis-48">
        <div className="text-sm font-medium text-foreground">{a.titulo}</div>
        <div className="text-[13px] text-muted-foreground">{a.detalle}</div>
      </Link>
      <span className={cn("text-[13px] whitespace-nowrap", a.urgente && !apagado ? "font-medium text-[#B0302A]" : "text-muted-foreground")}>
        {a.fecha === hoy ? "Hoy" : formatoFecha(a.fecha)}
      </span>
      <span className="flex items-center">
        {acciones}
        {contacto?.tel && <Button variant="ghost" size="icon-sm" aria-label={`Llamar a ${a.titulo}`} render={<a href={`tel:${contacto.tel}`} />}><Phone className="size-3.5" aria-hidden /></Button>}
        {contacto?.email && <Button variant="ghost" size="icon-sm" aria-label={`Escribir a ${a.titulo}`} render={<a href={`mailto:${contacto.email}`} />}><Mail className="size-3.5" aria-hidden /></Button>}
        {final}
      </span>
    </li>
  );
}

export function Inicio() {
  const listas = useListas();
  const hoy = hoyMadrid();
  const [periodo, setPeriodo] = useState<"mes" | "anio">("mes");
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>(leerAbiertos);
  const [verQuitados, setVerQuitados] = useState(false);

  function alternar(grupo: string) {
    const nuevo = { ...abiertos, [grupo]: !abiertos[grupo] };
    setAbiertos(nuevo);
    try {
      window.localStorage.setItem(GRUPOS_ABIERTOS, JSON.stringify(nuevo));
    } catch {
      // Sin almacenamiento (ventana privada): simplemente no se recuerda
    }
  }

  // El lead sigue vivo: el recordatorio vuelve a salir dentro de una semana si no cambia nada
  async function leadSigue(id: string) {
    const { error } = await crearClienteNavegador().from("leads").update({ seguimiento_desde: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message);
    else toast.success("Anotado ✓ · Te lo recuerdo en una semana si no avanza");
  }

  // El recordatorio vuelve a salir dentro de una semana si el presupuesto sigue igual
  async function seguimientoHecho(id: string) {
    const { error } = await crearClienteNavegador().from("presupuestos").update({ seguimiento_desde: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message);
    else toast.success("Anotado ✓ · Te lo recuerdo en una semana si no cambia");
  }

  const { datos, cargando, error, recargar } = useTablaEnVivo<Datos>(
    ["presupuestos", "eventos", "cobros", "leads", "clientes", "ajustes", "facturas", "facturas_recibidas", "avisos_ocultos"],
    async (sb) => {
      const [pr, ev, co, le, aj, fa, ga, ocultos] = await Promise.all([
        sb.from("presupuestos").select("id, codigo, anio, estado, enviado_at, seguimiento_desde, importe, reserva_pct, cliente_id, cliente:clientes(nombre)").is("deleted_at", null),
        sb.from("eventos").select("id, presupuesto_id, cliente_id, estado, modalidad, fecha_precision, fecha_inicio, fecha_fin, montaje_inicio, desmontaje_inicio, importe, ubicacion, provincia, material, tipo_evento, es_larga_duracion, cuota_mensual, cuotas, cliente:clientes(nombre)")
          .is("deleted_at", null),
        sb.from("cobros").select("presupuesto_id, importe").is("deleted_at", null),
        sb.from("leads").select("id, cliente_nombre, contacto_nombre, estado, proxima_accion_fecha, proxima_accion_texto, reunion_at, seguimiento_desde").is("deleted_at", null),
        sb.from("ajustes").select("dias_seguimiento, dias_limite_seguro, dias_aviso_seguro, dias_aviso_resto, dias_aviso_cobro_factura, dias_aviso_pago").maybeSingle(),
        // Las pagadas solo hacen falta para contar las mensualidades ya facturadas
        sb.from("facturas").select("id, evento_id, tipo, estado, importe, codigo, fecha_emision, correo_preparado_at, fact_nombre").is("deleted_at", null).or("estado.neq.pagada,tipo.eq.mensualidad"),
        sb.from("facturas_recibidas").select("id, total, vencimiento, estado, proveedor:proveedores(nombre)").is("deleted_at", null).eq("estado", "pendiente"),
        // Avisos quitados: si no se pueden leer, se enseñan todos los avisos (mejor de más que de menos)
        leerTodo<{ clave: string }>((desde, hasta) => sb.from("avisos_ocultos").select("clave").order("clave").range(desde, hasta))
          .then((filas) => filas.map((f) => f.clave), () => [] as string[]),
      ]);
      const fallo = [pr, ev, co, le, aj, fa, ga].find((r) => r.error);
      if (fallo?.error) throw new Error(fallo.error.message);
      const cobrado = new Map<string, number>();
      for (const c of co.data ?? []) cobrado.set(c.presupuesto_id, (cobrado.get(c.presupuesto_id) ?? 0) + Number(c.importe));
      const presupuestos = (pr.data ?? []).map((p) => ({
        ...p, importe: p.importe !== null ? Number(p.importe) : null, reserva_pct: p.reserva_pct !== null ? Number(p.reserva_pct) : null,
        cobrado: cobrado.get(p.id) ?? 0, cliente: uno(p.cliente)?.nombre ?? "",
      }));
      const eventos = (ev.data ?? []).map((e) => ({
        ...e, cliente: uno(e.cliente)?.nombre ?? "", importe: e.importe !== null ? Number(e.importe) : null,
        cobrado: e.presupuesto_id ? cobrado.get(e.presupuesto_id) ?? 0 : 0,
        cuota_mensual: e.cuota_mensual !== null ? Number(e.cuota_mensual) : null,
      }));
      const facturas = (fa.data ?? []).map((f) => ({ ...f, importe: Number(f.importe) }));
      const gastos = (ga.data ?? []).map((g) => ({ ...g, total: Number(g.total), proveedor: (uno(g.proveedor) as { nombre: string } | null)?.nombre ?? "Proveedor" }));
      const avisos = calcularAvisos(hoy, { presupuestos, eventos, leads: le.data ?? [], facturas, gastos }, {
        diasSeguimiento: aj.data?.dias_seguimiento ?? 7, diasLimiteSeguro: aj.data?.dias_limite_seguro ?? 10, diasAvisoSeguro: aj.data?.dias_aviso_seguro ?? 3,
        diasAvisoResto: aj.data?.dias_aviso_resto ?? 7, diasAvisoCobroFactura: aj.data?.dias_aviso_cobro_factura ?? 15, diasAvisoPago: aj.data?.dias_aviso_pago ?? 3,
      });
      const proximos = eventos
        .filter((e) => e.estado === "activo" && e.fecha_inicio && (e.fecha_fin ?? e.fecha_inicio) >= hoy)
        .sort((a, b) => a.fecha_inicio!.localeCompare(b.fecha_inicio!))
        .slice(0, 6)
        .map((e) => ({
          id: e.id, cliente: e.cliente, tipo: e.tipo_evento, material: e.material, fecha: e.fecha_inicio!, precision: e.fecha_precision,
          lugar: [e.ubicacion, e.provincia].filter(Boolean).join(", "), modalidad: e.modalidad,
        }));
      // Teléfono y email para llamar o escribir desde el aviso
      // Solo los clientes que salen en los avisos (no todos: la consulta sería enorme)
      const enAvisos = new Set(avisos.map((a) => a.href));
      const clientes = [...new Set([
        ...presupuestos.filter((p) => enAvisos.has(`/presupuestos/${p.id}`)).map((p) => p.cliente_id),
        ...eventos.filter((e) => enAvisos.has(`/eventos/${e.id}`)).map((e) => e.cliente_id),
      ])];
      const { data: contactos } = clientes.length
        ? await sb.from("contactos").select("cliente_id, telefono, email").in("cliente_id", clientes).is("deleted_at", null).order("orden")
        : { data: [] };
      const porCliente: Record<string, { tel: string | null; email: string | null }> = {};
      for (const c of contactos ?? []) porCliente[c.cliente_id] ??= { tel: c.telefono, email: c.email };
      const telefonos: Datos["telefonos"] = {};
      for (const p of presupuestos) telefonos[`/presupuestos/${p.id}`] = porCliente[p.cliente_id];
      for (const e of eventos) telefonos[`/eventos/${e.id}`] = porCliente[e.cliente_id];
      return [{ avisos, ocultos, proximos, presupuestos, telefonos }];
    },
  );

  const d = datos[0];
  // Los avisos quitados no salen (los ve todo el equipo igual); el resto, por categorías
  const quitadas = new Set(d?.ocultos ?? []);
  const visibles = (d?.avisos ?? []).filter((a) => !quitadas.has(a.clave));
  const quitados = (d?.avisos ?? []).filter((a) => quitadas.has(a.clave));
  const grupos = agruparAvisos(visibles);

  async function recuperar(claveAviso: string) {
    const { error } = await crearClienteNavegador().from("avisos_ocultos").delete().eq("clave", claveAviso);
    if (error) return void toast.error(error.message);
    void recargar();
  }

  // Quitar un aviso: deja de salir para todos. Vuelve solo si la situación cambia (otra fecha, otro seguimiento…)
  async function quitar(a: Aviso) {
    const { error } = await crearClienteNavegador().from("avisos_ocultos").upsert({ clave: a.clave }, { onConflict: "clave", ignoreDuplicates: true });
    if (error) return void toast.error(error.message);
    toast.success("Aviso quitado ✓", { action: { label: "Deshacer", onClick: () => void recuperar(a.clave) } });
    void recargar();
  }

  // La próxima acción del lead ya está hecha: se borra y el lead cuenta como «con avances» desde hoy
  async function accionHecha(id: string) {
    const { error } = await crearClienteNavegador().from("leads")
      .update({ proxima_accion_fecha: null, proxima_accion_texto: null, seguimiento_desde: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message);
    else toast.success("Hecho ✓ · Te lo recuerdo en una semana si el lead no avanza");
  }

  const clave = periodo === "mes" ? hoy.slice(0, 7) : hoy.slice(0, 4);
  const numeros = d ? numerosPeriodo(d.presupuestos, clave) : null;
  const res = d ? reservas(d.presupuestos) : null;
  const nombreMes = MESES[Number(hoy.slice(5, 7)) - 1];

  return (
    <div className="grid gap-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className="rounded-xl border bg-card py-2" aria-labelledby="h-hoy">
          <h2 id="h-hoy" className="mx-5 mt-3 mb-2 text-[15px] font-semibold">
            Hoy y esta semana {visibles.length > 0 && <span className="ml-1 text-muted-foreground">({visibles.length})</span>}
          </h2>
          {cargando && <p className="px-5 py-4 text-sm text-muted-foreground">Cargando…</p>}
          {error && (
            <p role="alert" className="px-5 py-4 text-sm text-destructive">
              No se han podido cargar los avisos ({error}). <button type="button" className="underline" onClick={() => void recargar()}>Reintentar</button>
            </p>
          )}
          {d && visibles.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">Nada pendiente. ✓</p>}
          {grupos.map((g) => {
            const abierto = Boolean(abiertos[g.clave]);
            return (
              <div key={g.clave} className="border-t">
                <button type="button" aria-expanded={abierto} onClick={() => alternar(g.clave)}
                  className="flex w-full items-center gap-2.5 px-5 py-3 text-left hover:bg-muted/40">
                  <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", abierto && "rotate-90")} aria-hidden />
                  <span className="text-sm font-medium">{g.nombre}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{g.avisos.length}</span>
                  <span className="flex-1" />
                  {g.urgentes > 0 && (
                    <span className="text-[13px] font-medium text-[#B0302A]">{g.urgentes} {g.urgentes === 1 ? "urgente" : "urgentes"}</span>
                  )}
                </button>
                {abierto && (
                  <ul className="bg-muted/20">
                    {g.avisos.map((a) => (
                      <FilaAviso key={a.clave} a={a} hoy={hoy} contacto={d?.telefonos[a.href]}
                        acciones={
                          <>
                            {a.tipo === "lead_parado" && a.leadId && (
                              <Button variant="outline" size="sm" className="mr-1 bg-card" onClick={() => void leadSigue(a.leadId!)}>Seguimos en contacto</Button>
                            )}
                            {a.tipo === "accion_lead" && a.leadId && (
                              <Button variant="outline" size="sm" className="mr-1 bg-card" onClick={() => void accionHecha(a.leadId!)}>Hecho</Button>
                            )}
                            {a.tipo === "seguimiento" && a.presupuestoId && (
                              <Button variant="outline" size="sm" className="mr-1 bg-card" onClick={() => void seguimientoHecho(a.presupuestoId!)}>Ya le he escrito</Button>
                            )}
                          </>
                        }
                        final={
                          <Button variant="ghost" size="sm" title="Quitar este aviso (se puede recuperar en «Quitados»)" onClick={() => void quitar(a)}>
                            <X className="size-3.5" aria-hidden /> Quitar
                          </Button>
                        } />
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {quitados.length > 0 && (
            <div className="border-t">
              <button type="button" aria-expanded={verQuitados} onClick={() => setVerQuitados(!verQuitados)}
                className="flex w-full items-center gap-2.5 px-5 py-2.5 text-left text-[13px] text-muted-foreground hover:bg-muted/40">
                <ChevronRight className={cn("size-3.5 shrink-0 transition-transform", verQuitados && "rotate-90")} aria-hidden />
                Quitados ({quitados.length})
              </button>
              {verQuitados && (
                <ul>
                  {quitados.map((a) => (
                    <FilaAviso key={a.clave} a={a} hoy={hoy} apagado
                      final={<Button variant="outline" size="sm" onClick={() => void recuperar(a.clave)}>Recuperar</Button>} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="rounded-xl border bg-card py-2" aria-labelledby="h-prox">
          <div className="mx-5 mt-3 mb-2 flex items-baseline">
            <h2 id="h-prox" className="flex-1 text-[15px] font-semibold">Próximos eventos</h2>
            <Link href="/planificacion" className="text-[13px]">Ver planificación</Link>
          </div>
          {d && d.proximos.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">No hay eventos próximos.</p>}
          <ul>
            {d?.proximos.map((e) => {
              const [, mes, dia] = e.fecha.split("-");
              return (
                <li key={e.id}>
                  <Link href={`/eventos/${e.id}`} className="flex items-center gap-4 border-t px-5 py-3 hover:bg-muted/40">
                    <div className="w-11 shrink-0 text-center">
                      <div className="text-xl leading-none font-semibold">{e.precision === "dia" ? dia : "—"}</div>
                      <div className="mt-1 text-[11px] tracking-wide text-muted-foreground uppercase">{MESES[Number(mes) - 1].slice(0, 3)}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{e.cliente} <span className="font-normal text-muted-foreground">· {nombreDe(listas.tiposEvento, e.tipo)}</span></div>
                      <div className="truncate text-[13px] text-muted-foreground">{[e.material, e.lugar].filter(Boolean).join(" · ")}</div>
                    </div>
                    <Etiqueta className={e.modalidad === "seguro" ? CLASE_SEGURO : CLASE_CONFIRMADO}>{e.modalidad === "seguro" ? "Seguro" : "Confirmado"}</Etiqueta>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section aria-labelledby="h-num">
        <div className="mb-3.5 flex items-center gap-3">
          <h2 id="h-num" className="text-[15px] font-semibold">Números</h2>
          <div role="group" aria-label="Periodo" className="inline-flex overflow-hidden rounded-lg border text-[13px]">
            {([["mes", nombreMes], ["anio", hoy.slice(0, 4)]] as const).map(([v, t]) => (
              <button key={v} type="button" aria-pressed={periodo === v} onClick={() => setPeriodo(v)}
                className={cn("px-3 py-1 capitalize", periodo === v ? "bg-foreground text-background" : "bg-card")}>{t}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {numeros && res && [
            { label: "Presupuestos enviados", valor: String(numeros.enviados), sub: `${numeros.aceptados} aceptados`, barra: null },
            { label: "Tasa de aceptación", valor: numeros.tasaAceptacion === null ? "—" : `${Math.round(numeros.tasaAceptacion * 100)} %`, sub: `${numeros.aceptados} de ${numeros.enviados}`, barra: numeros.tasaAceptacion },
            { label: "€ aceptados", valor: formatoEuros(numeros.aceptado), sub: `de ${formatoEuros(numeros.presupuestado)} presupuestados`, barra: numeros.presupuestado ? numeros.aceptado / numeros.presupuestado : null },
            { label: "Reservas cobradas", valor: formatoEuros(res.cobradas), sub: `${formatoEuros(res.pendientes)} pendientes${res.sinDatos ? ` · ${res.sinDatos} sin % de reserva` : ""}`, barra: res.cobradas + res.pendientes ? res.cobradas / (res.cobradas + res.pendientes) : null },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border bg-card p-4">
              <div className="text-[13px] text-muted-foreground">{k.label}</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight">{k.valor}</div>
              <div className="mt-0.5 text-[13px] text-muted-foreground">{k.sub}</div>
              {k.barra !== null && (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(k.barra * 100, 100)}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Sobre los presupuestos enviados en el periodo. Las reservas, de todos los aceptados.</p>
      </section>
    </div>
  );
}
