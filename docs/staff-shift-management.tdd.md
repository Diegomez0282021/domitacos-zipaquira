# Staff shift management — TDD evidence

## Approved behavior

- Admin can edit the assigned schedule and active/break/off status from the team roster.
- A Mesero account is set to `active` after a successful login only when its Auth profile is explicitly linked to its roster entry.
- Removing a roster member also demotes a linked staff profile to `client`; it keeps the Auth account and historical orders. The last admin profile cannot be removed.

## RED / GREEN evidence

| Stage | Command | Result |
|---|---|---|
| RED | `npm test -- --run src/lib/staffManagement.test.ts` | Failed to resolve the missing `staffManagement` helper, as intended. |
| GREEN | `npm test` | PASS — 7 test files, 33 tests. |
| Coverage | `npm run test:coverage` | PASS — 100% statements, branches, functions, and lines across focused helper modules. |
| Build | `npm run build` | PASS — TypeScript and Vite production build; Vite emits a bundle-size advisory. |
| Diff hygiene | `git diff --check` | PASS. |

## Database verification

`supabase/tests/staff_shift_and_removal.test.sql` contains 16 pgTAP assertions for linked automatic check-in, rejection of unlinked accounts, SQL Editor bootstrap compatibility, role revocation, roster removal, order-history preservation, and last-admin protection through both roster removal and direct role updates. It was not run because no local Supabase/PostgreSQL test database is configured in this environment. Apply `supabase/migrations/20261218000100_staff_shift_management.sql` before testing these flows in Supabase.

## Manual UI smoke check

The admin edit-turno form shows the assigned schedule, status selector, and compatible Supabase account link; the remove action opens a confirmation dialog explaining that staff permissions will be revoked while the Auth account and order history remain. Automatic login behavior is enforced by the Supabase RPC and still needs the database test run.
