# Client demo bug fixes — TDD evidence

## User journeys

- On a phone, the product photo and add-to-cart controls stay fully visible.
- A domiciliario can mark a delivery as en route with or without opening Maps/Waze.
- Repeating an order replaces the cart with only currently available products from that order.
- New waiter order/product text remains readable in light and dark themes.
- Admin can review active order alerts and open an order directly from the notification panel.
- Admin's unread badge decreases when an order is reviewed and read state survives reloads.
- Admin can type or paste COP prices without number-input cursor jumps or saving unsafe values.
- Admin can reach the activity feed on narrow screens.

## RED / GREEN evidence

| Stage | Command | Result |
|---|---|---|
| RED | `npm test -- --run src/lib/orderActions.test.ts src/lib/productPrice.test.ts` | Failed to resolve the not-yet-implemented helper modules; intended compile-time RED. |
| GREEN | `npm test` | PASS — 6 test files, 30 tests. |
| Coverage | `npm run test:coverage` | PASS — 100% statements, branches, functions, and lines across the focused order-action, price-input, and WhatsApp helpers. |
| Build | `npm run build` | PASS — TypeScript and Vite production build; Vite emits a bundle-size advisory. |
| Diff hygiene | `git diff --check` | PASS. |

## Focused guarantees

| Guarantee | Test |
|---|---|
| Repeating an order creates replacement cart lines, skips unavailable products, and merges duplicate product/note lines. | `src/lib/orderActions.test.ts` |
| Continuing without a navigation app starts the route; opening an address without starting a route does not change order status. | `src/lib/orderActions.test.ts` |
| Admin alert counts exclude delivered orders and recent alerts sort newest first. | `src/lib/orderActions.test.ts` |
| The unread badge counts only active order notifications not marked as read. | `src/lib/orderActions.test.ts` |
| COP price entry accepts pasted separators, preserves empty input while editing, normalizes leading zeros, and rejects unsafe/out-of-range values. | `src/lib/productPrice.test.ts` |

## Manual UI smoke checks

- Admin notification panel displayed active/pending/ready counts and recent orders.
- Opening an order from that panel marked it read and reduced the bell badge from 10 to 9.
- Mark-as-read state is persisted in browser local storage for that admin profile.
- Product editor accepted `02000` as text and normalized it to `2000` on blur; preview showed `$2.000`.
- Delivery route chooser displayed “Continuar sin abrir mapas”; after selecting it, the chooser closed and active order cards reflected the en-route state.
- Browser console showed no errors during these checks.

## Known verification gap

The browser environment used here did not support changing the viewport to phone dimensions. The mobile image/action and admin bell CSS was built and reviewed, but a real-device or mobile-emulation visual check is still recommended.
