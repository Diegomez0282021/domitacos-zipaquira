begin;

select plan(24);

reset role;

-- ============================================================================
-- Claves de hora (12h con a.m./p.m., 24h y 24:00)
-- ============================================================================
select ok(public.delivery_schedule_clock('12:00 p.m.') = 720, 'clock 12:00 p.m. is 720');
select ok(public.delivery_schedule_clock('12:00 a.m.') = 0, 'clock 12:00 a.m. is 0');
select ok(public.delivery_schedule_clock('8am') = 480, 'clock 8am is 480');
select ok(public.delivery_schedule_clock('24:00') = 1440, 'clock 24:00 is 1440');
select ok(public.delivery_schedule_clock('13:00 p.m.') is null, 'clock 13:00 p.m. is invalid');
select ok(public.delivery_schedule_clock('8') is null, 'clock 8 without minutes is invalid');

-- ============================================================================
-- Días (listas, rangos, rangos que cruzan semana)
-- ============================================================================
select is(public.delivery_schedule_days('Lunes a viernes'), array[1, 2, 3, 4, 5], 'days lunes a viernes');
select is(public.delivery_schedule_days('sábado y domingo'), array[6, 0], 'days sábado y domingo');
select is(public.delivery_schedule_days('viernes a lunes'), array[5, 6, 0, 1], 'days viernes a lunes');
select is(public.delivery_schedule_days('finde'), null, 'invalid day token');

-- ============================================================================
-- Horarios válidos e inválidos
-- ============================================================================
select ok(public.delivery_schedule_is_valid('12:00 p.m. – 10:00 p.m.'), 'single line schedule is valid');
select ok(public.delivery_schedule_is_valid('Lunes a viernes||12:00 p.m. – 10:00 p.m.'), 'row schedule is valid');
select ok(public.delivery_schedule_is_valid('Lunes||18:00 – 24:00'), '24:00 end is valid');
select ok(public.delivery_schedule_is_valid('Lunes||10:00 p.m. – 2:00 a.m.'), 'overnight range is valid');
select ok(not public.delivery_schedule_is_valid('Lunes||12:00 – 12:00'), 'zero-length range is invalid');
select ok(not public.delivery_schedule_is_valid('Lunes||horario pendiente'), 'text hours are invalid');
select ok(not public.delivery_schedule_is_valid(''), 'empty schedule is invalid');

-- ============================================================================
-- Evaluación en Bogotá (2026-12-23 12:00 = 17:00 UTC)
-- ============================================================================
select is(public.delivery_schedule_is_open('12:00 p.m. – 10:00 p.m.', timestamptz '2026-12-23 17:00:00+00'), true, 'open at Bogotá noon');
select is(public.delivery_schedule_is_open('12:00 p.m. – 10:00 p.m.', timestamptz '2026-12-23 16:59:00+00'), false, 'closed at Bogotá 11:59');
select is(public.delivery_schedule_is_open('Lunes a domingo||18:00 – 24:00', timestamptz '2026-12-23 01:00:00+00'), true, '24:00 range open at 20:00 Bogotá');
select is(public.delivery_schedule_is_open('Lunes a domingo||18:00 – 24:00', timestamptz '2026-12-23 15:00:00+00'), false, '24:00 range closed at 10:00 Bogotá');
select is(public.delivery_schedule_is_open('Viernes||10:00 p.m. – 2:00 a.m.', timestamptz '2026-12-26 06:30:00+00'), true, 'overnight open at Sat 01:30 Bogotá');
select is(public.delivery_schedule_is_open('Viernes||10:00 p.m. – 2:00 a.m.', timestamptz '2026-12-26 07:00:00+00'), false, 'overnight closed at Sat 02:00 Bogotá');
select is(public.delivery_schedule_is_open('horario pendiente', now()), false, 'invalid schedule is closed');

-- ============================================================================
-- Mensajes de bloqueo
-- ============================================================================
select is(public.delivery_schedule_error('horario pendiente', now()), 'No pudimos validar el horario de domicilios. Por ahora no estamos recibiendo pedidos a domicilio.', 'invalid schedule message');
select is(public.delivery_schedule_error('Lunes a domingo||00:00 – 1:00', now()), 'Los domicilios están cerrados en este momento.', 'closed schedule message');
select is(public.delivery_schedule_error('Lunes a domingo||00:00 – 24:00', now()), null, 'open schedule has no error');

-- ============================================================================
-- place_order con horario cerrado
-- ============================================================================
reset role;

select * from finish();
rollback;
