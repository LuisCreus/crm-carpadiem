import type { Metadata } from "next";
import { ListaClientes } from "./lista-clientes";

export const metadata: Metadata = { title: "Contactos · Clientes" };

export default function ClientesPage() {
  return <ListaClientes />;
}
