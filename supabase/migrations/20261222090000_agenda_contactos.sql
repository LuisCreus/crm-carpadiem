-- =====================================================================
-- CRM Carpa Diem · 30 · Agenda de clientes y contactos
--
--   · Al crear un presupuesto para un cliente que ya tiene guardada a esa
--     persona (mismo nombre, sin un teléfono o un email que lo contradiga),
--     el contacto no se repite: solo se le completan el teléfono, el email
--     o el rol que le falten.
--   · Cada opción puede llevar un nombre («Plan A», «Plan B»…): sale en el
--     CRM y en el nombre del Word y del PDF.
--   · Unir dos fichas del mismo cliente (solo el administrador): los
--     presupuestos, eventos, facturas, leads y contactos de una pasan a la
--     otra, y la que sobra va a la papelera.
--
-- Se puede ejecutar más de una vez.
-- =====================================================================

alter table public.presupuestos
  add column if not exists opcion_nombre text;

-- Un nombre «es el mismo» sin mirar mayúsculas, tildes ni espacios de más
create or replace function public.nombre_clave(p text) returns text
language sql immutable set search_path = '' as $$
  select lower(translate(
    btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')),
    'áéíóúàèìòùäëïöüâêîôûñçÁÉÍÓÚÀÈÌÒÙÄËÏÖÜÂÊÎÔÛÑÇ',
    'aeiouaeiouaeiouaeiouncaeiouaeiouaeiouaeiounc'))
$$;

-- Un teléfono «es el mismo» si coinciden sus 9 últimas cifras (con o sin +34, espacios o guiones)
create or replace function public.telefono_clave(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 9), '')
$$;

-- El contacto que ese cliente ya tiene guardado con ese nombre (si no hay un teléfono o un email que digan que es otra persona)
create or replace function public.contacto_guardado(p_cliente uuid, p_nombre text, p_telefono text, p_email text) returns uuid
language sql stable set search_path = '' as $$
  select c.id
    from public.contactos c
   where c.cliente_id = p_cliente
     and c.deleted_at is null
     and public.nombre_clave(c.nombre) = public.nombre_clave(p_nombre)
     and (public.telefono_clave(p_telefono) is null or public.telefono_clave(c.telefono) is null
          or public.telefono_clave(c.telefono) = public.telefono_clave(p_telefono))
     and (nullif(btrim(coalesce(p_email, '')), '') is null or nullif(btrim(coalesce(c.email, '')), '') is null
          or lower(btrim(c.email)) = lower(btrim(p_email)))
   order by c.orden, c.created_at, c.id
   limit 1
$$;

