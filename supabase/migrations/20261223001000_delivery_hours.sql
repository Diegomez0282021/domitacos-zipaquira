-- ============================================================================
-- DomiTacos · Horarios de domicilio por sucursal
--
-- Aplicar después de 20261223000900_security_hardening.sql.
--
-- Los domicilios solo se pueden pedir dentro del horario guardado en
-- public.branches.hours (formato "días||horas", varias filas y franjas).
-- Un horario vacío o malformado también bloquea los pedidos a domicilio.
-- Los pedidos en mesa no se ven afectados.
-- ============================================================================

-- Helpers para leer el horario guardado en public.branches.hours.
-- El formato aceptado es una o varias filas "días||horas"; una fila sin "||"
-- solo tiene horas y aplica a todos los días. Cualquier dato malformado hace
-- que el horario se considere inválido (fallo cerrado).

-- Normaliza un token de texto: minúsculas, sin acentos ni puntos.
create or replace function public.delivery_schedule_norm_token(p_token text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_text text;
begin
  v_text := translate(lower(coalesce(p_token, '')), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN');
  v_text := regexp_replace(v_text, '\.', '', 'g');
  return btrim(v_text);
end;
$$;

-- Convierte un token de día en entero 0..6 (domingo = 0) o null.
create or replace function public.delivery_schedule_weekday_token(p_token text)
returns integer
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_token text;
begin
  v_token := public.delivery_schedule_norm_token(p_token);
  if v_token in ('lunes', 'lun') then
    return 1;
  end if;
  if v_token in ('martes', 'mar') then
    return 2;
  end if;
  if v_token in ('miercoles', 'mie', 'mier') then
    return 3;
  end if;
  if v_token in ('jueves', 'jue') then
    return 4;
  end if;
  if v_token in ('viernes', 'vie') then
    return 5;
  end if;
  if v_token in ('sabado', 'sabados', 'sab') then
    return 6;
  end if;
  if v_token in ('domingo', 'domingos', 'dom') then
    return 0;
  end if;
  return null;
end;
$$;

-- Lee los días de una celda: "lunes a viernes", "lunes, miércoles y domingo",
-- "viernes a lunes", listas, etc. Devuelve un array 0..6 o null si inválido.
create or replace function public.delivery_schedule_days(p_value text)
returns integer[]
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_norm text;
  v_part text;
  v_bounds text[];
  v_start integer;
  v_end integer;
  v_day integer;
  v_result integer[] := '{}';
begin
  v_norm := btrim(lower(coalesce(p_value, '')), E' \t\r\n');
  if v_norm = '' or v_norm in ('todos los dias', 'todos los dias de la semana', 'toda la semana', 'diario', 'diariamente', 'todos') then
    return array[0, 1, 2, 3, 4, 5, 6];
  end if;

  foreach v_part in array regexp_split_to_array(v_norm, '\s*[,;/]\s*|\s+y\s+') loop
    v_part := btrim(v_part, E' \t\r\n');
    if v_part = '' then
      return null;
    end if;
    v_bounds := regexp_split_to_array(v_part, '\s+(a|al|hasta)\s+|\s*[-' || chr(8211) || chr(8212) || ']\s*');
    if array_length(v_bounds, 1) = 1 then
      v_day := public.delivery_schedule_weekday_token(btrim(v_bounds[1], E' \t\r\n'));
      if v_day is null then
        return null;
      end if;
      if not v_day = any(v_result) then
        v_result := array_append(v_result, v_day);
      end if;
    elsif array_length(v_bounds, 1) = 2 then
      v_start := public.delivery_schedule_weekday_token(btrim(v_bounds[1], E' \t\r\n'));
      v_end := public.delivery_schedule_weekday_token(btrim(v_bounds[2], E' \t\r\n'));
      if v_start is null or v_end is null then
        return null;
      end if;
      if v_start <= v_end then
        for v_day in v_start..v_end loop
          if not v_day = any(v_result) then
            v_result := array_append(v_result, v_day);
          end if;
        end loop;
      else
        for v_day in v_start..6 loop
          if not v_day = any(v_result) then
            v_result := array_append(v_result, v_day);
          end if;
        end loop;
        for v_day in 0..v_end loop
          if not v_day = any(v_result) then
            v_result := array_append(v_result, v_day);
          end if;
        end loop;
      end if;
    else
      return null;
    end if;
  end loop;

  if coalesce(array_length(v_result, 1), 0) = 0 then
    return null;
  end if;
  return v_result;
end;
$$;

-- Lee una hora ("12:00 p.m.", "8am", "24:00") a minutos desde medianoche.
create or replace function public.delivery_schedule_clock(p_value text)
returns integer
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_norm text;
  v_match text[];
  v_hour integer;
  v_minute integer;
  v_meridiem text;
begin
  v_norm := regexp_replace(lower(coalesce(p_value, '')), '[\s.]+', '', 'g');
  if v_norm = '' then
    return null;
  end if;

  v_match := regexp_match(v_norm, '^(\d{1,2})(?::(\d{2}))?(am|pm)?$');
  if v_match is null then
    return null;
  end if;

  v_hour := v_match[1]::integer;
  v_minute := coalesce(nullif(v_match[2], '')::integer, 0);
  v_meridiem := v_match[3];
  if v_minute < 0 or v_minute > 59 then
    return null;
  end if;

  if v_meridiem is not null then
    if v_hour < 1 or v_hour > 12 then
      return null;
    end if;
    return ((v_hour % 12) + case when v_meridiem = 'pm' then 12 else 0 end) * 60 + v_minute;
  end if;

  if v_match[2] is null then
    return null;
  end if;
  if v_hour < 0 or v_hour > 24 then
    return null;
  end if;
  if v_hour = 24 then
    if v_minute = 0 then
      return 1440;
    end if;
    return null;
  end if;
  return v_hour * 60 + v_minute;
end;
$$;

-- Lee las franjas de un horario ("12:00 p.m. – 10:00 p.m., 6:00 p.m. – 9:00 p.m.")
-- y devuelve un jsonb de objetos {start, end} o null si cualquier franja es inválida.
create or replace function public.delivery_schedule_ranges(p_value text)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_text text;
  v_segment text;
  v_bounds text[];
  v_start integer;
  v_end integer;
  v_result jsonb := '[]'::jsonb;
begin
  v_text := btrim(coalesce(p_value, ''), E' \t\r\n');
  if v_text = '' then
    return null;
  end if;

  foreach v_segment in array regexp_split_to_array(v_text, '[,;]') loop
    v_segment := btrim(v_segment, E' \t\r\n');
    if v_segment = '' then
      return null;
    end if;
    v_bounds := regexp_split_to_array(v_segment, '\s+(a|hasta)\s+|\s*[-' || chr(8211) || chr(8212) || ']\s*', 'i');
    if array_length(v_bounds, 1) <> 2 then
      return null;
    end if;
    v_start := public.delivery_schedule_clock(btrim(v_bounds[1], E' \t\r\n'));
    v_end := public.delivery_schedule_clock(btrim(v_bounds[2], E' \t\r\n'));
    if v_start is null or v_end is null or v_start >= 1440 or v_end > 1440 or v_start = v_end then
      return null;
    end if;
    v_result := v_result || jsonb_build_array(
      jsonb_build_object('start', v_start, 'end', v_end)
    );
  end loop;

  if jsonb_array_length(v_result) = 0 then
    return null;
  end if;
  return v_result;
end;
$$;

-- Valida que el horario completo sea parseable.
create or replace function public.delivery_schedule_is_valid(p_value text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_text text;
  v_line text;
  v_parts text[];
  v_days text;
  v_hours text;
begin
  v_text := btrim(coalesce(p_value, ''), E' \t\r\n');
  if v_text = '' then
    return false;
  end if;

  for v_line in select btrim(line, E' \t\r\n')
    from regexp_split_to_table(v_text, '\r?\n') as line
   where btrim(line, E' \t\r\n') <> '' loop
    if position('||' in v_line) > 0 then
      v_parts := regexp_split_to_array(v_line, '\|\|');
      if coalesce(array_length(v_parts, 1), 0) <> 2 then
        return false;
      end if;
      v_days := btrim(v_parts[1], E' \t\r\n');
      v_hours := btrim(v_parts[2], E' \t\r\n');
      if v_hours = '' then
        return false;
      end if;
    else
      v_days := null;
      v_hours := v_line;
    end if;
    if v_days is null then
      if public.delivery_schedule_days('Lunes a domingo') is null then
        return false;
      end if;
    else
      if public.delivery_schedule_days(v_days) is null then
        return false;
      end if;
    end if;
    if public.delivery_schedule_ranges(v_hours) is null then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

-- Evalúa si el horario permite domicilios en la fecha/hora indicadas
-- (por defecto, ahora en zona de Bogotá).
create or replace function public.delivery_schedule_is_open(p_value text, p_at timestamptz default now())
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_text text;
  v_line text;
  v_parts text[];
  v_days text;
  v_days_list integer[];
  v_hours text;
  v_ranges jsonb;
  v_range jsonb;
  v_local timestamp;
  v_weekday integer;
  v_minute integer;
  v_previous integer;
begin
  if not public.delivery_schedule_is_valid(p_value) then
    return false;
  end if;

  v_local := p_at at time zone 'America/Bogota';
  v_weekday := extract(dow from v_local)::integer;
  v_minute := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;
  v_previous := (v_weekday + 6) % 7;

  v_text := btrim(coalesce(p_value, ''), E' \t\r\n');
  for v_line in select btrim(line, E' \t\r\n')
    from regexp_split_to_table(v_text, '\r?\n') as line
   where btrim(line, E' \t\r\n') <> '' loop
    if position('||' in v_line) > 0 then
      v_parts := regexp_split_to_array(v_line, '\|\|');
      v_days := btrim(v_parts[1], E' \t\r\n');
      v_hours := btrim(v_parts[2], E' \t\r\n');
    else
      v_days := 'Lunes a domingo';
      v_hours := v_line;
    end if;
    v_days_list := public.delivery_schedule_days(v_days);
    v_ranges := public.delivery_schedule_ranges(v_hours);
    for v_range in select value from jsonb_array_elements(v_ranges) loop
      if (v_range->>'end')::integer > (v_range->>'start')::integer then
        if v_weekday = any(v_days_list)
           and v_minute >= (v_range->>'start')::integer
           and v_minute < (v_range->>'end')::integer then
          return true;
        end if;
      else
        if (v_weekday = any(v_days_list) and v_minute >= (v_range->>'start')::integer)
           or (v_previous = any(v_days_list) and v_minute < (v_range->>'end')::integer) then
          return true;
        end if;
      end if;
    end loop;
  end loop;

  return false;
end;
$$;

-- Mensaje de bloqueo para pedidos a domicilio fuera del horario (o con
-- horario inválido).
create or replace function public.delivery_schedule_error(p_value text, p_at timestamptz default now())
returns text
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_text text;
begin
  if not public.delivery_schedule_is_valid(p_value) then
    return 'No pudimos validar el horario de domicilios. Por ahora no estamos recibiendo pedidos a domicilio.';
  end if;
  if not public.delivery_schedule_is_open(p_value, p_at) then
    return 'Los domicilios están cerrados en este momento.';
  end if;
  return null;
end;
$$;

create or replace function public.place_order(
  p_service_type public.service_type,
  p_table_number integer,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_address_notes text,
  p_address_latitude numeric default null,
  p_address_longitude numeric default null,
  p_payment_method public.payment_method default 'cash',
  p_tip integer default 0,
  p_eta_minutes integer default 38,
  p_items jsonb default '[]'::jsonb,
  p_waiter text default null,
  p_idempotency_key text default null,
  p_branch_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_staff boolean := public.is_staff();
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_branch_id text;
  v_existing public.orders;
  v_order public.orders;
  v_product public.products;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_quantity integer;
  v_subtotal integer := 0;
  v_delivery_fee integer := 0;
  v_branch_hours text;
  v_schedule_error text;
  v_tip integer := greatest(0, coalesce(p_tip, 0));
begin
  if v_uid is null then
    raise exception 'Se requiere una sesión para crear el pedido'
      using errcode = '28000';
  end if;

  if v_is_staff
     and public.my_role() not in ('admin', 'superadmin', 'mesero') then
    raise exception 'Solo un mesero o administrador puede crear pedidos del personal'
      using errcode = '42501';
  end if;

  if v_key is null or char_length(v_key) < 8 or char_length(v_key) > 128 then
    raise exception 'El pedido requiere una clave de idempotencia válida'
      using errcode = '22023';
  end if;

  v_branch_id := public.resolve_branch_id(p_branch_id);
  if v_is_staff and not public.can_access_branch(v_branch_id) then
    raise exception 'Tu perfil no tiene acceso a esta sucursal'
      using errcode = '42501';
  end if;

  select * into v_existing
    from public.orders
   where idempotency_key = v_key;

  if found then
    if v_existing.created_by is distinct from v_uid then
      raise exception 'La clave de idempotencia no pertenece a este usuario'
        using errcode = '42501';
    end if;
    if v_existing.branch_id is distinct from v_branch_id then
      raise exception 'La clave de idempotencia pertenece a otra sucursal'
        using errcode = '22023';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'product_id', oi.product_id,
          'name', oi.name,
          'price', oi.price,
          'quantity', oi.quantity,
          'notes', oi.notes,
          'image', oi.image
        )
        order by oi.id
      ),
      '[]'::jsonb
    )
      into v_items
      from public.order_items oi
     where oi.order_id = v_existing.id;

    return jsonb_build_object('order', to_jsonb(v_existing), 'items', v_items);
  end if;

  if not v_is_staff
     and char_length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')) < 7 then
    raise exception 'El pedido requiere un teléfono válido para verificación por WhatsApp'
      using errcode = '22023';
  end if;

  if p_service_type = 'delivery' then
    -- Los domicilios solo se pueden pedir dentro del horario de la sucursal.
    select coalesce(max(b.hours), '') into v_branch_hours
      from public.branches b
     where b.id = v_branch_id;
    v_schedule_error := public.delivery_schedule_error(v_branch_hours, now());
    if v_schedule_error is not null then
      raise exception '%', v_schedule_error
        using errcode = '22023';
    end if;
    if p_address_latitude is null or p_address_longitude is null then
      raise exception 'La entrega requiere una ubicación seleccionada en Zipaquirá'
        using errcode = '22023';
    end if;
    if not (
      p_address_latitude between 4.955 and 5.105
      and p_address_longitude between -74.095 and -73.920
    ) then
      raise exception 'La dirección está fuera de la zona de entrega de Zipaquirá'
        using errcode = '22023';
    end if;
  end if;

  if p_service_type = 'dine_in' then
    if p_table_number is null then
      raise exception 'El servicio en mesa requiere un número de mesa'
        using errcode = '22023';
    end if;
    if not exists (
      select 1
        from public.restaurant_tables rt
       where rt.branch_id = v_branch_id
         and rt.number = p_table_number
    ) then
      raise exception 'La mesa no pertenece a la sucursal seleccionada'
        using errcode = '22023';
    end if;
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido no tiene productos' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_quantity <= 0 then continue; end if;

    select * into v_product
      from public.products
     where branch_id = v_branch_id
       and id = (v_item ->> 'product_id');

    if not found or not v_product.available then
      raise exception 'Producto no disponible: %', v_item ->> 'product_id'
        using errcode = '22023';
    end if;

    v_subtotal := v_subtotal + (v_product.price * v_quantity);
    v_items := v_items || jsonb_build_object(
      'product_id', v_product.id,
      'name', v_product.name,
      'price', v_product.price,
      'quantity', v_quantity,
      'notes', coalesce(v_item ->> 'notes', ''),
      'image', v_product.image
    );
  end loop;

  if jsonb_array_length(v_items) = 0 then
    raise exception 'El pedido no tiene productos válidos' using errcode = '22023';
  end if;

  if p_service_type = 'delivery' then
    select b.delivery_fee into v_delivery_fee
      from public.branches b
     where b.id = v_branch_id;
  end if;

  insert into public.orders (
    branch_id, service_type, table_number, customer_id, created_by,
    idempotency_key, customer_name, phone,
    address, address_notes, address_latitude, address_longitude,
    payment_method, subtotal, delivery_fee, total, tip, eta_minutes, waiter
  ) values (
    v_branch_id,
    p_service_type,
    p_table_number,
    case when v_is_staff then null else v_uid end,
    v_uid,
    v_key,
    coalesce(nullif(trim(p_customer_name), ''), 'Cliente DomiTacos'),
    coalesce(p_phone, ''),
    coalesce(p_address, ''),
    coalesce(p_address_notes, ''),
    case when p_service_type = 'delivery' then p_address_latitude else null end,
    case when p_service_type = 'delivery' then p_address_longitude else null end,
    p_payment_method,
    v_subtotal,
    coalesce(v_delivery_fee, 0),
    v_subtotal + coalesce(v_delivery_fee, 0) + v_tip,
    v_tip,
    p_eta_minutes,
    case when v_is_staff then nullif(trim(coalesce(p_waiter, '')), '') else null end
  )
  on conflict (idempotency_key) do nothing
  returning * into v_order;

  if not found then
    select * into v_existing
      from public.orders
     where idempotency_key = v_key;

    if not found then
      raise exception 'No se pudo resolver el pedido idempotente'
        using errcode = '40001';
    end if;

    if v_existing.created_by is distinct from v_uid then
      raise exception 'La clave de idempotencia no pertenece a este usuario'
        using errcode = '42501';
    end if;
    if v_existing.branch_id is distinct from v_branch_id then
      raise exception 'La clave de idempotencia pertenece a otra sucursal'
        using errcode = '22023';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'product_id', oi.product_id,
          'name', oi.name,
          'price', oi.price,
          'quantity', oi.quantity,
          'notes', oi.notes,
          'image', oi.image
        )
        order by oi.id
      ),
      '[]'::jsonb
    )
      into v_items
      from public.order_items oi
     where oi.order_id = v_existing.id;

    return jsonb_build_object('order', to_jsonb(v_existing), 'items', v_items);
  end if;

  insert into public.order_items
    (branch_id, order_id, product_id, name, price, quantity, notes, image)
  select
    v_order.branch_id,
    v_order.id,
    (entry ->> 'product_id'),
    (entry ->> 'name'),
    (entry ->> 'price')::integer,
    (entry ->> 'quantity')::integer,
    coalesce(entry ->> 'notes', ''),
    coalesce(entry ->> 'image', '')
  from jsonb_array_elements(v_items) as entry;

  return jsonb_build_object('order', to_jsonb(v_order), 'items', v_items);
end;
$$;
