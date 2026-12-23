# DomiTacos · Convenciones para agentes

## Palabras clave de entrega

- `pv` → **solo desarrollo**: inicia el servidor local (`npm run dev`) y no sube cambios.
- `ph` → **desarrollo y producción remota**: inicia el servidor local y sube la rama para que el workflow Auto PR corra pruebas/build y mergee a `main`.
- Sin palabra clave → se asume `ph`: ir directo a producción.

Producción se actualiza por el merge a `main` (auto PR), nunca con un push directo a `main`.
Las migraciones de Supabase (`supabase/migrations/`) se aplican a mano en el SQL Editor del proyecto.
