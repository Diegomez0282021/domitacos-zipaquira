import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

/**
 * Pruebas de concurrencia real contra PostgreSQL.
 *
 * Requieren una base con las migraciones y el seed aplicados:
 *   TEST_DATABASE_URL=postgresql://postgres@localhost:55432/domitacos_test npm test
 *
 * Si la variable no está definida, la suite se omite para no romper `npm test`
 * en equipos sin PostgreSQL local.
 */
const connectionString = process.env.TEST_DATABASE_URL;
const suite = connectionString ? describe : describe.skip;

const CLIENT_UID = "91000000-0000-0000-0000-000000000001";
const KITCHEN_UID = "91000000-0000-0000-0000-000000000002";
const ADMIN_UID = "91000000-0000-0000-0000-000000000003";
const DELIVERY_UID = "91000000-0000-0000-0000-000000000004";
const CONFLICT_ORDER_ID = "92000000-0000-0000-0000-000000000001";
const DOUBLE_ORDER_ID = "92000000-0000-0000-0000-000000000002";
const IDEMPOTENCY_KEY = "concurrency-client-key-0001";

interface RpcOutcome {
  ok: boolean;
  payload?: Record<string, unknown>;
  code?: string;
  message?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connect(uid?: string): Promise<Client> {
  const client = new Client({ connectionString });
  await client.connect();
  if (uid) {
    await client.query("set role authenticated");
    await client.query(
      "select set_config('request.jwt.claim.sub', $1, false)",
      [uid],
    );
  }
  return client;
}

async function closeQuietly(client: Client | null): Promise<void> {
  if (!client) return;
  try {
    await client.query("rollback");
  } catch {
    // La conexión puede no estar en una transacción abierta.
  }
  await client.end().catch(() => undefined);
}

suite("concurrencia real de pedidos en PostgreSQL", () => {
  const db = connectionString ?? "";
  let admin: Client;
  let productId = "";
  let branchHoursBackup: Array<{ id: string; hours: string }> = [];

  async function cleanup(): Promise<void> {
    await admin.query(
      "delete from public.orders where id = any($1::uuid[]) or idempotency_key = $2",
      [[CONFLICT_ORDER_ID, DOUBLE_ORDER_ID], IDEMPOTENCY_KEY],
    );
    await admin.query("delete from public.orders where created_by = $1", [
      CLIENT_UID,
    ]);
    await admin.query("delete from auth.users where id = any($1::uuid[])", [
      [CLIENT_UID, KITCHEN_UID, ADMIN_UID, DELIVERY_UID],
    ]);
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: db });
    await admin.connect();

    // Este test crea pedidos a domicilio, así que necesita un horario abierto
    // independientemente de la hora real del equipo.
    const hoursRows = await admin.query(
      "select id, hours from public.branches order by id",
    );
    branchHoursBackup = hoursRows.rows.map((row) => ({
      id: String(row.id),
      hours: String(row.hours),
    }));
    await admin.query(
      "update public.branches set hours = 'Lunes a domingo||00:00 – 24:00'",
    );

    const product = await admin.query(
      "select id from public.products where available order by sort_order limit 1",
    );
    productId = String(product.rows[0]?.id ?? "");
    if (!productId) throw new Error("El seed debe tener al menos un producto disponible.");

    await cleanup();

    await admin.query(
      `insert into auth.users (
         instance_id, id, aud, role, email, encrypted_password,
         email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
       )
       values
         ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', 'conc-client@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
         ('00000000-0000-0000-0000-000000000000', $2, 'authenticated', 'authenticated', 'conc-kitchen@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
         ('00000000-0000-0000-0000-000000000000', $3, 'authenticated', 'authenticated', 'conc-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
         ('00000000-0000-0000-0000-000000000000', $4, 'authenticated', 'authenticated', 'conc-delivery@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())`,
      [CLIENT_UID, KITCHEN_UID, ADMIN_UID, DELIVERY_UID],
    );

    await admin.query(
      "alter table public.profiles disable trigger profiles_prevent_role_escalation",
    );
    await admin.query(
      `insert into public.profiles (id, full_name, role)
       values
         ($1, 'Cliente Concurrencia', 'client'),
         ($2, 'Cocina Concurrencia', 'kitchen'),
         ($3, 'Admin Concurrencia', 'admin'),
         ($4, 'Domiciliario Concurrencia', 'delivery')
       on conflict (id) do update set role = excluded.role, full_name = excluded.full_name`,
      [CLIENT_UID, KITCHEN_UID, ADMIN_UID, DELIVERY_UID],
    );
    await admin.query(
      "alter table public.profiles enable trigger profiles_prevent_role_escalation",
    );

    // Ambos pedidos inician en 'ready' (versión 1) para tener dos salidas válidas.
    await admin.query(
      `insert into public.orders (
         id, customer_id, service_type, customer_name, phone, address,
         address_latitude, address_longitude, payment_method,
         subtotal, delivery_fee, total, status
       )
       values
         ($1, $3, 'delivery', 'Cliente Concurrencia', '3009990001', 'Calle 1 # 1-01, Zipaquirá', 5.0, -74.0, 'cash', 10000, 0, 10000, 'ready'),
         ($2, $3, 'delivery', 'Cliente Concurrencia', '3009990001', 'Calle 1 # 1-01, Zipaquirá', 5.0, -74.0, 'cash', 10000, 0, 10000, 'ready')`,
      [CONFLICT_ORDER_ID, DOUBLE_ORDER_ID, CLIENT_UID],
    );
  }, 15000);

  afterAll(async () => {
    if (admin) {
      if (branchHoursBackup.length) {
        for (const row of branchHoursBackup) {
          await admin.query(
            "update public.branches set hours = $1 where id = $2",
            [row.hours, row.id],
          );
        }
      }
      await cleanup().catch(() => undefined);
      await admin.end().catch(() => undefined);
    }
  });

  it("serializa dos cambios concurrentes con la misma versión esperada: uno gana y el otro recibe 40001", async () => {
    let first: Client | null = null;
    let second: Client | null = null;
    try {
      first = await connect(KITCHEN_UID);
      second = await connect(ADMIN_UID);

      await first.query("begin");
      const firstResult = await first.query(
        "select public.update_order_status($1, 'pending') as payload",
        [CONFLICT_ORDER_ID],
      );
      expect(firstResult.rows[0].payload.applied).toBe(true);
      expect(firstResult.rows[0].payload.status).toBe("pending");
      expect(firstResult.rows[0].payload.version).toBe(2);

      let settled = false;
      const secondOutcome: Promise<RpcOutcome> = second
        .query(
          "select public.update_order_status($1, 'picked_up', 'Courier', null, 1) as payload",
          [CONFLICT_ORDER_ID],
        )
        .then(
          (result) => ({ ok: true, payload: result.rows[0].payload }),
          (error: { code?: string; message?: string }) => ({
            ok: false,
            code: error.code,
            message: error.message,
          }),
        )
        .finally(() => {
          settled = true;
        });

      await sleep(200);
      // La segunda transacción debe estar bloqueada por SELECT ... FOR UPDATE.
      expect(settled).toBe(false);

      await first.query("commit");
      const secondResult = await secondOutcome;

      expect(secondResult.ok).toBe(false);
      expect(secondResult.code).toBe("40001");

      const stored = await admin.query(
        "select status::text as status, version from public.orders where id = $1",
        [CONFLICT_ORDER_ID],
      );
      expect(stored.rows[0]).toEqual({ status: "pending", version: 2 });

      const history = await admin.query(
        "select status::text as status from public.order_status_history where order_id = $1 order by id",
        [CONFLICT_ORDER_ID],
      );
      expect(history.rows.map((row) => row.status)).toEqual(["ready", "pending"]);
    } finally {
      await closeQuietly(first);
      await closeQuietly(second);
    }
  }, 15000);

  it("trata dos clics concurrentes con el mismo estado destino como un solo cambio idempotente", async () => {
    let first: Client | null = null;
    let second: Client | null = null;
    try {
      first = await connect(DELIVERY_UID);
      second = await connect(DELIVERY_UID);

      await first.query("begin");
      const firstResult = await first.query(
        "select public.update_order_status($1, 'picked_up', 'Courier', null, 1) as payload",
        [DOUBLE_ORDER_ID],
      );
      expect(firstResult.rows[0].payload.applied).toBe(true);
      expect(firstResult.rows[0].payload.version).toBe(2);

      let settled = false;
      const secondOutcome: Promise<RpcOutcome> = second
        .query(
          "select public.update_order_status($1, 'picked_up', 'Courier', null, 1) as payload",
          [DOUBLE_ORDER_ID],
        )
        .then(
          (result) => ({ ok: true, payload: result.rows[0].payload }),
          (error: { code?: string; message?: string }) => ({
            ok: false,
            code: error.code,
            message: error.message,
          }),
        )
        .finally(() => {
          settled = true;
        });

      await sleep(200);
      expect(settled).toBe(false);

      await first.query("commit");
      const secondResult = await secondOutcome;

      expect(secondResult.ok).toBe(true);
      expect(secondResult.payload?.status).toBe("picked_up");
      expect(secondResult.payload?.applied).toBe(false);
      expect(secondResult.payload?.version).toBe(2);

      const stored = await admin.query(
        "select status::text as status, version, courier from public.orders where id = $1",
        [DOUBLE_ORDER_ID],
      );
      expect(stored.rows[0]).toEqual({
        status: "picked_up",
        version: 2,
        courier: "Courier",
      });

      const history = await admin.query(
        "select count(*)::integer as count from public.order_status_history where order_id = $1 and status = 'picked_up'",
        [DOUBLE_ORDER_ID],
      );
      expect(history.rows[0].count).toBe(1);
    } finally {
      await closeQuietly(first);
      await closeQuietly(second);
    }
  }, 15000);

  it("crea un solo pedido cuando dos conexiones envían la misma clave de idempotencia a la vez", async () => {
    let first: Client | null = null;
    let second: Client | null = null;
    try {
      first = await connect(CLIENT_UID);
      second = await connect(CLIENT_UID);

      const placeSql = `select public.place_order(
        p_service_type => 'delivery',
        p_table_number => null,
        p_customer_name => 'Cliente Concurrencia',
        p_phone => '3009990001',
        p_address => 'Calle 1 # 1-01, Zipaquirá',
        p_address_notes => '',
        p_address_latitude => 5.0,
        p_address_longitude => -74.0,
        p_payment_method => 'cash',
        p_tip => 0,
        p_eta_minutes => 38,
        p_items => $1::jsonb,
        p_waiter => null,
        p_idempotency_key => $2
      ) as payload`;
      const items = JSON.stringify([
        { product_id: productId, quantity: 1, notes: "" },
      ]);

      await first.query("begin");
      const firstResult = await first.query(placeSql, [items, IDEMPOTENCY_KEY]);
      expect(firstResult.rows[0].payload.order.idempotency_key).toBe(IDEMPOTENCY_KEY);

      await second.query("begin");
      let settled = false;
      const secondOutcome: Promise<RpcOutcome> = second
        .query(placeSql, [items, IDEMPOTENCY_KEY])
        .then(
          (result) => ({ ok: true, payload: result.rows[0].payload }),
          (error: { code?: string; message?: string }) => ({
            ok: false,
            code: error.code,
            message: error.message,
          }),
        )
        .finally(() => {
          settled = true;
        });

      await sleep(200);
      // La segunda inserción espera en la restricción única.
      expect(settled).toBe(false);

      await first.query("commit");
      const secondResult = await secondOutcome;
      await second.query("commit");

      expect(secondResult.ok).toBe(true);
      expect(secondResult.payload?.order.id).toBe(
        firstResult.rows[0].payload.order.id,
      );
      expect(secondResult.payload?.order.code).toBe(
        firstResult.rows[0].payload.order.code,
      );

      const orders = await admin.query(
        "select count(*)::integer as count from public.orders where idempotency_key = $1",
        [IDEMPOTENCY_KEY],
      );
      expect(orders.rows[0].count).toBe(1);

      const itemsInDb = await admin.query(
        `select count(*)::integer as count
           from public.order_items oi
           join public.orders o on o.id = oi.order_id
          where o.idempotency_key = $1`,
        [IDEMPOTENCY_KEY],
      );
      expect(itemsInDb.rows[0].count).toBe(1);

      const history = await admin.query(
        `select count(*)::integer as count
           from public.order_status_history h
           join public.orders o on o.id = h.order_id
          where o.idempotency_key = $1`,
        [IDEMPOTENCY_KEY],
      );
      expect(history.rows[0].count).toBe(1);
    } finally {
      await closeQuietly(first);
      await closeQuietly(second);
    }
  }, 15000);
});
