# Project Plan: Movie Ticket Booking Web Application

Status: **approved**, with the database changed from MongoDB to PostgreSQL at the owner's request.
Task checklist: [TASKS.md](TASKS.md)

## 1. Goal

A production-quality cinema booking platform with a customer site, an admin dashboard and a REST API.
The GreatStack tutorial is a functional reference only; the code and UI are original.

The project fails, however good it looks, if:

- two customers can book the same seat;
- a booking is marked paid without the server verifying the payment;
- money is taken for seats the customer does not get, without a refund;
- a non-admin can reach an admin operation.

## 2. Starting point (checked 2026-12-27)

| Item | Finding | Consequence |
|---|---|---|
| Project folder | Empty | Nothing to preserve |
| GitHub remote | Exists, no commits | Clean history on `main` |
| Node / npm | 26.1.0 / 11.13.0 | Meets every planned package's requirement |
| PostgreSQL | 18.4 running locally | Transactions and constraints protect seats and payments |
| Existing databases | Many unrelated ones | Only `movie_booking` and `movie_booking_test` are ever created or changed |
| Docker | Installed, not running | Not needed |

## 3. Stack

JavaScript throughout. Major versions are the current npm releases.

| Area | Choice |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 8, Axios, React Context |
| Backend | Express 5, Drizzle ORM with `pg`, Zod 4 (validation), Helmet, express-rate-limit |
| Auth | Clerk: `@clerk/react` 6 and `@clerk/express` 2 (`@clerk/clerk-react` is deprecated) |
| Payments | Demo gateway that takes no money, INR. Razorpay can replace it |
| Jobs / email | Inngest 4, Nodemailer over SMTP |
| Movie data | TMDB, imported by an admin into PostgreSQL |
| Tests | Vitest, Supertest, React Testing Library, ESLint |

## 4. Architecture

```text
React client ── Bearer token (Clerk) ──> Express API ──> PostgreSQL
     │                                    │  ▲  │
     └── Demo payment page                │  │  └──> Inngest ──> email, expiry, reminders
              │                           │  │
              └──> Gateway ─── webhook ───┘  └── TMDB (admin import only)
```

```text
client/src/
  components/   reusable UI, layout, route guards
  context/      signed-in user and role
  lib/          Axios client, formatters
  pages/        customer pages
  pages/admin/  dashboard pages
server/src/
  config/       environment validation
  db/           connection, Drizzle schema, migrations
  middleware/   auth, admin check, validation, errors
  routes/       URLs, validation and thin HTTP handlers
  services/     queries, seat holds, payment settlement, TMDB, email
  jobs/         Inngest functions
  scripts/      seed, make-admin
server/tests/
```

`client` and `server` are npm workspaces, so one install and one test command cover both.

## 5. Approaches considered

### Seat reservation

| Approach | Trade-off |
|---|---|
| **A. One row per held seat, primary key on show + seat (chosen)** | The database itself makes a second hold impossible. All seats are taken in one transaction or none are. |
| B. Lock the show row while booking | Also safe, but customers booking different seats wait for each other. |
| C. Check availability, then insert | Not safe: two requests can both pass the check. |

A row in `seat_holds` has a booking and a `held_until` time. A hold can be taken over only after it expires.
Booked seats have a null `held_until`, which never expires. Seats are always locked in the same order to avoid
deadlocks. Availability stays correct even when the job service is down.

### Payment gateway

| Approach | Trade-off |
|---|---|
| **A. Demo gateway (chosen for now)** | Razorpay keys could not be obtained. The demo gateway signs payments and webhooks like a real one, so verification, settlement and refunds are real code. |
| Razorpay (planned) | Suits an India-based project: INR, UPI and cards, with a test mode. Replaces `server/src/payments/demo-gateway.js`. |
| B. Stripe (used by the tutorial) | Stripe's support site says new accounts in India are invite-only. |

### Live seat availability

| Approach | Trade-off |
|---|---|
| **A. Refresh every 5 seconds while the seat page is visible (chosen)** | Simple and works on any host. A seat can look free for up to 5 seconds, but the server still rejects the second hold. |
| B. WebSockets | Instant, but adds connection handling and hosting limits. |

## 6. Data model

All tables have timestamps. Money is an integer number of paise. Times are stored with a time zone and shown in IST.
Schema changes are made only through committed migrations.

