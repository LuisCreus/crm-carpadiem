import "server-only";

// Acceso a SharePoint con Microsoft Graph, como la aplicación "CRM Carpa Diem"
// (permiso Sites.Selected: solo el sitio GrupoGS). Todo cuelga de SP_RAIZ:
// durante las pruebas es "CARPA DIEM/00. CRM PRUEBAS"; en producción, "CARPA DIEM".

const GRAPH = "https://graph.microsoft.com/v1.0";

export class ErrorSharePoint extends Error {
  constructor(mensaje: string, public estado?: number) {
    super(mensaje);
  }
}

export function sharepointConfigurado(): boolean {
  return Boolean(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_TENANT_ID && process.env.AZURE_AD_CLIENT_SECRET);
}

const config = () => ({
  host: process.env.SP_HOST ?? "gilcasoundsl749.sharepoint.com",
  sitio: process.env.SP_SITIO ?? "/sites/GrupoGS",
  raiz: (process.env.SP_RAIZ ?? "CARPA DIEM/00. CRM PRUEBAS").replace(/\/+$/, ""),
  plantillas: process.env.SP_PLANTILLAS ?? "CARPA DIEM/00. CRM PRUEBAS/02. PLANTILLAS",
});

// Las rutas del CRM empiezan por "CARPA DIEM/…"; aquí se cuelgan de SP_RAIZ
export function rutaReal(ruta: string): string {
  const { raiz } = config();
  return ruta.startsWith("CARPA DIEM/") ? `${raiz}/${ruta.slice("CARPA DIEM/".length)}` : ruta;
}

// ---------------------------------------------------------------------
// Límites: el CRM solo toca lo que hay dentro de "CARPA DIEM" (nunca otras
// carpetas del sitio), no escribe en los originales y no mueve ni borra
// las carpetas principales. Así un id o una ruta manipulados no hacen daño.
// ---------------------------------------------------------------------
const CARPETA_CRM = "CARPA DIEM";
const PROTEGIDOS = [/\/PRESU WORD _ CARPADIEM\.docx$/i, /\/PRESU WORD NEUTRO _ CARPADIEM \.docx$/i, /\/Cuentas_y_facturas_[^/]*\.xlsx$/i];

export function comprobarRuta(ruta: string, escritura = false): string {
  const partes = ruta.split("/");
  if (partes[0] !== CARPETA_CRM || partes.length < 2 || partes.some((p) => !p.trim() || p === "." || p === "..")) {
    throw new ErrorSharePoint(`Ruta fuera de ${CARPETA_CRM}: ${ruta}`, 403);
  }
  if (escritura && PROTEGIDOS.some((x) => x.test(ruta))) throw new ErrorSharePoint(`Ese archivo no se toca desde el CRM: ${ruta}`, 403);
  return ruta;
}

const comprobarId = (id: string) => {
  if (!/^[A-Za-z0-9!_-]+$/.test(id)) throw new ErrorSharePoint("Identificador de SharePoint no válido", 400);
  return encodeURIComponent(id);
};

// Ruta completa de un elemento ("CARPA DIEM/01. CLIENTES/…/archivo.pdf") a partir de su id
async function rutaDeId(id: string): Promise<string | null> {
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/items/${comprobarId(id)}?$select=name,parentReference`);
  if (r.status === 404) return null;
  const e = (await r.json()) as Elemento;
  const padre = decodeURIComponent((e.parentReference?.path ?? "").split("root:")[1] ?? "").replace(/^\/+/, "");
  return padre ? `${padre}/${e.name}` : e.name;
}

// Para leer: el elemento tiene que estar dentro de CARPA DIEM. Para mover, renombrar, sustituir o
// borrar, además a 3 niveles o más (nunca "01. CLIENTES" ni "03. FINANCIERO" enteras) y no un original.
async function permitirId(id: string, escritura: boolean): Promise<string> {
  const ruta = await rutaDeId(id);
  if (ruta === null) throw new ErrorSharePoint("El archivo ya no está en SharePoint", 404);
  comprobarRuta(ruta, escritura);
  if (escritura && ruta.split("/").length < 4) throw new ErrorSharePoint(`Esa carpeta no se mueve ni se borra desde el CRM: ${ruta}`, 403);
  return comprobarId(id);
}

export function rutaPlantilla(plantilla: "carpadiem" | "neutra"): string {
  const nombre = plantilla === "neutra" ? "PLANTILLA CRM NEUTRA _ CARPADIEM.docx" : "PLANTILLA CRM _ CARPADIEM.docx";
  return `${config().plantillas}/${nombre}`;
}

// ---------------------------------------------------------------------
// Token (credenciales de la aplicación), con caché en memoria
// ---------------------------------------------------------------------
let token: { valor: string; caduca: number } | null = null;

async function obtenerToken(): Promise<string> {
  if (token && token.caduca > Date.now() + 60_000) return token.valor;
  if (!sharepointConfigurado()) throw new ErrorSharePoint("Falta configurar Microsoft (AZURE_AD_* en .env.local)");
  const cuerpo = new URLSearchParams({
    client_id: process.env.AZURE_AD_CLIENT_ID!,
    client_secret: process.env.AZURE_AD_CLIENT_SECRET!,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const r = await fetch(`https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST",
    body: cuerpo,
  });
  const datos = await r.json();
  if (!r.ok) throw new ErrorSharePoint(`Microsoft no ha dado acceso: ${datos.error_description ?? datos.error}`, r.status);
  token = { valor: datos.access_token, caduca: Date.now() + datos.expires_in * 1000 };
  return token.valor;
}

