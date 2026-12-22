import { describe, expect, it } from "vitest";
import {
  avisarSeguro, clienteConOpcion, diaSemana, estadoPago, fechaLimiteSeguro, importeReserva, leerFechaAprox, limpiarNombre,
  nombreArchivoPresupuesto, nombreHojaMontaje, rutaCarpetaCliente, rutaPdfVersion, textoFechaEvento,
} from "../negocio";

describe("nombres de carpetas", () => {
  it("fecha exacta (ejemplo real)", () => {
    expect(rutaCarpetaCliente("dia", "2027-05-08", "Carlota Durán"))
      .toBe("CARPA DIEM/01. CLIENTES/2027/05. MAYO/08-05 CARLOTA DURÁN");
  });

  it("solo mes y año: XX-MM dentro del mes previsto", () => {
    expect(rutaCarpetaCliente("mes", "2027-06-01", "Elena Guinea"))
      .toBe("CARPA DIEM/01. CLIENTES/2027/06. JUNIO/XX-06 ELENA GUINEA");
  });

  it("sin fecha: carpeta POR DEFINIR", () => {
    expect(rutaCarpetaCliente("por_definir", null, "Familia Ortega"))
      .toBe("CARPA DIEM/01. CLIENTES/POR DEFINIR/FAMILIA ORTEGA");
  });

  it("meses con tilde y de dos dígitos", () => {
    expect(rutaCarpetaCliente("dia", "2026-12-05", "x")).toContain("/2026/12. DICIEMBRE/05-12 X");
  });

  it("quita caracteres que SharePoint no admite", () => {
    expect(limpiarNombre('  Boda  "Oriol / Barberá"?  ')).toBe("Boda Oriol Barberá");
    expect(rutaCarpetaCliente("dia", "2026-06-13", "Oriol / Barberá")).toMatch(/13-06 ORIOL BARBERÁ$/);
  });
});

describe("nombres de archivos", () => {
  it("presupuesto con número de 3 dígitos y versión de 2", () => {
    expect(nombreArchivoPresupuesto(78, "Carlota Durán", 1, "pdf")).toBe("PRESUPUESTO CD 078 CARLOTA DURÁN V01.pdf");
    expect(nombreArchivoPresupuesto(78, "Carlota Durán", 2, "docx")).toBe("PRESUPUESTO CD 078 CARLOTA DURÁN V02.docx");
    expect(nombreArchivoPresupuesto(13, "ana", 10, "pdf")).toBe("PRESUPUESTO CD 013 ANA V10.pdf");
  });

  it("una opción con nombre lo lleva detrás del cliente (plan A y plan B); la carpeta sigue siendo la del cliente", () => {
    expect(nombreArchivoPresupuesto(101, clienteConOpcion("Lucía Herrero", "Plan A"), 1, "docx"))
      .toBe("PRESUPUESTO CD 101 LUCÍA HERRERO PLAN A V01.docx");
    expect(nombreArchivoPresupuesto(102, clienteConOpcion("Lucía Herrero", " Plan B "), 2, "pdf"))
      .toBe("PRESUPUESTO CD 102 LUCÍA HERRERO PLAN B V02.pdf");
    // Sin nombre de opción, el archivo se llama como siempre
    expect(clienteConOpcion("Lucía Herrero", null)).toBe("Lucía Herrero");
    expect(clienteConOpcion("Lucía Herrero", "  ")).toBe("Lucía Herrero");
    // Lo que no vale en un nombre de archivo se limpia igual que en el cliente
    expect(nombreArchivoPresupuesto(103, clienteConOpcion("Ana", "Cena / discoteca"), 1, "pdf")).toBe("PRESUPUESTO CD 103 ANA CENA DISCOTECA V01.pdf");
    expect(rutaCarpetaCliente("dia", "2027-09-25", "Lucía Herrero")).toMatch(/25-09 LUCÍA HERRERO$/);
  });

  it("PDF de una versión nueva: mismo Word que la anterior, pero con el número de su versión", () => {
    const carpeta = "CARPA DIEM/01. CLIENTES/2027/05. MAYO/29-05 MONTSE";
    const word = `${carpeta}/PRESUPUESTO CD 078 MONTSE V01.docx`;
    expect(rutaPdfVersion(word, 1, false)).toBe(`${carpeta}/PRESUPUESTO CD 078 MONTSE V01.pdf`);
    expect(rutaPdfVersion(word, 2, true)).toBe(`${carpeta}/PRESUPUESTO CD 078 MONTSE V02.pdf`);
    expect(rutaPdfVersion(word, 10, true)).toBe(`${carpeta}/PRESUPUESTO CD 078 MONTSE V10.pdf`);
    // Con el año en el código (desde 2027) y partiendo del Word de la V02
    expect(rutaPdfVersion("C/PRESUPUESTO CD 001-27 ANA V02.docx", 3, true)).toBe("C/PRESUPUESTO CD 001-27 ANA V03.pdf");
    // Un Word con otro nombre (importado): el propio conserva su nombre; el compartido añade la versión
    expect(rutaPdfVersion("C/PRESU FELIPE IV.docx", 1, false)).toBe("C/PRESU FELIPE IV.pdf");
    expect(rutaPdfVersion("C/PRESU FELIPE IV.docx", 2, true)).toBe("C/PRESU FELIPE IV V02.pdf");
  });

  it("hoja de montaje", () => {
    expect(nombreHojaMontaje(78, "Carlota Durán")).toBe("HOJA DE MONTAJE CD 078 CARLOTA DURÁN.pdf");
    // Desde 2027 el año va en el nombre, con guion (la barra no se admite en archivos)
    expect(nombreArchivoPresupuesto(1, "Ana", 1, "pdf", 2027)).toBe("PRESUPUESTO CD 001-27 ANA V01.pdf");
    expect(nombreHojaMontaje(1, "Ana", 2027)).toBe("HOJA DE MONTAJE CD 001-27 ANA.pdf");
  });
});

