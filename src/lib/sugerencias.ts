// Sugerencias al escribir (campo «Autocompletar»): cuáles salen y en qué orden.

// «buscar»: texto por el que también se encuentra la sugerencia, sin pintarlo (un teléfono sin espacios, un email…)
export type Sugerencia = { id: string; texto: string; detalle?: string; buscar?: string };

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// Salen las sugerencias que tienen todas las palabras escritas, en cualquier orden y sin importar
// tildes ni mayúsculas. Primero las que coinciden por el nombre (antes aún si una palabra del nombre
// empieza así) y al final las que solo coinciden por lo demás (el detalle, el teléfono o el email):
// al escribir «mar», María sale antes que alguien cuyo correo contiene «mar», y no se queda fuera
// cuando la lista se corta. Dentro de cada grupo se respeta el orden en que venían.
export function filtrarSugerencias(sugerencias: Sugerencia[], escrito: string, max = 8, minimo = 0): Sugerencia[] {
  if (escrito.trim().length < minimo) return [];
  const palabras = normalizar(escrito).split(/\s+/).filter(Boolean);
  const halladas: { s: Sugerencia; puesto: number }[] = [];
  for (const s of sugerencias) {
    const nombre = normalizar(s.texto);
    const todo = `${nombre} ${normalizar(`${s.detalle ?? ""} ${s.buscar ?? ""}`)}`;
    if (!palabras.every((p) => todo.includes(p))) continue;
    let puesto = 2;
    if (palabras.every((p) => nombre.includes(p))) {
      const trozos = nombre.split(/[^\p{L}\p{N}]+/u);
      puesto = palabras.every((p) => trozos.some((t) => t.startsWith(p))) ? 0 : 1;
    }
    halladas.push({ s, puesto });
  }
  return halladas.sort((a, b) => a.puesto - b.puesto).slice(0, max).map((x) => x.s);
}
