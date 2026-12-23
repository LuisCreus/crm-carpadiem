"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Mail, Phone } from "lucide-react";
import { Cabecera } from "@/components/cabecera";
import { EstadoVacio } from "@/components/estado-vacio";
import { PestanasContactos } from "@/components/pestanas-contactos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAgenda } from "@/hooks/use-agenda";
import { nombreDe, useListas } from "@/hooks/use-listas";
import { filtrarClientes, textoActividad, textoContacto } from "@/lib/agenda";
import { DialogoCliente } from "./dialogo-cliente";

// La agenda: todos los clientes a los que hemos hecho presupuesto, con sus contactos.
// Son los que se sugieren al crear un presupuesto o un lead.
export function ListaClientes() {
  const router = useRouter();
  const listas = useListas();
  const { agenda, cargando, error } = useAgenda();
  const [buscar, setBuscar] = useState("");
  const [nuevo, setNuevo] = useState(false);

  const lista = useMemo(() => filtrarClientes(agenda.clientes, buscar), [agenda.clientes, buscar]);
  const contactos = useMemo(() => agenda.clientes.reduce((s, c) => s + c.contactos.length, 0), [agenda.clientes]);
  const rol = (codigo: string | null) => nombreDe(listas.rolesContacto, codigo);

  return (
    <>
      <Cabecera titulo="Contactos" subtitulo="Clientes: a quién le hemos hecho presupuesto, con sus contactos. Se sugieren solos al crear un presupuesto o un lead">
        <Button onClick={() => setNuevo(true)}>+ Nuevo cliente</Button>
      </Cabecera>
      <PestanasContactos activa="clientes" />

      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}

      {agenda.clientes.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Input className="max-w-md" type="search" aria-label="Buscar en la agenda" placeholder="Buscar por nombre, teléfono, email o nº de presupuesto"
            value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          <span className="text-[13px] text-muted-foreground">
            {buscar.trim() ? `${lista.length} de ${agenda.clientes.length} clientes` : `${agenda.clientes.length} clientes · ${contactos} contactos`}
          </span>
        </div>
      )}

      {cargando && <p className="text-sm text-muted-foreground">Cargando…</p>}

      {!cargando && !error && agenda.clientes.length === 0 && (
        <EstadoVacio titulo="Todavía no hay clientes"
          texto="Cada cliente al que le hagas un presupuesto se guarda aquí con sus contactos. También puedes apuntar uno ahora.">
          <Button onClick={() => setNuevo(true)}>+ Nuevo cliente</Button>
        </EstadoVacio>
      )}

      {agenda.clientes.length > 0 && lista.length === 0 && (
        <EstadoVacio titulo="Nadie con esos datos" texto="Prueba con otro nombre, con el teléfono o con el email.">
          <Button variant="outline" onClick={() => setBuscar("")}>Ver todos</Button>
        </EstadoVacio>
      )}

      {lista.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card">
          {lista.map((c) => {
            const conTelefono = c.contactos.find((k) => k.telefono);
            const conEmail = c.contactos.find((k) => k.email);
            const actividad = textoActividad(c);
            return (
              <li key={c.id} className="flex items-center gap-1 pr-2 hover:bg-muted/40 md:pr-3">
                <Link href={`/clientes/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-foreground no-underline md:pl-5">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {c.nombre}
                      {c.tipo_cliente && <span className="text-[13px] font-normal text-muted-foreground"> · {nombreDe(listas.tiposCliente, c.tipo_cliente)}</span>}
                    </div>
                    {c.contactos.length === 0 && <div className="text-[13px] text-muted-foreground">Sin contacto guardado</div>}
                    {c.contactos.slice(0, 2).map((k) => (
                      <div key={k.id} className="truncate text-[13px] text-muted-foreground">{textoContacto(k, rol)}</div>
                    ))}
                    {c.contactos.length > 2 && <div className="text-[13px] text-muted-foreground">y {c.contactos.length - 2} más</div>}
                    {actividad && <div className="text-xs text-muted-foreground md:hidden">{actividad}</div>}
                  </div>
                  {actividad && <div className="hidden shrink-0 text-xs text-muted-foreground md:block">{actividad}</div>}
                </Link>
                {conTelefono && (
                  <Button variant="ghost" size="icon" aria-label={`Llamar a ${conTelefono.nombre}`} render={<a href={`tel:${conTelefono.telefono}`} />}>
                    <Phone className="size-4" aria-hidden />
                  </Button>
                )}
                {conEmail && (
                  <Button variant="ghost" size="icon" aria-label={`Escribir a ${conEmail.nombre}`} render={<a href={`mailto:${conEmail.email}`} />}>
                    <Mail className="size-4" aria-hidden />
                  </Button>
                )}
                <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground md:block" aria-hidden />
              </li>
            );
          })}
        </ul>
      )}

      {nuevo && <DialogoCliente cerrar={() => setNuevo(false)} alCrear={(id) => router.push(`/clientes/${id}`)} />}
    </>
  );
}
