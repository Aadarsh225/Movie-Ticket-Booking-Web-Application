# Movie Ticket Booking Web Application

A full-stack platform for finding movies, choosing cinema seats and paying for tickets, with a dashboard for administrators.

> **Status:** complete, with simulated payments. A real payment gateway is still needed before selling tickets. The work is listed in [TASKS.md](TASKS.md).

## Features

- Browse, filter and search movies by title or actor, with titles suggested while you type, also by the day they are showing (today and tomorrow are one click away, and the next seven days on the home page), the city, the format such as IMAX, the subtitles, what the cinema offers such as wheelchair access, the age they suit, their length, the year they came out, a minimum rating, only those with a trailer or only those you have not seen, sort them by rating, by how many people want to see them, by what viewers here think or by length, short or long ones first, clear every filter at once, let the site choose one of them for you, go from a film to others of its genre or language, and see the best sellers of the week, what starts within three hours and which films end within three days
- See the Indian age rating of each film, with a warning before booking one for adults only
- See what viewers here think of a film, how many people saved it, at how many cinemas it is showing and from what price, when its last showtime is and how many days until a new one comes out, a day you can add to your calendar, with showtimes for today, tomorrow and later days in your own city, which the site remembers, with your favourite cinemas first or on their own, find cinemas by name or address, only your favourites and those with parking, wheelchair access or a format such as IMAX and see, and sort by, how many films each shows, its lowest price and when its next show starts, or everything showing at one cinema, also by title, with the number of films, the lowest price, its facilities, its screens with their seats and wheelchair spaces, a map link, its phone number and any message from the cinema, with the format (2D, 3D or IMAX), language, subtitles, anything special about it such as a talk, whether it is nearly full and which cost least that day; narrow them, for a film or a cinema, to a time of day, language, subtitles, format, number of free seats or without those sold out, price, the weekend, a free wheelchair space or the hour by which they are over, and clear these choices at once
- See when a show ends, choose a cinema, showtime and seats, with how many of each type are free, or let the site pick the best seats together, for as many people as last time, with a link to share the seats you chose, other showtimes when one is sold out and protection against double booking; wheelchair spaces are marked on the seat map and the ticket
- See your next film with its ticket and how many days away it is on the home page, your tickets for a film and when you last saw it on its own page, and be led back to seats that you have not paid for yet, while they are held
- Pay through a demo gateway that takes no money, with real server-side verification, and see what each person owes when you share a booking
- Add snacks to a booking before paying, with the most popular one marked, with marks for vegetarian food and the allergens, or list only the vegetarian ones, which the site remembers, or choose the same as last time with one click; changing seats keeps them
- See current offers, how many days they still last, and copy their codes, use promo codes, some of them from a minimum price or for a first booking, take one off again before paying, and cancel a paid booking for a refund up to 2 hours before the show, with the exact time on the ticket and a warning before booking when it is too late for that, with a reason if you like
- View, search and download your booking history as a spreadsheet, with the time left to pay, past ones also of one year and cancelled bookings apart and a way from them to other showtimes, and the films you have seen with what you paid and what promo codes saved you, the genre and cinema you choose most, how many films of each genre they are, the stars you give on average and your ratings and reviews, any reply of the cinema and how many people found them helpful, by title, or the best rated or most often seen first if you like, or only those you have not rated or saw in one year, copy a booking reference, go from a ticket to its film or cinema, see where you sit in the hall and from when your ticket is checked in, book more seats for the same showtime, show the QR code large at the door, and print a ticket with it, the cinema's phone number and its latest message, have it emailed again, add the show, or all your coming ones at once, to a calendar or tell friends about it
- Get a confirmation email after paying, a reminder 3 hours before the show, a notice if the booking is cancelled, an email when booking opens for a film on your watchlist, one when a sold-out show has a free seat again, and one the day after the show that asks for a review; reminders, news of films on your watchlist and review requests can be turned off
- See which films came out in the last two weeks, get films picked for you, from the genres you have seen or saved, return to films you looked at recently, share a film or cinema, find similar movies and what others who saw it also saw on its page, and save films to a watchlist that shows the next showtime of each and which ones you have already seen, and that you can search, sort, also by the next show or the length, share with friends, narrow to a genre and to those you can book now or have not seen yet, and clear of the ones you have seen at once; a film removed by mistake can be put back
- Read the latest good reviews on the home page, rate and review films you have watched, or only rate them in the list of films you have seen, with a reminder on the home page for two weeks after the show, and see how many characters are left near the limit, also from your ticket, and see how many people gave each number of stars and which share gave 4 or 5; keep a review that gives away the story closed until readers open it, open a long one in full, mark helpful reviews, sort them by date, rating or helpfulness, search them, read only those with a chosen number of stars or with a text, and report one that does not belong there
- Download everything the site keeps about you
- Read, search and share answers to common questions without signing in, or ask for help about a topic and get an answer on the site and by email, with how long that takes on average; a message can be withdrawn until it is answered
- As an administrator: announce something to every visitor, until a chosen day if you like, write answers to common questions and put them in order, search customer messages, download them as a spreadsheet, list those waiting, see how many there are on each topic, for how long and how long customers wait on average, and answer them, also with the text of a common question, manage movies (also as a spreadsheet, with how many showtimes of each can still be booked, and find those without any, with missing details, with the fewest showtimes, most wanted on watchlists, or reviewed best or worst), cinemas (find one by name, city or address, and see until when their showtimes are planned), screens with their number of seats (also by copying one), showtimes, bookings (also of one cinema or promo code, with how many match a search and what was paid for them), snacks (also as a spreadsheet with their sales, and delete those nobody ordered), promo codes (searched and listed by state, as a spreadsheet too, also ones that start later, change their last day and how often they work, and delete those nobody used) and users, see everything about one customer on a page, with how many paid bookings they cancelled or did not come to and the reviews they wrote, keep a note about them, and block one who misuses the site, list only administrators, blocked customers, those without a paid booking, those who have not been back for 90 days or those who paid at least twice without coming, see who joined last or spent the most, download them as a spreadsheet, see a plan of every screen for a day, with the present time marked on today's, also for one cinema or on paper, with the seats sold, the showtimes of one film, format, of today or tomorrow with one click, and the bookings of each showtime or day and how many people wait for a seat, see on the overview how many people have arrived for each show of today, open the door list of a showtime from there or the day plan, which shows by itself who has arrived and which wheelchair spaces are booked, search, print or download it, also only the seats not checked in yet, see what is already planned on a screen while adding a showtime, copy one, download the showtimes as a spreadsheet, repeat a day of showtimes on the following days or a whole week on the following weeks, change the prices of many showtimes at once, cancel a showtime, or a whole day at one cinema, with refunds for everyone, take broken seats off sale, mark wheelchair spaces, check tickets in, also from the door list, and undo it after a mistake, list the snacks still to hand over and mark them as given, read why customers cancelled, download bookings and the revenue of each film, cinema and day, for last month with one click, as a spreadsheet, read and search all reviews, also by their number of stars or with the lowest first, download them as a spreadsheet, and reply to them, keep or remove those that customers reported, import films from TMDB, search and download which administrator changed what, and see revenue with the best day, what each weekday and each city brings in, how much of it is snacks and which ones, what each type of seat, each format and each language brings in, how early customers book and at what time of day they pay, how many of them are new, how much was refunded, the average of a booking and a ticket and the share of each film and cinema, how many customers joined this week, how this week or any other dates compare with those before, what each promo code brought in, with the best first if you like, how much of each snack was sold, with the best sellers first if you like, how many ticket holders came, how full shows and screens are, with the emptiest first if you like, also as a spreadsheet, which showtimes of the next two days sell badly and which of the next seven days are nearly full, a warning a week before the showtimes run out, how many films have no showtimes, refunds that have not gone through, and the busiest weekdays, times, formats and languages

## Technology

React, Vite, Tailwind CSS, Node.js, Express, PostgreSQL, Clerk, Inngest and TMDB.

## Documentation

- [Project plan](PROJECT_PLAN.md): architecture, data model, booking flow and security
- [Deployment](DEPLOYMENT.md): how to put it online
- [Tasks](TASKS.md): development checklist

## Run locally

You need Node.js 22.22 or later and PostgreSQL. Migrations enable the bundled `btree_gist` extension.

1. Install packages: `npm install`
2. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. Set both database URLs and the keys of a [Clerk](https://clerk.com) development app.
3. Create the database: `npm run db:create -w server`
4. Apply migrations: `npm run db:migrate -w server`
5. Optional: add fictional films, two cinemas and a week of showtimes to an empty database: `npm run db:seed -w server`
6. Start the API with `npm run dev:server`, then the site with `npm run dev:client` in a second terminal.

Optional: `npm run dev:jobs` starts the Inngest development server, which runs the background jobs, including reminder emails. Its dashboard is at http://localhost:8288.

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
