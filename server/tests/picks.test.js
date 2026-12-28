import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { reviews, watchlist } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());

let asha, screen, hours;
beforeEach(async () => {
  await reset();
  asha = await make.user({ clerkId: 'asha' });
  screen = await make.screen(await make.cinema());
  hours = 5;
});

const picks = async (customer = 'asha') => (await request(app).get('/api/me/picks').set(as(customer)).expect(200)).body.items.map((movie) => movie.title);
const showing = async (title, genres, values) => {
  const movie = await make.movie({ title, genres, ...values });
  await make.show(movie, screen, inHours((hours += 3)));
  return movie;
};
const seen = async (movie, startsAt) => make.booking(asha, await make.show(movie, screen, inHours(startsAt)), { status: 'confirmed', confirmedAt: new Date() });

test('films that share the most genres with those seen or saved come first', async () => {
  await seen(await showing('Seen', ['Drama', 'Crime']), -10);
  const saved = await showing('Saved', ['Drama', 'Family']);
  await db.insert(watchlist).values({ userId: asha.id, movieId: saved.id });
  await showing('One genre', ['Family'], { popularity: 5 });
  await showing('More popular', ['Crime'], { popularity: 90 });
  await showing('Best match', ['Drama', 'Crime']);
  await showing('Unrelated', ['Comedy']);
  await showing('Hidden', ['Drama'], { isActive: false });
  await make.movie({ title: 'Without showtimes', genres: ['Drama'] });
  expect(await picks()).toEqual(['Best match', 'More popular', 'One genre']);
  expect(await picks('ravi')).toEqual([]);
  await request(app).get('/api/me/picks').expect(401);
});

test('a film with a bad rating, a ticket for later and a cancelled one say nothing about taste', async () => {
  const bad = await make.movie({ title: 'Bad', genres: ['Horror'] });
  await seen(bad, -10);
  await db.insert(reviews).values({ movieId: bad.id, userId: asha.id, rating: 2 });
  await seen(await make.movie({ title: 'Tomorrow', genres: ['Horror'] }), 100);
  await make.booking(asha, await make.show(await make.movie({ genres: ['Horror'] }), screen, inHours(-30)), { status: 'cancelled' });
  await showing('Another horror', ['Horror']);
  expect(await picks()).toEqual([]);
});
