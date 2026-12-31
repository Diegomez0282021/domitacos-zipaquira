-- ============================================================================
-- DomiTacos · Datos iniciales multi-sucursal
--
-- Aplicar después de TODAS las migraciones:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
--
-- Es idempotente: se puede volver a ejecutar sin duplicar filas.
-- Los pedidos de demostración NO se cargan aquí; la app arranca con
-- historial vacío y los reportes se llenan con pedidos reales.
-- ============================================================================

-- ── Configuración legado (compatibilidad) ───────────────────────────────────
insert into public.business_settings
  (id, name, address, phone, hours, delivery_fee, tax_rate)
values
  (1, 'DomiTacos Zipaquirá', 'Cra. 10a #506',
   '321 995 4827', '12:00 p.m. – 9:00 p.m.', 6000, 0.0800)
on conflict (id) do nothing;

-- ── Sucursales ──────────────────────────────────────────────────────────────
insert into public.branches
  (id, name, address, city, phone, hours, delivery_fee, is_active, is_new, sort_order)
values
  ('zipaquira-centro', 'Café Estación',
   'Cra. 10a #506', 'Zipaquirá, Cundinamarca',
   '321 995 4827', '12:00 p.m. – 9:00 p.m.', 6000, true, false, 1),
  ('zipaquira-norte', 'Restaurante Xochimilco',
   'Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo',
   'Zipaquirá, Cundinamarca',
   '321 995 4827', '12:00 p.m. – 9:00 p.m.', 7000, true, true, 2)
on conflict (id) do nothing;

-- ── Novedades por sucursal ──────────────────────────────────────────────────
insert into public.branch_news
  (branch_id, title, body, badge, cta_label, is_active, published_at)
select v.branch_id, v.title, v.body, v.badge, v.cta_label, true, v.published_at
from (values
  ('zipaquira-centro',
   'Tacos recién hechos en Café Estación',
   'El trompo está encendido todos los días. Pide a domicilio o visítanos en Café Estación, Cra. 10a #506.',
   'Café Estación', 'Ver menú de Café Estación', now() - interval '2 days'),
  ('zipaquira-norte',
   '¡También te esperamos en Restaurante Xochimilco!',
   'Nuestra segunda sede te espera en Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo, con el mismo menú preparado al momento.',
   'Restaurante Xochimilco', 'Ver menú de Restaurante Xochimilco', now() - interval '1 day')
) as v(branch_id, title, body, badge, cta_label, published_at)
where not exists (
  select 1 from public.branch_news n where n.branch_id = v.branch_id
);

-- ── Menú por sucursal ───────────────────────────────────────────────────────
insert into public.products
  (branch_id, id, name, description, price, category, image, badge, spicy,
   available, popular, prep_time, sort_order)
select
  b.id, p.id, p.name, p.description, p.price, p.category, p.image, p.badge,
  p.spicy, p.available, p.popular, p.prep_time, p.sort_order
from (values
  ('zipaquira-centro'), ('zipaquira-norte')
) as b(id)
cross join (values
  ('alambre', 'Taco de Alambre',
   'Carne de res, tocineta, chorizo, pimentón, cebolla y queso. En tortilla de maíz con cilantro, cebolla y salsa.',
   6000, 'Tacos', 'images/alambre.jpg', null, 1, true, true, '8 min', 1),
  ('pastor', 'Taco al Pastor',
   'Cerdo adobado en chile guajillo y ancho, con piña. En tortilla de maíz con cilantro, cebolla y salsa.',
   6000, 'Tacos', 'images/pexels-37331926.jpg', 'Más pedido', 1, true, true, '8 min', 2),
  ('cochinita', 'Taco de Cochinita Pibil',
   'Cerdo en jugo de naranja, achiote y especias. En tortilla de maíz con cilantro, cebolla y salsa.',
   6000, 'Tacos', 'images/cochinita.jpg', null, 0, true, false, '8 min', 3),
  ('birria', 'Taco de Birria',
   'Res a fuego lento en consomé de chiles secos, con consomé para dippear. En tortilla de maíz con cilantro, cebolla y salsa.',
   7000, 'Tacos', 'images/pexels-8448332.jpg', 'Favorito', 1, true, true, '9 min', 4),
  ('suadero', 'Taco de Suadero',
   'Punta de pecho de res cocida en hierbas. En tortilla de maíz con cilantro, cebolla y salsa.',
   7000, 'Tacos', 'images/pexels-5458335.jpg', null, 0, true, true, '8 min', 5),
  ('campechano', 'Taco Campechano',
   'Suadero con chorizo. En tortilla de maíz con cilantro, cebolla y salsa.',
   6000, 'Tacos', 'images/campechano.jpg', null, 1, true, false, '8 min', 6),
  ('nachos', 'Nachos',
   'Totopos de maíz con queso cheddar, frijoles y proteína a tu elección.',
   28000, 'Para compartir', 'images/nachos.jpg', null, 1, true, true, '10 min', 7),
  ('burritos', 'Burritos',
   'Proteína, frijoles y queso en tortilla de harina de 30 cm.',
   23000, 'Para compartir', 'images/burritos.jpg', null, 0, true, true, '12 min', 8),
  ('quesadillas', 'Quesadillas',
   'Tortilla de harina de 15 cm con queso y proteína.',
   18000, 'Para compartir', 'images/quesadillas.jpg', null, 0, true, false, '10 min', 9),
  ('gringas', 'Gringas',
   'Pastor con queso y piña entre dos tortillas de harina.',
   15000, 'Para compartir', 'images/gringas.jpg', null, 1, true, true, '9 min', 10),
  ('sopes', 'Sopes (3)',
   'Base de masa gruesa con frijoles, pollo o chorizo, crema, queso y lechuga.',
   15000, 'Para compartir', 'images/sopes.jpg', null, 1, true, false, '12 min', 11)
) as p(id, name, description, price, category, image, badge, spicy,
       available, popular, prep_time, sort_order)
