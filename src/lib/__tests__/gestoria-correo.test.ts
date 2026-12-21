import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  LIMITE_ZIP, cabeEnCorreo, conArchivo, correoGestoria, esNueva, filasDelCorreo, nombreZipTrimestre, nombresEnZip, nombresSinRepetir, pesoLegible,
  primerNombre, resumenCorreo, separarCorreos, type FilaGestoria,
} from "../gestoria-correo";
import { zipDe } from "../gestoria-zip";
import { ADJUNTO_DE_UNA_VEZ, PARTE_ADJUNTO, partesDeAdjunto } from "../graph/adjuntos";
import { horaMadrid } from "../formato";

const fila = (x: Partial<FilaGestoria>): FilaGestoria => ({
  id: "f", tipo: "recibida", nombre: "Proveedor · nº 1", detalle: "", fecha: "2026-11-03", total: 100,
  archivo: "Factura.pdf", archivoId: "A1", ubicacion: "trimestre", pasadaAt: "2026-12-21T11:52:00Z", ...x,
});

// Un 4º trimestre ya pasado al que se le añaden tres cosas después
const TRIMESTRE: FilaGestoria[] = [
  fila({ id: "e1", tipo: "emitida", nombre: "CD 2026/27 · Peñalagos", archivo: "FACTURA CD 2026-27.pdf", archivoId: "E1" }),
  fila({ id: "e2", tipo: "emitida", nombre: "CD 2026/28 · Unrated", archivo: "FACTURA CD 2026-28.pdf", archivoId: "E2" }),
  fila({ id: "e3", tipo: "emitida", nombre: "CD 2026/29 · Sin PDF", archivo: null, archivoId: null, ubicacion: "sin_archivo", pasadaAt: null }),
  // Una factura repartida entre dos eventos: dos gastos, un solo PDF
  fila({ id: "r1", archivo: "FACTURA 00021.pdf", archivoId: "R1" }),
  fila({ id: "r2", archivo: "FACTURA 00021.pdf", archivoId: "R1" }),
  // Se pasó como cargo sin factura y la factura se enlazó después: el PDF sigue en PENDIENTE SARA
  fila({ id: "r3", archivo: "Invoice-0001.pdf", archivoId: "R3", ubicacion: "pendiente" }),
  // Nueva del todo
  fila({ id: "r4", archivo: "FACTURA 8.pdf", archivoId: "R4", ubicacion: "pendiente", pasadaAt: null }),
  // Cargo del banco sin factura y factura en papel
  fila({ id: "r5", archivo: null, archivoId: null, ubicacion: "sin_archivo" }),
  fila({ id: "r6", nombre: "Plásticos Resop", archivo: null, archivoId: null, ubicacion: "papel", pasadaAt: null }),
];

describe("qué va en el correo de la gestoría", () => {
  it("es nuevo lo que no se ha pasado y lo que se pasó sin su PDF", () => {
    expect(esNueva({ pasadaAt: null, ubicacion: "pendiente" })).toBe(true);
    expect(esNueva({ pasadaAt: null, ubicacion: "papel" })).toBe(true);
    expect(esNueva({ pasadaAt: "2026-12-21T11:52:00Z", ubicacion: "trimestre" })).toBe(false);
    expect(esNueva({ pasadaAt: "2026-12-21T11:52:00Z", ubicacion: "sin_archivo" })).toBe(false);
    // Pasada, pero su PDF sigue en PENDIENTE SARA: a la gestoría no le ha llegado
    expect(esNueva({ pasadaAt: "2026-12-21T11:52:00Z", ubicacion: "pendiente" })).toBe(true);
  });

  it("tiene archivo que adjuntar si lo hay en SharePoint", () => {
    expect(conArchivo({ archivoId: "A", ubicacion: "trimestre" })).toBe(true);
    expect(conArchivo({ archivoId: "A", ubicacion: "otra" })).toBe(true);
    expect(conArchivo({ archivoId: "A", ubicacion: "sin_archivo" })).toBe(false); // apuntado, pero ya no está
    expect(conArchivo({ archivoId: null, ubicacion: "papel" })).toBe(false);
  });

  it("todo el trimestre: cada PDF se cuenta una vez", () => {
    expect(filasDelCorreo(TRIMESTRE, "todas")).toHaveLength(9);
    const r = resumenCorreo(TRIMESTRE, "todas");
    expect([r.emitidas, r.recibidas]).toEqual([2, 3]); // R1 (compartido), R3 y R4
    expect(r.emitidasSinPdf.map((f) => f.id)).toEqual(["e3"]);
    expect(r.enPapel.map((f) => f.id)).toEqual(["r6"]);
    expect(r.sinDocumento).toBe(1); // el cargo sin factura; la de papel no cuenta aquí
  });

  it("solo lo nuevo: lo que la gestoría todavía no tiene", () => {
    expect(filasDelCorreo(TRIMESTRE, "nuevas").map((f) => f.id)).toEqual(["e3", "r3", "r4", "r6"]);
    const r = resumenCorreo(TRIMESTRE, "nuevas");
    expect([r.emitidas, r.recibidas]).toEqual([0, 2]);
    expect(r.sinDocumento).toBe(0);
    expect(r.enPapel).toHaveLength(1);
  });
});

