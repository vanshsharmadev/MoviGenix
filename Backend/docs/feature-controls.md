# Website feature controls

Open `/admin/features` while signed in as an administrator. Search by name or category and use a switch to save each change immediately. All eleven supported features start enabled. Admin login and dashboard access cannot be disabled here.

Flags persist in MongoDB's `features` collection. `GET /api/features` returns the public catalog and availability, never updater identities. `PATCH /api/admin/features/:key` requires an authenticated administrator and a strict boolean `enabled` value. Unknown features and unexpected fields are rejected.

The backend checks the database before handling controlled operations, including before movie response caching. Existing external player frames cannot be revoked at the provider. Open frontend pages refresh flags every 30 seconds and on focus. Changes do not delete saved library data; library toggles pause updates, not reads from the existing profile. New features require explicit API/UI integration before they can be added to this catalog.

Deploy backend and frontend together. No new environment variables are required. Tests: `node tests/features.test.js` from Backend; `npm run build` from Frontend.