on conflict (branch_id, id) do nothing;

-- ── Mesas por sucursal (6 salón, 4 terraza, 2 barra) ────────────────────────
insert into public.restaurant_tables (branch_id, number, zone, seats)
select
  b.id,
  n,
  case when n <= 6 then 'Salón' when n <= 10 then 'Terraza' else 'Barra' end,
  case when n <= 6 then 4 when n <= 10 then 6 else 2 end
from (values ('zipaquira-centro'), ('zipaquira-norte')) as b(id)
cross join generate_series(1, 12) as n
on conflict (branch_id, number) do nothing;

-- ── Personal por sucursal ───────────────────────────────────────────────────
insert into public.staff
  (branch_id, name, role, phone, shift, status, deliveries, rating)
select v.branch_id, v.name, v.role, v.phone, v.shift,
       v.status::public.staff_status, v.deliveries, v.rating
from (values
  ('zipaquira-centro', 'Valentina Ruiz',  'Administradora', '310 555 0182', '10:00 a.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('zipaquira-centro', 'Beto Domínguez',  'Taquero',         '312 884 1190', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('zipaquira-centro', 'Mariana Ospina',  'Cocina',          '320 447 8821', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.8),
  ('zipaquira-centro', 'Diego Ramírez',   'Domiciliario',    '311 206 7745', '12:00 p.m. – 8:00 p.m.', 'active', 420, 4.9),
  ('zipaquira-centro', 'Camila Beltrán',  'Mesero',          '300 998 1122', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.8),
  ('zipaquira-norte',  'Paula Mendoza',   'Administradora',  '310 555 0192', '10:00 a.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('zipaquira-norte',  'Óscar Cifuentes', 'Taquero',         '312 884 2210', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('zipaquira-norte',  'Daniela Rincón',  'Cocina',          '320 447 9134', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.8),
  ('zipaquira-norte',  'Julián Castro',   'Domiciliario',    '311 206 8856', '12:00 p.m. – 8:00 p.m.', 'active', 180, 4.8),
  ('zipaquira-norte',  'Sofía Pardo',     'Mesero',          '317 880 5521', '2:00 p.m. – 10:00 p.m.', 'active', 0,   4.8)
) as v(branch_id, name, role, phone, shift, status, deliveries, rating)
where not exists (
  select 1 from public.staff s
   where s.branch_id = v.branch_id and s.name = v.name
);

-- ── Reseñas iniciales por sucursal ──────────────────────────────────────────
insert into public.reviews
  (branch_id, name, rating, comment, verified, created_at)
select v.branch_id, v.name, v.rating, v.comment, true, now() - v.age
from (values
  ('zipaquira-centro', 'Mariana R.', 5,
   'Los tacos al pastor saben a comal de verdad. Pedí por WhatsApp y llegaron calientitos, bien empacados.',
   interval '12 days'),
  ('zipaquira-centro', 'Andrés C.', 5,
   'La birria con su consomé es otro nivel. Me gustó que confirmaran el pedido por WhatsApp.',
   interval '8 days'),
  ('zipaquira-centro', 'Laura G.', 5,
   'Pedido rápido y con ese toque casero que no encontrás en las apps grandes. Ya somos clientes fieles.',
   interval '3 days'),
  ('zipaquira-norte', 'Sofía M.', 5,
   'La sede del norte quedó hermosa y los tacos llegan calientes. Ya no tengo que cruzar toda Zipaquirá.',
   interval '5 days'),
  ('zipaquira-norte', 'Camilo T.', 5,
   'Pedí la birria en la nueva sede y el consomé estaba espectacular. Atención muy rápida.',
   interval '2 days')
) as v(branch_id, name, rating, comment, age)
where not exists (
  select 1 from public.reviews r
   where r.branch_id = v.branch_id and r.name = v.name
);
