# WichtelApp – werbefreies Online-Wichteln (1-Link-Modell)

Spezifikation: [`prototype/SPEC.md`](prototype/SPEC.md) · Klick-Prototyp: [`index.html`](index.html)

| Ordner      | Stack                                                         | Node |
|-------------|---------------------------------------------------------------|------|
| `backend/`  | Express 4, TypeScript, `better-sqlite3` (WAL, Foreign Keys)   | 18   |
| `frontend/` | Angular 22 (Standalone, Signals, zoneless), Tailwind CSS 4    | 26   |

## Lokal entwickeln (macOS)

```bash
# Terminal 1 – API auf http://127.0.0.1:3010
cd backend && nvm use && npm install && npm run dev

# Terminal 2 – Angular auf http://localhost:4200 (proxy.conf.json: /api -> 3010)
cd frontend && nvm use && npm install && npm start
```

## Produktions-Build

```bash
cd frontend && nvm use && npm run build   # schreibt das Bundle nach backend/public/
cd ../backend && nvm use && npm run build # TypeScript -> backend/dist/
npm start                                 # Express liefert API + SPA auf Port 3010
```

Auf den Server (Node 18) kommen `backend/dist`, `backend/public`, `package.json` und
`package-lock.json`; dort `npm ci --omit=dev` ausführen (kompiliert `better-sqlite3` für die Server-Plattform).

### Umgebungsvariablen (Backend)

| Variable      | Standard                     | Zweck                                              |
|---------------|------------------------------|----------------------------------------------------|
| `PORT`        | `3010`                       | HTTP-Port                                          |
| `HOST`        | `127.0.0.1`                  | Bind-Adresse (hinter Plesk/nginx-Proxy)            |
| `DB_PATH`     | `backend/data/wichtel.sqlite`| SQLite-Datei                                       |
| `STATIC_DIR`  | `backend/public`             | Angular-Bundle                                     |
| `TRUST_PROXY` | `loopback`                   | Express `trust proxy` (für korrekte Client-IPs)    |
| `APP_SECRET`  | (wird in der DB erzeugt)     | optional, ≥ 32 Zeichen, signiert Los-Zugangstokens |

## API-Überblick

Öffentlich: `POST /api/rounds`, `GET /api/rounds/:slug`, `POST /api/rounds/:slug/participants`,
`POST /api/rounds/:slug/participants/:id/unlock`, `GET /api/rounds/:slug/me`, `POST /api/rounds/:slug/me/messages`
(Los-Token als `Authorization: Bearer`, nur im Arbeitsspeicher des Browsers).

Admin (Header `X-Admin-Token`): `GET /api/admin/:slug`, `DELETE …/participants/:id`, `DELETE …/participants/:id/pin`,
`POST …/exclusions/check`, `POST …/exclusions`, `DELETE …/exclusions/:id`, `POST …/draw`.
Die Admin-Antworten enthalten nie Zuordnungen.
