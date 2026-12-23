-- DomiTacos · Ciclo de vida del pedido pendiente de WhatsApp
--
-- Un pedido hecho por un cliente tiene 30 minutos para ser confirmado por el
-- equipo. Si expira sin confirmación:
--   · el cliente puede cancelarlo y volver a pedir,
--   · el equipo ya no puede confirmarlo,
--   · se deja de recuperar como pedido pendiente,
--   · un job de pg_cron (si está disponible) lo elimina.
--
-- Las comandas creadas por el personal (customer_id nulo) no expiran.

alter table public.orders
  add column if not exists confirmation_expires_at timestamptz
    not null default (now() + interval '30 minutes');

create index if not exists orders_confirmation_expiry_idx
  on public.orders (confirmation_expires_at)
  where whatsapp_confirmed_by is null and status = 'pending';

-- El cliente cancela su propio pedido mientras siga sin confirmar y pendiente.
-- Devuelve false si ya no existe (por ejemplo, porque expiró y se limpió).
create or replace function public.cancel_my_pending_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
begin
  if auth.uid() is null then
    raise exception 'Se requiere una sesión para cancelar el pedido'
      using errcode = '28000';
  end if;

  select * into v_order
    from public.orders
   where id = p_order_id
     and customer_id = auth.uid()
   for update;

  if not found then
    return false;
  end if;

  if v_order.whatsapp_confirmed_by is not null then
    raise exception 'El pedido ya fue confirmado; contacta al restaurante'
      using errcode = '23514';
  end if;

  if v_order.status <> 'pending' then
    raise exception 'El pedido ya está en preparación; contacta al restaurante'
      using errcode = '23514';
  end if;

  delete from public.orders where id = v_order.id;
  return true;
end;
$$;

revoke all on function public.cancel_my_pending_order(uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_my_pending_order(uuid)
  to authenticated;

-- Limpieza de pedidos abandonados: solo clientes, sin confirmar y pendientes.
create or replace function public.cleanup_expired_orders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
begin
  delete from public.orders
   where customer_id is not null
     and whatsapp_confirmed_by is null
     and status = 'pending'
     and confirmation_expires_at is not null
     and confirmation_expires_at <= now();

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.cleanup_expired_orders()
  from public, anon, authenticated;
grant execute on function public.cleanup_expired_orders()
  to authenticated;

-- Recuperación: un pedido expirado ya no aparece como pendiente propio.
create or replace function public.get_my_pending_order()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_items jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  select * into v_order
    from public.orders o
   where o.customer_id = v_uid
     and o.status <> 'delivered'
     and (
       o.whatsapp_confirmed_by is not null
       or o.confirmation_expires_at is null
       or o.confirmation_expires_at > now()
     )
   order by o.created_at desc
   limit 1;

  if not found then
    return null;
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
   where oi.order_id = v_order.id;

  return jsonb_build_object('order', to_jsonb(v_order), 'items', v_items);
end;
$$;

-- Confirmación del equipo: rechaza pedidos expirados.
create or replace function public.confirm_order_whatsapp(p_order_id uuid)
returns table (
  whatsapp_confirmed_at timestamptz,
  whatsapp_confirmed_by uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_confirmed_at timestamptz;
  v_confirmed_by uuid;
  v_expires_at timestamptz;
begin
  if auth.uid() is null
     or public.my_role() not in ('admin', 'mesero', 'delivery') then
    raise exception 'No tienes permiso para validar pedidos por WhatsApp'
      using errcode = '42501';
  end if;

  select o.whatsapp_confirmed_at, o.whatsapp_confirmed_by, o.confirmation_expires_at
    into v_confirmed_at, v_confirmed_by, v_expires_at
    from public.orders o
   where o.id = p_order_id
   for update;

  if not found then
    raise exception 'No se encontró el pedido'
      using errcode = 'P0002';
  end if;

  if v_confirmed_by is null
     and v_expires_at is not null
     and v_expires_at <= now() then
    raise exception 'El pedido expiró. Pídele al cliente que lo cree de nuevo.'
      using errcode = '23514';
  end if;

  -- Preserve the first authorized verifier. Legacy timestamp-only values are
  -- replaced with the actual staff verification time.
  if v_confirmed_by is null then
    update public.orders o
       set whatsapp_confirmed_at = now(),
           whatsapp_confirmed_by = auth.uid()
     where o.id = p_order_id
     returning o.whatsapp_confirmed_at, o.whatsapp_confirmed_by
          into v_confirmed_at, v_confirmed_by;
  end if;

  return query select v_confirmed_at, v_confirmed_by;
end;
$$;

-- Job de limpieza cada 10 minutos. Si el proyecto no tiene pg_cron disponible,
-- la limpieza sigue ocurriendo cuando la app llama cleanup_expired_orders().
do $$
declare
  v_job_id bigint;
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron';
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    select jobid into v_job_id
      from cron.job
     where jobname = 'domitacos-cleanup-expired-orders'
     limit 1;

    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
    end if;

    perform cron.schedule(
      'domitacos-cleanup-expired-orders',
      '*/10 * * * *',
      'select public.cleanup_expired_orders();'
    );
  end if;
end;
$$;
