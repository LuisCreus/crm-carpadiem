-- =====================================================================
-- CRM Carpa Diem · 27 · Facturas sin evento
--
--   · Una factura puede no ser de ningún evento (una venta, una comisión,
--     un alquiler suelto…). Se crea en Facturas → «Nueva factura», con los
--     datos de a quién se factura escritos en la propia factura, y se emite
--     como las demás (misma numeración CD AAAA/n).
--   · «sin_evento» distingue las que no son de ningún evento a propósito de
--     las que se han quedado sin asignar (Finanzas → Revisar emparejamiento).
-- =====================================================================

alter table public.facturas
  add column sin_evento boolean not null default false,
  add constraint facturas_sin_evento_check check (not sin_evento or evento_id is null);

-- Lo marca la app al crear la factura y el botón «No es de ningún evento»
grant update (sin_evento) on public.facturas to authenticated;