describe("los adjuntos", () => {
  it("dos archivos no se llaman igual en la misma carpeta", () => {
    expect(nombresSinRepetir(["a.pdf", "A.pdf", "a.pdf", "sin extension", "sin extension"])).toEqual(["a.pdf", "A (2).pdf", "a (3).pdf", "sin extension", "sin extension (2)"]);
    // Al mover a una carpeta donde ya hay archivos, no se pisa ninguno
    expect(nombresSinRepetir(["Factura.pdf", "otra.pdf"], ["FACTURA.PDF", "Factura (2).pdf"])).toEqual(["Factura (3).pdf", "otra.pdf"]);
  });

  it("cada archivo tiene su sitio en el ZIP: emitidas y recibidas en su carpeta", () => {
    const nombres = nombresEnZip([
      { tipo: "emitida", archivoId: "E1", archivoNombre: "FACTURA CD 2026-27.pdf" },
      { tipo: "recibida", archivoId: "R1", archivoNombre: "Factura.pdf" },
      { tipo: "recibida", archivoId: "R1", archivoNombre: "Factura.pdf" }, // el mismo archivo en dos gastos
      { tipo: "recibida", archivoId: "R2", archivoNombre: "Factura.pdf" }, // otro archivo con el mismo nombre
      { tipo: "recibida", archivoId: "R3", archivoNombre: null },
      { tipo: "recibida", archivoId: null, archivoNombre: null },
      { tipo: "emitida", archivoId: "E2", archivoNombre: "Factura.pdf" }, // mismo nombre, otra carpeta
    ]);
    expect(nombres.size).toBe(5);
    expect(nombres.get("E1")).toEqual({ carpeta: "01. EMITIDAS", nombre: "FACTURA CD 2026-27.pdf" });
    expect(nombres.get("E2")).toEqual({ carpeta: "01. EMITIDAS", nombre: "Factura.pdf" });
    expect(nombres.get("R1")).toEqual({ carpeta: "02. RECIBIDAS", nombre: "Factura.pdf" });
    expect(nombres.get("R2")).toEqual({ carpeta: "02. RECIBIDAS", nombre: "Factura (2).pdf" });
    expect(nombres.get("R3")).toEqual({ carpeta: "02. RECIBIDAS", nombre: "Factura (3).pdf" });
  });

  it("un nombre con barras o signos raros no abre carpetas dentro del ZIP", () => {
    const nombres = nombresEnZip([{ tipo: "recibida", archivoId: "R1", archivoNombre: "Factura 12/2026: \"copia\".pdf" }, { tipo: "recibida", archivoId: "R2", archivoNombre: "   " }]);
    expect(nombres.get("R1")!.nombre).toBe("Factura 12-2026- -copia-.pdf");
    expect(nombres.get("R2")!.nombre).toBe("Factura.pdf");
  });

  it("el nombre de un archivo no cambia de un correo a otro del mismo trimestre", () => {
    const piezas = [
      { tipo: "recibida" as const, archivoId: "R1", archivoNombre: "Factura.pdf" },
      { tipo: "recibida" as const, archivoId: "R2", archivoNombre: "Factura.pdf" },
    ];
    // Aunque en el correo solo vaya el segundo, se sigue llamando «Factura (2).pdf», como en el Excel
    expect(nombresEnZip(piezas).get("R2")!.nombre).toBe("Factura (2).pdf");
  });

  it("el ZIP lleva cada PDF en su carpeta, con su contenido", async () => {
    const zip = await zipDe([
      { ruta: "01. EMITIDAS/FACTURA CD 2026-27.pdf", contenido: new Uint8Array([1, 2, 3]) },
      { ruta: "02. RECIBIDAS/Factura Ñandú (2).pdf", contenido: new Uint8Array([4, 5]) },
    ]);
    const leido = await JSZip.loadAsync(zip);
    const archivos = Object.values(leido.files).filter((f) => !f.dir).map((f) => f.name).sort();
    expect(archivos).toEqual(["01. EMITIDAS/FACTURA CD 2026-27.pdf", "02. RECIBIDAS/Factura Ñandú (2).pdf"]);
    expect([...(await leido.file("02. RECIBIDAS/Factura Ñandú (2).pdf")!.async("uint8array"))]).toEqual([4, 5]);
  });

  it("nombre, peso y límite del ZIP", () => {
    expect(nombreZipTrimestre(2026, 4)).toBe("FACTURAS CARPA DIEM 2026 4T.zip");
    expect(pesoLegible(3_774_874)).toBe("3,6 MB");
    expect(pesoLegible(860_160)).toBe("840 KB");
    expect(pesoLegible(10)).toBe("1 KB");
    expect(cabeEnCorreo(LIMITE_ZIP)).toBe(true);
    expect(cabeEnCorreo(LIMITE_ZIP + 1)).toBe(false);
  });

  it("un adjunto grande se sube a Outlook por partes seguidas, sin huecos y de menos de 4 MB", () => {
    expect(PARTE_ADJUNTO % 327_680).toBe(0); // Microsoft pide múltiplos de 320 KiB
    expect(PARTE_ADJUNTO).toBeLessThan(4 * 1024 * 1024);
    expect(ADJUNTO_DE_UNA_VEZ).toBeLessThan(PARTE_ADJUNTO);
    const total = 2 * PARTE_ADJUNTO + 1234;
    const partes = partesDeAdjunto(total);
    expect(partes).toEqual([
      { desde: 0, hasta: PARTE_ADJUNTO },
      { desde: PARTE_ADJUNTO, hasta: 2 * PARTE_ADJUNTO },
      { desde: 2 * PARTE_ADJUNTO, hasta: total },
    ]);
    expect(partesDeAdjunto(PARTE_ADJUNTO)).toEqual([{ desde: 0, hasta: PARTE_ADJUNTO }]);
    expect(partesDeAdjunto(0)).toEqual([]);
  });
});

