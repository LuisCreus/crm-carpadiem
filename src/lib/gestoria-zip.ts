// El ZIP con los PDF de las facturas del trimestre para la gestoría (las rutas llegan ya sin repetir)
import JSZip from "jszip";

export type ArchivoZip = { ruta: string; contenido: Uint8Array };

export async function zipDe(archivos: ArchivoZip[]): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const a of archivos) zip.file(a.ruta, a.contenido);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
