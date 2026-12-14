"use client";

// «Nueva factura»: facturas que no son de ningún evento (una venta, una comisión, un alquiler suelto…).
// Los datos de a quién se factura se escriben en la propia factura; después se emite como las demás.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Autocompletar, type Sugerencia } from "@/components/autocompletar";
import { Campo } from "@/components/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUnaVez } from "@/hooks/use-una-vez";
import type { Factura } from "@/lib/datos/tipos";
import { destinatariosFactura, totalFactura, type Destinatario } from "@/lib/facturacion";
import { formatoEuros, leerEuros } from "@/lib/formato";
import { crearClienteNavegador } from "@/lib/supabase/client";

const FISCALES = "fact_nombre, fact_nif, fact_domicilio, fact_cp_ciudad, fact_email";
const plano = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export function DialogoFacturaSinEvento({ cerrar, factura, alCrear, alGuardar }: {
  cerrar: () => void;
  factura?: Factura; // para cambiar una que todavía está por emitir
  // Se llama con el id de la factura nueva justo antes de guardarla (y con null si no se pudo guardar)
  alCrear?: (id: string | null) => void;
  alGuardar?: (guardada: { concepto: string }) => void;
}) {
  const [nombre, setNombre] = useState(factura?.fact_nombre ?? "");
  const [nif, setNif] = useState(factura?.fact_nif ?? "");
  const [domicilio, setDomicilio] = useState(factura?.fact_domicilio ?? "");
  const [cpCiudad, setCpCiudad] = useState(factura?.fact_cp_ciudad ?? "");
  const [email, setEmail] = useState(factura?.fact_email ?? "");
  // Cliente del CRM con el que queda enlazada: solo si se eligió de la lista y el nombre sigue siendo el suyo
  const [enlace, setEnlace] = useState<{ id: string; nombre: string } | null>(
    factura?.cliente_id ? { id: factura.cliente_id, nombre: factura.fact_nombre ?? "" } : null);
  const [concepto, setConcepto] = useState(factura?.concepto ?? "");
  const [importe, setImporte] = useState(factura ? String(factura.importe).replace(".", ",") : "");
  const [iva, setIva] = useState(String(factura?.iva_pct ?? 21));
  const [destinatarios, setDestinatarios] = useState<Destinatario[]>([]);
  const { enCurso, unaVez } = useUnaVez();

  // Sugerencias: clientes, a quien ya se ha facturado y proveedores (si no cargan, se escribe todo a mano)
  useEffect(() => {
    const sb = crearClienteNavegador();
    Promise.all([
      sb.from("clientes").select(`id, nombre, ${FISCALES}`).is("deleted_at", null),
      sb.from("facturas").select(FISCALES).neq("estado", "prevista").is("deleted_at", null).order("fecha_emision", { ascending: false }),
      sb.from("proveedores").select("id, nombre, nif, email").is("deleted_at", null),
    ]).then(([c, f, p]) => setDestinatarios(destinatariosFactura(c.data ?? [], f.data ?? [], p.data ?? [])), () => undefined);
  }, []);
  const sugerencias = useMemo<Sugerencia[]>(() => destinatarios.map((d) => ({ id: d.clave, texto: d.texto, detalle: d.detalle })), [destinatarios]);

  function elegir(s: Sugerencia) {
    const d = destinatarios.find((x) => x.clave === s.id);
    if (!d) return;
    const elegido = d.fact_nombre ?? d.texto;
    setNombre(elegido);
    setNif(d.fact_nif ?? "");
    setDomicilio(d.fact_domicilio ?? "");
    setCpCiudad(d.fact_cp_ciudad ?? "");
    setEmail(d.fact_email ?? "");
    setEnlace(d.cliente_id ? { id: d.cliente_id, nombre: elegido } : null);
  }

  function escribirNombre(texto: string) {
    setNombre(texto);
    // Completar o acortar el nombre elegido no cambia de quién es; escribir otro nombre, sí
    if (!enlace) return;
    const [a, b] = [plano(texto), plano(enlace.nombre)];
    if (!a || !b || !(a.includes(b) || b.includes(a))) setEnlace(null);
  }

  const base = leerEuros(importe);
  const ivaPct = Number(iva.replace(",", "."));
  const importesBien = base !== null && base > 0 && iva.trim() !== "" && Number.isFinite(ivaPct) && ivaPct >= 0;
  const total = importesBien ? totalFactura({ importe: base, iva_pct: ivaPct, suplidos: factura?.suplidos ?? 0 }) : null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (base === null || base <= 0) return void toast.error("Escribe el importe sin IVA");
    if (!importesBien) return void toast.error("Revisa el IVA");
    const datos = {
      cliente_id: enlace?.id ?? null, concepto: concepto.trim(), importe: base, iva_pct: ivaPct,
      fact_nombre: nombre.trim(), fact_nif: nif.replace(/\s/g, "").toUpperCase(), fact_domicilio: domicilio.trim() || null,
      fact_cp_ciudad: cpCiudad.trim() || null, fact_email: email.trim() || null,
    };
    if (!datos.fact_nombre || !datos.fact_nif || !datos.concepto) return void toast.error("Faltan el nombre, el NIF o el concepto");
    const sb = crearClienteNavegador();
    if (factura) {
      const r = await sb.from("facturas").update(datos).eq("id", factura.id);
      if (r.error) return void toast.error(r.error.message);
      toast.success("Guardado ✓");
    } else {
      // El id se decide aquí para que la lista sepa cuál es la nueva y abra «Emitir» en cuanto aparezca
      const id = crypto.randomUUID();
      alCrear?.(id);
      const r = await sb.from("facturas").insert({ id, ...datos, evento_id: null, sin_evento: true, tipo: "otra" });
      if (r.error) {
        alCrear?.(null);
        return void toast.error(r.error.message);
      }
      toast.success("Factura preparada ✓ · revisa el PDF y pulsa «Emitir»");
    }
    alGuardar?.({ concepto: datos.concepto });
    cerrar();
  }

  return (
    <Dialog open onOpenChange={(a) => !a && cerrar()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{factura ? "Editar factura por emitir" : "Nueva factura"}</DialogTitle>
          <DialogDescription>
            Para lo que no es de ningún evento: una venta, una comisión, un alquiler suelto… Las facturas de un evento se hacen desde su ficha.
          </DialogDescription>
        </DialogHeader>
        <form id="form-factura-suelta" onSubmit={unaVez(guardar)} className="grid gap-4 sm:grid-cols-2">
          <Campo id="fs-nombre" etiqueta="A quién se factura (nombre o razón social)" className="sm:col-span-2">
            <Autocompletar id="fs-nombre" required autoFocus={!factura} valor={nombre} sugerencias={sugerencias}
              placeholder="Escribe el nombre: salen clientes, proveedores y a quien ya has facturado"
              onTexto={escribirNombre} onElegir={elegir} />
          </Campo>
          <Campo id="fs-nif" etiqueta="DNI / NIF">
            <Input id="fs-nif" required value={nif} onChange={(e) => setNif(e.target.value)} />
          </Campo>
          <Campo id="fs-email" etiqueta="Email para enviar la factura">
            <Input id="fs-email" type="email" multiple value={email} onChange={(e) => setEmail(e.target.value)} />
          </Campo>
          <Campo id="fs-domicilio" etiqueta="Domicilio fiscal">
            <Input id="fs-domicilio" value={domicilio} onChange={(e) => setDomicilio(e.target.value)} />
          </Campo>
          <Campo id="fs-cp" etiqueta="CP y ciudad">
            <Input id="fs-cp" value={cpCiudad} onChange={(e) => setCpCiudad(e.target.value)} />
          </Campo>
          <Campo id="fs-concepto" etiqueta="Concepto (sale en la factura)" className="sm:col-span-2">
            <Textarea id="fs-concepto" rows={2} required value={concepto} onChange={(e) => setConcepto(e.target.value)}
              placeholder="Por ejemplo: Venta de 20 m² de tarima" />
          </Campo>
          <Campo id="fs-importe" etiqueta="Importe sin IVA (€)">
            <Input id="fs-importe" inputMode="decimal" required value={importe} onChange={(e) => setImporte(e.target.value)} />
          </Campo>
          <Campo id="fs-iva" etiqueta="IVA %">
            <Input id="fs-iva" type="number" min={0} max={100} step="any" required value={iva} onChange={(e) => setIva(e.target.value)} />
          </Campo>
          <p className="text-sm text-muted-foreground sm:col-span-2" aria-live="polite">
            {total
              ? <>IVA {formatoEuros(total.iva)} · <span className="font-semibold text-foreground">Total {formatoEuros(total.total)}</span></>
              : "El total con IVA sale al escribir el importe."}
          </p>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          <Button type="submit" form="form-factura-suelta" disabled={enCurso}>{factura ? "Guardar" : "Continuar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
