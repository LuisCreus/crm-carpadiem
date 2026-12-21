"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { claseSelect } from "@/components/campo";
import { HistorialDialogo } from "@/components/historial-dialogo";
import { useTablaEnVivo } from "@/hooks/use-tabla-en-vivo";
import { crearClienteNavegador } from "@/lib/supabase/client";
import { codigoPresupuesto } from "@/lib/formato";
import { exportarAhora } from "@/lib/acciones-copias";

type Perfil = { id: string; email: string; nombre: string | null; rol: "admin" | "usuario"; activo: boolean };
type Ajustes = { dominios_permitidos: string[]; dias_aviso_resto: number; dias_aviso_cobro_factura: number; email_gestoria: string | null; nombre_gestoria: string | null };
type NumeracionFacturas = { anio: number; ultimo_numero: number };
type Numeracion = { anio: number; numero_inicial: number; ultimo_numero: number };

function Seccion({ titulo, texto, children }: { titulo: string; texto?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5 md:p-6">
      <h2 className="text-[15px] font-semibold">{titulo}</h2>
      {texto && <p className="mt-1 text-sm text-muted-foreground">{texto}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

async function guardar(promesa: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await promesa;
  if (error) toast.error(`No se pudo guardar: ${error.message}`);
  else toast.success("Guardado ✓");
  return !error;
}

export function AjustesAdmin({ miId }: { miId: string }) {
  const supabase = crearClienteNavegador();

  const perfiles = useTablaEnVivo<Perfil>(["perfiles"], async (sb) => {
    const { data, error } = await sb.from("perfiles").select("id, email, nombre, rol, activo").order("email");
    if (error) throw new Error(error.message);
    return data as Perfil[];
  });

  const ajustes = useTablaEnVivo<Ajustes>(["ajustes"], async (sb) => {
    const { data, error } = await sb.from("ajustes").select("dominios_permitidos, dias_aviso_resto, dias_aviso_cobro_factura, email_gestoria, nombre_gestoria");
    if (error) throw new Error(error.message);
    return data as Ajustes[];
  });
  const dominios = ajustes.datos[0]?.dominios_permitidos ?? [];

  const numeracion = useTablaEnVivo<Numeracion>(["numeracion_anual"], async (sb) => {
    const { data, error } = await sb.from("numeracion_anual").select("anio, numero_inicial, ultimo_numero").order("anio");
    if (error) throw new Error(error.message);
    return data as Numeracion[];
  });

  const numFacturas = useTablaEnVivo<NumeracionFacturas>(["numeracion_facturas"], async (sb) => {
    const { data, error } = await sb.from("numeracion_facturas").select("anio, ultimo_numero").order("anio");
    if (error) throw new Error(error.message);
    return data as NumeracionFacturas[];
  });
  const ajusteDias = (campo: "dias_aviso_resto" | "dias_aviso_cobro_factura", valor: string) => {
    const n = Number(valor);
    if (Number.isInteger(n) && n >= 0 && n !== ajustes.datos[0]?.[campo]) void guardar(supabase.from("ajustes").update({ [campo]: n }).eq("id", true));
  };

  const [nuevoDominio, setNuevoDominio] = useState("");
  const [nuevoAnio, setNuevoAnio] = useState("");

  async function anadirDominio(e: FormEvent) {
    e.preventDefault();
    const dominio = nuevoDominio.trim().toLowerCase().replace(/^@/, "");
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(dominio)) {
      toast.error("Escribe un dominio válido, por ejemplo grupogilca.com");
      return;
    }
    if (dominios.includes(dominio)) return;
    const ok = await guardar(supabase.from("ajustes").update({ dominios_permitidos: [...dominios, dominio] }).eq("id", true));
    if (ok) setNuevoDominio("");
  }

  async function quitarDominio(dominio: string) {
    if (dominios.length === 1) {
      toast.error("Tiene que quedar al menos un dominio");
      return;
    }
    await guardar(supabase.from("ajustes").update({ dominios_permitidos: dominios.filter((d) => d !== dominio) }).eq("id", true));
  }

  async function anadirAnio(e: FormEvent) {
    e.preventDefault();
    const anio = Number(nuevoAnio);
    if (!Number.isInteger(anio) || anio < 2026 || anio > 2100) {
      toast.error("Escribe un año válido");
      return;
    }
    const ok = await guardar(supabase.from("numeracion_anual").insert({ anio, numero_inicial: 1 }));
    if (ok) setNuevoAnio("");
    void numeracion.recargar(); // esta tabla no avisa de cambios en vivo
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <Seccion
        titulo="Usuarios"
        texto="Cualquiera de los dominios permitidos puede entrar con su cuenta de Microsoft; aparece aquí la primera vez que entra."
      >
        <ul className="divide-y rounded-lg border">
          {perfiles.datos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-56">
                <div className="truncate text-sm font-medium">{p.nombre || p.email}</div>
                <div className="truncate text-[13px] text-muted-foreground">{p.email}</div>
              </div>
              <select
                aria-label={`Rol de ${p.email}`}
                className={cn(claseSelect, "w-36")}
                value={p.rol}
                disabled={p.id === miId}
                onChange={(e) => guardar(supabase.from("perfiles").update({ rol: e.target.value }).eq("id", p.id))}
              >
                <option value="usuario">Usuario</option>
                <option value="admin">Administrador</option>
              </select>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={p.activo}
                  disabled={p.id === miId}
                  onCheckedChange={(activo) => guardar(supabase.from("perfiles").update({ activo }).eq("id", p.id))}
                />
                Activo
              </label>
              <HistorialDialogo tabla="perfiles" registroId={p.id} titulo={p.email} />
            </li>
          ))}
        </ul>
      </Seccion>

      <Seccion
        titulo="Dominios permitidos"
        texto="Solo pueden entrar cuentas de Microsoft de estos dominios (y de vuestro tenant)."
      >
        <div className="flex flex-wrap gap-2">
          {dominios.map((d) => (
            <span key={d} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-1 pl-3 text-sm">
              @{d}
              <button
                type="button"
                aria-label={`Quitar ${d}`}
                className="rounded-full p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                onClick={() => quitarDominio(d)}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={anadirDominio} className="mt-4 flex max-w-sm gap-2">
          <Input
            aria-label="Nuevo dominio"
            placeholder="grupogilca.com"
            value={nuevoDominio}
            onChange={(e) => setNuevoDominio(e.target.value)}
          />
          <Button type="submit" variant="outline">Añadir</Button>
        </form>
      </Seccion>

      <Seccion
        titulo="Numeración de presupuestos"
        texto="Cada año empieza en su número inicial. Decide el de cada año nuevo antes del 1 de enero."
      >
        <ul className="divide-y rounded-lg border">
          {numeracion.datos.map((n) => (
            <li key={n.anio} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <span className="w-14 font-semibold">{n.anio}</span>
              <label className="flex items-center gap-2">
                Empieza en
                <Input
                  type="number"
                  min={1}
                  className="w-24"
                  defaultValue={n.numero_inicial}
                  onBlur={(e) => {
                    const valor = Number(e.target.value);
                    if (valor > 0 && valor !== n.numero_inicial) {
                      void guardar(supabase.from("numeracion_anual").update({ numero_inicial: valor }).eq("anio", n.anio)).then(() => numeracion.recargar());
                    }
                  }}
                />
              </label>
              <span className="text-muted-foreground">
                {n.ultimo_numero > 0 ? `Último: ${codigoPresupuesto(n.ultimo_numero, n.anio)}` : "Sin presupuestos todavía"}
              </span>
            </li>
          ))}
        </ul>
        <form onSubmit={anadirAnio} className="mt-4 flex max-w-sm gap-2">
          <Input
            aria-label="Año nuevo"
            type="number"
            placeholder="2027"
            value={nuevoAnio}
            onChange={(e) => setNuevoAnio(e.target.value)}
          />
          <Button type="submit" variant="outline">Añadir año</Button>
        </form>
      </Seccion>
      <Seccion
        titulo="Facturas"
        texto="Numeración CD AAAA/n: la da el CRM al pulsar “Emitir”, seguida y sin repetir. Avisos que salen en Inicio."
      >
        <ul className="mb-4 divide-y rounded-lg border">
          {numFacturas.datos.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">Todavía no hay facturas emitidas.</li>}
          {numFacturas.datos.map((n) => (
            <li key={n.anio} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <span className="w-14 font-semibold">{n.anio}</span>
              <span className="text-muted-foreground">Última: CD {n.anio}/{n.ultimo_numero} · siguiente: CD {n.anio}/{n.ultimo_numero + 1}</span>
            </li>
          ))}
        </ul>
        {ajustes.datos[0] && (
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <label className="flex items-center gap-2">
              Avisar de la factura del resto
              <Input type="number" min={0} className="w-20" defaultValue={ajustes.datos[0].dias_aviso_resto}
                onBlur={(e) => ajusteDias("dias_aviso_resto", e.target.value)} />
              días antes del evento
            </label>
            <label className="flex items-center gap-2">
              Avisar de una factura sin cobrar a los
              <Input type="number" min={0} className="w-20" defaultValue={ajustes.datos[0].dias_aviso_cobro_factura}
                onBlur={(e) => ajusteDias("dias_aviso_cobro_factura", e.target.value)} />
              días
            </label>
            <label className="flex flex-wrap items-center gap-2 sm:col-span-2">
              Email de la gestoría (opcional)
              <Input type="email" multiple className="w-72" placeholder="Si está vacío, lo escribes en Outlook" defaultValue={ajustes.datos[0].email_gestoria ?? ""}
                onBlur={(e) => {
                  const email = e.target.value.trim() || null;
                  if (email !== ajustes.datos[0]?.email_gestoria) void guardar(supabase.from("ajustes").update({ email_gestoria: email }).eq("id", true));
                }} />
            </label>
            <label className="flex flex-wrap items-center gap-2 sm:col-span-2">
              A quién saludamos en el correo de la gestoría (opcional)
              <Input className="w-56" placeholder="Su nombre de pila" defaultValue={ajustes.datos[0].nombre_gestoria ?? ""}
                onBlur={(e) => {
                  const nombre = e.target.value.trim() || null;
                  if (nombre !== ajustes.datos[0]?.nombre_gestoria) void guardar(supabase.from("ajustes").update({ nombre_gestoria: nombre }).eq("id", true));
                }} />
            </label>
          </div>
        )}
      </Seccion>
      <Seccion
        titulo="Copias de seguridad"
        texto="Cada lunes a las 7:00 se guarda un Excel con todo el CRM (Presupuestos, Eventos, Leads, Cobros y Material) en SharePoint. Se conservan las 12 últimas semanas. Es una foto para consultar: no se edita."
      >
        <CopiasDeSeguridad />
      </Seccion>
    </div>
  );
}

function CopiasDeSeguridad() {
  const [ocupado, setOcupado] = useState(false);
  const [ultima, setUltima] = useState<{ nombre: string; webUrl: string } | null>(null);

  async function exportar() {
    setOcupado(true);
    const r = await exportarAhora();
    setOcupado(false);
    if (!r.ok) return toast.error(r.error);
    setUltima(r);
    toast.success(`Copia guardada: ${r.nombre} (${r.filas} filas)`);
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button disabled={ocupado} onClick={exportar}>{ocupado ? "Exportando…" : "Exportar ahora"}</Button>
        <Button variant="outline" render={<a href="/api/copias/descargar" />}>Descargar Excel</Button>
      </div>
      {ultima && (
        <p className="text-sm">
          Guardada <a href={ultima.webUrl} target="_blank" rel="noreferrer">{ultima.nombre}</a>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Las copias se guardan en “CARPA DIEM/00. CRM/COPIAS DE SEGURIDAD”.
      </p>
    </div>
  );
}
