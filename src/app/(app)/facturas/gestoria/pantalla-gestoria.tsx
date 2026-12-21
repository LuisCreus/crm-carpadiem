"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Cabecera } from "@/components/cabecera";
import { Etiqueta } from "@/components/etiqueta-estado";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Campo, claseSelect } from "@/components/campo";
import { formatoEuros, formatoFecha, horaMadrid, hoyMadrid } from "@/lib/formato";
import { pasarTrimestre, prepararCorreoTrimestre, verTrimestre, type CorreoPreparado } from "@/lib/gestoria";
import { correoGestoria, esNueva, nombreZipTrimestre, resumenCorreo, type Cuales, type FilaGestoria, type Trimestre, type Ubicacion } from "@/lib/gestoria-correo";
import { trimestreDe } from "@/lib/rentabilidad";
import { PestanasFacturas } from "../pestanas";
import { useSoloLectura } from "@/components/usuario";

const UBICACION: Record<Ubicacion, string> = {
  pendiente: "En PENDIENTE SARA",
  trimestre: "Ya en su trimestre",
  otra: "En otra carpeta",
  sin_archivo: "Sin PDF",
  papel: "En papel · se entrega en mano",
};

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
// «21 PDF (6 emitidas y 15 recibidas)»
function textoPdfs(p: { emitidas: number; recibidas: number }): string {
  const n = p.emitidas + p.recibidas;
  if (!n) return "ningún PDF";
  const partes = [p.emitidas > 0 ? cuantos(p.emitidas, "emitida", "emitidas") : null, p.recibidas > 0 ? cuantos(p.recibidas, "recibida", "recibidas") : null].filter(Boolean).join(" y ");
  return `${n} PDF (${partes})`;
}

