# Backend en Supabase (PostgreSQL)

Guía para pasar DomiTacos del prototipo con `localStorage` a una base de datos
real. La app puede seguir funcionando sin conexión mientras se hace la
migración, porque el modo se controla con `VITE_DATA_MODE`.

## Qué hay en este repo

| Archivo | Para qué sirve |
| --- | --- |
| `supabase/migrations/20261204000100_init.sql` | Tablas, enums, índices, triggers y vistas de reportes. |
| `supabase/migrations/20261204000200_rls.sql` | Seguridad por fila (quién ve y edita qué) + permisos. |
| `supabase/seed.sql` | Menú inicial, 12 mesas, configuración y personal. |
| `.env.example` | Variables que necesita el frontend. |

## Qué hago yo y qué tienes que hacer tú

Yo puedo dejar listos el esquema, las políticas, los datos iniciales y el
código del frontend. **No puedo crear tu cuenta ni tu proyecto de Supabase**
(requiere iniciar sesión con tu correo). Son 4 pasos manuales, ~5 minutos:

### 1. Crear el proyecto

1. Entra a <https://supabase.com> y crea una cuenta (puedes usar GitHub).
2. **New project** → nombre `domitacos`, contraseña de base de datos fuerte
   (guárdala), región **South America (São Paulo)** o **US East**.
3. Espera a que termine el aprovisionamiento (~2 min).

### 2. Copiar las llaves

En **Project Settings → API Keys** (o el botón **Connect**):

- `Project URL` → `VITE_SUPABASE_URL`
- **`Publishable key`** (`sb_publishable_...`) → `VITE_SUPABASE_PUBLISHABLE_KEY`

La *publishable key* es la versión moderna de la antigua *anon key*: es la
llave pública que va en el navegador y queda limitada por RLS. Si tu proyecto
todavía muestra la `anon` antigua (un JWT que empieza por `eyJ`), también
sirve: usa esa en el mismo campo. **Nunca** pongas la *Secret key*
(`sb_secret_...`) ni la antigua `service_role` en el frontend.

Crea `.env.local` (ya está ignorado por git) copiando `.env.example` y
reemplazando los valores. **Nunca** pongas la llave `service_role` en el
frontend.

### 3. Activar el acceso anónimo de clientes

**Authentication → Sign In / Providers → Anonymous sign-ins → Enable.**

Así un cliente puede pedir sin crear cuenta, pero la base igual sabe que el
pedido es suyo (`auth.uid()`), y las políticas RLS impiden que vea pedidos
ajenos.

### 4. Aplicar el esquema

En **Project Settings → Database → Connection string → Session pooler**, copia
la cadena. Esa cadena contiene la contraseña de la base: **no la subas al
repo**. Úsala solo en la terminal, en una variable de sesión:

```powershell
# PowerShell · pega tu cadena entre las comillas
$env:SUPABASE_DB_URL = "postgresql://postgres.TU_PROYECTO:TU_PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres"

& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261204000100_init.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261204000200_rls.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

> `.env.local` es solo para las variables `VITE_*` que usa el frontend.
> `SUPABASE_DB_URL` es para las migraciones y no debe quedar en ningún archivo
> versionado.

O, si prefieres no usar `psql`, pega el contenido de los tres archivos en
**SQL Editor** del dashboard, en ese orden.

### 5. Verificar

```sql
select count(*) from products;            -- 10
select count(*) from restaurant_tables;   -- 12
select count(*) from staff;               -- 5
select * from daily_sales;                -- vacío hasta que haya pedidos
```

## Modelo de seguridad (RLS)

| Rol | Puede |
| --- | --- |
| `anon` (sin sesión) | Ver productos disponibles, mesas y configuración. Nada más. |
| `client` (anónimo con sesión) | Crear su pedido, ver **solo** sus pedidos e ítems. |
| `mesero`, `kitchen`, `delivery` | Ver todos los pedidos, cambiar estado, cobrar mesas. |
| `admin`, `superadmin` | Todo lo anterior + menú, personal, configuración y borrar. |

Reglas importantes:

- El rol vive en `profiles.role` y **solo un admin puede cambiarlo** (trigger
  `prevent_role_escalation`).
- El precio y el nombre se copian a `order_items` al crear el pedido
  (snapshot). Cambiar el menú no altera recibos pasados.
- El código `DT-####` lo genera una secuencia de Postgres, no el navegador.

## Cómo encaja con el código actual

La app usa `src/store.tsx` con la clave `domitacos-demo-v2`. La migración es
incremental:

1. **Fase 1 (lista):** esquema, RLS y datos iniciales.
2. **Fase 2:** capa `src/db/` que implementa las mismas operaciones
   (`placeOrder`, `payTable`, `saveProduct`, …) contra Supabase, activada con
   `VITE_DATA_MODE=supabase`. Las vistas no cambian.
3. **Fase 3:** Realtime (cocina y mesero se actualizan solos) y Storage para
   las fotos del menú.
4. **Fase 4:** Auth del personal y reportes desde las vistas SQL.

Mientras `VITE_DATA_MODE=local`, todo sigue funcionando como hoy.

## Reportes

```sql
-- Ventas por día
select * from daily_sales order by day desc;

-- Productos más vendidos
select * from product_sales order by units desc;
```

Si algún día la tabla crece mucho (no es el caso con ~1.000 pedidos/mes), se
puede convertir `daily_sales` en vista materializada y refrescarla cada noche.

## Costos y límites

| Plan | Cuándo | Costo |
| --- | --- | --- |
| Free | Desarrollo / piloto | $0 — 500 MB, 1 GB Storage, 200 conexiones Realtime |
| Pro | Negocio en producción | ~$25/mes — 8 GB, backups diarios, no se pausa |

Con ~1.000 pedidos/mes el uso real es una fracción mínima del plan Free. El
único motivo para pasar a Pro es **no depender de que el proyecto no se pause**
por inactividad y tener backups automáticos.

## Problemas comunes

| Síntoma | Causa / solución |
| --- | --- |
| `permission denied for table ...` | Falta un `grant` o una política RLS para ese rol. |
| `new row violates row-level security policy` | El `with check` no coincide con el `customer_id`/rol. |
| `relation "auth.users" does not exist` | Estás aplicando el SQL en una base que no es Supabase. |
| El pedido no aparece | El cliente no tiene sesión anónima activa (`auth.uid()` nulo). |
| `password authentication failed` | Usa la cadena del **Session pooler**, no la conexión directa. |
