// Lee los datos principales de una factura en PDF a partir de su texto (gratis, sin IA):
// NIF, IBAN, número, fecha, base, IVA, IRPF y total. Sirve para PDF "de verdad"
// (los que se pueden seleccionar con el ratón); de fotos o escaneos no se puede leer.

import { leerEuros } from "@/lib/formato";

// Los datos de Carpa Diem salen en las facturas que nos mandan: no son del proveedor
const NIF_PROPIO = "B26815829";
const IBAN_PROPIO = "ES3300495119172117161045";

export type DatosLeidos = {
  nif: string | null;
  iban: string | null;
  numero: string | null;
  fecha: string | null; // aaaa-mm-dd
  base: number | null;
  ivaPct: number | null;
  irpfPct: number | null;
  total: number | null;
};

const limpio = (s: string) => s.replace(/[\s.-]/g, "").toUpperCase();

// IBAN válido (comprobación oficial mod 97)
export function ibanValido(iban: string): boolean {
  const s = limpio(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const reordenado = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55));
  let resto = 0;
  for (const d of reordenado) resto = (resto * 10 + Number(d)) % 97;
  return resto === 1;
}

export function formatoIban(iban: string): string {
  return limpio(iban).replace(/(.{4})/g, "$1 ").trim();
}

// Los IBAN aparecen agrupados de muchas formas ("ES48 1465 02 0021…"): se juntan las cifras y se prueba
function buscarIban(texto: string): string | null {
  for (const m of texto.matchAll(/\b([A-Z]{2})[\s-]?(\d{2}(?:[\s-]?[A-Z0-9]){10,30})/g)) {
    const seguido = limpio(m[1] + m[2]);
    const largos = m[1] === "ES" ? [24] : Array.from({ length: 19 }, (_, i) => 34 - i);
    for (const largo of largos) {
      const iban = seguido.slice(0, largo);
      if (iban.length === largo && iban !== IBAN_PROPIO && ibanValido(iban)) return formatoIban(iban);
    }
  }
  return null;
}

// DNI (12345678Z), NIE (X1234567L) o CIF (B12345678)
function buscarNif(texto: string): string | null {
  for (const m of texto.matchAll(/\b(?:ES)?([A-HJ-NP-SUVW][-\s.]?\d{7}[-\s.]?[0-9A-J]|\d{2}\.?\d{3}\.?\d{3}[-\s]?[A-Z]|[XYZ][-\s]?\d{7}[-\s]?[A-Z])\b/gi)) {
    const nif = limpio(m[1]);
    if (nif !== NIF_PROPIO) return nif;
  }
  return null;
}

// El mes en letra, como palabra entera ("oct.", "octubre"; no "Marbella"), en español o en inglés
const MES_ES = "ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sept?(?:iembre)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?";
const MES_EN = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MESES_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// Lo que hay delante de una fecha, en su misma línea, dice de qué es. No son la de la factura la de
// vencimiento, la del alquiler, la del periodo… ni la del albarán o el pedido ("Albarán 261489 de fecha…")
const OTRA_FECHA = /(?:vencimiento|vto|venc|due|salida|entrega|operaci[oó]n|inicio|finalizaci[oó]n|pago|cargo|valor|efecto|actividad|after|hasta)[^\d]{0,25}$|albar[aá]n|pedido/i;
const JUNTO_A_FECHA = /(?:fecha|date)[^\d]{0,25}$/i;

