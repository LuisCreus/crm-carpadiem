import { describe, expect, it } from "vitest";
import { ibanValido, leerDatosFactura } from "../leer-factura";

const MONTADOR = `
David Mendoza Ruiz
NIF: 12345678Z
C/ Mayor 3, 28001 Madrid
FACTURA Nº 2026-021
Fecha: 05/09/2026
Cliente: CARPADIEM IBERICA, S.L. CIF B26815829
Concepto: Montaje y desmontaje carpas Elena Guinea
Base imponible 1.000,00 €
IVA 21% 210,00 €
Retención IRPF 15% -150,00 €
TOTAL FACTURA 1.060,00 €
Forma de pago: transferencia a ES91 2100 0418 4502 0005 1332
`;

const FURGONETA = `
ALQUILERES RÁPIDOS SL   B87654321
Factura: FR-4471   Fecha de factura 13-06-2026
Furgoneta L2H2 2 días
Subtotal 148,76
IVA (21 %) 31,24
Total 180,00 €
`;

// Importes en columnas: las etiquetas en una línea y las cifras en la siguiente
const COLUMNAS = `
LONAS DEL ESTE S.L.
NIF B12345674
FACTURA
Núm: FAC - 26646
Fecha: 13 de Noviembre de 2026
Cliente: CARPADIEM IBERICA S.L
CIF: B26815829
Albarán ALB - 261489 de fecha 10/11/2026
Lona confeccionada con refuerzo perimetral 2,00 165,00 330,00
Portes 1,00 50,00 50,00
Total Bruto Base Imponible IVA TOT. FACTURA
380,00 380,00 21% 79,80 459,80 EUR
Vencimientos
459,80 13/12/26
`;

// Todo pegado: las etiquetas arriba y las cifras, seguidas y sin espacios, más abajo
const PEGADO = `
Base imponible
I.V.A.
Fecha vencimiento:
Factura nº:
Fecha Expedición:
Total
Fecha Operación:
QR tributario:26999210,00 €2120/05/20261.000,001.210,00 €CALLE MAYOR 1
MADRID20/05/2026PLANTILLA 7CARPAS DEL SUR SL
NIF/CIF: B12345674Transferencia20/05/2026Responsable: Carpas del Sur, S.L con domicilio en Avenida del Mercado, 20, 29601 Marbella
CARPADIEM IBERICA SL1.000,00 €Venta carpa 12x15m 9-marzo-2026
`;

// Factura en inglés: decimales con punto, el mes delante y el guion del número como carácter nulo
const INGLES = `
ABCDEFGH\u00000007 · €73.56 due October 28, 2026 Page 1 of 1
Invoice
Invoice number ABCDEFGH\u00000007
Date of issue October 28, 2026
Date due October 28, 2026
Bill to
CARPADIEM IBÉRICA SL
ES NIF B26815829
Description Qty Unit price Tax Amount
Plan
Oct 28 – Nov 28, 2026
1 €73.56 0% €73.56
Subtotal €73.56
Total €73.56
Amount due €73.56
`;

const ALQUILER = `
FECHA:
FACTURA:
JUAN PÉREZ
N.I.F: X1234567L
Facturar a
CARPA DIEM IBERICA S.L
26/05/2026
AR119
FURGONETA 1234ABC
Fecha de salida - Fecha de entrega: 11/05/2026 AL 11/05/2026
IVA 21% 13,02 €
Total a pagar € 75,00 €
Subtotal € 61,98 €
`;