function Lista({ titulo, filas }: { titulo: string; filas: FilaGestoria[] }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-[15px] font-semibold">{titulo} <span className="font-normal text-muted-foreground">· {filas.length}</span></h2>
      {filas.length === 0 ? <p className="text-sm text-muted-foreground">No hay facturas en este trimestre.</p> : (
        <ul className="divide-y rounded-xl border bg-card">
          {filas.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm md:px-5">
              <div className="min-w-0 flex-[1_1_240px]">
                <div className="font-medium">{f.nombre}</div>
                <div className="truncate text-[13px] text-muted-foreground">{formatoFecha(f.fecha)}{f.archivo && ` · ${f.archivo}`}</div>
              </div>
              <span className="text-[13px] text-muted-foreground">{UBICACION[f.ubicacion]}</span>
              {!f.pasadaAt
                ? <Etiqueta className="bg-[#FDF3E1] text-[#8A5A0B]">Por pasar</Etiqueta>
                : f.ubicacion === "pendiente"
                  ? <Etiqueta className="bg-[#FDF3E1] text-[#8A5A0B]">PDF sin pasar</Etiqueta>
                  : <Etiqueta className="bg-[#E8F4EC] text-[#25683D]">Pasada {formatoFecha(f.pasadaAt)}</Etiqueta>}
              <span className="w-24 text-right font-medium">{formatoEuros(f.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Gestoría: facturas de cada trimestre (emitidas y recibidas) y el botón «Pasar a la gestoría»
export function PantallaGestoria() {
  const soloLectura = useSoloLectura();
  const hoy = hoyMadrid();
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)));
  const [t, setT] = useState(trimestreDe(hoy));
  // Datos del trimestre cargado (clave año-trimestre-versión): si la clave no coincide, está cargando
  const [cargado, setCargado] = useState<{ clave: string; datos: Trimestre | null } | null>(null);
  const [version, setVersion] = useState(0);
  const clave = `${anio}-${t}-${version}`;
  const [dialogo, setDialogo] = useState(false);

  useEffect(() => {
    let vigente = true;
    verTrimestre(anio, t).then((r) => {
      if (!vigente) return;
      if (!r.ok) toast.error(r.error);
      setCargado({ clave, datos: r.ok ? r.datos : null });
    }).catch(() => {
      if (!vigente) return;
      toast.error("No se han podido mirar las carpetas de SharePoint. Recarga la página.");
      setCargado({ clave, datos: null });
    });
    return () => { vigente = false; };
  }, [anio, t, clave]);
  const cargando = cargado?.clave !== clave;
  const datos = cargando ? null : cargado.datos;

  const filas = datos?.filas ?? [];
  const porPasar = filas.filter((f) => !f.pasadaAt);
  // PDF que siguen en PENDIENTE SARA (también el que se le puso a una factura después de pasarla)
  const pdfPendientes = new Set(filas.filter((f) => f.ubicacion === "pendiente" && f.archivoId).map((f) => f.archivoId)).size;
  // Facturas en papel: no hay PDF que mandar; se llevan en mano
  const enMano = porPasar.filter((f) => f.ubicacion === "papel");
  const hayNuevo = filas.some(esNueva);

  return (
    <>
      <Cabecera titulo="Facturas" subtitulo="Lo que hay que pasar a la gestoría cada trimestre">
        <select aria-label="Trimestre" className={cn(claseSelect, "w-auto")} value={t} onChange={(e) => setT(Number(e.target.value))}>
          {[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}º trimestre</option>)}
        </select>
        <select aria-label="Año" className={cn(claseSelect, "w-auto")} value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
          {[anio - 1, anio, anio + 1].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Cabecera>
      <PestanasFacturas activa="gestoria" />

      {cargando && <p className="text-sm text-muted-foreground">Mirando las carpetas de SharePoint…</p>}
      {!cargando && datos && (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
            <div className="min-w-0 flex-1 text-sm">
              {porPasar.length > 0 ? (
                <><b>{porPasar.length}</b> {porPasar.length === 1 ? "factura por pasar" : "facturas por pasar"} · {pdfPendientes} PDF en PENDIENTE SARA{enMano.length > 0 && ` · ${enMano.length} en papel, para dar en mano`}</>
              ) : pdfPendientes > 0 ? (
                <>Las facturas están pasadas, pero {pdfPendientes === 1 ? "queda 1 PDF" : `quedan ${pdfPendientes} PDF`} en PENDIENTE SARA que la gestoría todavía no tiene.</>
              ) : filas.length ? "Todo este trimestre está pasado a la gestoría." : "No hay facturas en este trimestre."}
            </div>
            {!soloLectura && filas.length > 0 && <Button onClick={() => setDialogo(true)}>{hayNuevo ? "Pasar a la gestoría" : "Volver a preparar el correo"}</Button>}
          </div>

          <Lista titulo="Emitidas" filas={filas.filter((f) => f.tipo === "emitida")} />
          <Lista titulo="Recibidas" filas={filas.filter((f) => f.tipo === "recibida")} />

          {datos.sueltos.length > 0 && (
            <section className="rounded-xl border border-dashed bg-card p-4 text-sm">
              <div className="mb-1 font-medium">Archivos de PENDIENTE SARA que no están en el CRM</div>
              <p className="mb-2 text-[13px] text-muted-foreground">No se mandan a la gestoría ni se mueven: apúntalos en el CRM (las recibidas, en Facturas → Recibidas) o quítalos de la carpeta si sobran.</p>
              <ul className="list-disc pl-5 text-[13px]">{datos.sueltos.map((s) => <li key={s}>{s}</li>)}</ul>
            </section>
          )}
        </>
      )}

      {dialogo && datos && (
        <DialogoGestoria anio={anio} t={t} datos={datos} cerrar={(cambiado) => {
          setDialogo(false);
          if (cambiado) setVersion((v) => v + 1);
        }} />
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// Pasar el trimestre: se revisa lo que va, el asunto y el texto; se crea un borrador con el ZIP de los PDF y
// el Excel, y se pasan las facturas (PDF a su carpeta, marcadas, Excel guardado). Se envía desde Outlook.
// ---------------------------------------------------------------------
type Pasado = { movidos: number; marcadas: number; excelUrl: string };
type Hecho = { correo: CorreoPreparado | null; pasado: Pasado | null; errorPasar: string | null };
const CORTADO = "se ha cortado la conexión o el servidor ha tardado demasiado";

function DialogoGestoria({ anio, t, datos, cerrar }: { anio: number; t: number; datos: Trimestre; cerrar: (cambiado: boolean) => void }) {
  const filas = datos.filas;
  const [hora] = useState(() => horaMadrid());
  const [cuales, setCuales] = useState<Cuales>("todas");
  // Mientras nadie los cambie, el asunto y el texto son los propuestos
  const [asuntoEscrito, setAsunto] = useState<string | null>(null);
  const [textoEscrito, setTexto] = useState<string | null>(null);
  const [paso, setPaso] = useState<null | "correo" | "pasar">(null);
  const [hecho, setHecho] = useState<Hecho | null>(null);

  // Solo se da a elegir si hay facturas que la gestoría ya tiene y otras que no
  const elegir = filas.some(esNueva) && filas.some((f) => !esNueva(f));
  const todas = useMemo(() => resumenCorreo(filas, "todas"), [filas]);
  const nuevas = useMemo(() => resumenCorreo(filas, "nuevas"), [filas]);
  const resumen = cuales === "nuevas" ? nuevas : todas;
  const propuesto = useMemo(() => correoGestoria({
    anio, t, emitidas: resumen.emitidas, recibidas: resumen.recibidas, enPapel: resumen.enPapel.length, soloNuevas: cuales === "nuevas",
    hora, nombre: datos.nombreGestoria, firma: datos.firma,
  }), [anio, t, resumen, cuales, hora, datos.nombreGestoria, datos.firma]);
  const asunto = asuntoEscrito ?? propuesto.asunto;
  const texto = textoEscrito ?? propuesto.texto;

  // Lo que se hace además del correo, vaya lo que vaya en él
  const aMover = new Set(filas.filter((f) => f.ubicacion === "pendiente" && f.archivoId).map((f) => f.archivoId)).size;
  const aMarcar = filas.filter((f) => !f.pasadaAt).length;
  const carpeta = `${anio}/${t} TRIMESTRE`;

  async function pasar(correo: CorreoPreparado | null) {
    setPaso("pasar");
    const r = await pasarTrimestre(anio, t).catch(() => ({ ok: false as const, error: CORTADO }));
    setPaso(null);
    setHecho({ correo, pasado: r.ok ? { movidos: r.movidos, marcadas: r.marcadas, excelUrl: r.excelUrl } : null, errorPasar: r.ok ? null : r.error });
  }

  async function preparar() {
    if (!datos.buzon) return pasar(null);
    setPaso("correo");
    const r = await prepararCorreoTrimestre(anio, t, { asunto, texto, cuales }).catch(() => ({ ok: false as const, error: `${CORTADO}. Mira en Borradores de Outlook antes de repetirlo, por si el borrador ya está creado` }));
    if (!r.ok) {
      setPaso(null);
      return toast.error(`No se ha podido preparar el correo: ${r.error}`, { duration: 20000 });
    }
    await pasar(r);
  }

  const ocupado = paso !== null;
  const c = hecho?.correo;
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto && !ocupado) cerrar(hecho !== null); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Pasar el {t}º trimestre de {anio} a la gestoría</DialogTitle>
          <DialogDescription>
            {datos.buzon
              ? `Se crea un borrador en ${datos.buzon} con un ZIP con los PDF de las facturas y el Excel resumen. No se envía nada: lo revisas y lo envías tú desde Outlook.`
              : "El correo no está configurado en el CRM: se pasan las facturas y se guarda el Excel, y el correo lo preparas tú."}
          </DialogDescription>
        </DialogHeader>

        {hecho ? (
          <div className="grid gap-3 text-sm">
            {c && (
              <p>
                El borrador ya está en {c.buzon}: lleva adjunto el Excel resumen
                {c.zip?.adjunto ? <> y el ZIP con {textoPdfs(c.pdfs)}, que pesa {c.zip.peso}.</> : "."}
              </p>
            )}
            {c && !c.zip && <p className="text-muted-foreground">No había ningún PDF que adjuntar: va solo el Excel.</p>}
            {c?.zip && !c.zip.adjunto && (
              <p className="rounded-lg border border-[#F0DDB8] bg-[#FDF3E1] px-3 py-2 text-[#8A5A0B]">
                El ZIP con {textoPdfs(c.pdfs)} no va en el borrador ({c.zip.motivo}).{" "}
                {c.zip.url
                  ? <>Está guardado en SharePoint: <a href={c.zip.url} target="_blank" rel="noreferrer" className="underline">{c.zip.nombre}</a>. Descárgalo y adjúntalo tú al correo, o mándaselo a la gestoría con un enlace de descarga.</>
                  : "Vuelve a preparar el correo dentro de un rato."}
              </p>
            )}
            {c?.sinDestinatario && <p className="text-muted-foreground">Falta el correo de la gestoría en Ajustes: pon tú el destinatario en el borrador.</p>}
            {c && c.sinArchivo.length > 0 && <p className="text-[#8A5A0B]">Sin archivo (van en el Excel, pero no en el ZIP): {c.sinArchivo.join(", ")}.</p>}
            {hecho.pasado && (
              <p className="text-muted-foreground">
                {c ? "Además: " : ""}
                {[
                  hecho.pasado.movidos > 0 ? `${hecho.pasado.movidos} PDF ${hecho.pasado.movidos === 1 ? "movido" : "movidos"} a ${carpeta}` : null,
                  hecho.pasado.marcadas > 0 ? `${cuantos(hecho.pasado.marcadas, "factura marcada", "facturas marcadas")} como ${hecho.pasado.marcadas === 1 ? "pasada" : "pasadas"}` : null,
                  `el Excel resumen guardado en ${carpeta}`,
                ].filter(Boolean).join(" · ")}.
                {!c && <> <a href={hecho.pasado.excelUrl} target="_blank" rel="noreferrer" className="underline">Abrir el Excel</a></>}
              </p>
            )}
            {hecho.errorPasar && (
              <div className="rounded-lg border border-[#F1C4C4] bg-[#FDECEC] px-3 py-2 text-[#A12B2B]">
                {c ? "El borrador está preparado, pero no" : "No"} se ha terminado de pasar el trimestre (mover los PDF, marcar las facturas y guardar el Excel): {hecho.errorPasar}.
                <div className="mt-2"><Button size="sm" variant="outline" disabled={ocupado} onClick={() => pasar(hecho.correo)}>{ocupado ? "Reintentando…" : "Reintentar"}</Button></div>
              </div>
            )}
            {c && <p className="text-muted-foreground">No se ha enviado nada: revisa el borrador y envíalo tú desde Outlook.</p>}
            <DialogFooter>
              <Button variant="outline" disabled={ocupado} onClick={() => cerrar(true)}>Cerrar</Button>
              {c && <Button render={<a href={c.enlace} target="_blank" rel="noreferrer" />}>Abrir en Outlook</Button>}
            </DialogFooter>
          </div>
        ) : (
          <>
            {datos.buzon && (
              <>
                {elegir ? (
                  <fieldset className="grid gap-1.5 text-sm">
                    <legend className="mb-1.5 font-medium">Qué facturas van adjuntas</legend>
                    <label className="flex items-start gap-2">
                      <input type="radio" name="ge-cuales" className="mt-0.5 accent-primary" checked={cuales === "todas"} onChange={() => setCuales("todas")} />
                      <span>Todo el trimestre <span className="text-muted-foreground">· {textoPdfs(todas)}</span></span>
                    </label>
                    <label className="flex items-start gap-2">
                      <input type="radio" name="ge-cuales" className="mt-0.5 accent-primary" checked={cuales === "nuevas"} onChange={() => setCuales("nuevas")} />
                      <span>Solo lo que la gestoría todavía no tiene <span className="text-muted-foreground">· {textoPdfs(nuevas)}</span></span>
                    </label>
                  </fieldset>
                ) : (
                  <p className="text-sm"><b>Van adjuntas todas las facturas del trimestre:</b> {textoPdfs(resumen)}.</p>
                )}
                <p className="text-[13px] text-muted-foreground">
                  Adjuntos: {resumen.emitidas + resumen.recibidas > 0 ? <>«{nombreZipTrimestre(anio, t)}», con las carpetas 01. EMITIDAS y 02. RECIBIDAS, y el</> : "solo el"} Excel resumen del trimestre completo (en la columna «Documento» pone el nombre de cada PDF).
                </p>

                {resumen.emitidasSinPdf.length > 0 && (
                  <p className="rounded-lg border border-[#F1C4C4] bg-[#FDECEC] px-3 py-2 text-sm text-[#A12B2B]">
                    {resumen.emitidasSinPdf.length === 1 ? "Una factura emitida no tiene" : `${resumen.emitidasSinPdf.length} facturas emitidas no tienen`} PDF ({resumen.emitidasSinPdf.map((f) => f.nombre.split(" · ")[0]).join(", ")}).
                    Genera el PDF en Facturas → Emitidas y vuelve aquí; si sigues, {resumen.emitidasSinPdf.length === 1 ? "irá" : "irán"} en el Excel pero no en el ZIP.
                  </p>
                )}
                {resumen.sinDocumento > 0 && (
                  <p className="text-[13px] text-muted-foreground">
                    {resumen.sinDocumento === 1 ? "1 gasto no tiene factura adjunta (cargo sin factura): va" : `${resumen.sinDocumento} gastos no tienen factura adjunta (cargos sin factura): van`} en el Excel como «Sin documento», pero no en el ZIP.
                  </p>
                )}
              </>
            )}
            {resumen.enPapel.length > 0 && (
              <div className="rounded-lg border bg-background p-3 text-sm">
                <b>{resumen.enPapel.length === 1 ? "1 factura en papel" : `${resumen.enPapel.length} facturas en papel`}</b>: no {resumen.enPapel.length === 1 ? "va" : "van"} en el ZIP. En el Excel {resumen.enPapel.length === 1 ? "sale" : "salen"} como
                «En papel» y se {resumen.enPapel.length === 1 ? "la" : "las"} das tú en mano a la gestoría:
                <ul className="mt-1 list-disc pl-5 text-[13px] text-muted-foreground">
                  {resumen.enPapel.map((f) => <li key={f.id}>{f.nombre} · {formatoFecha(f.fecha)} · {formatoEuros(f.total)}</li>)}
                </ul>
              </div>
            )}
            {datos.sueltos.length > 0 && (
              <p className="text-[13px] text-muted-foreground">
                En 01. PENDIENTE SARA hay {datos.sueltos.length === 1 ? "un archivo que no es" : `${datos.sueltos.length} archivos que no son`} de ninguna factura del CRM. No {datos.sueltos.length === 1 ? "va" : "van"} en el correo ni se {datos.sueltos.length === 1 ? "mueve" : "mueven"}: {datos.sueltos.slice(0, 5).map((s) => s.split("/").pop()).join(", ")}{datos.sueltos.length > 5 ? ` y ${datos.sueltos.length - 5} más` : ""}.
              </p>
            )}

            <div className="text-sm">
              <div className="mb-1 text-[13px] text-muted-foreground">{datos.buzon ? "Además, al crear el borrador:" : "Lo que se hace:"}</div>
              <ul className="list-disc space-y-0.5 pl-5">
                {aMover > 0 && <li>{aMover === 1 ? "Se mueve 1 PDF" : `Se mueven ${aMover} PDF`} de 01. PENDIENTE SARA a {carpeta}.</li>}
                {aMarcar > 0 && <li>{aMarcar === 1 ? "Se marca 1 factura como pasada" : `Se marcan ${aMarcar} facturas como pasadas`} a la gestoría.</li>}
                <li>Se guarda el Excel resumen en {carpeta}.</li>
              </ul>
            </div>

            {datos.buzon && (
              <>
                <p className="text-sm">
                  <span className="text-muted-foreground">Para: </span>
                  {datos.emailGestoria ?? "falta el correo de la gestoría en Ajustes (lo podrás poner en el borrador)"}
                </p>
                <Campo id="ge-asunto" etiqueta="Asunto">
                  <Input id="ge-asunto" value={asunto} onChange={(e) => setAsunto(e.target.value)} />
                </Campo>
                <Campo id="ge-texto" etiqueta="Texto">
                  <Textarea id="ge-texto" rows={9} value={texto} onChange={(e) => setTexto(e.target.value)} />
                </Campo>
              </>
            )}
            <DialogFooter>
              <Button variant="outline" disabled={ocupado} onClick={() => cerrar(false)}>Cancelar</Button>
              <Button disabled={ocupado || !filas.length || (Boolean(datos.buzon) && !texto.trim())} onClick={preparar}>
                {paso === "correo" ? "Preparando el correo… (puede tardar un minuto)" : paso === "pasar" ? "Moviendo los PDF…" : datos.buzon ? "Crear borrador" : "Pasar sin correo"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
