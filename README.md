# Movie Ticket Booking Web Application

A full-stack platform for finding movies, choosing cinema seats and paying for tickets, with a dashboard for administrators.

> **Status:** in development. Browsing, booking, demo payments, accounts and most of the admin dashboard work; email does not exist yet. Progress is tracked in [TASKS.md](TASKS.md).

## Planned features

- Browse, search and filter movies
- Choose a cinema, showtime and seats, with protection against double booking
- Pay through a demo gateway that takes no money, with real server-side verification
- View booking history and receive confirmation and reminder emails
- Manage movies, cinemas, screens, showtimes, bookings and users as an administrator

## Technology

React, Vite, Tailwind CSS, Node.js, Express, PostgreSQL, Clerk, Inngest and TMDB.

## Documentation

- [Project plan](PROJECT_PLAN.md): architecture, data model, booking flow and security
- [Tasks](TASKS.md): development checklist

## Run locally

You need Node.js 22.22 or later and PostgreSQL. Migrations enable the bundled `btree_gist` extension.

1. Install packages: `npm install`
2. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. Set both database URLs and the keys of a [Clerk](https://clerk.com) development app.
3. Create the database: `npm run db:create -w server`
4. Apply migrations: `npm run db:migrate -w server`
5. Optional: add fictional films, two cinemas and a week of showtimes to an empty database: `npm run db:seed -w server`
6. Start the API with `npm run dev:server`, then the site with `npm run dev:client` in a second terminal.

Optional: `npm run dev:jobs` starts the Inngest development server, which runs the background jobs. Its dashboard is at http://localhost:8288.

The site runs at http://localhost:5173 and the API at http://localhost:4000.

To make someone an administrator, let them sign in once, then run
`npm run make-admin -w server -- someone@example.com`.

## Check changes

```bash
npm run lint
npm run build
npm test
```

Tests erase the database named by `TEST_DATABASE_URL`, so its name must end in `_test`.
