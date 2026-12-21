-- =====================================================================
-- CRM Carpa Diem · 29 · Correo del trimestre para la gestoría
--
--   · La gestoría no entra en nuestro SharePoint: el correo del trimestre
--     lleva adjuntas todas las facturas (un ZIP con los PDF) y el Excel
--     resumen.
--   · En Ajustes se guarda, además del email, el nombre de la persona de
--     la gestoría, para el saludo del correo («Buenos días, …:»).
--
-- Se puede ejecutar más de una vez: si la columna ya está, no hace nada.
-- =====================================================================

alter table public.ajustes
  add column if not exists nombre_gestoria text;
