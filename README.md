# DomiTacos Zipaquirá

Prototipo funcional de taquería mexicana con seis roles, servicio en mesa y a domicilio.
Funciona sin base de datos: todo el estado se guarda en `localStorage`.

## Demo

- Cliente: menú, carrito, pedido a domicilio y seguimiento.
- Administrador: resumen, pedidos, mesas y cobros, menú, equipo, reportes y exportación CSV.
- Taquero: cocina en vivo con dos estados, pendiente y listo. Cada comanda muestra la mesa.
- Mesero: toma comandas, sirve, cobra mesas y libera la mesa. No muestra ventas del día.
- Domiciliario: pedidos y rutas solo a domicilio.
- Superadministrador: impacto del negocio, reporte ejecutivo y proyección de expansión.

La app es instalable como PWA: en Android/escritorio aparece la opción nativa y en iPhone/iPad se instala desde Compartir → Añadir a pantalla de inicio.

Cambia de rol y de tema desde el selector "Ver como" en la esquina superior derecha.
El modo claro es el predeterminado; el modo oscuro se activa desde ese mismo panel.
Para volver a los datos iniciales usa **Reiniciar datos demo**.

## Confirmación por WhatsApp

Cada pedido ofrece un enlace `wa.me` con el resumen completo, pero abrir WhatsApp no confirma que el mensaje se haya enviado o recibido. Administración, Mesero y Domicilios registran manualmente la validación después de comprobar el mensaje. Hasta entonces, el cliente conserva el recibo, pero no puede ver el seguimiento del pedido.

En cocina, los pedidos hechos por clientes aparecen bloqueados con el aviso **Esperando confirmación de WhatsApp** y no se pueden marcar como listos hasta que el equipo registre la validación. Las comandas de mesa que crea el mesero no requieren ese paso y entran directo a cocina.

Copia `.env.example` a `.env` y ajusta el número del restaurante:

```env
VITE_WHATSAPP_NUMBER=573105552214
```

El flujo actual usa `wa.me` (click-to-chat). Para enviar confirmaciones automáticas con WhatsApp Cloud API y validar por webhook, revisa [`docs/WHATSAPP.md`](docs/WHATSAPP.md).

## Repositorio y demo online

- Código: https://github.com/mbordaborda-ui/domitacos-zipaquira
- App pública: https://mbordaborda-ui.github.io/domitacos-zipaquira/

```bash
git clone https://github.com/mbordaborda-ui/domitacos-zipaquira.git
cd domitacos-zipaquira
npm install
npm run dev
```

## Desarrollo

```bash
npm install
npm run dev
```

## Producción

```bash
npm run build
npm run preview
```

## Netlify

El proyecto incluye `netlify.toml` con:

- Comando de build: `npm run build`
- Carpeta publicada: `dist`
- Redirección SPA a `index.html`
- Caché para assets e `index.html`
- Cabeceras de seguridad globales (CSP, HSTS, `X-Frame-Options`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`)

Para desplegar: conecta el repositorio en Netlify o arrastra la carpeta `dist` al panel de Netlify.

La app funciona sin base de datos (`VITE_DATA_MODE=local`). Para usar Postgres
en producción, configura las variables de Supabase y sigue
[`docs/backend-supabase.md`](docs/backend-supabase.md). La variable
`VITE_WHATSAPP_NUMBER` solo define el número de contacto para la confirmación
por WhatsApp.
