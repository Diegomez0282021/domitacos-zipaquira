# DomiTacos · Convenciones para agentes

## Palabras clave de entrega

- `pv` → **solo desarrollo**: inicia el servidor local (`npm run dev`) y no sube cambios.
- `ph` → **desarrollo y producción remota**: inicia el servidor local y sube la rama para que el workflow Auto PR corra pruebas/build y mergee a `main`.
- Sin palabra clave → se asume `ph`: ir directo a producción.

Producción se actualiza por el merge a `main` (auto PR), nunca con un push directo a `main`.
Las migraciones de Supabase (`supabase/migrations/`) se aplican a mano en el SQL Editor del proyecto.

## Trabajo de interfaz (UI)

- Usa la skill `impeccable` instalada en `.opencode/skills/impeccable` para diseñar, rediseñar, criticar, auditar o pulir cualquier pantalla o componente.
- Sigue su flujo: cargar contexto, elegir el playbook del comando (critique, polish, animate, harden…) y leer `reference/craft-floor.md` antes de editar UI.
- Mantén el idioma de la interfaz en español y el estilo visual existente de DomiTacos salvo que el brief diga lo contrario.
