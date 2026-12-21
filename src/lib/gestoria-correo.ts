// El correo del trimestre para la gestoría (sin base de datos ni Microsoft): qué facturas lleva, cómo se
// llaman los adjuntos y el asunto y el texto que se proponen. La gestoría no entra en nuestro SharePoint,
// así que las facturas van adjuntas: un ZIP con los PDF («01. EMITIDAS» y «02. RECIBIDAS») y el Excel resumen.
// Planteado como en el CRM de Gilca Sound (Luis, 21/12/2026).

// Dónde está el archivo de una factura. "papel": se entrega en mano a la gestoría (no hay PDF)
export type Ubicacion = "pendiente" | "trimestre" | "otra" | "sin_archivo" | "papel";
export type TipoFila = "emitida" | "recibida";
export type FilaGestoria = {
  id: string; tipo: TipoFila; nombre: string; detalle: string; fecha: string; total: number;
  archivo: string | null; archivoId: string | null; ubicacion: Ubicacion; pasadaAt: string | null;
};
export type Trimestre = {
  filas: FilaGestoria[]; sueltos: string[];
  emailGestoria: string | null; nombreGestoria: string | null;
  // El buzón donde se deja el borrador (null si el correo no está configurado) y el nombre de quien lo prepara
  buzon: string | null; firma: string;
};

// ---------------------------------------------------------------------
// Qué va en el correo
// ---------------------------------------------------------------------
// "todas": el trimestre entero · "nuevas": solo lo que la gestoría todavía no tiene
export type Cuales = "todas" | "nuevas";

// Lo que a la gestoría no le ha llegado: lo que está sin pasar y lo que se pasó antes de tener su PDF
// (el archivo sigue en PENDIENTE SARA: al pasarlo es cuando se mueve a su trimestre)
export const esNueva = (f: Pick<FilaGestoria, "pasadaAt" | "ubicacion">) => !f.pasadaAt || f.ubicacion === "pendiente";
export const conArchivo = (f: Pick<FilaGestoria, "archivoId" | "ubicacion">) => Boolean(f.archivoId) && f.ubicacion !== "sin_archivo" && f.ubicacion !== "papel";
export function filasDelCorreo<T extends Pick<FilaGestoria, "pasadaAt" | "ubicacion">>(filas: T[], cuales: Cuales): T[] {
  return cuales === "nuevas" ? filas.filter(esNueva) : filas;
}

// Lo que lleva el correo. Se cuentan archivos: una factura repartida entre dos eventos es un solo PDF.
export function resumenCorreo(filas: FilaGestoria[], cuales: Cuales) {
  const elegidas = filasDelCorreo(filas, cuales);
  const archivos = (tipo: TipoFila) => new Set(elegidas.filter((f) => f.tipo === tipo && conArchivo(f)).map((f) => f.archivoId)).size;
  return {
    emitidas: archivos("emitida"),
    recibidas: archivos("recibida"),
    enPapel: elegidas.filter((f) => f.ubicacion === "papel"),
    // Una emitida sin PDF es un fallo (hay que generarlo); una recibida sin archivo puede ser un cargo sin factura
    emitidasSinPdf: elegidas.filter((f) => f.tipo === "emitida" && !conArchivo(f)),
    sinDocumento: elegidas.filter((f) => f.tipo === "recibida" && !conArchivo(f) && f.ubicacion !== "papel").length,
  };
}

// ---------------------------------------------------------------------
// Los adjuntos: un ZIP con los PDF y el Excel resumen
// ---------------------------------------------------------------------
export const nombreZipTrimestre = (anio: number, t: number) => `FACTURAS CARPA DIEM ${anio} ${t}T.zip`;
export const CARPETAS_ZIP: Record<TipoFila, string> = { emitida: "01. EMITIDAS", recibida: "02. RECIBIDAS" };

// Un ZIP de más de 25 MB no cabe en un correo: se guarda en SharePoint para mandarlo de otra forma
export const LIMITE_ZIP = 25 * 1024 * 1024;
export const cabeEnCorreo = (bytes: number) => bytes <= LIMITE_ZIP;

// «15,6 MB», «840 KB»
export function pesoLegible(bytes: number): string {
  const numero = (n: number, decimales: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: decimales }).format(n);
  return bytes >= 1024 * 1024 ? `${numero(bytes / 1024 / 1024, 1)} MB` : `${numero(Math.max(1, Math.round(bytes / 1024)), 0)} KB`;
}

