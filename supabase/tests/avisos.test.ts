import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, crearBaseDePrueba, crearUsuario } from "./pg-prueba";

let db: PGlite;
let luis: string;
let jimena: string;
beforeEach(async () => {
  db = await crearBaseDePrueba();
  luis = await crearUsuario(db, "lcreus@carpa-diem.com");
  jimena = await crearUsuario(db, "jimena@carpa-diem.com");
});

const claves = async (usuario: string) =>
  (await comoUsuario(db, usuario, () => db.query<{ clave: string }>("select clave from public.avisos_ocultos order by clave"))).rows.map((r) => r.clave);

describe("avisos quitados de Inicio", () => {
  it("cualquiera del equipo quita un aviso y deja de salir para todos; se apunta quién lo quitó", async () => {
    await comoUsuario(db, jimena, () => db.query("insert into public.avisos_ocultos (clave) values ('lead_parado:l1:2026-11-30')"));
    expect(await claves(luis)).toEqual(["lead_parado:l1:2026-11-30"]);
    const { rows } = await db.query<{ created_by: string }>("select created_by from public.avisos_ocultos");
    expect(rows[0].created_by).toBe(jimena);
  });

  it("quitarlo dos veces no da error ni lo duplica (la web usa «on conflict do nothing»)", async () => {
    const quitar = (u: string) => comoUsuario(db, u, () =>
      db.query("insert into public.avisos_ocultos (clave) values ('pago:g1') on conflict (clave) do nothing"));
    await quitar(jimena);
    await quitar(luis);
    expect(await claves(luis)).toEqual(["pago:g1"]);
  });

  it("se puede recuperar (lo recupera cualquiera, no solo quien lo quitó)", async () => {
    await comoUsuario(db, jimena, () => db.query("insert into public.avisos_ocultos (clave) values ('cobro:e1')"));
    await comoUsuario(db, luis, () => db.query("delete from public.avisos_ocultos where clave = 'cobro:e1'"));
    expect(await claves(jimena)).toEqual([]);
  });

  it("un usuario desactivado ni los ve ni los quita ni los recupera", async () => {
    await comoUsuario(db, luis, () => db.query("insert into public.avisos_ocultos (clave) values ('cobro:e1')"));
    await comoUsuario(db, luis, () => db.query("update public.perfiles set activo = false where id = $1", [jimena]));
    expect(await claves(jimena)).toEqual([]);
    await expect(comoUsuario(db, jimena, () => db.query("insert into public.avisos_ocultos (clave) values ('cobro:e2')"))).rejects.toThrow();
    await comoUsuario(db, jimena, () => db.query("delete from public.avisos_ocultos"));
    expect(await claves(luis)).toEqual(["cobro:e1"]);
  });
});
