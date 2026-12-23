import { describe, expect, it } from "vitest";
import { filtrarSugerencias, type Sugerencia } from "../sugerencias";

// Por orden alfabético, como llegan de la agenda
const S: Sugerencia[] = [
  { id: "alba", texto: "Alba Soto", detalle: "alba@mardeplata.ejemplo.com · Cliente" }, // «mar» solo en el correo
  { id: "damaris", texto: "Dámaris Gil", detalle: "Cliente" }, // «mar» en medio del nombre
  { id: "maria", texto: "María", detalle: "Wedding planner · Intermediario: Eventos Lavanda" },
  { id: "marta", texto: "Marta López", detalle: "+34 655 44 33 22 · Cliente: Lucía Herrero", buscar: "34655443322" },
  { id: "zoe", texto: "Zoe Martín", detalle: "Empresa" },
];
const ids = (escrito: string, max?: number, minimo?: number) => filtrarSugerencias(S, escrito, max, minimo).map((s) => s.id);

describe("sugerencias al escribir", () => {
  it("primero quien coincide por el nombre; al final quien solo coincide por el correo o el detalle", () => {
    expect(ids("mar")).toEqual(["maria", "marta", "zoe", "damaris", "alba"]);
  });

  it("al cortar la lista no se queda fuera quien coincide por el nombre", () => {
    expect(ids("mar", 3)).toEqual(["maria", "marta", "zoe"]);
  });

  it("valen todas las palabras en cualquier orden, sin tildes ni mayúsculas", () => {
    expect(ids("LOPEZ marta")).toEqual(["marta"]);
    expect(ids("damaris")).toEqual(["damaris"]);
    expect(ids("maría")).toEqual(["maria"]);
    expect(ids("nadie")).toEqual([]);
  });

  it("también se encuentra por el teléfono sin espacios, por el correo o por el detalle", () => {
    expect(ids("655 44")).toEqual(["marta"]);
    expect(ids("mardeplata")).toEqual(["alba"]);
    expect(ids("lavanda")).toEqual(["maria"]);
    // El nombre de una y el detalle de otra: «lucía» está en el detalle de Marta
    expect(ids("lucia")).toEqual(["marta"]);
  });

  it("sin escribir nada salen las primeras tal como venían; con un mínimo de letras, ninguna hasta llegar", () => {
    expect(ids("")).toEqual(["alba", "damaris", "maria", "marta", "zoe"]);
    expect(ids("", 2)).toEqual(["alba", "damaris"]);
    expect(ids("m", 8, 2)).toEqual([]);
    expect(ids(" m ", 8, 2)).toEqual([]);
    expect(ids("ma", 8, 2)).toEqual(["maria", "marta", "zoe", "damaris", "alba"]);
  });
});
