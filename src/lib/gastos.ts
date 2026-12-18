// Cálculos de las facturas recibidas (gastos), sin base de datos.

const redondear = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100 * (1 + Number.EPSILON)) / 100;

// Igual que en la base de datos: base + IVA − retención de IRPF
export function totalRecibida(base: number, ivaPct: number, irpfPct: number): number {
  return redondear(base + base * ivaPct / 100 - base * irpfPct / 100);
}

// Suma de gastos de un evento (sin IVA, para compararlo con lo facturado)
export function gastosEvento(gastos: { base: number }[]): number {
  return redondear(gastos.reduce((s, g) => s + g.base, 0));
}

// Base (sin IVA) de un gasto del que se sabe lo que se pagó: el cargo del banco, o un gasto
// apuntado sin IVA al que después se le pone el de su factura.
export function baseDesdeTotal(total: number, ivaPct: number, irpfPct = 0): number {
  return redondear(total / (1 + ivaPct / 100 - irpfPct / 100));
}

// Qué hay de cada gasto: el archivo (PDF o foto) guardado en SharePoint, la factura en papel
// (no se escanea: se entrega en mano a la gestoría) o nada (recibos y cargos sin factura).
export type Documento = "archivo" | "papel" | "ninguno";
export function documentoDe(g: { archivo_item_id?: string | null; en_papel?: boolean | null }): Documento {
  return g.archivo_item_id ? "archivo" : g.en_papel ? "papel" : "ninguno";
}

// ¿Está ya apuntada? Antes de guardar una factura recibida o un gasto se mira si se parece a otro:
//   · mismo proveedor y mismo número de factura (en menos de medio año: hay quien vuelve a empezar
//     la numeración cada enero) → es la misma;
//   · mismo total y fechas cercanas (10 días), del mismo proveedor o de un apunte sin proveedor,
//     salvo que cada una tenga su número → probablemente la misma (el cargo del banco apuntado sin
//     factura y, después, su PDF).
// Solo avisa: decide la persona. `conciliadas` son los gastos enlazados ya con otro cargo del banco:
// al apuntar un cargo nuevo, uno de igual importe que ya tiene el suyo es otro pago, no el mismo.
export type GastoApuntado = { id: string; proveedor_id: string | null; proveedor?: string | null; numero: string | null; fecha: string; total: number };
export type Repetida = { motivo: "numero" | "importe"; gasto: GastoApuntado };
// Proveedor que todavía no está guardado: solo puede repetirse con un apunte sin proveedor
export const PROVEEDOR_NUEVO = "nuevo";

const numeroLimpio = (n: string | null | undefined) => (n ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const diasEntre = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function posibleRepetida(
  nueva: { id?: string; proveedor_id: string | null; numero: string | null; fecha: string; total: number },
  apuntadas: GastoApuntado[],
  conciliadas: Set<string> = new Set(),
  margenDias = 10,
): Repetida | null {
  const numero = numeroLimpio(nueva.numero);
  const otras = apuntadas.filter((g) => g.id !== nueva.id);
  const porNumero = numero && nueva.proveedor_id
    ? otras.find((g) => g.proveedor_id === nueva.proveedor_id && numeroLimpio(g.numero) === numero && diasEntre(g.fecha, nueva.fecha) <= 180) : undefined;
  if (porNumero) return { motivo: "numero", gasto: porNumero };
  const porImporte = otras
    .filter((g) => !conciliadas.has(g.id)
      && (g.proveedor_id === nueva.proveedor_id || !g.proveedor_id || !nueva.proveedor_id)
      && Math.abs(g.total - nueva.total) < 0.005
      && diasEntre(g.fecha, nueva.fecha) <= margenDias
      && !(numero && numeroLimpio(g.numero) && numeroLimpio(g.numero) !== numero))
    .sort((a, b) => diasEntre(a.fecha, nueva.fecha) - diasEntre(b.fecha, nueva.fecha))[0];
  return porImporte ? { motivo: "importe", gasto: porImporte } : null;
}