grant execute on function public.nombre_clave(text), public.telefono_clave(text),
                          public.contacto_guardado(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Crear un presupuesto con su cliente, contactos y oportunidad, de una vez
-- (como antes, pero sin repetir contactos y con el nombre de la opción)
-- ---------------------------------------------------------------------
create or replace function public.crear_presupuesto(p jsonb) returns public.presupuestos
language plpgsql security invoker set search_path = '' as $$
declare
  v_cliente uuid := nullif(p ->> 'cliente_id', '')::uuid;
  v_oportunidad uuid := nullif(p ->> 'oportunidad_id', '')::uuid;
  v_contacto jsonb;
  v_nombre text;
  v_rol text;
  v_telefono text;
  v_email text;
  v_guardado uuid;
  v_orden int;
  v_p public.presupuestos;
begin
  if v_cliente is null then
    insert into public.clientes (nombre, tipo_cliente)
    values (trim(p ->> 'cliente_nombre'), nullif(p ->> 'tipo_cliente', ''))
    returning id into v_cliente;
  else
    -- El cliente elegido tiene que seguir en la agenda (lo pueden haber unido con otra ficha
    -- o mandado a la papelera mientras se rellenaba el formulario)
    if not exists (select 1 from public.clientes where id = v_cliente and deleted_at is null) then
      raise exception 'Ese cliente ya no está en la agenda (lo han unido con otra ficha o está en la papelera): quítalo y elígelo de nuevo';
    end if;
    -- Cliente ya guardado que no tenía tipo: se le pone el del formulario (el que tenía no se cambia)
    update public.clientes set tipo_cliente = nullif(p ->> 'tipo_cliente', '')
     where id = v_cliente and tipo_cliente is null and nullif(p ->> 'tipo_cliente', '') is not null;
  end if;

  -- «Otra opción» de un evento ya presupuestado: tiene que ser un evento de este mismo cliente
  if v_oportunidad is not null and not exists (
       select 1 from public.oportunidades
        where id = v_oportunidad and cliente_id = v_cliente and deleted_at is null) then
    raise exception 'El presupuesto del que iba a ser otra opción ya no es de este cliente: vuelve a elegirlo';
  end if;

  -- Los contactos nuevos van detrás de los que el cliente ya tenía
  select coalesce(max(orden) + 1, 0) into v_orden
    from public.contactos where cliente_id = v_cliente and deleted_at is null;

  for v_contacto in select * from jsonb_array_elements(coalesce(p -> 'contactos', '[]'::jsonb)) loop
    v_nombre := btrim(coalesce(v_contacto ->> 'nombre', ''));
    continue when v_nombre = '';
    v_rol := nullif(v_contacto ->> 'rol', '');
    v_telefono := nullif(btrim(coalesce(v_contacto ->> 'telefono', '')), '');
    v_email := nullif(btrim(coalesce(v_contacto ->> 'email', '')), '');
    v_guardado := public.contacto_guardado(v_cliente, v_nombre, v_telefono, v_email);
    if v_guardado is null then
      insert into public.contactos (cliente_id, nombre, rol, telefono, email, orden)
      values (v_cliente, v_nombre, v_rol, v_telefono, v_email, v_orden);
      v_orden := v_orden + 1;
    else
      -- Ya estaba: solo se completa lo que le faltaba (lo que tenía no se pisa)
      update public.contactos
         set rol = coalesce(rol, v_rol),
             telefono = coalesce(nullif(btrim(telefono), ''), v_telefono),
             email = coalesce(nullif(btrim(email), ''), v_email)
       where id = v_guardado
         and ((rol is null and v_rol is not null)
              or (nullif(btrim(coalesce(telefono, '')), '') is null and v_telefono is not null)
              or (nullif(btrim(coalesce(email, '')), '') is null and v_email is not null));
    end if;
  end loop;

  if v_oportunidad is null then
    insert into public.oportunidades (cliente_id) values (v_cliente) returning id into v_oportunidad;
  end if;

  insert into public.presupuestos (
    oportunidad_id, cliente_id, lead_id, tipo_evento, intermediario_id, comision_pct,
    fecha_precision, fecha_evento, fecha_fin, ubicacion, provincia, material,
    comercial_id, reserva_pct, plantilla, opcion_nombre)
  values (
    v_oportunidad, v_cliente, nullif(p ->> 'lead_id', '')::uuid, nullif(p ->> 'tipo_evento', ''),
    nullif(p ->> 'intermediario_id', '')::uuid, nullif(p ->> 'comision_pct', '')::numeric,
    coalesce(nullif(p ->> 'fecha_precision', ''), 'dia')::public.precision_fecha,
    nullif(p ->> 'fecha_evento', '')::date, nullif(p ->> 'fecha_fin', '')::date,
    nullif(trim(p ->> 'ubicacion'), ''), nullif(trim(p ->> 'provincia'), ''), nullif(trim(p ->> 'material'), ''),
    nullif(p ->> 'comercial_id', '')::uuid, nullif(p ->> 'reserva_pct', '')::numeric,
    coalesce(nullif(p ->> 'plantilla', ''), 'carpadiem')::public.plantilla_presupuesto,
    nullif(btrim(coalesce(p ->> 'opcion_nombre', '')), ''))
  returning * into v_p;

  insert into public.presupuesto_versiones (presupuesto_id, version) values (v_p.id, 1);

  if v_p.lead_id is not null then
    update public.leads set cliente_id = v_cliente where id = v_p.lead_id and cliente_id is null;
  end if;

  return v_p;
end;
$$;

-- ---------------------------------------------------------------------
-- Unir dos fichas del mismo cliente (cuando se ha dado de alta dos veces)
--   p_sobra: la ficha que desaparece (va a la papelera, ya vacía)
--   p_queda: la ficha que se queda con todo
-- ---------------------------------------------------------------------
create or replace function public.unir_clientes(p_sobra uuid, p_queda uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_s public.clientes;
  v_q public.clientes;
  v_c public.contactos;
  v_igual uuid;
  v_orden int;
begin
  if not public.es_admin() then
    raise exception 'Solo el administrador puede unir clientes';
  end if;
  if p_sobra = p_queda then
    raise exception 'Es la misma ficha: elige otro cliente';
  end if;
  select * into v_s from public.clientes where id = p_sobra and deleted_at is null for update;
  select * into v_q from public.clientes where id = p_queda and deleted_at is null for update;
  if v_s.id is null or v_q.id is null then
    raise exception 'No encuentro uno de los dos clientes (¿está en la papelera?)';
  end if;

  -- Contactos: el que la otra ficha ya tiene no se repite (se completa lo que le falte)
  select coalesce(max(orden) + 1, 0) into v_orden
    from public.contactos where cliente_id = p_queda and deleted_at is null;
  for v_c in select * from public.contactos where cliente_id = p_sobra and deleted_at is null order by orden, created_at, id loop
    v_igual := public.contacto_guardado(p_queda, v_c.nombre, v_c.telefono, v_c.email);
    if v_igual is null then
      update public.contactos set cliente_id = p_queda, orden = v_orden where id = v_c.id;
      v_orden := v_orden + 1;
    else
      update public.contactos
         set rol = coalesce(rol, v_c.rol),
             telefono = coalesce(nullif(btrim(telefono), ''), nullif(btrim(v_c.telefono), '')),
             email = coalesce(nullif(btrim(email), ''), nullif(btrim(v_c.email), ''))
       where id = v_igual;
      update public.eventos set contacto_destino_id = v_igual where contacto_destino_id = v_c.id;
      update public.contactos set deleted_at = now(), deleted_by = auth.uid() where id = v_c.id;
    end if;
  end loop;
  -- Los que quedan en la ficha que sobra están en la papelera (los repetidos y los que ya lo estaban):
  -- pasan también, para que si alguno se restaura salga en la ficha que queda y no en una borrada
  update public.contactos set cliente_id = p_queda where cliente_id = p_sobra;

  update public.presupuestos set cliente_id = p_queda where cliente_id = p_sobra;
  update public.oportunidades set cliente_id = p_queda where cliente_id = p_sobra;
  update public.eventos set cliente_id = p_queda where cliente_id = p_sobra;
  update public.leads set cliente_id = p_queda where cliente_id = p_sobra;
  update public.facturas set cliente_id = p_queda where cliente_id = p_sobra;

  -- Lo que solo tenía la ficha que sobra (tipo, notas, datos de facturación) no se pierde
  update public.clientes
     set tipo_cliente = coalesce(tipo_cliente, v_s.tipo_cliente),
         notas = nullif(concat_ws(E'\n', nullif(btrim(notas), ''), nullif(btrim(v_s.notas), '')), ''),
         fact_nombre = case when fact_nombre is null and fact_nif is null then v_s.fact_nombre else fact_nombre end,
         fact_nif = case when fact_nombre is null and fact_nif is null then v_s.fact_nif else fact_nif end,
         fact_domicilio = case when fact_nombre is null and fact_nif is null then v_s.fact_domicilio else fact_domicilio end,
         fact_cp_ciudad = case when fact_nombre is null and fact_nif is null then v_s.fact_cp_ciudad else fact_cp_ciudad end,
         fact_email = case when fact_nombre is null and fact_nif is null then v_s.fact_email else fact_email end
   where id = p_queda;

  update public.clientes set deleted_at = now(), deleted_by = auth.uid() where id = p_sobra;
end;
$$;

revoke execute on function public.unir_clientes(uuid, uuid) from anon, public;
grant execute on function public.unir_clientes(uuid, uuid) to authenticated;