async function graph(ruta: string, init: RequestInit = {}, reintento = true): Promise<Response> {
  const r = await fetch(ruta.startsWith("http") ? ruta : `${GRAPH}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${await obtenerToken()}`, ...(init.headers ?? {}) },
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });
  // Token caducado o secreto renovado: se pide otro y se repite una vez
  if (r.status === 401 && reintento) {
    token = null;
    return graph(ruta, init, false);
  }
  if (!r.ok && r.status !== 404) {
    let detalle = "";
    try { detalle = (await r.clone().json()).error?.message ?? ""; } catch { /* sin cuerpo */ }
    throw new ErrorSharePoint(`SharePoint respondió ${r.status}${detalle ? `: ${detalle}` : ""}`, r.status);
  }
  return r;
}

// ---------------------------------------------------------------------
// Sitio y biblioteca "Documentos compartidos"
// ---------------------------------------------------------------------
let drive: { id: string; webUrl: string } | null = null;

async function datosDrive() {
  if (drive) return drive;
  const { host, sitio } = config();
  const s = await (await graph(`/sites/${host}:${sitio}`)).json();
  const d = await (await graph(`/sites/${s.id}/drive`)).json();
  drive = { id: d.id as string, webUrl: d.webUrl as string };
  return drive;
}

async function obtenerDrive(): Promise<string> {
  return (await datosDrive()).id;
}

// Dirección directa del archivo (la que necesita Word de escritorio)
export async function urlDirecta(ruta: string): Promise<string> {
  return `${(await datosDrive()).webUrl}/${ruta.split("/").map(encodeURIComponent).join("/")}`;
}

const codificar = (ruta: string) => ruta.split("/").map(encodeURIComponent).join("/");

export type Elemento = {
  id: string;
  name: string;
  webUrl: string;
  lastModifiedDateTime: string;
  size?: number;
  folder?: unknown;
  parentReference?: { path?: string; id?: string };
};

export async function elementoPorRuta(ruta: string): Promise<Elemento | null> {
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/root:/${codificar(comprobarRuta(ruta))}`);
  return r.status === 404 ? null : ((await r.json()) as Elemento);
}

export async function elementoPorId(id: string): Promise<Elemento | null> {
  const drive = await obtenerDrive();
  const ruta = await rutaDeId(id);
  if (ruta === null) return null;
  comprobarRuta(ruta);
  const r = await graph(`/drives/${drive}/items/${comprobarId(id)}`);
  return r.status === 404 ? null : ((await r.json()) as Elemento);
}

// Crea la carpeta (y las que falten por encima) si no existe
export async function asegurarCarpeta(ruta: string): Promise<Elemento> {
  const existente = await elementoPorRuta(ruta);
  if (existente) return existente;
  comprobarRuta(ruta, true);
  const partes = ruta.split("/");
  const nombre = partes.pop()!;
  const padre = await crearOLeer(partes.join("/"));
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/items/${padre.id}/children`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: nombre, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
  });
  if (r.status === 404) throw new ErrorSharePoint(`No se pudo crear la carpeta ${ruta}`);
  return (await r.json()) as Elemento;
}

