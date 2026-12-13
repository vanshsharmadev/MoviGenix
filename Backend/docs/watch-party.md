# Watch Together

Open `/watch-party` to create a room or join by code. Movie and TV detail pages and the player toolbar can start a room with the current title. Rooms have a stable MongoDB ID and an independently renewable invitation code.

## Deployment

1. Keep the React frontend on its existing static host. Set its build-time `VITE_BACKEND_URL` to the HTTPS origin of the MoviGenix API, then build with `npm ci && npm run build` in `Frontend`.
2. Deploy `Backend` to an always-running Node service with `npm ci` and `node server.js`. Set `NODE_ENV=production`, retain the existing authentication and TMDB configuration, and supply the host's `PORT`. The default port is 3000.
3. Set `MONGO_URI` to a replica set or Atlas cluster with transaction and change-stream support. The application needs permissions for its collections, indexes and change streams. Set the same `JWT_SECRET` on every API instance. Set `CORS_ORIGIN` to the exact HTTPS frontend origin or a comma-separated list, without trailing slashes.
4. Allow HTTPS streaming for `/api/watch-party/events`. Disable proxy response buffering and caching on that route and permit idle periods longer than 15 seconds. The browser reconnects and refreshes authorized state after interruptions. Keep at least one backend process running for membership cleanup.
5. Optionally set `PARTY_GRACE_SECONDS` (default 300, minimum 90). After the grace period the cleanup worker removes disconnected members, transfers hosting to the first remaining member or ends the empty room. Room TTL is 24 hours after the last heartbeat or activity. Chat and personal notifications are retained for seven days. Room history retains the most recent 100 previous titles.
6. For automatic playback, set `PARTY_MEDIA_SOURCES` on every backend instance to a JSON object mapping keys such as `movie/123` or `tv/123/1/2` to operator-authorized HTTPS video URLs. Use browser-playable media with seeking support. Each viewer requests the URL through the existing authenticated, content-rated player endpoint and loads media directly. Keep credentials out of URLs. Titles served by Nxsha can use manual playback when a mapped source is unavailable.

The frontend can remain on Vercel. An always-running API supports the presence worker and shared MongoDB change-stream consumer. Vercel Functions have bounded invocation durations, including for streams. [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration)

## Host screen sharing

Configure the server with `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` to enable host sharing. The host selects **Share in fullscreen**, then **Share this tab with audio**, and confirms the room tab in the browser picker. The browser must support Region Capture on HTTPS or localhost. Only the complete player surface is published, and guests can independently enter fullscreen. Different aspect ratios can produce black bars. Protected providers may prevent capture. When sharing is unconfigured, the room uses the independent players described below.

## Playback capabilities

| Source | Room behavior |
| --- | --- |
| Authorized HTML video | Server clock, play, pause, seek, rate, late join, drift correction, autoplay gesture recovery and host-confirmed queue advancement |
| Nxsha iframe | Independent manual playback. A host can share a reported position and guests can jump to it when their source advertises seek support. Nested providers may have no timeline. |
| Viduki iframe | Independent manual playback. Verified provider progress can be shared by the host. A provider failure event displays an error. |
| VidSrc iframe | Independent manual playback; no verified remote playback commands for the configured origin. |

## Production playback diagnostics

The deployed frontend uses the API origin configured by `VITE_BACKEND_URL`. The official Vercel hostname defaults to the MOVIGENIX Render API. Use an explicit HTTPS API origin for other split-origin deployments. Keep the frontend origin in the backend CORS allowlist.

Room updates use authenticated HTTP commands and server-sent events. A title selection increments the room media version. Each member refreshes the room snapshot and requests the selected movie or episode through the access-checked player endpoint. For an authorized native source, the guest applies the server clock to its own video element. A source mapping added after a title was selected requires selecting the title again.

The startup log reports the number of authorized media mappings. Zero mappings means automatic HTML5 sync is unavailable. The room header shows **Periodic updates** when it is recovering playback snapshots over HTTP while the event stream reconnects. A 401 on the event endpoint requires sign-in. An HTML response from the API usually means a frontend rewrite or wrong API origin. For a media decode/load error check that the configured asset is reachable by the viewer and supports browser playback and byte-range seeking.

## Implementation and verification

- `Backend/src/party` contains the room, event and rate-limit models, transaction-backed commands, player source configuration, HTTP routes, presence cleanup and event stream. All changes to room state and their notification events commit together. The stream sends invalidation signals. Clients fetch protected snapshots and paginated chat through the same authentication middleware as the rest of MoviGenix.
- `Frontend/src/party` contains the dashboard, room, dialogs, catalog browser, playback adapters, notification bell and authenticated streaming client.
- `Backend/src/app.js`, `Backend/server.js`, the movie player controller, React routes, protected route, navigation, detail page and video toolbar integrate the feature with the existing application.
- Run `npm test` in `Backend`. Set `PARTY_TEST_MONGO_URI` to an isolated test replica set to enable the multi-account HTTP test. The test creates and drops its own randomly named database. Run `npm run build` in `Frontend`.

