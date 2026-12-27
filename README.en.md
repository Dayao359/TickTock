<p align="center">
  <a href="https://ticktock.ucuuoyz.com/"><img src="TickTock-Web/frontend/customer/public/ticktock-192.png" width="76" height="76" alt="TickTock"></a>
</p>

<h1 align="center">TickTock · Self-hosted task manager for web and Android</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center">
  <strong>Make time for what matters today.</strong><br>
  Plan your day with a to-do list and calendar. Pick a task for the Pomodoro timer and log your progress in the habit tracker.<br>
  Local mode keeps data in your browser without an account. Sync across devices with the free cloud service or host your own server using Docker Compose.
</p>

<p align="center">
  <a href="https://github.com/Dayao359/TickTock/actions/workflows/checks.yml"><img src="https://github.com/Dayao359/TickTock/actions/workflows/checks.yml/badge.svg?branch=main" alt="Source and build checks"></a>
  <a href="TickTock-Web/"><img src="https://img.shields.io/github/languages/top/Dayao359/TickTock?logo=typescript&amp;logoColor=white" alt="Top language: TypeScript"></a>
  <a href="TickTock-App/README.md"><img src="https://img.shields.io/badge/React_Native-202938?logo=react&amp;logoColor=61DAFB" alt="React Native"></a>
  <a href="TickTock-Web/deployment/SELF_HOST.md"><img src="https://img.shields.io/badge/Docker_Compose-086DD7?logo=docker&amp;logoColor=white" alt="Docker Compose"></a>
</p>

<p align="center">
  <strong><a href="https://ticktock.ucuuoyz.com/local">Try without signing in</a></strong> ·
  <a href="https://ticktock.ucuuoyz.com/app">Open the web app</a> ·
  <a href="https://ticktock.ucuuoyz.com/api/v1/mobile-updates/builds/latest.apk">Download the Android APK</a> ·
  <a href="TickTock-Web/deployment/SELF_HOST.md">Self-hosting guide</a> ·
  <a href="https://ticktock.ucuuoyz.com/">Website</a>
</p>

<p align="center">
  <a href="LICENSE">Source available</a> · Free for individuals and for internal use by organizations.
</p>

<p align="center">
  <strong>Community &amp; feedback</strong>　<a href="https://github.com/Dayao359/TickTock/issues/new?template=feature.yml">Request a feature</a> ·
  <a href="https://github.com/Dayao359/TickTock/issues/new?template=bug.yml">Report a bug</a> ·
  <a href="https://github.com/Dayao359/TickTock/issues">Browse issues</a> ·
  <a href="SECURITY.md">Report a vulnerability privately</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/desktop-dark.png">
    <img src=".github/readme/desktop.png" width="100%" alt="Desktop web app showing lists, a reading group outline, tags and subtasks">
  </picture>
</p>

## From a task to a focus session

On your phone, add “Outline the book club discussion” to your list and set a date and priority. Once the task syncs, you’ll see it on the web calendar. When you’re ready to write, link the task to a 25-minute focus session. After reading that evening, check off your bedtime reading habit.

<p align="center">
  <img src=".github/readme/tasks.png" width="31%" alt="Today's tasks and priorities">
  <img src=".github/readme/focus.png" width="31%" alt="Focus timer linked to the book club task">
  <img src=".github/readme/habits.png" width="31%" alt="Progress on reading, exercise and hydration habits">
</p>
<p align="center"><sub>Mobile web · Today’s tasks / Focus timer / Habit tracker</sub></p>

## Android 1.2.0

- Open the AI assistant from Tasks and enter up to five requests at once. Review, edit or skip each action before saving. Set up your own API in Settings to enable this feature. The provider you choose receives the instructions you submit.
- Choose a Pomodoro timer, stopwatch or countdown. Focus totals count time spent working and exclude breaks.
- Choose a date range in Statistics. Explore a 53-week habit heatmap, streaks, habit strength, weekday patterns and monthly trends.

