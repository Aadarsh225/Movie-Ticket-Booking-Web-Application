import { pathToFileURL } from 'node:url';
import { loadEnv } from '../config/env.js';
import { createDb } from '../db/client.js';
import { cinemas, movies } from '../db/schema.js';
import { createCinema } from '../services/admin/cinemas.js';
import { createMovie } from '../services/admin/movies.js';
import { createScreen } from '../services/admin/screens.js';
import { createShow } from '../services/admin/shows.js';
import { indianDate, indianDayRange } from '../time.js';
import { demoCinemas, demoMovies, demoPrices, demoTimes } from './demo-data.js';

const DAYS = 7;

// Adds demo films, cinemas and a week of shows, starting tomorrow. Returns what was added.
export async function seed(db, { NODE_ENV, CLIENT_URL }) {
  if (NODE_ENV === 'production') throw new Error('Demo data is not for production. Nothing was changed.');
  return db.transaction(async (tx) => {
    if ((await tx.$count(movies)) || (await tx.$count(cinemas))) throw new Error('The database already has movies or cinemas. Nothing was changed.');

    const added = { movies: 0, cinemas: 0, shows: 0 };
    const showing = [];
    for (const values of demoMovies(CLIENT_URL)) {
      const movie = await createMovie(tx, values);
      if (movie.releaseDate <= indianDate()) showing.push(movie);
      added.movies += 1;
    }

    const halls = [];
    for (const { screens, ...values } of demoCinemas) {
      const cinema = await createCinema(tx, values);
      for (const screen of screens) halls.push(await createScreen(tx, { cinemaId: cinema.id, ...screen }));
      added.cinemas += 1;
    }

    let day = indianDate();
    for (let count = 0; count < DAYS; count += 1) {
      day = indianDate(indianDayRange(day).end);
      for (const [hall, screen] of halls.entries()) {
        for (const [slot, time] of demoTimes.entries()) {
          const movie = showing[(count + hall * 2 + slot) % showing.length];
          await createShow(tx, { movieId: movie.id, screenId: screen.id, startsAt: new Date(`${day}T${time}:00+05:30`), prices: demoPrices });
          added.shows += 1;
        }
      }
    }
    return added;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = loadEnv();
  const { pool, db } = createDb(env.DATABASE_URL);
  try {
    const added = await seed(db, env);
    console.log(`Added ${added.movies} movies, ${added.cinemas} cinemas and ${added.shows} showtimes`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
