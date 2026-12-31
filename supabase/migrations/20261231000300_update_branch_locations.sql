-- DomiTacos · Actualización de ubicaciones y nombres de las sedes
--
-- Sede principal: Café Estación (Cra. 10a #506, Zipaquirá).
-- Sede secundaria: Restaurante Xochimilco (Calle 3D # 13-12, Local 2C,
-- Centro Comercial Nogal, Barrio San Pablo, Zipaquirá).
--
-- Aplicar en el SQL Editor de Supabase. Es idempotente.

update public.branches
   set name = 'Café Estación',
       address = 'Cra. 10a #506',
       city = 'Zipaquirá, Cundinamarca',
       phone = '321 995 4827',
       hours = '12:00 p.m. – 9:00 p.m.',
       updated_at = now()
 where id = 'zipaquira-centro';

update public.branches
   set name = 'Restaurante Xochimilco',
       address = 'Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo',
       city = 'Zipaquirá, Cundinamarca',
       phone = '321 995 4827',
       hours = '12:00 p.m. – 9:00 p.m.',
       updated_at = now()
 where id = 'zipaquira-norte';

-- Compatibilidad con bases donde los IDs de sede sean distintos pero la
-- dirección antigua siga presente.
update public.branches
   set name = 'Café Estación',
       address = 'Cra. 10a #506',
       city = 'Zipaquirá, Cundinamarca',
       phone = '321 995 4827',
       hours = '12:00 p.m. – 9:00 p.m.',
       updated_at = now()
 where address ilike 'Calle 4 # 6-12%';

update public.branches
   set name = 'Restaurante Xochimilco',
       address = 'Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo',
       city = 'Zipaquirá, Cundinamarca',
       phone = '321 995 4827',
       hours = '12:00 p.m. – 9:00 p.m.',
       updated_at = now()
 where address ilike 'Carrera 9 # 12-40%';

-- Configuración legado.
update public.business_settings
   set address = 'Cra. 10a #506',
       phone = '321 995 4827',
       hours = '12:00 p.m. – 9:00 p.m.',
       updated_at = now()
 where id = 1;

-- Novedades que todavía mencionen las direcciones anteriores.
update public.branch_news
   set body = replace(
     replace(
       body,
       'Calle 4 # 6-12, Centro',
       'Café Estación, Cra. 10a #506'
     ),
     'Carrera 9 # 12-40',
     'Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo'
   )
 where body ilike '%Calle 4 # 6-12%'
    or body ilike '%Carrera 9 # 12-40%';
