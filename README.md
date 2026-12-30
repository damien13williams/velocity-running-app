# Velocity Running App

## Setup

Use the Node version in `.nvmrc` (24.24.0) for both packages. From the repository root, run `nvm install` and `nvm use` if using nvm, then `npm ci --prefix server` and `npm ci --prefix client`.

Create local environment files from [server placeholders](server/.env.example) and [client placeholders](client/.env.example) only if missing. Replace all placeholders. Keep actual settings out of source control. For development use a dedicated MongoDB replica set in `MONGO_URI` and a unique private `JWT_SECRET`. These belong only on the server. Client variables are public at build time.

| Setting | Local development | Isolated staging |
| --- | --- | --- |
| Server `NODE_ENV` | `development` | `staging` or `production` |
| Server `PORT` | `5009` | Platform-provided |
| Server `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Exact HTTPS frontend origin, e.g. `https://staging.example.invalid` |
| Client `VITE_API_URL` | `http://localhost:5009/api` | HTTPS API base ending in `/api` |

CORS allows comma-separated origins with no paths, trailing slash or wildcard. Without a list, the CORS helper defaults to the two local origins in development. Explicitly set a supported server NODE_ENV before starting. Development and test bind only to loopback. Hosted staging/production require an explicit nonempty HTTPS origin list. If Vite changes port, update the list and restart the API. CORS controls browser access. API authorization applies independently.

Run `npm --prefix server run dev` and `npm --prefix client run dev` in separate terminals. Use the Vite URL and a synthetic coach or athlete account.

## Verification

From the repository root run the same checks as [CI](.github/workflows/verify.yml) after installing dependencies.

```sh
npm test --prefix server
npm test --prefix client
npm run lint --prefix client
npm run build --prefix client
```

Both package test scripts name the required suite files. Each file must contribute a real passing test, even when another suite passes. New test files are discovered automatically. Add required suites to the corresponding package test script and update those paths on rename. Server tests start an ephemeral single-node MongoDB replica set and an HTTP listener on loopback. The first run needs access to download the MongoDB binary. No configured database, application server, account or environment file is required. Tests generate synthetic data and use only the temporary replica URI. Two intentional write failures exercise rollback and can print MongoBulkWriteError. If binary download or loopback access is unavailable, the suite fails. Never substitute a shared database.

## Dashboard calculations

Dashboard mileage is grouped by scheduled workout day. Weeks run Monday through Sunday in the viewer’s local calendar, and workout dates use UTC calendar keys so their labels stay on the intended day. Planned distance is counted once per eligible athlete assignment. Completed distance, duration, and RPE come from completed logs. Rest days are excluded from completion rates and training totals. Archived workouts remain in historical totals when they have submissions. Team average mileage uses the distinct athletes with eligible assignments during each period, including athletes who have yet to log their workouts.

Coaches can manage training groups inside a team and use group shortcuts to select athletes when assigning a workout. A group membership change affects future roster selections. Previously created assignments retain their recipients. Calendar races come from workouts with the race type.

## Training planner

Sign in as a coach and open **Training Planner** from the sidebar. Select a team and optionally a group or athlete, then use the week or month view to schedule workouts. Drag an unsubmitted workout to another day on desktop, or use **Edit or move** on any device. Cancelled workouts remain available via the status filter. Existing submissions stay attached to their original workout.

Use **Workout templates** to store reusable plans. Use **Mileage targets** to set individual targets for the selected week. Targets are distinct from the distance scheduled across assignments. Open a workout and expand an athlete's assignment to set individualized distance, duration, instructions, pace, or segments.

Use **Duplicate week** to preview sessions, omit workouts, choose recipients, and decide how to handle matching titles and session times. Copies retain their weekday and session time. Matching athletes retain plan overrides. Each copied assignment starts with a clean submission.

The database stores distances in kilometers and durations in seconds. Dates are stored as calendar dates and explicit start times are local wall-clock times. Workout writes and week copies use MongoDB transactions, so use MongoDB Atlas or another MongoDB replica set. Run the automated suites with `npm --prefix server test` and `npm --prefix client test`.

