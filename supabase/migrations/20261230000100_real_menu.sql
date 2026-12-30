-- ============================================================================
-- DomiTacos · Menú real de Tacos Xochimilco
--
-- Reemplaza el catálogo de las dos sucursales por los 11 productos reales
-- (6 tacos mexicanos + 5 platillos para compartir), retira los productos
-- heredados que ya no están en la carta y sincroniza la galería de fotos.
--
-- Aplicar en el SQL Editor de Supabase después de 20261224000100.
-- Es idempotente: se puede volver a ejecutar sin duplicar filas.
-- ============================================================================

-- ── 1. Upsert de los 11 productos reales en cada sucursal ───────────────────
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
on conflict (branch_id, id) do update
set name = excluded.name,
    description = excluded.description,
    price = excluded.price,
    category = excluded.category,
    image = excluded.image,
    badge = excluded.badge,
    spicy = excluded.spicy,
    available = excluded.available,
    popular = excluded.popular,
    prep_time = excluded.prep_time,
    sort_order = excluded.sort_order,
    updated_at = now();

-- ── 2. Retirar productos heredados que ya no están en la carta ──────────────
-- Las fotos se eliminan en cascada y los ítems históricos de pedidos conservan
-- su nombre, precio e imagen porque order_items.product_id queda en null.
delete from public.products
 where id in ('quesabirria', 'carnitas', 'gobernador', 'camaron',
              'pollo', 'guacamole', 'horchata');

-- ── 3. Refrescar la galería de fotos de los 11 productos vigentes ───────────
-- La galería que administra el panel tiene prioridad sobre products.image en
-- el cliente; se reemplaza por la portada nueva para evitar fotos heredadas.
delete from public.product_images pi
using (values
  ('alambre', 'images/alambre.jpg'),
  ('pastor', 'images/pexels-37331926.jpg'),
  ('cochinita', 'images/cochinita.jpg'),
  ('birria', 'images/pexels-8448332.jpg'),
  ('suadero', 'images/pexels-5458335.jpg'),
  ('campechano', 'images/campechano.jpg'),
  ('nachos', 'images/nachos.jpg'),
  ('burritos', 'images/burritos.jpg'),
  ('quesadillas', 'images/quesadillas.jpg'),
  ('gringas', 'images/gringas.jpg'),
  ('sopes', 'images/sopes.jpg')
) as p(id, image)
where pi.product_id = p.id
  and pi.branch_id in ('zipaquira-centro', 'zipaquira-norte');

insert into public.product_images
  (branch_id, product_id, image_url, storage_path, sort_order)
select b.id, p.id, p.image, null, 0
from (values
  ('zipaquira-centro'), ('zipaquira-norte')
) as b(id)
cross join (values
  ('alambre', 'images/alambre.jpg'),
  ('pastor', 'images/pexels-37331926.jpg'),
  ('cochinita', 'images/cochinita.jpg'),
  ('birria', 'images/pexels-8448332.jpg'),
  ('suadero', 'images/pexels-5458335.jpg'),
  ('campechano', 'images/campechano.jpg'),
  ('nachos', 'images/nachos.jpg'),
  ('burritos', 'images/burritos.jpg'),
  ('quesadillas', 'images/quesadillas.jpg'),
  ('gringas', 'images/gringas.jpg'),
  ('sopes', 'images/sopes.jpg')
) as p(id, image)
where exists (
  select 1 from public.products pr
   where pr.branch_id = b.id and pr.id = p.id
);

-- ── 4. Actualizar reseñas iniciales que mencionaban la quesabirria ──────────
update public.reviews
   set comment = 'La birria con su consomé es otro nivel. Me gustó que confirmaran el pedido por WhatsApp.'
 where comment = 'La quesabirria es otro nivel. Me gustó que confirmaran el pedido por WhatsApp.';

update public.reviews
   set comment = 'Pedí la birria en la nueva sede y el consomé estaba espectacular. Atención muy rápida.'
 where comment = 'Pedí la quesabirria en la nueva sede y el consomé estaba espectacular. Atención muy rápida.';

update public.reviews
   set comment = replace(comment, 'quesabirria', 'birria')
 where comment ilike '%quesabirria%';
