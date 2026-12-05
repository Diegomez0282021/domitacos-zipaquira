-- ============================================================================
-- DomiTacos · Datos iniciales (menú, mesas, configuración, personal)
--
-- Aplicar después de las migraciones:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
--
-- Es idempotente: se puede volver a ejecutar sin duplicar filas.
-- Los pedidos de demostración NO se cargan aquí; la app arranca con
-- historial vacío y los reportes se llenan con pedidos reales.
-- ============================================================================

-- ── Configuración ───────────────────────────────────────────────────────────
insert into public.business_settings
  (id, name, address, phone, hours, delivery_fee, tax_rate)
values
  (1, 'DomiTacos Zipaquirá', 'Calle 4 # 6-12, Centro',
   '300 123 4567', '12:00 p.m. – 10:00 p.m.', 6000, 0.0800)
on conflict (id) do nothing;

-- ── Menú ────────────────────────────────────────────────────────────────────
insert into public.products
  (id, name, description, price, category, image, badge, spicy, available, popular, prep_time)
values
  ('pastor', 'Taco al Pastor',
   'Cerdo adobado al trompo, piña asada, cebolla, cilantro y salsa de chile de árbol.',
   16900, 'Tacos', 'images/pexels-37331926.jpg', 'El más pedido', 1, true, true, '8 min'),
  ('quesabirria', 'Quesabirria',
   'Birria de res cocida a fuego lento, queso oaxaca fundido y consomé para remojar.',
   24900, 'Especiales', 'images/pexels-8448332.jpg', 'Favorito de la casa', 1, true, true, '12 min'),
  ('carnitas', 'Taco de Carnitas',
   'Cerdo confitado en su grasa, piel crujiente, salsa verde tatemada y cebolla morada.',
   15900, 'Tacos', 'images/pexels-5458335.jpg', null, 0, true, true, '7 min'),
  ('gobernador', 'Taco Gobernador',
   'Camarón salteado, queso gratinado, pico de gallo y crema de chipotle en tortilla de maíz.',
   19900, 'Especiales', 'images/pexels-30007063.jpg', null, 1, true, true, '10 min'),
  ('camaron', 'Tacos de Camarón',
   'Camarón a la mantequilla de ajo, col morada, aguacate y mayonesa de chile ahumado.',
   23900, 'Especiales', 'images/pexels-10296432.jpg', 'Nuevo', 1, true, false, '11 min'),
  ('birria', 'Taco de Birria',
   'Res desmenuzada, consomé concentrado, cilantro fresco y un toque de lima.',
   21900, 'Tacos', 'images/pexels-14179985.jpg', null, 2, true, true, '9 min'),
  ('pollo', 'Taco de Pollo al Carbón',
   'Pollo marinado en achiote, nopal asado, pico de gallo y salsa de aguacate.',
   15900, 'Tacos', 'images/pexels-39545213.jpg', null, 0, true, false, '8 min'),
  ('nachos', 'Nachos de la Casa',
   'Totopos maíz azul, queso cheddar fundido, frijol negro, jalapeños y crema.',
   28900, 'Para compartir', 'images/nachos.jpg', null, 2, true, true, '10 min'),
  ('guacamole', 'Guacamole & Totopos',
   'Aguacate Hass machacado al momento, limón, cilantro y totopos de maíz artesanal.',
   18900, 'Para compartir', 'images/pexels-28525164.jpg', null, 0, true, false, '6 min'),
  ('horchata', 'Horchata de la Casa',
   'Arroz, canela de Ceilán y leche condensada. Servida bien fría, sin lácteos opcional.',
   8900, 'Bebidas', 'images/pexels-34566510.jpg', 'Hecha en casa', 0, true, true, '2 min')
on conflict (id) do nothing;

-- Orden curado del menú (lo usa la app al listar productos).
update public.products p
set sort_order = v.sort_order
from (values
  ('pastor', 1), ('quesabirria', 2), ('carnitas', 3), ('gobernador', 4),
  ('camaron', 5), ('birria', 6), ('pollo', 7), ('nachos', 8),
  ('guacamole', 9), ('horchata', 10)
) as v(id, sort_order)
where p.id = v.id;

-- ── Mesas (6 salón, 4 terraza, 2 barra) ─────────────────────────────────────
insert into public.restaurant_tables (number, zone, seats)
select
  n,
  case when n <= 6 then 'Salón' when n <= 10 then 'Terraza' else 'Barra' end,
  case when n <= 6 then 4 when n <= 10 then 6 else 2 end
from generate_series(1, 12) as n
on conflict (number) do nothing;

-- ── Personal ────────────────────────────────────────────────────────────────
insert into public.staff (name, role, phone, shift, status, deliveries, rating)
select
  v.name, v.role, v.phone, v.shift,
  v.status::public.staff_status, v.deliveries, v.rating
from (values
  ('Valentina Ruiz',  'Administradora', '310 555 0182', '10:00 a.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('Beto Domínguez',  'Taquero',         '312 884 1190', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('Mariana Ospina',  'Cocina',          '320 447 8821', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.8),
  ('Diego Ramírez',   'Domiciliario',    '311 206 7745', '12:00 p.m. – 8:00 p.m.', 'active', 420, 4.9),
  ('Camila Beltrán',  'Mesero',          '300 998 1122', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.8)
) as v(name, role, phone, shift, status, deliveries, rating)
where not exists (select 1 from public.staff);

-- ── Reseñas iniciales ───────────────────────────────────────────────────────
insert into public.reviews (name, rating, comment, created_at)
select v.name, v.rating, v.comment, now() - v.age
from (values
  ('Mariana R.', 5,
   'Los tacos al pastor saben a comal de verdad. Pedí por WhatsApp y llegaron calientitos, bien empacados.',
   interval '12 days'),
  ('Andrés C.', 5,
   'La quesabirria es otro nivel. Me gustó que confirmaran el pedido por WhatsApp.',
   interval '8 days'),
  ('Laura G.', 5,
   'Pedido rápido y con ese toque casero que no encontrás en las apps grandes. Ya somos clientes fieles.',
   interval '3 days')
) as v(name, rating, comment, age)
where not exists (select 1 from public.reviews);
