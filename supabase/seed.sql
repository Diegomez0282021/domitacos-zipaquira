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
  (1, 'DomiTacos Zipaquirá', 'Calle 4 # 6-12, Centro',
   '300 123 4567', '12:00 p.m. – 10:00 p.m.', 6000, 0.0800)
on conflict (id) do nothing;

-- ── Sucursales ──────────────────────────────────────────────────────────────
insert into public.branches
  (id, name, address, city, phone, hours, delivery_fee, is_active, is_new, sort_order)
values
  ('zipaquira-centro', 'DomiTacos Zipaquirá Centro',
   'Calle 4 # 6-12, Centro', 'Zipaquirá, Cundinamarca',
   '310 555 2214', '12:00 p.m. – 10:00 p.m.', 6000, true, false, 1),
  ('zipaquira-norte', 'DomiTacos Zipaquirá Norte',
   'Carrera 9 # 12-40, Local 2', 'Zipaquirá, Cundinamarca',
   '310 555 2215', '12:00 p.m. – 10:00 p.m.', 7000, true, true, 2)
on conflict (id) do nothing;

-- ── Novedades por sucursal ──────────────────────────────────────────────────
insert into public.branch_news
  (branch_id, title, body, badge, cta_label, is_active, published_at)
select v.branch_id, v.title, v.body, v.badge, v.cta_label, true, v.published_at
from (values
  ('zipaquira-centro',
   'Tacos recién hechos en el Centro de Zipaquirá',
   'El trompo está encendido todos los días. Pide a domicilio o visítanos en Calle 4 # 6-12.',
   'Sede Centro', 'Ver menú del Centro', now() - interval '2 days'),
  ('zipaquira-norte',
   '¡Ya abrimos en el norte de Zipaquirá!',
   'Nuestra segunda sede te espera en Carrera 9 # 12-40 con el mismo menú preparado al momento.',
   'Nueva sede', 'Ver menú del Norte', now() - interval '1 day')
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
  p.spicy,
  case when b.id = 'zipaquira-norte' and p.id = 'guacamole' then false
       else p.available end,
  p.popular, p.prep_time, p.sort_order
from (values
  ('zipaquira-centro'), ('zipaquira-norte')
) as b(id)
cross join (values
  ('pastor', 'Taco al Pastor',
   'Cerdo adobado al trompo, piña asada, cebolla, cilantro y salsa de chile de árbol.',
   16900, 'Tacos', 'images/pexels-37331926.jpg', 'El más pedido', 1, true, true, '8 min', 1),
  ('quesabirria', 'Quesabirria',
   'Birria de res cocida a fuego lento, queso oaxaca fundido y consomé para remojar.',
   24900, 'Especiales', 'images/pexels-8448332.jpg', 'Favorito de la casa', 1, true, true, '12 min', 2),
  ('carnitas', 'Taco de Carnitas',
   'Cerdo confitado en su grasa, piel crujiente, salsa verde tatemada y cebolla morada.',
   15900, 'Tacos', 'images/pexels-5458335.jpg', null, 0, true, true, '7 min', 3),
  ('gobernador', 'Taco Gobernador',
   'Camarón salteado, queso gratinado, pico de gallo y crema de chipotle en tortilla de maíz.',
   19900, 'Especiales', 'images/pexels-30007063.jpg', null, 1, true, true, '10 min', 4),
  ('camaron', 'Tacos de Camarón',
   'Camarón a la mantequilla de ajo, col morada, aguacate y mayonesa de chile ahumado.',
   23900, 'Especiales', 'images/pexels-10296432.jpg', 'Nuevo', 1, true, false, '11 min', 5),
  ('birria', 'Taco de Birria',
   'Res desmenuzada, consomé concentrado, cilantro fresco y un toque de lima.',
   21900, 'Tacos', 'images/pexels-14179985.jpg', null, 2, true, true, '9 min', 6),
  ('pollo', 'Taco de Pollo al Carbón',
   'Pollo marinado en achiote, nopal asado, pico de gallo y salsa de aguacate.',
   15900, 'Tacos', 'images/pexels-39545213.jpg', null, 0, true, false, '8 min', 7),
  ('nachos', 'Nachos de la Casa',
   'Totopos maíz azul, queso cheddar fundido, frijol negro, jalapeños y crema.',
   28900, 'Para compartir', 'images/nachos.jpg', null, 2, true, true, '10 min', 8),
  ('guacamole', 'Guacamole & Totopos',
   'Aguacate Hass machacado al momento, limón, cilantro y totopos de maíz artesanal.',
   18900, 'Para compartir', 'images/pexels-28525164.jpg', null, 0, true, false, '6 min', 9),
  ('horchata', 'Horchata de la Casa',
   'Arroz, canela de Ceilán y leche condensada. Servida bien fría, sin lácteos opcional.',
   8900, 'Bebidas', 'images/pexels-34566510.jpg', 'Hecha en casa', 0, true, true, '2 min', 10)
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
   'La quesabirria es otro nivel. Me gustó que confirmaran el pedido por WhatsApp.',
   interval '8 days'),
  ('zipaquira-centro', 'Laura G.', 5,
   'Pedido rápido y con ese toque casero que no encontrás en las apps grandes. Ya somos clientes fieles.',
   interval '3 days'),
  ('zipaquira-norte', 'Sofía M.', 5,
   'La sede del norte quedó hermosa y los tacos llegan calientes. Ya no tengo que cruzar toda Zipaquirá.',
   interval '5 days'),
  ('zipaquira-norte', 'Camilo T.', 5,
   'Pedí la quesabirria en la nueva sede y el consomé estaba espectacular. Atención muy rápida.',
   interval '2 days')
) as v(branch_id, name, rating, comment, age)
where not exists (
  select 1 from public.reviews r
   where r.branch_id = v.branch_id and r.name = v.name
);
