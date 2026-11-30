-- =====================================================================
-- CRM Carpa Diem · 26 · Avisos quitados de Inicio
--
--   · Cada aviso de Inicio se puede quitar («Quitar»): se guarda su clave
--     (tipo + registro + fecha) y deja de salir para todo el equipo.
--   · Si la situación cambia (otra fecha, otro seguimiento…) la clave es
--     otra y el aviso vuelve a salir.
--   · Se puede recuperar desde «Quitados», al final de la lista.
-- =====================================================================

create table public.avisos_ocultos (
  id uuid primary key default gen_random_uuid(),
  clave text not null unique check (length(clave) between 3 and 200),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

alter table public.avisos_ocultos enable row level security;
create policy ver on public.avisos_ocultos for select to authenticated using (public.es_usuario_activo());
create policy crear on public.avisos_ocultos for insert to authenticated with check (public.es_usuario_activo());
create policy eliminar on public.avisos_ocultos for delete to authenticated using (public.es_usuario_activo());
grant select, insert, delete on public.avisos_ocultos to authenticated;

alter publication supabase_realtime add table public.avisos_ocultos;
