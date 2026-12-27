# Deployment

The project runs as two parts on any host that supports them:

- **Site:** the static files in `client/dist`.
- **API:** a Node.js 22.22 or later process with a PostgreSQL database.

> Payments are simulated. A live deployment gives out tickets without taking money until a real gateway
> replaces `server/src/payments/demo-gateway.js`.

## 1. Accounts

1. Create a PostgreSQL database. The user in its address must be allowed to enable the bundled `btree_gist` extension.
2. Create a production instance in [Clerk](https://clerk.com) for your domain and keep email verification on.
3. Create an [Inngest](https://www.inngest.com) app and copy its signing key. Without it, reminder emails are not
   sent, unpaid bookings are not tidied up and failed refunds are not repeated.

## 2. API

Set these variables on the host. Never commit them.

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Address of the database. Add `?sslmode=require` if the provider needs an encrypted connection |
| `CLIENT_URL` | Exact address of the site, such as `https://tickets.example.com` |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Keys of the production Clerk instance |
| `DEMO_PAYMENTS` | `true`, to confirm that payments are simulated |
| `INNGEST_SIGNING_KEY` | Signing key from Inngest |
| `TMDB_ACCESS_TOKEN` | Optional, for importing movies |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Optional, for emails. Check them with `npm run mail:test -w server -- you@example.com` |
| `TRUST_PROXY` | Number of proxies in front of the API, usually `1`. A wrong number breaks rate limits |
| `PORT` | Only if the host does not set it |

| Step | Command |
|---|---|
| Install | `npm ci` |
| Before each release | `npm run db:migrate -w server` |
| Start | `npm start` |
| Health check | `GET /api/health` |

Do not run the demo data script: it refuses production.

## 3. Site

1. Set `VITE_CLERK_PUBLISHABLE_KEY` to the production key. If the API has its own address, also set `VITE_API_URL`,
   such as `https://api.example.com/api`. Without it the site calls `/api` on its own address, so the host must forward
   that path to the API.
2. Run `npm ci`, then `npm run build`, and publish `client/dist`.
3. Make the host answer unknown paths with `index.html`. Otherwise reloading a page such as `/movies` fails.

These values are built into the files, so build again after changing them.

## 4. After the first release

1. In the Inngest dashboard, sync the app with `https://YOUR-API/api/inngest`.
2. Sign in to the site once, then run `npm run make-admin -w server -- you@example.com` with the API's variables.
3. Add a cinema, a screen, a movie and a showtime, then make one booking and cancel it.

## Problems

| What you see | Likely cause |
|---|---|
| API stops with "Invalid environment configuration" | The message names the missing or wrong variable |
| Everyone gets "Sign in" errors although they are signed in | `CLIENT_URL` differs from the address in the browser, or the Clerk keys belong to different instances |
| The browser reports a CORS error | `CLIENT_URL` or `VITE_API_URL` is wrong |
| All visitors are told to wait | `TRUST_PROXY` is too low, so everyone shares one limit |
