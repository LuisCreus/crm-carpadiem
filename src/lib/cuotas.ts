// Proyectos de larga duración (carpa de temporada, p. ej. Peñalagos de marzo a noviembre):
// una cuota mensual que puede cambiar a partir de un mes, y una factura a final de cada mes.

export type Cuota = { desde: string; importe: number }; // desde: "aaaa-mm"

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

// Cuota de un mes: la del último cambio que ya ha empezado
export function cuotaDelMes(cuotas: Cuota[], mes: string, porDefecto: number | null = null): number | null {
  const vigente = [...cuotas].sort((a, b) => a.desde.localeCompare(b.desde)).filter((c) => c.desde <= mes).at(-1);
  return vigente?.importe ?? porDefecto;
}

const siguienteMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};
export const ultimoDia = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

// Meses de la temporada cuya factura ya toca: los terminados y el actual desde N días antes de fin de mes
export function mesesAFacturar(inicio: string, fin: string | null, hoy: string, diasAntes = 5): string[] {
  const meses: string[] = [];
  const actual = hoy.slice(0, 7);
  const ultimo = fin?.slice(0, 7);
  for (let m = inicio.slice(0, 7); m <= actual && (!ultimo || m <= ultimo); m = siguienteMes(m)) {
    if (m < actual) meses.push(m);
    else {
      const avisarDesde = new Date(`${ultimoDia(m)}T12:00:00Z`);
      avisarDesde.setUTCDate(avisarDesde.getUTCDate() - diasAntes);
      if (hoy >= avisarDesde.toISOString().slice(0, 10)) meses.push(m);
    }
  }
  return meses;
}

// Meses sin factura: si ya hay N mensualidades emitidas, se dan por facturados los N primeros
export function mensualidadesPendientes(inicio: string, fin: string | null, hoy: string, emitidas: number, diasAntes = 5): string[] {
  return mesesAFacturar(inicio, fin, hoy, diasAntes).slice(emitidas);
}

// Mes al que corresponde una mensualidad ("aaaa-mm"): el que nombra su texto ("Mensualidad agosto",
// "…servicio de CARPAS en NOVIEMBRE de 2026"); si no nombra ninguno, el de la fecha de la factura.
// Una mensualidad se puede facturar antes de que empiece su mes (la de agosto, el 31 de julio) o
// después (la de junio, el 10 de julio): es de su mes, no del día en que se hizo la factura.
export type TextoFactura = { descripcion?: string | null; concepto?: string | null; fecha_emision: string | null };
const sinAcentos = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const MES_EN_TEXTO = new RegExp(`(?:^|[^a-z])(${MESES.join("|")}|setiembre)(?:\\s+(?:de\\s+|del\\s+)?(20\\d{2}))?(?![a-z])`);

export function mesDeMensualidad(f: TextoFactura): string | null {
  const emision = f.fecha_emision?.slice(0, 7) ?? null;
  for (const texto of [f.descripcion, f.concepto]) {
    const m = MES_EN_TEXTO.exec(sinAcentos(texto ?? ""));
    if (!m) continue;
    const mes = m[1] === "setiembre" ? 9 : MESES.indexOf(m[1]) + 1;
    const dosCifras = String(mes).padStart(2, "0");
    if (m[2]) return `${m[2]}-${dosCifras}`;
    if (!emision) return null;
    // Sin año en el texto: el mes de ese nombre más cercano a la fecha de la factura
    const [anio, mesFactura] = emision.split("-").map(Number);
    return `${mes - mesFactura > 6 ? anio - 1 : mesFactura - mes > 6 ? anio + 1 : anio}-${dosCifras}`;
  }
  return emision;
}

// Lo que le toca a un proyecto de larga duración en un mes ("aaaa-mm"), para el calendario:
//   · sus facturas emitidas de ese mes: las mensualidades, en el mes al que corresponden; las demás
//     (el montaje, un extra…), en el de su fecha;
//   · y, si es un mes de la temporada que todavía no tiene mensualidad, su cuota (sin facturar).
// Sin nada de eso, null.
export type FacturaProyecto = TextoFactura & { tipo: string; importe: number; estado: string };
export type MesProyecto = { importe: number; cobrado: number; sinFacturar: number } | null;

export function mesDeProyecto(mes: string, facturas: FacturaProyecto[],
  proyecto: { inicio: string | null; fin: string | null; cuotas: Cuota[]; cuota: number | null }): MesProyecto {
  const delMes = facturas.filter((f) => f.estado !== "prevista" && (f.tipo === "mensualidad" ? mesDeMensualidad(f) : f.fecha_emision?.slice(0, 7)) === mes);
  const enTemporada = !!proyecto.inicio && proyecto.inicio.slice(0, 7) <= mes && mes <= (proyecto.fin ?? proyecto.inicio).slice(0, 7);
  const sinFacturar = enTemporada && !delMes.some((f) => f.tipo === "mensualidad") ? cuotaDelMes(proyecto.cuotas, mes, proyecto.cuota) : null;
  if (!delMes.length && sinFacturar === null) return null;
  const suma = (fs: FacturaProyecto[]) => fs.reduce((s, f) => s + f.importe, 0);
  const centimos = (n: number) => Math.round(n * 100) / 100;
  return { importe: centimos(suma(delMes) + (sinFacturar ?? 0)), cobrado: centimos(suma(delMes.filter((f) => f.estado === "pagada"))), sinFacturar: sinFacturar ?? 0 };
}
