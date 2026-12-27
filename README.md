# Movie Ticket Booking Web Application

A full-stack platform for finding movies, choosing cinema seats and paying for tickets, with a dashboard for administrators.

> **Status:** in development. The site shell and API foundation run; booking features do not exist yet. Progress is tracked in [TASKS.md](TASKS.md).

## Planned features

- Browse, search and filter movies
- Choose a cinema, showtime and seats, with protection against double booking
- Pay through Razorpay, verified on the server
- View booking history and receive confirmation and reminder emails
- Manage movies, cinemas, screens, showtimes, bookings and users as an administrator

## Technology

React, Vite, Tailwind CSS, Node.js, Express, PostgreSQL, Clerk, Razorpay, Inngest and TMDB.

## Documentation

- [Project plan](PROJECT_PLAN.md): architecture, data model, booking flow and security
- [Tasks](TASKS.md): development checklist

## Run locally

You need Node.js 22.22 or later and PostgreSQL. Migrations enable the bundled `btree_gist` extension.

1. Install packages: `npm install`
2. Copy `server/.env.example` to `server/.env` and set both database URLs.
3. Create the database: `npm run db:create -w server`
4. Apply migrations: `npm run db:migrate -w server`
5. Start the API with `npm run dev:server`, then the site with `npm run dev:client` in a second terminal.

The site runs at http://localhost:5173 and the API at http://localhost:4000.

## Check changes

```bash
npm run lint
npm run build
npm test
```

Tests erase the database named by `TEST_DATABASE_URL`, so its name must end in `_test`.
