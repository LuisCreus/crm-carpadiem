import type { SupabaseClient } from "@supabase/supabase-js";
import { PROVEEDOR_NUEVO, posibleRepetida, type GastoApuntado, type Repetida } from "@/lib/gastos";
import { uno } from "@/lib/datos/tipos";

// Busca entre los gastos apuntados (sin la papelera) uno que se parezca al que se va a guardar:
// los de fechas cercanas y los del mismo proveedor de medio año alrededor (ver posibleRepetida).
// `desdeBanco`: se está apuntando un cargo del banco, y un gasto que ya tiene su propio cargo es otro pago.
export async function buscarRepetida(
  sb: SupabaseClient,
  nueva: { proveedor_id: string | null; numero: string | null; fecha: string; total: number },
  desdeBanco = false,
): Promise<Repetida | null> {
  const campos = "id, proveedor_id, numero, fecha, total, proveedor:proveedores(nombre)";
  const dia = (d: number) => new Date(Date.parse(nueva.fecha) + d * 86_400_000).toISOString().slice(0, 10);
  const guardado = nueva.proveedor_id && nueva.proveedor_id !== PROVEEDOR_NUEVO ? nueva.proveedor_id : null;
  const [cerca, suyas] = await Promise.all([
    sb.from("facturas_recibidas").select(campos).is("deleted_at", null).gte("fecha", dia(-10)).lte("fecha", dia(10)),
    guardado ? sb.from("facturas_recibidas").select(campos).is("deleted_at", null).eq("proveedor_id", guardado).gte("fecha", dia(-180)).lte("fecha", dia(180)) : null,
  ]);
  const error = cerca.error ?? suyas?.error;
  if (error) throw new Error(error.message);
  const aApuntado = (g: Record<string, unknown>): GastoApuntado => ({
    id: g.id as string, proveedor_id: g.proveedor_id as string | null, numero: g.numero as string | null, fecha: g.fecha as string,
    total: Number(g.total), proveedor: (uno(g.proveedor) as { nombre: string } | null)?.nombre ?? null,
  });
  const cercanas = (cerca.data ?? []).map(aApuntado);
  const apuntadas = [...new Map([...cercanas, ...(suyas?.data ?? []).map(aApuntado)].map((g) => [g.id, g])).values()];
  let conciliadas = new Set<string>();
  if (desdeBanco && cercanas.length) {
    const m = await sb.from("movimientos_banco").select("factura_recibida_id").in("factura_recibida_id", cercanas.map((g) => g.id));
    if (m.error) throw new Error(m.error.message);
    conciliadas = new Set((m.data ?? []).map((x) => x.factura_recibida_id as string));
  }
  return posibleRepetida(nueva, apuntadas, conciliadas);
}