## Accounts and program access

Only synthetic accounts are supported in this build. Set `VELOCITY_TEST_MAIL=memory` for an isolated local API process. The test harness retrieves verification, reset and invitation codes in that same process via `server/services/mail.js`. There is no HTTP inbox, console output or real email delivery. A standalone browser cannot retrieve codes on its own. With no provider configured, mail-dependent routes return 503. Production disables the memory provider.

1. Register an athlete or coach, verify the email code with the account password and sign in. Existing users request a verification code first. If they need a password reset, finish recovery before requesting a fresh verification code.
2. In local non-pilot development, a new verified coach owns a workspace. Hosted mode requires a recipient-bound invitation or one-use owner bootstrap; invited coaches do not receive a new workspace. Open Teams to create a team. Use Workspaces & invitations to invite a coach, assistant or athlete to a team by email. Assistants register as coaches. Only the intended verified recipient can accept. Team codes cannot grant access.
3. Choose a workspace before opening team links. Selection is per tab. The API uses `X-Workspace-Id` and checks active membership on each request. An owner manages invitations and teams. Coaches can write on assigned teams. Assistants have read access on assigned teams. Private notes require current coaching authority and authorship. Athlete profiles, goals, performances and redacted personal submissions survive team removal.
4. Sign out to invalidate sessions across devices. Bearer sessions expire after one hour. Recovery rotates the session version. Account, IP, user and token rate limits use atomic shared MongoDB counters. Limits fail closed if the database is unavailable; keep the signing key consistent across instances, and review key rotation. Synthetic mail remains process-local and unavailable in hosted mode. An approved real mail transport, isolated staging replica, verified migration cutover, exact trusted TLS proxy and independent restore/security review are required before a hosted pilot. The transport hook is not a configured provider; hosted startup intentionally fails without it. Never enable synthetic mail in a public deployment.

Check `/health/live` for HTTP availability and `/health/ready` for a writable replica-set primary. Run `node scripts/check-public-files.mjs` and `npm audit --prefix server --audit-level=high` plus the equivalent client audit alongside the verification commands above. Review candidate files manually too.

## Splitline synthetic demo

Run `npm run build:demo --prefix client` to produce the static site in `client/dist-demo`. Preview with `npm exec --prefix client -- vite preview --config client/vite.demo.config.js --outDir client/dist-demo` from the repository root, then open the displayed origin at `/velocity-running-app/#/dashboard`. The ordinary build remains in `client/dist`. After building both variants run `node scripts/check-client-builds.mjs`.

Choose a fictional coach, assistant or athlete using **View as**. Changes are stored in the current browser tab. **Reset demo** restores the fictional programs and training history relative to today's date. Use invented details only. Anyone using this demo can switch roles and inspect the fixture. It cannot demonstrate secure identity, private data protection or cross-device synchronization. Account forms, live invitations and network API access are disabled.

Every push or merge to the exact `Develop` branch automatically runs Verify. Only after server/client tests, lint, both builds, public-file and bundle-separation checks, and dependency audits pass does the workflow upload **only** `client/dist-demo` and deploy GitHub Pages. Pull requests and other ordinary branch pushes never publish. The current `Develop` head is checked after verification and again immediately before serialized deployment; stale runs skip publication. GitHub Pages must use GitHub Actions and the `github-pages` environment must explicitly authorize the `Develop` branch. Keep all other environment protections and existing approved release rules intact. If environment policy requires approval, publication waits or fails rather than bypassing the policy. Confirm the deployed URL in a fresh browser, including direct refresh at `#/planner`, role switch and reset.

The reviewed-tag/manual workflow is a fallback for a separately reviewed demo branch only when the exact reviewed SHA is also the current `Develop` head; it shares the Pages concurrency group and checks both branch heads before deployment. Do not trigger obsolete workflow versions from historical refs. The production build, accounts, secrets, server and real data are never uploaded to Pages.
