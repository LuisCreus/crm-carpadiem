import Link from "next/link";
import { cn } from "@/lib/utils";

// Contactos: Clientes (a quienes presupuestamos) · Intermediarios (quienes nos traen clientes) · Proveedores (a quienes pagamos)
const PESTANAS = [
  ["clientes", "/clientes", "Clientes"],
  ["intermediarios", "/intermediarios", "Intermediarios"],
  ["proveedores", "/proveedores", "Proveedores"],
] as const;

export function PestanasContactos({ activa }: { activa: (typeof PESTANAS)[number][0] }) {
  return (
    <nav aria-label="Tipo de contacto" className="mb-5 inline-flex max-w-full overflow-x-auto rounded-lg border text-sm">
      {PESTANAS.map(([clave, href, texto]) => (
        <Link key={clave} href={href} aria-current={activa === clave ? "page" : undefined}
          className={cn("px-3 py-1.5 no-underline", activa === clave ? "bg-foreground text-background" : "bg-card text-foreground")}>
          {texto}
        </Link>
      ))}
    </nav>
  );
}