// Si dos personas crean la misma carpeta a la vez, la segunda recibe 409: se usa la que ya existe
async function crearOLeer(ruta: string): Promise<Elemento> {
  try {
    return await asegurarCarpeta(ruta);
  } catch (e) {
    const ya = e instanceof ErrorSharePoint && e.estado === 409 ? await elementoPorRuta(ruta) : null;
    if (ya) return ya;
    throw e;
  }
}

export async function descargar(id: string): Promise<Uint8Array> {
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/items/${await permitirId(id, false)}/content`);
  if (r.status === 404) throw new ErrorSharePoint("El archivo ya no está en SharePoint");
  return new Uint8Array(await r.arrayBuffer());
}

// Descarga convertido a PDF (Word → PDF lo hace Microsoft)
// Justo después de subir un archivo, Microsoft a veces aún no puede convertirlo: se reintenta
export async function descargarComoPdf(id: string, intentos = 4): Promise<Uint8Array> {
  const drive = await obtenerDrive();
  const seguro = await permitirId(id, false);
  for (let i = 1; ; i++) {
    try {
      const r = await graph(`/drives/${drive}/items/${seguro}/content?format=pdf`);
      if (r.status === 404) {
        if (i < intentos) throw new ErrorSharePoint("Todavía no disponible", 404);
        throw new ErrorSharePoint("El archivo ya no está en SharePoint");
      }
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      const reintentable = e instanceof ErrorSharePoint && (e.estado === undefined || e.estado === 404 || e.estado === 423 || e.estado === 429 || e.estado >= 500);
      if (i >= intentos || !reintentable) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

// Sube (o sustituye) un archivo en la ruta indicada
export async function subir(ruta: string, contenido: Uint8Array, tipo: string): Promise<Elemento> {
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/root:/${codificar(comprobarRuta(ruta, true))}:/content`, {
    method: "PUT",
    headers: { "Content-Type": tipo },
    body: contenido as unknown as BodyInit,
  });
  return (await r.json()) as Elemento;
}

// Mueve y/o renombra (carpetas o archivos)
export async function moverRenombrar(id: string, carpetaDestino: string | null, nombreNuevo: string): Promise<Elemento> {
  const drive = await obtenerDrive();
  const cuerpo: Record<string, unknown> = { name: nombreNuevo };
  if (/[/\\]/.test(nombreNuevo) || nombreNuevo === "." || nombreNuevo === "..") throw new ErrorSharePoint("Nombre no válido", 400);
  const seguro = await permitirId(id, true);
  if (carpetaDestino) cuerpo.parentReference = { id: (await crearOLeer(comprobarRuta(carpetaDestino, true))).id };
  const r = await graph(`/drives/${drive}/items/${seguro}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return (await r.json()) as Elemento;
}

export const TIPO_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const TIPO_PDF = "application/pdf";

// Enlace para abrir en Word de escritorio
export const enlaceWordEscritorio = (webUrl: string) => `ms-word:ofe|u|${webUrl}`;

// Lo que hay en una carpeta (nombre e id; «folder» si es otra carpeta), o vacío si la carpeta no existe
export async function listarCarpeta(ruta: string): Promise<{ id: string; name: string; folder?: unknown }[]> {
  const carpeta = await elementoPorRuta(ruta);
  if (!carpeta) return [];
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/items/${carpeta.id}/children?$select=id,name,folder&$top=999`);
  return ((await r.json()).value ?? []) as { id: string; name: string; folder?: unknown }[];
}

// Borra un archivo (va a la papelera de reciclaje de SharePoint)
export async function eliminarElemento(id: string): Promise<void> {
  const drive = await obtenerDrive();
  await graph(`/drives/${drive}/items/${await permitirId(id, true)}`, { method: "DELETE" });
}

export const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function rutaCopias(): string {
  return (process.env.SP_COPIAS ?? "CARPA DIEM/00. CRM PRUEBAS/COPIAS DE SEGURIDAD").replace(/\/+$/, "");
}

// Sustituye el contenido de un archivo que ya existe (aunque lo hayan movido de carpeta)
export async function reemplazarContenido(id: string, contenido: Uint8Array, tipo: string): Promise<Elemento> {
  const drive = await obtenerDrive();
  const r = await graph(`/drives/${drive}/items/${await permitirId(id, true)}/content`, {
    method: "PUT",
    headers: { "Content-Type": tipo },
    body: contenido as unknown as BodyInit,
  });
  return (await r.json()) as Elemento;
}