[Release notes and downloads](https://github.com/Dayao359/TickTock/releases/tag/v1.2.0). For consistent focus records and statistics on a self-hosted server, [back up and upgrade the server](TickTock-Web/deployment/SELF_HOST.md).

## Choose where to keep your data

| Mode | Where your data lives | Get started |
| --- | --- | --- |
| Free cloud sync | On the official server. Sign in with the same account on the web and Android. | [Open the web app](https://ticktock.ucuuoyz.com/app) |
| No sign-in | Only in this browser. Export your data before clearing site storage. | [Try local mode](https://ticktock.ucuuoyz.com/local) |
| Self-hosted | In MySQL on your server, with multi-device sync, import and export. | [Start with Docker Compose](#self-host-with-docker-compose) |

> You can host and modify TickTock for yourself or your organization. You need written permission to sell the software, host it for others or use it to offer a competing product, even for free. See the [Personal and Internal Use License](LICENSE).

## Self-host with Docker Compose

Install Docker Compose v2 with support for Linux containers and `--wait`. Run these commands from the root of a clean checkout. On first launch, Compose downloads the images and dependencies, sets up MySQL, generates the application secrets and creates the first administrator account. By default, the service only listens on the local machine.

```sh
cd TickTock-Web
docker compose up -d --build --wait
docker compose run --rm --no-deps setup cat /run/bootstrap/password
```

**Run the last command only in a trusted local terminal.** It prints the initial password. Sign in to the [admin console](http://localhost:8080/console/) with `admin@example.invalid` or the address you set in `FIRST_ADMIN_EMAIL`. Change the password after your first sign-in. Use the same email and new password to open your [personal workspace](http://localhost:8080/).

Check the [readiness endpoint](http://localhost:8080/api/v1/ready). The [self-hosting guide](TickTock-Web/deployment/SELF_HOST.md) covers configuration, restarts, upgrades, backups, restores and external MySQL servers.

On mobile, sign out if needed, then choose a trusted server before signing in. On a phone, `localhost` points to the phone itself. To reach TickTock on your computer, set up a reverse proxy and an HTTPS domain the phone can reach. See the [mobile guide](TickTock-App/README.md). Self-hosted sync, personal tasks, imports, exports and local mode work without an external licensing service.

## Run local mode from source

Install Node.js 24 LTS and npm 11. Run these commands from the repository root.

```sh
cd TickTock-Web
npm ci
npm run dev:customer
```

1. Open your [local workspace](http://localhost:11200/local). If the port is busy, append `/local` to the address shown in the terminal.
2. Type a task in the field labeled **添加任务，回车保存** (Add a task and press Enter to save). Press Enter, then refresh the page to check that the task is still there.
3. Select **管理档案** (Manage profiles) to switch profiles. Each browser, domain and port has separate storage. Back up your data before clearing site data.

Local mode requires no account, database or backend. You need an internet connection to install dependencies. Use the development server only for local testing.

## Developer resources

| Goal | Where to start |
| --- | --- |
| Manage lists, tasks and timers in a browser | [Web client](TickTock-Web/frontend/customer/) built with React and Vite |
| Run TickTock on Android or iOS | [Mobile development guide](TickTock-App/README.md) for Expo and React Native. Requires a native development build. |
| Enable accounts and sync | [Backend environment template](TickTock-Web/backend/.env.example) for Express, Prisma and MySQL |
| Open the admin console | [Admin client](TickTock-Web/frontend/admin/). Requires an authorized administrator account. |
| Set up single sign-on | [Optional Keycloak extension](TickTock-Web/deployment/keycloak/README.md) |

The web and mobile projects each have their own `package-lock.json`. Install dependencies for all web workspaces from `TickTock-Web`.

## Run a local sync server (optional)

These steps are for a new development environment. Create a dedicated MySQL 8 database and a development account with the necessary permissions. Run `npm ci` in `TickTock-Web` before continuing.

1. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` and `JWT_SECRET`. To generate a secret for this machine, run `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.
2. Double-check the database name. **Run the initialization commands below only against an empty development database.** For an existing installation, back up the data and review the [schema and SQL migrations](TickTock-Web/backend/prisma/) first.

```sh
npm run prisma:generate
npm run prisma:push
npm run dev:backend
```

With the backend running, start `npm run dev:customer` and `npm run dev:admin` in separate terminals. Open the [health check](http://localhost:11100/api/v1/health), [web client](http://localhost:11200/) and [admin console](http://localhost:11300/console/).

- Built-in registration and password recovery require SMTP. Redis and single sign-on are optional. By default, the web client sends API requests to port 11100 on localhost during development and to its own origin in production.
- **There is no preset administrator password.** Creating tables does not create accounts. The [development seed script](TickTock-Web/backend/prisma/seed.ts) deletes existing application data. Use it only with a disposable test database. Never run it in production. To create the first administrator in production, follow the [bootstrap and migration guide](TickTock-Web/deployment/SELF_HOST.md).
- All `VITE_*` and `EXPO_PUBLIC_*` variables ship with the client. Keep server credentials in the backend environment. Mobile updates are off by default and stay off when you configure a sync server.
- The [alternative Compose example](TickTock-Web/deployment/docker/docker-compose.yml) starts only the application container. It requires an external database, a Docker network and an HTTPS reverse proxy. Configure the [production environment file](TickTock-Web/deployment/env/backend.env.example) and replace the example domains.

## Real-time updates across devices

Sign in to the same account on the same server on the web and on mobile. When you save changes to tasks, lists, habit check-ins, countdowns, focus sessions or notifications, Socket.IO tells other connected devices to fetch the latest data. Clients also refresh when they reconnect or return to the foreground.

Configure your reverse proxy to forward WebSocket upgrade requests for `/socket.io/` to the same backend. This setup assumes one backend process. Multiple replicas need a shared event channel. Avoid editing the same field on two devices at once. A later write can overwrite an earlier one.

Local profiles stay separate. The community edition supports file import, export and self-hosted sync. Clients show version history only when the server you signed in to provides the corresponding API. Local mode never requests version history.

## Account entitlements and extensions

- When signed in to a server, open Settings to see your plan, expiration date and quotas. To query them directly, call `GET /api/v1/entitlements` with your own access token. Clients skip this request when offline. Extensions leave personal workspaces, offline use, import, export and self-hosted sync available to everyone.
- The community edition always returns `community`. For core features, `limit` and `remaining` are both `null`. It needs no license server, billing configuration or private dependencies. Environment variables, request parameters and client settings cannot load extensions.
- Server extensions use the [types and routes](TickTock-Web/backend/src/entitlements.ts) and a [dedicated entry point](TickTock-Web/backend/src/server.ts). Only code compiled into that entry point can register actions. The server identifies the user from a valid session, maps each action to a feature and must check expiration and quota atomically before execution. The entitlement response is for display only. Extensions must never intercept personal data or backup routes.
- Run `npm run test:backend` to verify these boundaries. Tests cover unauthenticated requests, forged identities and plans, blocked actions and default community behavior.

## Contributing and testing

Run each set of checks from the directory shown. Run the web UAC integration test after the build. It uses a temporary local identity service and mock data.

| Directory | Checks |
| --- | --- |
| `TickTock-Web` | `npm run prisma:generate`, `npm run lint`, `npm test`, `npm run build`, `node --test backend/tests/uac-flow.cjs` |
| `TickTock-App` | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test -- --runInBand` |
| Repository root | After staging your changes, run `node scripts/check-source.mjs` to check staged paths and scan for common credential patterns. |

Read the [contribution guide](CONTRIBUTING.md) and [release checklist](RELEASE.md). Include reproduction steps and relevant tests with your changes. Keep personal profiles, backups, network captures, secrets and build artifacts out of commits. Automated checks can miss issues, so review the diff yourself before committing. See the [security policy](SECURITY.md) to report a vulnerability.

## License

Copyright (c) 2026 Dayao359 and TickTock contributors

The original parts of TickTock are available under the [TickTock Personal and Internal Use License 1.0](LICENSE), a source-available license with usage restrictions.

- Personal use, work, freelance project management and internal business use are free. You can self-host, modify and run TickTock internally.
- You may review the code, fork the repository, submit patches and share source code free of charge under the license. Retain all rights notices and identify your changes.
- Written permission is required to sell source code, installers or container images, resell a rebranded version, host accounts or instances for others, or use TickTock to offer a competing product or service, even for free. For installation and maintenance work in a separate environment controlled by a client, see Section 2 of the license.
- Existing personal features, self-hosting and current official cloud features remain free. New optional features may carry a separate fee. Cloud service terms are independent of the source license.

For other licensing arrangements, [open an issue](https://github.com/Dayao359/TickTock/issues) to request a private conversation. Keep sensitive details out of public posts. See the [full license](LICENSE), [contribution terms](CONTRIBUTING.md) and [third-party notices](THIRD_PARTY_NOTICES.md). Separately licensed components retain their original licenses.

## Star history

If TickTock helps you plan your day, give it a star on [GitHub](https://github.com/Dayao359/TickTock).

<p align="center">
  <a href="https://www.star-history.com/#Dayao359/TickTock&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Dayao359/TickTock&amp;type=Date&amp;theme=dark">
      <img src="https://api.star-history.com/svg?repos=Dayao359/TickTock&amp;type=Date" width="720" alt="GitHub stars for Dayao359/TickTock over time">
    </picture>
  </a>
</p>
