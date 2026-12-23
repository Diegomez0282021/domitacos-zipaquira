# Auditoría de seguridad · DomiTacos

Revisión source-first basada en la skill `security-audit` de Cloudflare y
mapeada a ISO/IEC 27001 (controles Anexo A), ISO/IEC 27034 (seguridad de
aplicaciones) e ISO/IEC 25010 (seguridad: confidencialidad, integridad,
disponibilidad, autenticidad, responsabilidad y trazabilidad).

## Cerrado en `fix/security-hardening`

| ID | Hallazgo | Mitigación aplicada | Evidencia |
| --- | --- | --- | --- |
| S1 | Todo el personal podía leer todos los perfiles, incluidos los de clientes. | RLS de `profiles` limitada a lectura propia; solo `admin`/`superadmin` listan todos los perfiles (gestión de equipo y conteo de clientes). | `supabase/migrations/20261223000900_security_hardening.sql` |
| S2 | Sin CSP ni cabeceras de seguridad en producción. | Cabeceras globales en Netlify: CSP con orígenes permitidos, `frame-ancestors 'none'`, `object-src 'none'`, HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. Se movió el script inline de tema a `public/theme-init.js` para no necesitar `'unsafe-inline'` en scripts. | `netlify.toml`, `index.html`, `public/theme-init.js`, `src/lib/securityHeaders.test.ts` |
| S10 | Cualquier usuario autenticado podía ejecutar `cleanup_expired_orders()` y borrar pedidos expirados de terceros. | La función solo borra pedidos propios cuando la invoca un usuario no administrador; `admin`/`superadmin` y `pg_cron` (sin JWT) conservan la limpieza global. | `supabase/migrations/20261223000900_security_hardening.sql`, `supabase/tests/security_hardening.test.sql` |

Pruebas: `npm test` (unitarias, incluye cabeceras) y `npm run build`. La suite
pgTAP `supabase/tests/security_hardening.test.sql` debe ejecutarse contra la
base de pruebas o Supabase después de aplicar la migración en el SQL Editor.

## Plan pendiente

| ID | Prioridad | Hallazgo | Mitigación propuesta | ISO |
| --- | --- | --- | --- | --- |
| S4 | Alta | El domiciliario puede marcar `paid_at` al entregar sin comprobar que cobró. | Separar “entregado” de “cobrado”, registrar método/monto con confirmación aparte, conciliación de caja y reporte de domicilios. | 27001 A.5.3, A.8.11 · 25010 integridad |
| S3 | Media | Sin control de abuso al crear pedidos: una sesión anónima puede llamar `place_order` sin límite. | Activar CAPTCHA en anonymous sign-in, rate limit por UID/IP, máximo de pedidos abiertos por usuario y alertas de costo en Supabase. | 27001 A.8.6, A.8.11 · 25010 eficiencia |
| S5 | Media | Sin retención ni anonimización de PII: pedidos y perfiles se guardan indefinidamente. | Job de retención/anonimización (p. ej. 12 meses), purga de cuentas anónimas inactivas y política documentada. | 27001 A.5.34, A.8.10 · 25010 |
| S6 | Media | Admin/superadmin sin MFA y contraseña mínima débil (6 caracteres). | Exigir MFA a admin/superadmin en Supabase Auth, política de contraseñas y expiración de sesión. | 27001 A.5.17, A.8.5 · 27034 autenticación |
| S7 | Media | Sin auditoría de cambios administrativos (menú, precios, personal, configuración). | Triggers de auditoría o logs de Supabase con revisión periódica. | 27001 A.8.15, A.8.16 · 25010 trazabilidad |
| S8 | Baja-Media | Llave de Google Maps expuesta en el cliente. | Restringir a Maps JS + Places (New), referrers permitidos, cuotas y alertas de facturación. | 27001 A.5.19, A.8.24 |
| S9 | Baja | Mensajes crudos de la base al usuario. | Mapear errores conocidos a mensajes genéricos; detalle solo en logs. | 27001 A.8.28 |
| S11 | Baja | El roster de personal (teléfono, turno, estado) lo lee todo el personal. | Vista con solo los campos necesarios por rol. | 27001 A.8.12 |
| S12 | Info | Bucket `product-images` público de lectura. | Mantener solo fotos públicas; bucket privado aparte para recibos/documentos. | 27001 A.8.20 |
| S13 | Validación | Aislamiento multi-sucursal reciente sin pruebas RLS dedicadas por sucursal. | Suite pgTAP que intente leer/escribir datos de otra sucursal con cada rol. | 27001 A.8.3 · 25010 integridad |

## Validación externa requerida

- Supabase Auth: anonymous sign-ins, CAPTCHA, confirmación de correo, política
  de contraseñas, MFA y expiración de JWT.
- Aplicar las migraciones pendientes en producción (incluida
  `20261223000900_security_hardening.sql`) y ejecutar los pgTAP.
- Verificar cabeceras reales en Netlify y restricciones/cuotas de la llave de
  Google Maps.
