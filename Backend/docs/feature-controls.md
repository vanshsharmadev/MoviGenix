# Website feature controls

Open `/admin/features` while signed in as an administrator. Search by name or category and use a switch to save each change immediately. All registered features start enabled. Admin login and dashboard access cannot be disabled here.

Flags persist in MongoDB's `features` collection. `GET /api/features` returns the public catalog and availability, never updater identities. `PATCH /api/admin/features/:key` requires an authenticated administrator and a strict boolean `enabled` value. Unknown features and unexpected fields are rejected.

The backend checks the database before handling controlled operations, including before movie response caching. Existing external player frames cannot be revoked at the provider. Open frontend pages refresh flags every 30 seconds and on focus. Changes do not delete saved library data; library toggles pause updates, not reads from the existing profile. To register a new feature, add a JSON file in `src/feature-definitions/` using `watchTogether.json` as the example. Give it a unique key and a dedicated API prefix. On backend restart the feature appears in the dashboard and requests under that prefix follow its switch. Use `enabled(key)` for its frontend links and screens. Operations outside its API prefix need their own guard.

Deploy backend and frontend together. No new environment variables are required. Tests: `node tests/features.test.js` from Backend; `npm run build` from Frontend.