| Table | Main columns | Keys, indexes and rules |
|---|---|---|
| users | clerk_id, name, email, image_url, role, wants_reminders, wants_review_requests, wants_openings, blocked_at | unique clerk_id; role is `user` or `admin` |
| movies | tmdb_id, title, overview, genres, runtime, language, release_date, rating, certificate, popularity, cast, poster, backdrop, trailer_url, is_featured, is_active | unique tmdb_id; index on release_date |
| cinemas | name, city, address, facilities, phone, notice, is_active | index on city |
| screens | cinema, name | unique cinema + name |
| seats | screen, row, number, category, out_of_order, wheelchair | unique screen + row + number |
| shows | movie, screen, starts_at, ends_at, format, language, subtitles, note, cancelled_at, prices by category | indexes on movie + starts_at; overlap on a screen blocked by an exclusion constraint |
| seat_holds | show, seat, booking, held_until | primary key show + seat |
| bookings | reference, user, show, total, discount, promo_code, status, expires_at, cancel_reason, checked_in_at, times of emails sent, movie and cinema snapshot | unique reference; indexes on user + created_at, status + expires_at |
| booking_seats | booking, seat, label, category, price | primary key booking + seat |
| payments | booking, order_id, payment_id, amount, status, refund_id | unique order_id and payment_id |
| messages | user, topic, text, answer, answered_at, answer_sent_at | index on user + created_at |
| notice | text, last_day | at most one row |
| questions | question, answer | |
| activity | user, action, subject | index on created_at |
| snacks | name, price, vegetarian, allergens, is_active | unique name |
| booking_snacks | booking, snack, name, price, quantity | primary key booking + snack; 1 to 10 of each |
| promo_codes | code, percent_off, first_day, last_day, max_uses, min_spend, first_booking, is_active, is_public | unique code; 1 to 90 percent |
| reviews | movie, user, rating, text, spoiler, reply | unique movie + user; rating 1 to 5 |
| review_reports | review, user, reason | primary key review + user |
| review_votes | review, user | primary key review + user |
| watchlist | user, movie, awaits_opening | primary key user + movie |
| seat_alerts | user, show | primary key user + show |

- Foreign keys link all tables and prevent deleting anything a booking depends on.
- A screen's seats cannot be changed once it has shows, so sold seats stay valid.
- A booking copies the movie, cinema, seat labels and prices, so history survives later edits.
- Movies, cinemas and screens with shows are archived instead of deleted. Shows with bookings cannot be deleted.
- Shows on the same screen may not overlap, including a 15-minute cleaning gap.

## 7. Booking and payment flow

1. The customer selects up to 10 seats. The client never sends a price.
2. The server validates the seats against the layout, holds them for **10 minutes**, calculates the total and
   creates a `Pending` booking.
3. The server creates an order with the gateway and the client opens the demo payment page.
4. The server verifies the payment by signature, from either the client callback or the webhook.
5. Both paths call the same settlement function, which is safe to run repeatedly:
   in one transaction, mark payment `Paid`, make the seats permanent and mark booking `Confirmed`.
6. If the hold expired up to 5 minutes ago and the seats are free, they are reclaimed. If the payment is later,
   the seats were resold, the show changed or the booking was cancelled, the payment is refunded automatically and the booking is `Cancelled`.
   A confirmed booking gets one email, and a reminder 3 hours before the show. Cancelling a paid booking, or the whole showtime, sends one more, with the refund. A film saved before it has showtimes brings one email when booking opens. It is sent after the payment is stored, and a job repeats failed emails.
7. At expiry, a job marks the booking `Expired` and releases the seats. A payment that still arrives follows step 6.
   With a real gateway the job must first ask whether the order was paid.

| Booking status | Reached when |
|---|---|
| Pending | Seats are held, payment not verified |
| Confirmed | Payment verified and seats secured |
| Cancelled | Customer cancels before paying or up to 2 hours before the show, admin cancels, or a late payment is refunded |
| Expired | Hold ran out without payment |

A promo code can be added while the booking is `Pending`; orders opened at the old price are closed. A code with a minimum price is dropped when snacks or seats are removed and the minimum is no longer reached. A code for a first booking works once per customer, and only while they have no other paid booking. The server alone calculates the discount.
Staff check a confirmed booking in once, by its reference or QR code.

Payment statuses are `Pending`, `Paid`, `Failed` and `Refunded`. A failed attempt can be retried until the hold expires.

## 8. API outline