describe("leer una factura en PDF", () => {
  it("factura de un autónomo con retención de IRPF", () => {
    expect(leerDatosFactura(MONTADOR)).toEqual({
      nif: "12345678Z", iban: "ES91 2100 0418 4502 0005 1332", numero: "2026-021", fecha: "2026-09-05",
      base: 1000, ivaPct: 21, irpfPct: 15, total: 1060,
    });
  });

  it("factura de empresa sin IBAN; no confunde nuestro CIF con el del proveedor", () => {
    const d = leerDatosFactura(FURGONETA);
    expect(d).toMatchObject({ nif: "B87654321", iban: null, numero: "FR-4471", fecha: "2026-06-13", base: 148.76, ivaPct: 21, total: 180 });
  });

  it("no toma nuestro propio IBAN", () => {
    expect(leerDatosFactura("Pagar en ES33 0049 5119 1721 1716 1045").iban).toBeNull();
  });

  it("comprueba que el IBAN es válido", () => {
    expect(ibanValido("ES91 2100 0418 4502 0005 1332")).toBe(true);
    expect(ibanValido("ES91 2100 0418 4502 0005 1333")).toBe(false);
  });

  it("casos reales: NIF con puntos, IBAN con espacios irregulares y base junto a un %", () => {
    const d = leerDatosFactura("FACTURA Nº: 261004 | FECHA FACTURA: 16/10/2026 | TOTAL IMPORTES BRUTOS 450,00 € | BASE IMPONIBLE I.V.A. 21% 450,00 € | I.V.A. (21 %) 94,50 € | RETENCIÓN I.R.P.F. (15%) 67,50 €- | TOTAL 477,00 € | N.I.F.: 12.345.678-Z | IBAN Nº: ES91 2100 04 18450200051332");
    expect(d).toEqual({ nif: "12345678Z", iban: "ES91 2100 0418 4502 0005 1332", numero: "261004", fecha: "2026-10-16", base: 450, ivaPct: 21, irpfPct: 15, total: 477 });
  });

  it("importes en columnas: cuadra base, cuota y total; el número no es un importe ni la fecha la del albarán", () => {
    expect(leerDatosFactura(COLUMNAS)).toMatchObject({ numero: "26646", fecha: "2026-11-13", base: 380, ivaPct: 21, irpfPct: null, total: 459.8 });
  });

  it("cifras pegadas unas a otras: la fecha de expedición (no la del concepto) y los importes que cuadran", () => {
    expect(leerDatosFactura(PEGADO)).toMatchObject({ numero: null, fecha: "2026-05-20", base: 1000, ivaPct: 21, total: 1210 });
  });

  it("factura en inglés: céntimos con punto, fecha de emisión (no la de vencimiento ni la del periodo) y número con guion", () => {
    expect(leerDatosFactura(INGLES)).toMatchObject({ numero: "ABCDEFGH-0007", fecha: "2026-10-28", base: 73.56, ivaPct: 0, total: 73.56 });
    expect(leerDatosFactura("Invoice number XYZ-00001 | Invoice date Oct 29, 2026 | Subtotal $1,000.00 | Standard rate 21% on $1,000.00 $210.00 | Total $1,210.00 | Amount due $1,210.00 USD"))
      .toMatchObject({ numero: "XYZ-00001", fecha: "2026-10-29", base: 1000, ivaPct: 21, total: 1210 });
  });

  it("la fecha del alquiler no es la de la factura", () => {
    expect(leerDatosFactura(ALQUILER)).toMatchObject({ fecha: "2026-05-26", base: 61.98, ivaPct: 21, total: 75 });
  });

  it("casos reales: «Número de facturación», mes abreviado con el año corto y total con retención en columnas", () => {
    expect(leerDatosFactura("Resumen de\nfacturación\nNúmero de facturación G123456789\nFecha del documento 27/07/2026\nImporte total\nVencimiento el 27/08/2026\nEUR 17.62\nCargos 14.56\nSubtotal 14.56\nImpuesto 3.06\nTotal con impuestos incluidos EUR 17.62"))
      .toMatchObject({ numero: "G123456789", fecha: "2026-07-27", base: 14.56, ivaPct: 21, total: 17.62 });
    expect(leerDatosFactura("26/590 22-may-26 B26815829\nSerie/número Fecha Código cliente\nFACTURA\n1,000 225,000 225,00\n225,00 € 225,00 € 21,0% 47,25 € 0,0% 0,00 € 0,00 €\nBruto Dto. com. Base imponible IVA Cuota IVA RE Cuota RE IRPF\nVencimientos 22-jun-26 272,25 €\n272,25 €\nTotal factura"))
      .toMatchObject({ numero: null, fecha: "2026-05-22", base: 225, ivaPct: 21, total: 272.25 });
    expect(leerDatosFactura("Honorarios\n1.000,00\n210,00\nCUOTA IVA\n150,00\nRETENCIÓN\n1.060,00Total Factura en Euros:\nBASE IMPONIBLE"))
      .toMatchObject({ base: 1000, ivaPct: 21, irpfPct: 15, total: 1060 });
  });

  it("casos reales: % deducidos, número con letras y fecha con el mes en letra", () => {
    expect(leerDatosFactura("Factura nº: 20082173-75 | Fecha: 9/10/2026 | Subtotal 360€ | 21% 75,60€ | -15% 54€ | TOTAL: 381,60€"))
      .toMatchObject({ numero: "20082173-75", base: 360, ivaPct: 21, irpfPct: 15, total: 381.6 });
    expect(leerDatosFactura("5/10/26 Factura: GS 2026/217 | Total Honorarios 350,00 | Total Sujeto al IVA 350,00 | 21,00% de IVA 73,50 | Subtotal 423,50 | TOTAL FACTURA EN EUROS 423,50"))
      .toMatchObject({ numero: "GS 2026/217", base: 350, ivaPct: 21, total: 423.5 });
    expect(leerDatosFactura("Num.Factura: 7 | Fecha: 27-oct.-2026 | Base imponible 1.100,00 | IVA 21% 231,00 | Importe a pagar 1.331,00"))
      .toMatchObject({ numero: "7", fecha: "2026-10-27", base: 1100, ivaPct: 21, total: 1331 });
  });
});
