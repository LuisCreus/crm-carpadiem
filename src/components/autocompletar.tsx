"use client";

// Campo de texto con sugerencias al escribir (proveedores, eventos…).
// Se puede elegir con el ratón o con las flechas y Enter.

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// «buscar»: texto por el que también se encuentra la sugerencia, sin pintarlo (un teléfono sin espacios, un email…)
export type Sugerencia = { id: string; texto: string; detalle?: string; buscar?: string };

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function Autocompletar({ id, valor, onTexto, onElegir, sugerencias, placeholder, required, autoFocus, max = 8, minimo = 0, etiqueta, tipo, claseLista, preseleccionar = true }: {
  id?: string;
  valor: string;
  onTexto: (texto: string) => void;
  onElegir: (s: Sugerencia) => void;
  sugerencias: Sugerencia[];
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  max?: number;
  // Letras que hay que escribir para que salgan sugerencias (0 = salen al entrar en el campo)
  minimo?: number;
  // Para campos sin etiqueta visible (los lectores de pantalla la leen)
  etiqueta?: string;
  tipo?: "text" | "tel" | "email";
  // La lista puede ser más ancha que el campo cuando este es estrecho
  claseLista?: string;
  // Con «false» ninguna sugerencia está señalada hasta que se baja con la flecha o se pasa el ratón:
  // así Enter no elige una por sorpresa cuando lo escrito es un nombre nuevo
  preseleccionar?: boolean;
}) {
  const primera = preseleccionar ? 0 : -1;
  const [abierto, setAbierto] = useState(false);
  const [activa, setActiva] = useState(primera);
  const lista = useId();

  // Coinciden todas las palabras escritas, en cualquier orden y sin importar tildes
  const filtradas = useMemo(() => {
    if (valor.trim().length < minimo) return [];
    const palabras = normalizar(valor).split(/\s+/).filter(Boolean);
    return sugerencias
      .filter((s) => palabras.every((p) => normalizar(`${s.texto} ${s.detalle ?? ""} ${s.buscar ?? ""}`).includes(p)))
      .slice(0, max);
  }, [valor, sugerencias, max, minimo]);

  function elegir(s: Sugerencia) {
    onElegir(s);
    setAbierto(false);
  }

  function teclas(e: KeyboardEvent<HTMLInputElement>) {
    if (!abierto || !filtradas.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiva((a) => (a + 1) % filtradas.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiva((a) => (a <= 0 ? filtradas.length - 1 : a - 1)); }
    else if (e.key === "Enter") {
      if (!filtradas[activa]) return; // nada señalado: Enter hace lo de siempre en el formulario
      e.preventDefault();
      elegir(filtradas[activa]);
    }
    else if (e.key === "Escape") { e.stopPropagation(); setAbierto(false); }
  }

  return (
    <div className="relative">
      <Input id={id} type={tipo} aria-label={etiqueta} value={valor} required={required} autoFocus={autoFocus} placeholder={placeholder} autoComplete="off"
        role="combobox" aria-expanded={abierto && filtradas.length > 0} aria-controls={lista} aria-autocomplete="list"
        onChange={(e) => { onTexto(e.target.value); setAbierto(true); setActiva(primera); }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        onKeyDown={teclas} />
      {abierto && filtradas.length > 0 && (
        <ul id={lista} role="listbox" className={cn("absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-popover p-1 shadow-md", claseLista)}>
          {filtradas.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === activa}
              onMouseDown={(e) => { e.preventDefault(); elegir(s); }}
              onMouseEnter={() => setActiva(i)}
              className={cn("cursor-pointer rounded-md px-2.5 py-1.5 text-sm", i === activa && "bg-muted")}>
              <div>{s.texto}</div>
              {s.detalle && <div className="text-xs text-muted-foreground">{s.detalle}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
