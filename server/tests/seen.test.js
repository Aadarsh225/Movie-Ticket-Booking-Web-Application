import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { reviews } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());
beforeEach(reset);

const paid = { status: 'confirmed', confirmedAt: new Date() };
const films = async (customer) => (await request(app).get('/api/me/films').set(as(customer)).expect(200)).body;

test('only paid shows that have begun count, and one show counts once', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const ravi = await make.user({ clerkId: 'ravi' });
  const screen = await make.screen(await make.cinema());
  const train = await make.movie({ title: 'Night Train', runtime: 100 });
  const reel = await make.movie({ title: 'Last Reel', runtime: 90, isActive: false });
  const early = await make.show(train, screen, inHours(-50));
  const late = await make.show(train, screen, inHours(-10));
  const other = await make.show(reel, screen, inHours(-30));
  const future = await make.show(await make.movie({ title: 'Tomorrow' }), screen, inHours(5));
  for (const show of [early, early, late, other, future]) await make.booking(asha, show, paid);
  await make.booking(ravi, other, { status: 'cancelled' });
  await make.booking(ravi, other, { status: 'expired' });
  await db.insert(reviews).values([
    { movieId: train.id, userId: asha.id, rating: 4 },
    { movieId: reel.id, userId: ravi.id, rating: 1 },
  ]);

  const { items, total, minutes } = await films('asha');
  expect(items).toEqual([
    { id: train.id, title: 'Night Train', posterUrl: null, isActive: true, visits: 2, lastSeen: late.startsAt.toISOString(), myRating: 4 },
    { id: reel.id, title: 'Last Reel', posterUrl: null, isActive: false, visits: 1, lastSeen: other.startsAt.toISOString(), myRating: null },
  ]);
  expect([total, minutes]).toEqual([2, 290]);
  expect(await films('ravi')).toEqual({ items: [], page: 1, pages: 0, total: 0, minutes: 0 });
  await request(app).get('/api/me/films').expect(401);
});
