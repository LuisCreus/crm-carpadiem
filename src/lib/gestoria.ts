"use server";

// Pasar un trimestre a la gestoría. La gestoría no entra en nuestro SharePoint, así que todo le llega por correo:
//   1. «Preparar el correo»: un borrador en Outlook con un ZIP con los PDF de las facturas y el Excel resumen.
//      El CRM nunca envía: lo revisas y lo envías tú.
//   2. «Pasar»: los PDF de 01. PENDIENTE SARA van a la carpeta de su trimestre, las facturas quedan marcadas
//      como pasadas y el Excel se guarda en esa carpeta.
// La pantalla llama a los dos pasos seguidos, primero el correo: si falla, no se ha movido nada.

import { obtenerUsuario } from "@/lib/auth";
import { crearClienteServidor } from "@/lib/supabase/server";
import { TIPO_XLSX, asegurarCarpeta, rutaReal, sharepointConfigurado, subir } from "@/lib/graph/sharepoint";
import { adjuntarABorrador, buzonCorreo, crearBorrador } from "@/lib/graph/correo";
import { carpetaTrimestre, nombreExcelTrimestre } from "@/lib/gestoria-excel";
import { cabeEnCorreo, nombreZipTrimestre, pesoLegible, primerNombre, type Cuales, type Trimestre } from "@/lib/gestoria-correo";
import { componerCorreo, mirarTrimestre, moverYMarcar } from "@/lib/gestoria-servidor";

type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string };

const TIPO_ZIP = "application/zip";

// Los fallos de Microsoft, dichos en claro
function mensaje(e: unknown): string {
  const texto = e instanceof Error ? e.message : "Error desconocido";
  if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError" || /timeout/i.test(texto))) {
    return "Microsoft ha tardado demasiado en contestar. Espera un momento y vuelve a intentarlo";
  }
  return texto;
}

// La pantalla: las facturas del trimestre, dónde está su PDF y qué hay suelto en PENDIENTE SARA
export async function verTrimestre(anio: number, t: number): Promise<Resultado<{ datos: Trimestre }>> {
  try {
    const usuario = await obtenerUsuario();
    if (!usuario.esAdmin) return { ok: false, error: "Solo el administrador" };
    if (!sharepointConfigurado()) throw new Error("SharePoint no está configurado");
    const datos = await mirarTrimestre(await crearClienteServidor(), anio, t);
    return { ok: true, datos: { ...datos, buzon: buzonCorreo(), firma: primerNombre(usuario.nombre) } };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

// ---------------------------------------------------------------------
// 1. Preparar el correo: borrador en Outlook con el Excel y el ZIP de los PDF
// ---------------------------------------------------------------------
export type CorreoPreparado = {
  enlace: string; buzon: string;
  // Falta el email de la gestoría en Ajustes: el destinatario se pone en Outlook
  sinDestinatario: boolean;
  // Los PDF que van en el ZIP
  pdfs: { emitidas: number; recibidas: number };
  // El ZIP: si no se ha podido adjuntar (motivo), queda guardado en la carpeta del trimestre (url)
  zip: { nombre: string; peso: string; adjunto: boolean; motivo: string | null; url: string | null } | null;
  // Facturas con archivo apuntado que ya no está en SharePoint, y emitidas sin PDF: van en el Excel, no en el ZIP
  sinArchivo: string[];
};

export async function prepararCorreoTrimestre(anio: number, t: number, c: { asunto: string; texto: string; cuales: Cuales }): Promise<Resultado<CorreoPreparado>> {
  try {
    if (!(await obtenerUsuario()).esAdmin) return { ok: false, error: "Solo el administrador" };
    const buzon = buzonCorreo();
    if (!buzon) throw new Error("El correo todavía no está configurado en el CRM");
    if (!sharepointConfigurado()) throw new Error("SharePoint no está configurado");
    if (!c.texto?.trim()) throw new Error("Escribe el texto del correo");
    const correo = await componerCorreo(await crearClienteServidor(), anio, t, c.cuales);

    // El borrador, con el Excel; el ZIP se le añade después (por partes si pesa más de 3 MB)
    const b = await crearBorrador({
      para: correo.para, asunto: c.asunto?.trim() || `Carpa Diem · facturas · ${t}º trimestre ${anio}`, texto: c.texto.trim(),
      adjuntos: [{ nombre: nombreExcelTrimestre(anio, t), tipo: TIPO_XLSX, contenido: correo.xlsx }],
    });
    const nombreZip = nombreZipTrimestre(anio, t);
    let adjunto = false;
    let motivo: string | null = null;
    let url: string | null = null;
    if (correo.zip) {
      if (!cabeEnCorreo(correo.zip.length)) motivo = `pesa ${pesoLegible(correo.zip.length)} y en un correo caben 25 MB`;
      else {
        try {
          await adjuntarABorrador(b.id, { nombre: nombreZip, tipo: TIPO_ZIP, contenido: correo.zip });
          adjunto = true;
        } catch (e) {
          motivo = mensaje(e);
        }
      }
      // Si no va en el correo, queda en la carpeta del trimestre para adjuntarlo a mano
      if (!adjunto) {
        try {
          const carpeta = rutaReal(carpetaTrimestre(anio, t));
          await asegurarCarpeta(carpeta);
          url = (await subir(`${carpeta}/${nombreZip}`, correo.zip, TIPO_ZIP)).webUrl;
        } catch (e) {
          motivo = `${motivo}; tampoco se ha podido guardar en SharePoint: ${mensaje(e)}`;
        }
      }
    }
    return {
      ok: true, enlace: b.webLink, buzon, sinDestinatario: !correo.para.length, pdfs: correo.pdfs,
      zip: correo.zip ? { nombre: nombreZip, peso: pesoLegible(correo.zip.length), adjunto, motivo, url } : null,
      sinArchivo: correo.sinArchivo,
    };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

// ---------------------------------------------------------------------
// 2. Pasar: los PDF a la carpeta de su trimestre, las facturas marcadas y el Excel guardado
// ---------------------------------------------------------------------
export async function pasarTrimestre(anio: number, t: number): Promise<Resultado<{ movidos: number; marcadas: number; excelUrl: string }>> {
  try {
    if (!(await obtenerUsuario()).esAdmin) return { ok: false, error: "Solo el administrador" };
    if (!sharepointConfigurado()) throw new Error("SharePoint no está configurado");
    return { ok: true, ...(await moverYMarcar(await crearClienteServidor(), anio, t)) };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}
