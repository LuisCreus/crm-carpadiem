-- =====================================================================
-- CRM Carpa Diem · 28 · Facturas recibidas en papel
--
--   · Hay facturas que nos dan impresas (gasolineras, tiendas…) y que se
--     entregan en mano a la gestoría: no se escanean. Se apuntan como
--     cualquier factura, con su IVA, y se marca que están en papel: el CRM
--     no echa de menos el PDF y la gestoría sabe cuáles le llegan en mano.
--   · Las reglas del banco recuerdan si un cargo (una gasolinera, una
--     tienda) suele venir con factura en papel.
--
-- Se puede ejecutar más de una vez: si las columnas ya están, no hace nada.
-- =====================================================================

alter table public.facturas_recibidas
  add column if not exists en_papel boolean not null default false;

alter table public.reglas_banco
  add column if not exists en_papel boolean not null default false;