describe("el texto del correo", () => {
  const base = { anio: 2026, t: 4, emitidas: 6, recibidas: 15, enPapel: 0, soloNuevas: false, hora: 10 };

  it("por la mañana, con el nombre de la gestoría y la firma de quien lo manda", () => {
    const c = correoGestoria({ ...base, nombre: " Marta ", firma: "Luis" });
    expect(c.asunto).toBe("Carpa Diem · facturas · 4º trimestre 2026");
    expect(c.texto).toBe([
      "Buenos días, Marta:",
      "",
      "Te envío adjuntas las facturas del 4º trimestre de 2026 (6 emitidas y 15 recibidas) y un Excel con el resumen.",
      "",
      "Muchas gracias.",
      "",
      "Un abrazo,",
      "Luis",
    ].join("\n"));
  });

  it("por la tarde y sin nombre; nunca manda a mirar SharePoint", () => {
    const c = correoGestoria({ ...base, hora: 14, nombre: null });
    expect(c.texto.startsWith("Buenas tardes:\n")).toBe(true);
    expect(c.texto.endsWith("Un abrazo,")).toBe(true);
    expect(c.texto).not.toMatch(/sharepoint|carpeta/i);
  });

  it("una sola factura, en singular", () => {
    expect(correoGestoria({ ...base, emitidas: 1, recibidas: 0 }).texto).toContain("Te envío adjunta la factura del 4º trimestre de 2026 (1 emitida) y un Excel con el resumen.");
    expect(correoGestoria({ ...base, emitidas: 0, recibidas: 1 }).texto).toContain("(1 recibida)");
  });

  it("cuando solo va lo que faltaba", () => {
    expect(correoGestoria({ ...base, emitidas: 0, recibidas: 3, soloNuevas: true }).texto)
      .toContain("Te envío adjuntas las facturas del 4º trimestre de 2026 que faltaban (3 recibidas) y el Excel con el resumen actualizado.");
    expect(correoGestoria({ ...base, emitidas: 1, recibidas: 0, soloNuevas: true }).texto)
      .toContain("Te envío adjunta la factura del 4º trimestre de 2026 que faltaba (1 emitida) y el Excel con el resumen actualizado.");
  });

  it("sin ningún PDF solo va el Excel", () => {
    expect(correoGestoria({ ...base, emitidas: 0, recibidas: 0 }).texto).toContain("Te envío adjunto el Excel con el resumen de las facturas del 4º trimestre de 2026.");
  });

  it("avisa de las facturas en papel, que se dan en mano", () => {
    expect(correoGestoria({ ...base, enPapel: 1 }).texto).toContain("\n\nHay 1 factura recibida en papel: te la damos en mano.\n\nMuchas gracias.");
    expect(correoGestoria({ ...base, enPapel: 3 }).texto).toContain("Hay 3 facturas recibidas en papel: te las damos en mano.");
    expect(correoGestoria(base).texto).not.toContain("papel");
  });

  it("saluda según la hora de Madrid", () => {
    expect(horaMadrid(new Date("2026-12-21T12:30:00Z"))).toBe(13); // invierno: una hora más
    expect(horaMadrid(new Date("2026-07-01T12:30:00Z"))).toBe(14); // verano: dos horas más
    expect(horaMadrid(new Date("2026-12-21T23:30:00Z"))).toBe(0);
  });

  it("la firma es el nombre de pila de quien prepara el correo", () => {
    expect(primerNombre("Luis Creus Larrea")).toBe("Luis");
    expect(primerNombre("  ")).toBe("");
    expect(primerNombre(null)).toBe("");
  });

  it("separa los correos de la gestoría y detecta los que no lo parecen", () => {
    expect(separarCorreos("a@gestoria.es; b@gestoria.es,c@gestoria.es")).toEqual({ buenos: ["a@gestoria.es", "b@gestoria.es", "c@gestoria.es"], malos: [] });
    expect(separarCorreos("a@gestoria.es marta")).toEqual({ buenos: ["a@gestoria.es"], malos: ["marta"] });
    expect(separarCorreos(null)).toEqual({ buenos: [], malos: [] });
  });
});