const aIso = (d: number, mes: number, a: number): string | null =>
  d >= 1 && d <= 31 && mes >= 1 && mes <= 12 ? `${a < 100 ? 2000 + a : a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;

// La fecha de la factura. Se miran todas las fechas del documento ("05/09/2026", "27-oct.-2026",
// "5 de noviembre de 2026", "October 28, 2026", o pegadas a otro texto: "MADRID20/05/2026") y se
// elige la que va junto a "fecha"; si no hay, la primera que no sea de vencimiento, de entrega…
function buscarFecha(texto: string): string | null {
  const halladas: { i: number; fecha: string }[] = [];
  const anotar = (re: RegExp, aFecha: (m: RegExpMatchArray) => string | null) => {
    for (const m of texto.matchAll(re)) {
      const fecha = aFecha(m);
      if (fecha) halladas.push({ i: m.index ?? 0, fecha });
    }
  };
  anotar(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/g, (m) => aIso(Number(m[1]), Number(m[2]), Number(m[3])));
  anotar(/(\d{2})[/.-](\d{2})[/.-](20\d{2})/g, (m) => aIso(Number(m[1]), Number(m[2]), Number(m[3])));
  anotar(new RegExp(String.raw`\b(\d{1,2})[\s./-]*(?:de\s+)?(${MES_ES})\b\.?(?:[\s./-]*(?:de\s+)?(\d{4})|[./-](\d{2}))\b`, "gi"),
    (m) => aIso(Number(m[1]), MESES_ES.indexOf(m[2].slice(0, 3).toLowerCase().replace("set", "sep")) + 1, Number(m[3] ?? m[4])));
  anotar(new RegExp(String.raw`\b(${MES_EN})\b\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b`, "gi"),
    (m) => aIso(Number(m[2]), MESES_EN.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[3])));
  halladas.sort((a, b) => a.i - b.i);
  const antes = (i: number) => texto.slice(Math.max(0, i - 60), i).split("\n").pop() ?? "";
  const validas = halladas.filter((h) => !OTRA_FECHA.test(antes(h.i)));
  return (validas.find((h) => JUNTO_A_FECHA.test(antes(h.i))) ?? validas[0] ?? halladas[0])?.fecha ?? null;
}

function buscarNumero(texto: string): string | null {
  // El número va detrás de la etiqueta; no se "consume" para poder leer "Invoice\nInvoice number X"
  const patrones = [
    /(?:n[º°]\.?\s*(?:de\s*)?factura|n[úu]mero\s+de\s+factura)(?:ci[oó]n)?(?![a-zñ])\s*[:.]?\s*(?=[A-Z0-9])/gi,
    /\b(?:factura|fra\.?|invoice)(?![a-zñ])\s*(?:(?:number|n[úu]m(?:ero)?\.?|n[º°o]\.?|#)(?![a-zñ]))?\s*[:.]?\s*(?=[A-Z0-9])/gi,
  ];
  for (const re of patrones) {
    for (const m of texto.matchAll(re)) {
      const partes = texto.slice((m.index ?? 0) + m[0].length).split(/\s+/, 3);
      let n = partes[0];
      if (!/\d/.test(n)) {
        // "GS 2026/217": si la primera parte no lleva cifras, se le añade la siguiente.
        // "FAC - 26646": con un guion suelto en medio; si delante solo pone "factura" abreviado, sobra.
        const guion = /^[-/]$/.test(partes[1] ?? "");
        const sigue = (guion ? partes[2] : partes[1]) ?? "";
        n = !guion ? `${n} ${sigue}` : /^(?:fac|fact|fra|f)\.?$/i.test(n) ? sigue : `${n}-${sigue}`;
      }
      n = n.trim().replace(/[.\-/:,;]+$/, "");
      // Tiene que llevar algún número y no ser una fecha ("Fecha de factura 13-06-2026") ni un importe ("Tot. factura 958,00")
      if (/\d/.test(n) && !/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(n) && !n.includes(",")) return n;
    }
  }
  return null;
}

// "1.234,56" (a la española) o "1,234.56" / "73.56" (facturas en inglés) → número
function aNumero(texto: string): number | null {
  const t = texto.replace(/\s/g, "");
  return leerEuros(/^-?\d{1,3}(?:,\d{3})*\.\d{2}$/.test(t) ? t.replace(/,/g, "") : t);
}

// Un importe (y que no sea un porcentaje: "IVA 21% 450,00 €")
const IMPORTE = String.raw`(-?\d{1,3}(?:,\d{3})*\.\d{2}(?!\d)|-?\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|-?\d+(?:[.,]\d{1,2})?)(?![\d.,]*\s*%)\s*€?`;

// Importe que sigue a una etiqueta ("Base imponible 1.000,00 €"). Se prueban las etiquetas por orden
// de preferencia; con cada una se queda el último importe que aparece.
function importeTras(texto: string, etiquetas: RegExp[]): number | null {
  for (const etiqueta of etiquetas) {
    const re = new RegExp(`(?:${etiqueta.source})(?:[^\\d\\n-]|\\d{1,2}(?:[.,]\\d+)?\\s*%){0,40}?${IMPORTE}`, "gi");
    let ultimo: number | null = null;
    for (const m of texto.matchAll(re)) {
      const v = aNumero(m[1]);
      if (v !== null) ultimo = Math.abs(v);
    }
    if (ultimo !== null) return ultimo;
  }
  return null;
}

function porcentajeTras(texto: string, etiqueta: RegExp): number | null {
  const m = texto.match(new RegExp(`(?:${etiqueta.source})[^\\d\\n]{0,15}(\\d{1,2}(?:[.,]\\d{1,2})?)\\s*%`, "i"))
    ?? texto.match(new RegExp(`(\\d{1,2}(?:[.,]\\d{1,2})?)\\s*%\\s*(?:de\\s*)?(?:${etiqueta.source})`, "i"));
  return m ? Number(m[1].replace(",", ".")) : null;
}

const TIPOS_IVA = [21, 10, 4];
const TIPOS_IRPF = [0, 15, 7, 19];
type Cuadre = { base: number; ivaPct: number; irpfPct: number | null; total: number };

// Base, cuota de IVA y total que cuadran entre sí (base × IVA = cuota; base + cuota − retención = total)
// entre todos los importes con dos decimales del documento. Sirve para las facturas en las que las
// etiquetas no van seguidas de su importe: importes en columnas ("Total bruto | Base imponible | IVA |
// Tot. factura" y debajo las cifras) o pegados unos a otros ("…2120/05/202610.540,8012.754,37 €").
// Si cuadran varias, la de la base ya leída o, si no, la de mayor total.
function cuadreDeImportes(texto: string, baseLeida: number | null): Cuadre | null {
  const hay = new Set<number>(); // en céntimos
  for (const m of texto.matchAll(/(?=(\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2}))/g)) {
    const v = aNumero(m[1]);
    if (v !== null) hay.add(Math.round(v * 100));
  }
  let mejor: Cuadre | null = null;
  for (const base of hay) {
    if (base < 100) continue;
    for (const ivaPct of TIPOS_IVA) {
      const exacta = Math.round((base * ivaPct) / 100);
      const cuota = [exacta, exacta - 1, exacta + 1].find((c) => hay.has(c));
      if (cuota === undefined) continue;
      const irpfPct = TIPOS_IRPF.find((irpf) => {
        const retencion = Math.round((base * irpf) / 100);
        return (!irpf || hay.has(retencion)) && hay.has(base + cuota - retencion);
      });
      if (irpfPct === undefined) continue;
      const c = { base: base / 100, ivaPct, irpfPct: irpfPct || null, total: (base + cuota - Math.round((base * irpfPct) / 100)) / 100 };
      if (baseLeida !== null && Math.abs(c.base - baseLeida) < 0.005) return c;
      if (!mejor || c.total > mejor.total) mejor = c;
    }
  }
  return mejor;
}

export function leerDatosFactura(texto: string): DatosLeidos {
  // Espacios duros y guiones raros (en algunas facturas el guion del número sale como un carácter nulo)
  const t = texto.replace(/\u00a0/g, " ").replace(/[\u0000\u2010-\u2015\u2212]/g, "-");
  let base = importeTras(t, [/base\s*imponible/, /total\s*sujeto\s*al\s*i\.?v\.?a/, /importe\s*neto|total\s*honorarios|total\s*importes\s*brutos/, /subtotal/, /\bbase\b/]);
  let total = importeTras(t, [/total\s*factura(?:\s*en\s*euros)?/, /importe\s*a\s*pagar|total\s*a\s*pagar|importe\s*total|amount\s*due/, /\btotal\b/]);
  let ivaPct = porcentajeTras(t, /i\.?v\.?a\.?/);
  let irpfPct = porcentajeTras(t, /i\.?r\.?p\.?f\.?|retenci[oó]n/);
  // Si no pone los % pero sí la base y el total, se deducen (IVA 21/10/4/0 % y retención 0/15/7/19 %)
  if ((ivaPct === null || irpfPct === null) && base && total) {
    for (const iva of ivaPct !== null ? [ivaPct] : [...TIPOS_IVA, 0]) {
      const irpf = (irpfPct !== null ? [irpfPct] : TIPOS_IRPF).find((x) => Math.abs(base! * (1 + iva / 100 - x / 100) - total!) < 0.05);
      if (irpf !== undefined) {
        ivaPct = iva;
        irpfPct = irpf || null;
        break;
      }
    }
  }
  // Si lo leído junto a las etiquetas no cuadra con ningún IVA, se busca en todo el documento
  const cuadra = base !== null && total !== null && Boolean(ivaPct) && Math.abs(base * (1 + ivaPct! / 100 - (irpfPct ?? 0) / 100) - total) < 0.05;
  if (!cuadra) {
    const c = cuadreDeImportes(t, base);
    if (c) ({ base, ivaPct, irpfPct, total } = c);
  }
  return { nif: buscarNif(t), iban: buscarIban(t), numero: buscarNumero(t), fecha: buscarFecha(t), base, ivaPct, irpfPct, total };
}