| Access | Endpoints |
|---|---|
| Public | `GET /api/health`, `/api/movies`, `/api/movies/:id`, `/api/movies/:id/shows`, `/api/movies/:id/similar`, `/api/movies/:id/also-seen`, `/api/movies/:id/reviews`, `/api/cinemas`, `/api/cinemas/:id`, `/api/snacks`, `/api/offers`, `/api/notice`, `/api/questions`, `/api/shows/:id`, `/api/shows/:id/seats` |
| Signed in | `GET`, `PATCH /api/me`; `GET /api/me/films`, `/api/me/picks`, `/api/me/data`; `POST /api/bookings`; `GET /api/bookings`, `/api/bookings/last-snacks`, `/api/bookings/:id`; `POST /api/bookings/:id/cancel`, `/api/bookings/:id/email`, `/api/bookings/:id/payment`, `/api/bookings/:id/promo`; `DELETE /api/bookings/:id/promo`; `PUT /api/bookings/:id/snacks`; `POST /api/payments/verify`; `GET`, `PUT`, `DELETE /api/movies/:id/review`; `POST /api/reviews/:id/report`; `PUT`, `DELETE /api/reviews/:id/helpful`; `GET`, `PUT`, `DELETE /api/shows/:id/alert`; `GET`, `POST /api/messages`; `DELETE /api/messages/:id`; `GET /api/watchlist`, `/api/watchlist/genres`; `DELETE /api/watchlist/seen`; `GET`, `PUT`, `DELETE /api/watchlist/:id` |
| Admin | `/api/admin/` + `activity`, `stats`, `movies`, `tmdb`, `cinemas`, `screens`, `shows`, `bookings`, `snacks`, `messages`, `notice`, `questions`, `promos`, `reviews`, `users` |
| Verified by signature | `POST /api/webhooks/payments`, `/api/inngest` |

Errors always have the form `{ "error": { "code", "message", "details" } }`.

## 9. Security

- Roles live in our database and are checked by the server on every admin request. Hiding a page is not protection.
- The first admin is created with a server script, never through the UI. The last admin cannot be demoted.
- Every change made by an admin is recorded with the person, the time and what it was about.
- Customers can read and act on only their own bookings.
- Only customers with a paid booking whose show has begun can review a film. Reviews show a first name only.
- Zod validates every body, parameter and query. Unknown fields are rejected.
- Webhook signatures are checked against the raw request body with a constant-time comparison.
- One customer can hold unpaid seats for at most 3 shows at a time.
- Secrets live in ignored `.env` files; the server refuses to start if a required one is missing.
- Helmet, a CORS allowlist and rate limits apply, with stricter limits on booking and payment.

## 10. UI direction

Near-black and navy surfaces, one cinematic red accent, poster-led layouts and skeleton loading.
Every data view has loading, empty and error states. Seats differ by icon or label as well as colour, and are
usable by keyboard. Layouts are checked at 375, 768 and 1280 px.

Movie sections are defined by data: **Featured** is chosen by an admin, **Now Showing** has a future show,
**Upcoming** has a future release date, and **Popular** is ordered by TMDB popularity.

## 11. Credentials needed

| When | Service | Values |
|---|---|---|
| Phase 4 | Clerk development instance | publishable key, secret key |
| Phase 5 | TMDB | API read access token |
| Phase 10 | SMTP provider | host, port, user, password, sender |

Put these in `server/.env` and `client/.env`, never in chat or Git.
Inngest needs no account locally. Production also needs Inngest keys and a hosted PostgreSQL database, using a
dedicated database role instead of the `postgres` superuser.

## 12. Testing

Every task must pass lint, build and its relevant tests before it is committed. Backend tests use the real local
PostgreSQL in `movie_booking_test`, and the test setup refuses to run against any other database.
External services are faked in automated tests and then exercised once with real test credentials.
A task that still needs that live check is not marked complete.

The key tests are many simultaneous requests for one seat with exactly one winner, repeated and out-of-order
payment events, and late payments.

## 13. Risks

| Risk | Response |
|---|---|
| Demo payments used by mistake on a live site | The payment page says that no money is taken, and a production server starts only with `DEMO_PAYMENTS=true` |
| Known moderate advisory in esbuild, used only by the migration generator (`drizzle-kit`) during development | Not part of the running site; upgrade when drizzle-kit drops it |
| TMDB may be unreachable on some networks | Admins can also add movies by hand |

## 14. Not included

Loyalty points, food orders, multiple currencies or time zones and native apps.