// Dos archivos no pueden llamarse igual dentro de una carpeta: el segundo lleva « (2)».
// «ocupados»: los nombres que ya hay en esa carpeta.
export function nombresSinRepetir(nombres: string[], ocupados: string[] = []): string[] {
  const usados = new Set(ocupados.map((n) => n.toLowerCase()));
  return nombres.map((n) => {
    const punto = n.lastIndexOf(".");
    const [base, extension] = punto > 0 ? [n.slice(0, punto), n.slice(punto)] : [n, ""];
    let libre = n;
    for (let i = 2; usados.has(libre.toLowerCase()); i++) libre = `${base} (${i})${extension}`;
    usados.add(libre.toLowerCase());
    return libre;
  });
}

// El nombre de cada archivo del trimestre dentro del ZIP, por el id del archivo. Se calcula con todo el
// trimestre (vaya o no en este correo), para que un archivo se llame igual en todos los correos y en el Excel.
export type PiezaZip = { tipo: TipoFila; archivoId: string | null; archivoNombre: string | null };
// Sin barras ni signos que Windows no admite en un nombre (una barra abriría otra carpeta dentro del ZIP)
const nombreLimpio = (nombre: string | null) => (nombre ?? "").replace(/[\\/:*?"<>|]/g, "-").trim() || "Factura.pdf";
export function nombresEnZip(piezas: PiezaZip[]): Map<string, { carpeta: string; nombre: string }> {
  const mapa = new Map<string, { carpeta: string; nombre: string }>();
  for (const tipo of ["emitida", "recibida"] as const) {
    const distintas = new Map<string, string>();
    for (const p of piezas) {
      if (p.tipo === tipo && p.archivoId && !distintas.has(p.archivoId) && !mapa.has(p.archivoId)) distintas.set(p.archivoId, nombreLimpio(p.archivoNombre));
    }
    const nombres = nombresSinRepetir([...distintas.values()]);
    [...distintas.keys()].forEach((id, i) => mapa.set(id, { carpeta: CARPETAS_ZIP[tipo], nombre: nombres[i] }));
  }
  return mapa;
}

// ---------------------------------------------------------------------
// El correo: asunto y texto propuestos (se pueden cambiar antes de crear el borrador)
// ---------------------------------------------------------------------
// «Luis Creus Larrea» → «Luis»
export const primerNombre = (nombre: string | null | undefined) => (nombre ?? "").trim().split(/\s+/)[0] ?? "";

export function correoGestoria(x: {
  anio: number; t: number;
  emitidas: number; recibidas: number; // archivos que van en el ZIP
  enPapel: number; soloNuevas: boolean;
  hora: number; nombre?: string | null; firma?: string | null;
}): { asunto: string; texto: string } {
  const trimestre = `${x.t}º trimestre de ${x.anio}`;
  const saludo = `${x.hora < 14 ? "Buenos días" : "Buenas tardes"}${x.nombre?.trim() ? `, ${x.nombre.trim()}` : ""}:`;
  const n = x.emitidas + x.recibidas;
  const cuantas = [
    x.emitidas > 0 ? `${x.emitidas} ${x.emitidas === 1 ? "emitida" : "emitidas"}` : null,
    x.recibidas > 0 ? `${x.recibidas} ${x.recibidas === 1 ? "recibida" : "recibidas"}` : null,
  ].filter(Boolean).join(" y ");
  const adjuntas = n === 1 ? "adjunta la factura" : "adjuntas las facturas";
  const frase = n === 0
    ? `Te envío adjunto el Excel con el resumen de las facturas del ${trimestre}.`
    : x.soloNuevas
      ? `Te envío ${adjuntas} del ${trimestre} que ${n === 1 ? "faltaba" : "faltaban"} (${cuantas}) y el Excel con el resumen actualizado.`
      : `Te envío ${adjuntas} del ${trimestre} (${cuantas}) y un Excel con el resumen.`;
  const papel = x.enPapel === 0 ? []
    : ["", x.enPapel === 1 ? "Hay 1 factura recibida en papel: te la damos en mano." : `Hay ${x.enPapel} facturas recibidas en papel: te las damos en mano.`];
  return {
    asunto: `Carpa Diem · facturas · ${x.t}º trimestre ${x.anio}`,
    texto: [saludo, "", frase, ...papel, "", "Muchas gracias.", "", "Un abrazo,", ...(x.firma?.trim() ? [x.firma.trim()] : [])].join("\n"),
  };
}

// «a@x.es; b@y.es» → las direcciones válidas y las que no lo parecen
export function separarCorreos(texto: string | null | undefined): { buenos: string[]; malos: string[] } {
  const trozos = (texto ?? "").split(/[;,\s]+/).map((x) => x.trim()).filter(Boolean);
  const bueno = (x: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
  return { buenos: trozos.filter(bueno), malos: trozos.filter((x) => !bueno(x)) };
}
