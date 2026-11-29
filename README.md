# Park Ease

A Flutter mobile app backed by an Express + MySQL API for finding, booking, and paying for parking.

## Project layout

- `lib/` — Flutter client (screens, services, models, routing).
- `server/` — Express API, MySQL schema, seed data, and `node:test` suites.
- `test/` — Flutter widget/unit tests.

## Quick start

```bash
# 1. Install dependencies
cd server && npm install
cd .. && flutter pub get

# 2. Configure the API
cp server/.env.example server/.env
# Edit server/.env (set DB_* and a long random JWT_SECRET)

# 3. Create the database schema and seed demo data
cd server
npm run db:setup
npm run db:seed
npm start

# 4. Run the app (from the project root)
flutter run
```

`npm run db:setup` is idempotent: `schema.sql` uses `CREATE TABLE IF NOT EXISTS`
plus guarded `ALTER TABLE` upgrades, so it can be re-run after pulling changes
without losing data. Re-run it whenever you update the server.

The app resolves the API at `http://10.0.2.2:3000` on Android emulators and
`http://localhost:3000` elsewhere. Override for a physical device or deploy:

```bash
flutter run --dart-define=API_BASE_URL=https://your-api.example.com
```

Demo accounts created by `npm run db:seed`:

| Role  | Email               | Password       |
| ----- | ------------------- | -------------- |
| admin | admin@parkease.com  | Password@123   |
| user  | user@parkease.com   | Password@123   |

## Features

### Authentication and sessions

- Register, email verification via one-time code, login, and password reset.
- Verification is enforced by default; `REQUIRE_EMAIL_VERIFICATION=false` is
  available for local UI work only. Codes are never returned in API responses
  unless `ALLOW_DEV_OTP=true` **and** email is stubbed.
- Login returns an access token plus a refresh token. Refresh tokens are stored
  only as SHA-256 hashes, rotated on every use, and revoked on logout. The
  client transparently refreshes and retries a request once after a 401.
- JWT revocation, CORS allow-listing, rate limiting, and startup configuration
  assertions are enabled for production safety.

### Parking and bookings

- Lot search (with OpenStreetMap results), lot details, slot selection, and
  operating hours.
- The server validates booking windows, vehicle ownership, slot overlap,
  capacity, price multipliers, and operating hours (including overnight
  windows). A null open/close time means open 24 hours.
- Server-computed `occupancyRate` / `availabilityRate` are returned with every
  lot; admin dashboard and reports include aggregate occupancy and average
  booking duration/value.
- Favorites persist locally and can be reviewed from the Home screen. Lot
  details use the native share sheet with a clipboard fallback.

### Payments and offers

- Cash/wallet-style methods stay `pending`; card payments use Stripe Checkout.
- Stripe webhooks (raw body + signature verification) drive `completed`,
  `failed`, and `refunded` states. Failed intents are never stored as completed.
- Promo codes are validated server-side for status, dates, usage limit, lot,
  and minimum spend; discounts are capped and never exceed the total. Codes are
  redeemed atomically with booking creation.
- Admin CRUD for offers and public listing/code validation endpoints.

### Notifications

- In-app notifications for bookings, payments, and admin announcements.
- Admin announcements are grouped as campaigns so they can be listed, edited,
  and deleted for all recipients at once.
- Optional server-side FCM push delivery via `FCM_SERVER_KEY`; delivery is
  best-effort and notifications are always stored in-app.
- Native token acquisition requires Firebase config for the mobile targets
  (`google-services.json` / `GoogleService-Info.plist`) and a call to
  `NotificationService.registerPushToken()` after login.

## Configuration

See `server/.env.example` for all options. Key variables:

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Access token signing and lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh token lifetime (default 30) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout and signed webhooks |
| `FCM_SERVER_KEY` | Server push delivery (optional) |
| `CLIENT_ORIGINS` | Comma-separated CORS origins |
| `REQUIRE_EMAIL_VERIFICATION`, `ALLOW_DEV_OTP`, `ALLOW_STUB_EMAIL` | Auth/dev policy |
| `ALLOW_MOCK_PAYMENTS` | Test-only payment shortcut (never in production) |

Production startup fails fast on insecure settings (placeholder JWT secret,
dev OTP/stub email/mock payments enabled).

## Verification

```bash
# API (40 tests: auth, bookings, payments, offers, hours, metrics, push, admin)
cd server && npm test

# Flutter (20 tests) and static analysis
flutter test
flutter analyze --no-pub
```

All server files are also checked with `node --check`.

## Notes and limitations

- OpenStreetMap listings are community-maintained and do not provide verified
  availability, rates, or in-app booking. Attribution is shown in the app.
- Stripe keys, webhook secrets, and Firebase credentials are deployment
  concerns; without them the app still runs with in-app notifications and
  pending cash/mock payments.
- The local environment used to prepare these changes had no `mysql` CLI, so
  schema upgrades were validated through the Node test suite rather than by
  applying them to a running MySQL instance. Run `npm run db:setup` against
  your database to apply them.
