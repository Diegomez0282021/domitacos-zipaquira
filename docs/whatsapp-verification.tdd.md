# WhatsApp verification gate — TDD evidence

## Source plan and user journeys

Derived from the implementation plan approved in the session.

- As a customer, I can open WhatsApp and keep my receipt, but opening the chat does not confirm my order or expose tracking.
- As an admin, mesero, or domiciliario, I can record verification after checking the received message; the app records my identity and the server timestamp.
- As a customer, I can read my order, items, and status history only after that persisted team verification.
- As kitchen or superadmin, I cannot use the verification RPC.

## RED / GREEN evidence

| Stage | Command | Result |
|---|---|---|
| RED | `npm test -- --run src/lib/whatsappConfirmation.test.ts` | Failed to resolve the not-yet-implemented `./whatsappConfirmation` module. This was the intended compile-time RED. |
| GREEN | `npm test` | PASS — 3 test files, 14 tests. |
| Coverage | `npm run test:coverage` | PASS — `src/lib/whatsappConfirmation.ts`: 100% statements, branches, functions, and lines. |
| Build | `npm run build` | PASS — TypeScript and Vite production build. Vite reports the existing large-chunk advisory. |
| Diff hygiene | `git diff --check` | PASS. |

## Test guarantees

| Guarantee | Test |
|---|---|
| Only admin, mesero, and delivery are eligible; client, kitchen, and superadmin are excluded. | `src/lib/whatsappConfirmation.test.ts` |
| A timestamp without a staff actor, or an actor without a timestamp, is not a verified confirmation. | `src/lib/whatsappConfirmation.test.ts` |
| Legacy timestamp-only rows remain unverified; valid actor/time rows map together. | `src/lib/whatsappConfirmation.test.ts` |
| The API consumes persisted RPC metadata, reports denied roles clearly, and rejects malformed responses. | `src/db/api.test.ts` |
| Bogotá shift parsing and weighted progress behavior remain covered. | `src/lib/shiftProgress.test.ts` |
| SQL role permissions, customer RLS, idempotency, confirmation-column grants, and operational updates are specified. | `supabase/tests/whatsapp_verification_gate.test.sql` — 24 pgTAP assertions |

## Manual UI smoke check

In local demo mode, the confirmation action appeared in Admin, Mesero, and Delivery details. Confirming from the Mesero panel updated the visible confirmation state and stored the demo actor; the pending client order did not open tracking. No browser console errors were observed.

## Coverage and remaining verification

The pgTAP suite was added but **not run**: Supabase CLI and a configured local PostgreSQL/Supabase test database are unavailable in this environment. Apply the migration before deploying the frontend, then run `supabase/tests/whatsapp_verification_gate.test.sql` against the target schema. Supabase behavior, including the role matrix and RLS boundary, therefore remains database-integration verification work.