describe("seguro de lluvia", () => {
  it("fecha límite = evento − 10 días", () => {
    expect(fechaLimiteSeguro("2027-05-08")).toBe("2027-04-28");
    expect(fechaLimiteSeguro("2026-03-05")).toBe("2026-02-23");
    expect(fechaLimiteSeguro("2028-03-05")).toBe("2028-02-24"); // año bisiesto
  });

  it("avisa desde 3 días antes del límite hasta el límite", () => {
    expect(avisarSeguro("2027-05-08", "2027-04-24")).toBe(false);
    expect(avisarSeguro("2027-05-08", "2027-04-25")).toBe(true);
    expect(avisarSeguro("2027-05-08", "2027-04-28")).toBe(true);
    expect(avisarSeguro("2027-05-08", "2027-04-29")).toBe(false);
  });

  it("los días son configurables", () => {
    expect(fechaLimiteSeguro("2027-05-08", 7)).toBe("2027-05-01");
  });
});

describe("estados de pago", () => {
  it("importe de la reserva", () => {
    expect(importeReserva(13246, 30)).toBe(3973.8);
    expect(importeReserva(null, 30)).toBeNull();
  });

  it("Aceptado / Reserva pagada / Pagado 100 %", () => {
    expect(estadoPago(13246, 30, 0)).toBe("aceptado");
    expect(estadoPago(13246, 30, 3973.79)).toBe("aceptado");
    expect(estadoPago(13246, 30, 3973.8)).toBe("reserva_pagada");
    expect(estadoPago(13246, 30, 13245.99)).toBe("reserva_pagada");
    expect(estadoPago(13246, 30, 13246)).toBe("pagado");
    expect(estadoPago(13246, 30, 14000)).toBe("pagado");
  });

  it("sin % de reserva, cualquier cobro cuenta como reserva", () => {
    expect(estadoPago(1000, null, 1)).toBe("reserva_pagada");
  });
});

describe("textos de fecha", () => {
  it("exacta, rango, solo mes y por definir", () => {
    expect(textoFechaEvento("dia", "2027-05-08")).toBe("08/05/2027");
    expect(textoFechaEvento("dia", "2027-05-08", "2027-05-09")).toBe("08/05/2027 – 09/05/2027");
    expect(textoFechaEvento("mes", "2027-06-01")).toBe("junio de 2027");
    expect(textoFechaEvento("por_definir", null)).toBe("Por definir");
  });

  it("día de la semana", () => {
    expect(diaSemana("2027-05-08")).toBe("sábado");
  });
});

describe("leerFechaAprox (fecha escrita en un lead)", () => {
  it("entiende día exacto, mes y año, y nombres de mes", () => {
    expect(leerFechaAprox("08/05/2027")).toEqual({ precision: "dia", fecha: "2027-05-08" });
    expect(leerFechaAprox("2027-05-08")).toEqual({ precision: "dia", fecha: "2027-05-08" });
    expect(leerFechaAprox("6/2027")).toEqual({ precision: "mes", fecha: "2027-06-01" });
    expect(leerFechaAprox("Junio de 2027")).toEqual({ precision: "mes", fecha: "2027-06-01" });
    expect(leerFechaAprox("verano")).toBeNull();
  });
});
