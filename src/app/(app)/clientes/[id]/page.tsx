import type { Metadata } from "next";
import { FichaCliente } from "./ficha-cliente";

export const metadata: Metadata = { title: "Cliente" };

export default async function ClientePage({ params }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  return <FichaCliente id={id} />;
}
